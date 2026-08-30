import { prisma } from '../src/prisma';
import { redis } from '../src/redis';
import { actionService } from '../src/services/action.service';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';

describe('Additive Rebuild vs callNext Concurrency', () => {
  let driveId: string;
  let roleId: string;
  let roundId: string;
  let preExistingPanelId: string;
  let preExistingStudentId: string;
  let newPanelId: string;
  let newStudentId: string;

  beforeAll(async () => {
    // 1. Setup Data
    await prisma.student.deleteMany({});
    await prisma.panel.deleteMany({});
    await prisma.round.deleteMany({});
    await prisma.role.deleteMany({});
    await prisma.drive.deleteMany({});
    const drive = await prisma.drive.create({ data: { date: new Date(), driveStatus: 'live' } });
    driveId = drive.id;

    const role = await prisma.role.create({ data: { driveId, name: 'Rebuild Test Role' } });
    roleId = role.id;

    const round = await prisma.round.create({
      data: { driveId, roleId, roundNumber: 1, name: 'Technical', isFinal: false }
    });
    roundId = round.id;

    const panel = await prisma.panel.create({
      data: { driveId, roleId, roundId, label: 'Pre-existing Panel' }
    });
    preExistingPanelId = panel.id;

    const hash = await bcrypt.hash('1234', 10);
    const student1 = await prisma.student.create({
      data: {
        rollNo: `TEST-${crypto.randomBytes(4).toString('hex')}`,
        name: 'Pre-existing Student',
        roleId,
        currentRoundId: roundId,
        status: 'waiting',
        credential: { create: { passwordHash: hash } }
      }
    });
    preExistingStudentId = student1.id;

    // 2. Initialize pre-existing state in Redis
    await redis.flushdb();
    await redis.hmset(`panel:${preExistingPanelId}`, {
      role: roleId,
      round: roundId,
      status: 'idle'
    });
    await redis.zadd(`waiting:${roleId}:${roundId}`, Date.now() - 1000, preExistingStudentId);

    // 3. Add NEW panel and student to Postgres (simulating a live edit)
    const newPanel = await prisma.panel.create({
      data: { driveId, roleId, roundId, label: 'New Panel' }
    });
    newPanelId = newPanel.id;

    const student2 = await prisma.student.create({
      data: {
        rollNo: `TEST-${crypto.randomBytes(4).toString('hex')}`,
        name: 'New Student',
        roleId,
        currentRoundId: roundId,
        status: 'waiting',
        credential: { create: { passwordHash: hash } }
      }
    });
    newStudentId = student2.id;
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany({ where: { studentId: preExistingStudentId } });
    await prisma.student.deleteMany({ where: { roleId } });
    await prisma.panel.deleteMany({ where: { roleId } });
    await prisma.round.deleteMany({ where: { roleId } });
    await prisma.role.deleteMany({ where: { id: roleId } });
    await prisma.drive.deleteMany({ where: { id: driveId } });
    await redis.flushdb();
    await prisma.$disconnect();
    redis.disconnect();
  });

  it('preserves pre-existing panel state when rebuild runs concurrently with callNext', async () => {
    // We fire applyAdditiveStateDiff and callNext exactly simultaneously
    const rebuildPromise = actionService.applyAdditiveStateDiff(driveId);
    const callNextPromise = actionService.callNext(preExistingPanelId, 'test-actor-id', 'system');

    const [rebuildResult, callNextStudentId] = await Promise.all([
      rebuildPromise,
      callNextPromise
    ]);

    // 1. callNext should have grabbed the pre-existing student
    expect(callNextStudentId).toBe(preExistingStudentId);

    // 2. The pre-existing panel in Redis should now correctly show busy with the student
    const panelState = await redis.hgetall(`panel:${preExistingPanelId}`);
    expect(panelState.status).toBe('busy');
    expect(panelState.currentStudentId).toBe(preExistingStudentId);

    // 3. The pre-existing student in Postgres should be updated with in_progress and panelJoinedAt
    const dbStudent = await prisma.student.findUnique({ where: { id: preExistingStudentId } });
    expect(dbStudent?.status).toBe('in_progress');
    expect(dbStudent?.currentPanelId).toBe(preExistingPanelId);
    expect(dbStudent?.panelJoinedAt).not.toBeNull();

    // 4. The newly added panel should exist in Redis and be idle
    const newPanelState = await redis.hgetall(`panel:${newPanelId}`);
    expect(newPanelState.status).toBe('idle');
    expect(newPanelState.role).toBe(roleId);

    // 5. The newly added student should be in the waiting queue (since they weren't popped)
    const queueScore = await redis.zscore(`waiting:${roleId}:${roundId}`, newStudentId);
    expect(queueScore).not.toBeNull();
  });
});
