import { redis, queueService } from '../redis';
import { prisma } from '../prisma';

export let broadcastEvent = (event: string, payload: any) => {
  // Overridden by socket/index.ts
};

export let targetedEvent = (studentId: string, event: string, payload: any) => {
  // Overridden by socket/index.ts
};

export const setSocketEmitters = (
  broadcast: typeof broadcastEvent,
  targeted: typeof targetedEvent
) => {
  broadcastEvent = broadcast;
  targetedEvent = targeted;
};

export const actionService = {
  async rebuildRedisState(): Promise<void> {
    await redis.flushdb();
    
    const panels = await prisma.panel.findMany({ where: { active: true } });
    for (const panel of panels) {
      if (!panel.roleId || !panel.roundId) continue;
      
      const pKey = `panel:${panel.id}`;
      await redis.hmset(pKey, {
        role: panel.roleId,
        round: panel.roundId,
        status: panel.status
      });

      if (panel.status === 'busy') {
        const student = await prisma.student.findFirst({ 
          where: { currentPanelId: panel.id, status: 'in_progress' } 
        });
        if (student) {
          await redis.hset(pKey, 'currentStudentId', student.id);
        } else {
          // If panel was busy but no student is in progress, fix consistency
          await redis.hset(pKey, 'status', 'idle');
          await prisma.panel.update({ where: { id: panel.id }, data: { status: 'idle' } });
        }
      }
    }

    const waitingStudents = await prisma.student.findMany({ 
      where: { status: 'waiting' },
      orderBy: { updatedAt: 'asc' }
    });
    let score = Date.now() - waitingStudents.length * 1000;
    
    for (const st of waitingStudents) {
      const qKey = `waiting:${st.roleId}:${st.currentRoundId}`;
      await redis.zadd(qKey, score, st.id);
      score += 1000;
    }

    const parkedStudents = await prisma.student.findMany({ 
      where: { status: 'on_hold' } 
    });
    for (const st of parkedStudents) {
      const sKey = `onhold:${st.roleId}:${st.currentRoundId}`;
      await redis.sadd(sKey, st.id);
    }
  },

  async callNext(panelId: string, actorId: string, actorType: string = 'spc') {
    // 1. Redis Op
    const studentId = await queueService.callNext(panelId);
    if (!studentId) return null; // Queue empty or panel busy

    // 2. Postgres Write
    try {
      await prisma.$transaction([
        prisma.panel.update({ where: { id: panelId }, data: { status: 'busy' } }),
        prisma.student.update({ 
          where: { id: studentId }, 
          data: { status: 'in_progress', currentPanelId: panelId } 
        })
      ]);
    } catch (error) {
      // Rollback Redis if Postgres fails
      await redis.hset(`panel:${panelId}`, 'status', 'idle');
      await redis.hdel(`panel:${panelId}`, 'currentStudentId');
      
      const student = await prisma.student.findUnique({ where: { id: studentId } });
      if (student) {
        await queueService.unparkToFront(student.roleId, student.currentRoundId, studentId);
      }
      throw new Error('Database write failed during callNext');
    }

    // 3. Audit Log
    const student = await prisma.student.findUnique({ where: { id: studentId } });
    await prisma.auditLog.create({
      data: {
        actorType,
        actorId,
        action: 'callNext',
        panelId,
        studentId
      }
    });

    // 4. Broadcast
    broadcastEvent('panel:state_changed', { panelId, status: 'busy', currentStudentId: studentId });
    targetedEvent(studentId, 'student:called', { studentId, panelId, round: student?.currentRoundId });

    return studentId;
  },

  async recordResult(panelId: string, studentId: string, result: 'pass' | 'reject', notes: string = '', rating?: number, tags: string[] = [], actorId?: string, actorType: string = 'spc') {
    const student = await prisma.student.findUnique({ where: { id: studentId } });
    if (!student) throw new Error('Student not found');
    
    // Find if there is a next round
    const currentRound = await prisma.round.findUnique({ where: { id: student.currentRoundId } });
    const nextRound = result === 'pass' && currentRound && !currentRound.isFinal
      ? await prisma.round.findFirst({ where: { roleId: student.roleId, roundNumber: currentRound.roundNumber + 1 } })
      : null;

    const nextRoundQueueKey = nextRound ? `waiting:${student.roleId}:${nextRound.id}` : null;

    // 1. Redis Op
    const success = await queueService.recordResultCascade(panelId, studentId, result, nextRoundQueueKey);
    if (!success) return null; // Invalid state

    // 2. Postgres Write
    const newStatus = result === 'reject' ? 'rejected' : (nextRound ? 'waiting' : 'shortlisted');
    const updatePayload: any = { status: newStatus, currentPanelId: null };
    if (nextRound) {
      updatePayload.currentRoundId = nextRound.id;
    }

    try {
      const panelInfo = await prisma.panel.findUnique({ where: { id: panelId } });
      await prisma.$transaction(async (tx: any) => {
        await tx.panel.update({ where: { id: panelId }, data: { status: 'idle' } });
        await tx.student.update({ where: { id: studentId }, data: updatePayload });

        if (notes || rating || tags.length > 0) {
          await tx.review.create({
            data: {
              studentId,
              panelId,
              roundId: student.currentRoundId,
              driveId: panelInfo?.driveId,
              interviewerId: panelInfo?.interviewerId,
              tags,
              rating,
              notes
            }
          });
        }
      });
    } catch (error) {
      throw new Error('Database write failed during recordResult, system state may be inconsistent');
    }

    // 3. Audit Log
    await prisma.auditLog.create({
      data: {
        actorType,
        actorId,
        action: 'recordResult',
        panelId,
        studentId,
        meta: { result, tags, rating } as any
      }
    });

    // 4. Broadcast
    broadcastEvent('panel:state_changed', { panelId, status: 'idle', currentStudentId: null });
    broadcastEvent('student:status_changed', { studentId, status: newStatus, round: updatePayload.currentRoundId || student.currentRoundId });
    targetedEvent(studentId, 'student:status_changed', { studentId, status: newStatus, round: updatePayload.currentRoundId || student.currentRoundId });
    
    if (nextRound) {
      targetedEvent(studentId, 'student:advanced_round', { studentId, newRound: nextRound.id });
    }

    return true;
  }
};
