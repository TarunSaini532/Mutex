import { Request, Response } from 'express';
import { prisma } from '../prisma';
import { redis } from '../redis';

export const getCurrentStudent = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (user.role !== 'interviewer') {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }
    const { panelId } = user;
    
    // Scoping is already enforced partly by auth middleware if passing panelId in params,
    // but here we rely on the token's panelId for implicitly scoped reads.
    const panel = await prisma.panel.findUnique({
      where: { id: panelId },
      include: {
        drive: { select: { id: true, name: true, driveStatus: true } },
        role: { select: { id: true, name: true } },
        round: { select: { id: true, name: true, roundNumber: true } },
        interviewer: { select: { id: true, name: true, company: true } },
      },
    });
    if (!panel) {
      return res.status(404).json({ success: false, error: 'Panel not found' });
    }

    const panelContext = {
      panelLabel: panel.label,
      company: panel.interviewer?.company || panel.drive?.name || null,
      driveName: panel.drive?.name || null,
      roleName: panel.role?.name || null,
      roundName: panel.round?.name || null,
      roundNumber: panel.round?.roundNumber ?? null,
    };

    const queueKey = `waiting:${panel.roleId}:${panel.roundId}`;
    const upcomingIds = await redis.zrange(queueKey, 0, 4);
    let upNextSorted: any[] = [];
    if (upcomingIds.length > 0) {
      const upNext = await prisma.student.findMany({
        where: { id: { in: upcomingIds } },
        select: { id: true, name: true, rollNo: true }
      });
      upNextSorted = upcomingIds.map((id: string) => upNext.find(s => s.id === id)).filter(Boolean);
    }

    if (!panel.currentStudentId) {
      return res.status(200).json({ success: true, data: null, panelStatus: panel.status, upNext: upNextSorted, panelContext });
    }

    const student = await prisma.student.findUnique({
      where: { id: panel.currentStudentId },
      include: {
        reviews: {
          where: { driveId: panel.driveId } // Only reviews from THIS drive
        }
      }
    });

    return res.status(200).json({ success: true, data: student, panelStatus: panel.status, upNext: upNextSorted, panelContext });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const submitReview = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (user.role !== 'interviewer') {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }
    const { panelId, interviewerId } = user;
    const { tags, rating, notes } = req.body;

    const panel = await prisma.panel.findUnique({ where: { id: panelId } });
    if (!panel) return res.status(404).json({ success: false, error: 'Panel not found' });

    if (!panel.currentStudentId) {
      return res.status(400).json({ success: false, error: 'No student is currently at this panel' });
    }
    
    // Authoritatively use the current student at the panel at the exact time of submission
    const authoritativeStudentId = panel.currentStudentId;

    if (!panel.roundId) {
      return res.status(400).json({ success: false, error: 'Panel is not assigned to a round' });
    }

    const review = await prisma.review.findFirst({
      where: {
        studentId: authoritativeStudentId,
        panelId,
        roundId: panel.roundId,
        interviewerId
      }
    });

    let savedReview;
    if (review) {
      savedReview = await prisma.review.update({
        where: { id: review.id },
        data: { tags: tags || [], rating, notes }
      });
    } else {
      savedReview = await prisma.review.create({
        data: {
          studentId: authoritativeStudentId,
          panelId,
          roundId: panel.roundId,
          driveId: panel.driveId,
          interviewerId,
          tags: tags || [],
          rating,
          notes
        }
      });
    }

    // Generate AuditLog
    await prisma.auditLog.create({
      data: {
        actorType: 'interviewer',
        actorId: interviewerId,
        action: 'submitReview',
        studentId: authoritativeStudentId,
        panelId,
        meta: { reviewId: savedReview.id } as any
      }
    });

    return res.status(200).json({ success: true, data: savedReview });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const getPendingDecisions = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (user.role !== 'interviewer') {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }

    const students = await prisma.student.findMany({
      where: { pendingDecisionByInterviewerId: user.interviewerId },
      include: {
        reviews: {
          where: { interviewerId: user.interviewerId }
        }
      }
    });

    return res.status(200).json({ success: true, data: students });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

import { actionService } from '../services/action.service';

