"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.actionService = exports.setSocketEmitters = exports.targetedEvent = exports.broadcastEvent = void 0;
const redis_1 = require("../redis");
const prisma_1 = require("../prisma");
let broadcastEvent = (event, payload) => {
    // Overridden by socket/index.ts
};
exports.broadcastEvent = broadcastEvent;
let targetedEvent = (studentId, event, payload) => {
    // Overridden by socket/index.ts
};
exports.targetedEvent = targetedEvent;
const setSocketEmitters = (broadcast, targeted) => {
    exports.broadcastEvent = broadcast;
    exports.targetedEvent = targeted;
};
exports.setSocketEmitters = setSocketEmitters;
exports.actionService = {
    // Helper to initialize a panel in Redis identically for both bootstrap and delta
    async initPanelInRedis(panel, pipeline) {
        if (!panel.roleId || !panel.roundId)
            return;
        const pKey = `panel:${panel.id}`;
        const hash = {
            role: panel.roleId,
            round: panel.roundId,
            status: panel.status
        };
        if (pipeline) {
            pipeline.hmset(pKey, hash);
        }
        else {
            await redis_1.redis.hmset(pKey, hash);
        }
    },
    async applyAdditiveStateDiff(driveId) {
        const pipeline = redis_1.redis.pipeline();
        // 1. Diff Panels
        const panels = await prisma_1.prisma.panel.findMany({
            where: { driveId, active: true, roleId: { not: null }, roundId: { not: null } }
        });
        for (const panel of panels) {
            const pKey = `panel:${panel.id}`;
            // Initialize only if it does not exist (new panel added while live)
            const exists = await redis_1.redis.exists(pKey);
            if (!exists) {
                await this.initPanelInRedis(panel, pipeline);
            }
        }
        // 2. Diff Waiting Students
        const waitingStudents = await prisma_1.prisma.student.findMany({
            where: { status: 'waiting', role: { driveId } },
            orderBy: { updatedAt: 'asc' }
        });
        for (const st of waitingStudents) {
            const qKey = `waiting:${st.roleId}:${st.currentRoundId}`;
            // NX ensures we don't clobber existing scores if they are already in queue
            const score = new Date(st.updatedAt).getTime();
            pipeline.zadd(qKey, 'NX', score, st.id);
        }
        // 3. Diff Parked Students
        const parkedStudents = await prisma_1.prisma.student.findMany({
            where: { status: 'on_hold', role: { driveId } }
        });
        for (const st of parkedStudents) {
            const sKey = `onhold:${st.roleId}:${st.currentRoundId}`;
            pipeline.sadd(sKey, st.id);
        }
        await pipeline.exec();
    },
    async rebuildRedisState() {
        await redis_1.redis.flushdb();
        const panels = await prisma_1.prisma.panel.findMany({ where: { active: true } });
        for (const panel of panels) {
            await this.initPanelInRedis(panel);
            if (panel.status === 'busy') {
                const student = await prisma_1.prisma.student.findFirst({
                    where: { currentPanelId: panel.id, status: 'in_progress' }
                });
                const pKey = `panel:${panel.id}`;
                if (student) {
                    await redis_1.redis.hset(pKey, 'currentStudentId', student.id);
                }
                else {
                    // If panel was busy but no student is in progress, fix consistency
                    await redis_1.redis.hset(pKey, 'status', 'idle');
                    await prisma_1.prisma.panel.update({ where: { id: panel.id }, data: { status: 'idle' } });
                }
            }
        }
        const waitingStudents = await prisma_1.prisma.student.findMany({
            where: { status: 'waiting' },
            orderBy: { updatedAt: 'asc' }
        });
        let score = Date.now() - waitingStudents.length * 1000;
        for (const st of waitingStudents) {
            const qKey = `waiting:${st.roleId}:${st.currentRoundId}`;
            await redis_1.redis.zadd(qKey, score, st.id);
            score += 1000;
        }
        const parkedStudents = await prisma_1.prisma.student.findMany({
            where: { status: 'on_hold' }
        });
        for (const st of parkedStudents) {
            const sKey = `onhold:${st.roleId}:${st.currentRoundId}`;
            await redis_1.redis.sadd(sKey, st.id);
        }
    },
    async callNext(panelId, actorId, actorType = 'spc') {
        const panelInfo = await prisma_1.prisma.panel.findUnique({ where: { id: panelId } });
        if (!panelInfo)
            throw new Error('Panel not found');
        // 1. Redis Op
        const studentId = await redis_1.queueService.callNext(panelId, panelInfo.interviewerId || actorId || '');
        if (!studentId)
            return null; // Queue empty or panel busy
        // 2. Postgres Write
        try {
            await prisma_1.prisma.$transaction([
                prisma_1.prisma.panel.update({ where: { id: panelId }, data: { status: 'busy', currentStudentId: studentId } }),
                prisma_1.prisma.student.update({
                    where: { id: studentId },
                    data: { status: 'in_progress', currentPanelId: panelId, panelJoinedAt: new Date() }
                })
            ]);
        }
        catch (error) {
            // Rollback Redis if Postgres fails
            await redis_1.redis.hset(`panel:${panelId}`, 'status', 'idle');
            await redis_1.redis.hdel(`panel:${panelId}`, 'currentStudentId');
            const student = await prisma_1.prisma.student.findUnique({ where: { id: studentId } });
            if (student) {
                await redis_1.queueService.unparkToFront(student.roleId, student.currentRoundId, studentId);
            }
            throw new Error('Database write failed during callNext');
        }
        // 3. Audit Log
        const student = await prisma_1.prisma.student.findUnique({ where: { id: studentId } });
        await prisma_1.prisma.auditLog.create({
            data: {
                actorType,
                actorId,
                action: 'callNext',
                panelId,
                studentId
            }
        });
        // 4. Broadcast
        (0, exports.broadcastEvent)('panel:state_changed', { panelId, status: 'busy', currentStudentId: studentId });
        (0, exports.broadcastEvent)('student:status_changed', { studentId, status: 'in_progress', currentPanelId: panelId, panelJoinedAt: new Date().toISOString() });
        (0, exports.targetedEvent)(studentId, 'student:called', { studentId, panelId, round: student?.currentRoundId });
        return studentId;
    },
    async recordResult(panelId, studentId, result, notes = '', rating, tags = [], actorId, actorType = 'spc', holdReason) {
        const student = await prisma_1.prisma.student.findUnique({ where: { id: studentId } });
        if (!student)
            throw new Error('Student not found');
        const panelInfo = await prisma_1.prisma.panel.findUnique({ where: { id: panelId } });
        if (!panelInfo)
            throw new Error('Panel not found');
        // Find if there is a next round
        const currentRound = await prisma_1.prisma.round.findUnique({ where: { id: student.currentRoundId } });
        const nextRound = result === 'pass' && currentRound && !currentRound.isFinal
            ? await prisma_1.prisma.round.findFirst({ where: { roleId: student.roleId, roundNumber: currentRound.roundNumber + 1 } })
            : null;
        const nextRoundQueueKey = nextRound ? `waiting:${student.roleId}:${nextRound.id}` : null;
        if (result === 'hold') {
            // Park the student
            const success = await redis_1.queueService.recordResultCascade(panelId, studentId, 'reject', null, panelInfo.interviewerId || actorId || '');
            if (!success)
                return null;
            // Add to hold set
            await redis_1.redis.sadd(`onhold:${student.roleId}:${student.currentRoundId}`, studentId);
            await prisma_1.prisma.$transaction([
                prisma_1.prisma.panel.update({ where: { id: panelId }, data: { status: 'idle', currentStudentId: null } }),
                prisma_1.prisma.student.update({
                    where: { id: studentId },
                    data: {
                        status: 'on_hold',
                        currentPanelId: null,
                        panelJoinedAt: null,
                        holdReason: holdReason || 'hr_pending',
                        pendingDecisionByInterviewerId: panelInfo?.interviewerId || actorId
                    }
                }),
                prisma_1.prisma.auditLog.create({
                    data: { actorType, actorId, action: 'recordResult', panelId, studentId, meta: { result: 'hold', tags, rating } }
                })
            ]);
            (0, exports.broadcastEvent)('panel:state_changed', { panelId, status: 'idle', currentStudentId: null });
            (0, exports.broadcastEvent)('student:status_changed', { studentId, status: 'on_hold', round: student.currentRoundId });
            (0, exports.targetedEvent)(studentId, 'student:status_changed', { studentId, status: 'on_hold', round: student.currentRoundId });
            return true;
        }
        // 1. Redis Op
        const success = await redis_1.queueService.recordResultCascade(panelId, studentId, result, nextRoundQueueKey, panelInfo.interviewerId || actorId || '');
        if (!success)
            return null; // Invalid state
        // 2. Postgres Write
        const newStatus = result === 'reject' ? 'rejected' : (nextRound ? 'waiting' : 'shortlisted');
        const updatePayload = { status: newStatus, currentPanelId: null, panelJoinedAt: null, pendingDecisionByInterviewerId: null, holdReason: null };
        if (nextRound) {
            updatePayload.currentRoundId = nextRound.id;
        }
        try {
            await prisma_1.prisma.$transaction(async (tx) => {
                await tx.panel.update({ where: { id: panelId }, data: { status: 'idle', currentStudentId: null } });
                await tx.student.update({ where: { id: studentId }, data: updatePayload });
                if (notes || rating || tags.length > 0) {
                    const review = await tx.review.findFirst({
                        where: { studentId, roundId: student.currentRoundId, interviewerId: panelInfo?.interviewerId || actorId }
                    });
                    if (review) {
                        await tx.review.update({
                            where: { id: review.id },
                            data: { tags: tags || [], rating, notes }
                        });
                    }
                    else {
                        await tx.review.create({
                            data: {
                                studentId,
                                panelId,
                                roundId: student.currentRoundId,
                                driveId: panelInfo?.driveId,
                                interviewerId: panelInfo?.interviewerId || actorId,
                                tags: tags || [],
                                rating,
                                notes
                            }
                        });
                    }
                }
            });
        }
        catch (error) {
            throw new Error('Database write failed during recordResult, system state may be inconsistent');
        }
        // 3. Audit Log
        await prisma_1.prisma.auditLog.create({
            data: {
                actorType,
                actorId,
                action: 'recordResult',
                panelId,
                studentId,
                meta: { result, tags, rating }
            }
        });
        // 4. Broadcast
        (0, exports.broadcastEvent)('panel:state_changed', { panelId, status: 'idle', currentStudentId: null });
        (0, exports.broadcastEvent)('student:status_changed', { studentId, status: newStatus, round: updatePayload.currentRoundId || student.currentRoundId });
        (0, exports.targetedEvent)(studentId, 'student:status_changed', { studentId, status: newStatus, round: updatePayload.currentRoundId || student.currentRoundId });
        if (nextRound) {
            (0, exports.targetedEvent)(studentId, 'student:advanced_round', { studentId, newRound: nextRound.id });
        }
        return true;
    },
    async markAbsent(studentId, actorId, actorType) {
        const student = await prisma_1.prisma.student.findUnique({ where: { id: studentId } });
        if (!student)
            throw new Error('Student not found');
        if (student.status !== 'waiting' && student.status !== 'on_hold') {
            throw new Error('Can only mark waiting or on_hold students as absent');
        }
        // 1. Redis Op
        if (student.status === 'waiting') {
            await redis_1.redis.zrem(`waiting:${student.roleId}:${student.currentRoundId}`, studentId);
        }
        else if (student.status === 'on_hold') {
            await redis_1.redis.srem(`onhold:${student.roleId}:${student.currentRoundId}`, studentId);
        }
        // 2. Postgres Write
        await prisma_1.prisma.student.update({
            where: { id: studentId },
            data: { status: 'absent' }
        });
        // 3. Audit Log
        await prisma_1.prisma.auditLog.create({
            data: {
                actorType,
                actorId,
                action: 'markAbsent',
                studentId
            }
        });
        // 4. Broadcast
        (0, exports.broadcastEvent)('student:status_changed', { studentId, status: 'absent', round: student.currentRoundId });
        (0, exports.targetedEvent)(studentId, 'student:status_changed', { studentId, status: 'absent', round: student.currentRoundId });
        return true;
    },
    async manualOverride(panelId, studentId, actorId, actorType = 'coordinator') {
        // 1. Pre-flight Validation (Postgres)
        const panel = await prisma_1.prisma.panel.findUnique({ where: { id: panelId } });
        if (!panel || !panel.active || panel.status !== 'idle') {
            throw new Error('Panel must be active and idle');
        }
        const student = await prisma_1.prisma.student.findUnique({ where: { id: studentId } });
        if (!student) {
            throw new Error('Student not found');
        }
        if (panel.roleId !== student.roleId || panel.roundId !== student.currentRoundId) {
            throw new Error('Student round/role does not match panel');
        }
        if (student.status !== 'waiting' && student.status !== 'on_hold') {
            throw new Error('Student must be waiting or on_hold');
        }
        const queueType = student.status === 'waiting' ? 'waiting' : 'onhold';
        const queueKey = `${queueType}:${student.roleId}:${student.currentRoundId}`;
        // 2. Redis Op
        const luaResult = await redis_1.queueService.manualOverride(panelId, queueKey, studentId, queueType);
        if (luaResult !== 'OK') {
            throw new Error(`Queue override failed: ${luaResult}`);
        }
        // 3. Postgres Write
        try {
            await prisma_1.prisma.$transaction([
                prisma_1.prisma.panel.update({ where: { id: panelId }, data: { status: 'busy', currentStudentId: studentId } }),
                prisma_1.prisma.student.update({
                    where: { id: studentId },
                    data: { status: 'in_progress', currentPanelId: panelId, panelJoinedAt: new Date() }
                })
            ]);
        }
        catch (error) {
            // Rollback Redis if Postgres fails
            await redis_1.redis.hset(`panel:${panelId}`, 'status', 'idle');
            await redis_1.redis.hdel(`panel:${panelId}`, 'currentStudentId');
            // We must put the student back in the queue they came from
            if (queueType === 'waiting') {
                // Technically unparkToFront drops them at the front of the line
                await redis_1.queueService.unparkToFront(student.roleId, student.currentRoundId, studentId);
            }
            else {
                await redis_1.redis.sadd(queueKey, studentId);
            }
            throw new Error('Database write failed during manualOverride');
        }
        // 4. Audit Log
        await prisma_1.prisma.auditLog.create({
            data: {
                actorType,
                actorId,
                action: 'manualOverride',
                panelId,
                studentId
            }
        });
        // 5. Broadcast
        (0, exports.broadcastEvent)('panel:state_changed', { panelId, status: 'busy', currentStudentId: studentId });
        (0, exports.broadcastEvent)('student:status_changed', { studentId, status: 'in_progress', currentPanelId: panelId, panelJoinedAt: new Date().toISOString() });
        (0, exports.targetedEvent)(studentId, 'student:called', { studentId, panelId, round: student.currentRoundId });
        return studentId;
    }
};
