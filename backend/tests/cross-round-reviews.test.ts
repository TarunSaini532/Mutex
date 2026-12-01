import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app, io, server } from '../src/server';
import { prisma } from '../src/prisma';
import { redis } from '../src/redis';
import { actionService } from '../src/services/action.service';

const JWT_SECRET = process.env.JWT_SECRET || 'supersecret';

describe('Cross-Round Review Visibility & Student Isolation', () => {
  let driveId: string;
  let roleId: string;
  let round1Id: string;
  let round2Id: string;
  let panelAId: string;
  let panelBId: string;
  let intAId: string;
  let intBId: string;
  let studentAliceId: string;
  let studentBobId: string;

  beforeAll(async () => {
    await prisma.auditLog.deleteMany();
    await prisma.review.deleteMany();
    await prisma.studentCredential.deleteMany();
    await prisma.student.deleteMany();
    await prisma.panel.deleteMany();
    await prisma.interviewer.deleteMany();
    await prisma.round.deleteMany();
    await prisma.role.deleteMany();
    await prisma.drive.deleteMany();
    await redis.flushdb();

    const drive = await prisma.drive.create({ data: { date: new Date(), driveStatus: 'live' } });
    driveId = drive.id;

    const role = await prisma.role.create({ data: { driveId, name: 'SWE' } });
    roleId = role.id;

    const r1 = await prisma.round.create({ data: { driveId, roleId, roundNumber: 1, name: 'Round 1', isFinal: false } });
    round1Id = r1.id;
    const r2 = await prisma.round.create({ data: { driveId, roleId, roundNumber: 2, name: 'Round 2', isFinal: true } });
    round2Id = r2.id;

    const intA = await prisma.interviewer.create({ data: { driveId, name: 'Int A', company: 'C', credentialHash: 'hA' } });
    intAId = intA.id;
    const intB = await prisma.interviewer.create({ data: { driveId, name: 'Int B', company: 'C', credentialHash: 'hB' } });
    intBId = intB.id;

    const pA = await prisma.panel.create({ data: { driveId, roleId, roundId: round1Id, label: 'P-A', interviewerId: intAId, status: 'idle', active: true } });
    panelAId = pA.id;
    const pB = await prisma.panel.create({ data: { driveId, roleId, roundId: round2Id, label: 'P-B', interviewerId: intBId, status: 'idle', active: true } });
    panelBId = pB.id;

    const alice = await prisma.student.create({
      data: { rollNo: 'CR_001', name: 'Alice', roleId, currentRoundId: round1Id, status: 'waiting' }
    });
    studentAliceId = alice.id;

    const bob = await prisma.student.create({
      data: { rollNo: 'CR_002', name: 'Bob', roleId, currentRoundId: round1Id, status: 'waiting' }
    });
    studentBobId = bob.id;

    await actionService.rebuildRedisState();
  });

  afterAll(async () => {
    await prisma.auditLog.deleteMany();
    await prisma.review.deleteMany();
    await prisma.studentCredential.deleteMany();
    await prisma.student.deleteMany();
    await prisma.panel.deleteMany();
    await prisma.interviewer.deleteMany();
    await prisma.round.deleteMany();
    await prisma.role.deleteMany();
    await prisma.drive.deleteMany();
    await redis.flushdb();
    await prisma.$disconnect();
    await redis.quit();
    io.close();
    server.close();
  });

  it('exposes Round 1 review to Round 2 interviewer for current student without leaking unrelated reviews', async () => {
    await prisma.review.create({
      data: {
        studentId: studentBobId,
        panelId: panelAId,
        roundId: round1Id,
        driveId,
        interviewerId: intAId,
        notes: 'SECRET BOB REVIEW',
        rating: 5
      }
    });

    const called = await actionService.callNext(panelAId, intAId, 'interviewer');
    expect(called).toBe(studentAliceId);

    const passed = await actionService.recordResult(panelAId, studentAliceId, 'pass', 'Good technical skills', 4, ['TS'], intAId, 'interviewer');
    expect(passed).toBe(true);

    const calledR2 = await actionService.callNext(panelBId, intBId, 'interviewer');
    expect(calledR2).toBe(studentAliceId);

    const tokenB = jwt.sign({ role: 'interviewer', interviewerId: intBId, panelId: panelBId }, JWT_SECRET);
    const res = await request(app)
      .get('/api/interviewer/current-student')
      .set('Authorization', `Bearer ${tokenB}`);

    expect(res.status).toBe(200);
    expect(res.body.data.id).toBe(studentAliceId);
    expect(res.body.data.reviews).toHaveLength(1);
    expect(res.body.data.reviews[0].notes).toBe('Good technical skills');
    expect(JSON.stringify(res.body)).not.toContain('SECRET BOB REVIEW');
  });
});