export const resolvePendingDecision = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (user.role !== 'interviewer') {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }

    const { studentId } = req.params as { studentId: string };
    const { result, notes, rating, tags } = req.body; // result is 'pass' or 'reject'

    const student = await prisma.student.findUnique({ where: { id: studentId } });
    if (!student) {
      return res.status(404).json({ success: false, error: 'Student not found' });
    }

    if (student.pendingDecisionByInterviewerId !== user.interviewerId) {
      return res.status(403).json({ success: false, error: 'Forbidden: You do not own this pending decision' });
    }

    // The student must be parked (on_hold) with hr_pending, but technically we just check pendingDecisionByInterviewerId
    // We can call actionService.recordResult with the panelId from the student's current history, but panelId might be null if they were parked.
    // recordResult needs a panelId to clear the panel's busy status, but if they are on_hold, panelId is already cleared!
    // So we need a special resolution flow, OR we pass a dummy panelId.
    // Actually, actionService.recordResult expects the student to be in_progress at a panel.
    // Let's implement resolution directly here to avoid conflict with active panel state.

    const currentRound = await prisma.round.findUnique({ where: { id: student.currentRoundId } });
    const nextRound = result === 'pass' && currentRound && !currentRound.isFinal
      ? await prisma.round.findFirst({ where: { roleId: student.roleId, roundNumber: currentRound.roundNumber + 1 } })
      : null;

    const newStatus = result === 'reject' ? 'rejected' : (nextRound ? 'waiting' : 'shortlisted');
    const updatePayload: any = { 
      status: newStatus, 
      pendingDecisionByInterviewerId: null,
      holdReason: null 
    };
    
    if (nextRound) {
      updatePayload.currentRoundId = nextRound.id;
    }

    // 1. REDIS OPERATIONS FIRST (Authoritative Queue State)
    const { queueService } = require('../redis');
    try {
      if (newStatus === 'waiting' && nextRound) {
        const qKey = `waiting:${student.roleId}:${nextRound.id}`;
        await require('../redis').redis.zadd(qKey, Date.now(), studentId);
      }
      // Remove from on_hold set
      await require('../redis').redis.srem(`onhold:${student.roleId}:${student.currentRoundId}`, studentId);
    } catch (redisErr: any) {
      return res.status(500).json({ success: false, error: 'Failed to update authoritative queue state in Redis. Operation aborted.' });
    }

    // 2. AUDIT LOG (Standalone write)
    try {
      await prisma.auditLog.create({
        data: {
          actorType: 'interviewer',
          actorId: user.interviewerId,
          action: 'resolvePendingDecision',
          studentId,
          meta: { result, notes, rating, tags, redisSuccess: true } as any
        }
      });
    } catch (auditErr) {
      console.error(`Failed to write AuditLog for resolved parked candidate ${studentId}.`);
    }

    // 3. PRISMA DATABASE UPDATE
    let prismaSuccess = false;
    try {
      await prisma.$transaction(async (tx: any) => {
        await tx.student.update({ where: { id: studentId }, data: updatePayload });

        if (notes || rating || tags?.length > 0) {
          // Upsert review
          const review = await tx.review.findFirst({
            where: { studentId, roundId: student.currentRoundId, interviewerId: user.interviewerId }
          });
          if (review) {
            await tx.review.update({
              where: { id: review.id },
              data: { tags: tags || [], rating, notes }
            });
          } else {
            // Find the driveId to create the review properly
            await tx.review.create({
              data: {
                studentId,
                // We'll use the interviewer's currently assigned panel.
                panelId: user.panelId || 'resolved-pending',
                roundId: student.currentRoundId,
                driveId: currentRound?.driveId || '',
                interviewerId: user.interviewerId,
                tags: tags || [],
                rating,
                notes
              }
            });
          }
        }
      });
      prismaSuccess = true;
    } catch (dbErr) {
      console.error(`Failed to update Prisma for resolved parked candidate ${studentId}. Redis state updated.`);
    }

    // 4. BROADCASTS
    if (prismaSuccess) {
      const { broadcastEvent, targetedEvent } = require('../services/action.service');
      broadcastEvent('student:status_changed', {
        driveId: currentRound?.driveId,
        studentId,
        status: newStatus,
        round: updatePayload.currentRoundId || student.currentRoundId,
      });
      targetedEvent(studentId, 'student:status_changed', { studentId, status: newStatus, round: updatePayload.currentRoundId || student.currentRoundId });

      if (nextRound) {
        targetedEvent(studentId, 'student:advanced_round', { studentId, newRound: nextRound.id });
      }
    }

    if (!prismaSuccess) {
      return res.status(200).json({ 
        success: true, 
        warning: 'Redis updated but Database update failed. State may be inconsistent, please refresh.'
      });
    }

    return res.status(200).json({ success: true });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

export const togglePause = async (req: Request, res: Response) => {
  try {
    const user = (req as any).user;
    if (user.role !== 'interviewer') {
      return res.status(403).json({ success: false, error: 'Forbidden' });
    }
    const { panelId } = user;
    
    // 1. Redis check and update atomically
    const { queueService } = require('../redis');
    const newStatus = await queueService.togglePause(panelId);
    
    if (newStatus === 'busy') {
      return res.status(400).json({ success: false, error: 'Panel is currently busy with a student.' });
    }
    
    // 2. Prisma update (with retry logic)
    let retries = 1;
    let prismaSuccess = false;
    let updatedPanelDriveId: string | undefined;
    while (retries >= 0) {
      try {
        const updatedPanel = await prisma.panel.update({
          where: { id: panelId },
          data: { status: newStatus },
          select: { driveId: true }
        });
        updatedPanelDriveId = updatedPanel.driveId;
        prismaSuccess = true;
        break;
      } catch (err) {
        if (retries === 0) {
          console.error(`Failed to update Prisma panel status for panel ${panelId} after retries. Redis is ${newStatus}.`);
          break;
        }
        retries--;
      }
    }

    if (prismaSuccess) {
      const { broadcastEvent } = require('../services/action.service');
      broadcastEvent('panel:state_changed', { driveId: updatedPanelDriveId, panelId, status: newStatus });
    }
    
    if (!prismaSuccess) {
      // Return success with warning so frontend can flag inconsistent state
      return res.status(200).json({ 
        success: true, 
        panelStatus: newStatus,
        warning: 'Redis updated but Database update failed. State may be inconsistent, please refresh.'
      });
    }

    return res.status(200).json({ success: true, panelStatus: newStatus });
  } catch (error: any) {
    return res.status(500).json({ success: false, error: error.message });
  }
};

