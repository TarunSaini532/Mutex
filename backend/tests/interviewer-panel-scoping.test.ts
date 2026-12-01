import request from 'supertest';
import jwt from 'jsonwebtoken';
import { app, io, server } from '../src/server';
import { prisma } from '../src/prisma';
import { redis } from '../src/redis';

const JWT_SECRET = process.env.JWT_SECRET || 'supersecret';

describe('Interviewer Panel Isolation & Route Scoping', () => {
  let tokenBWithPanel: string;
  let tokenBWithoutPanelInJwt: string;
  let panelAId: string;
  let interviewerAId: string;
  let driveId: string;
  let roleId: string;
  let roundId: string;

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

    const drive = await prisma.drive.create({
      data: { date: new Date(), driveStatus: 'live' }
    });
    driveId = drive.id;

    const role = await prisma.role.create({
      data: { driveId, name: 'Scoping Engineer' }
    });
    roleId = role.id;

    const round = await prisma.round.create({
      data: { driveId, roleId: role.id, name: 'Round 1', roundNumber: 1, isFinal: true }
    });
    roundId = round.id;

    const intA = await prisma.interviewer.create({
      data: { driveId, name: 'Interviewer A', company: 'Acme', credentialHash: 'hA' }
    });
    interviewerAId = intA.id;

    const intB = await prisma.interviewer.create({
      data: { driveId, name: 'Interviewer B', company: 'Acme', credentialHash: 'hB' }
    });

    const panelA = await prisma.panel.create({
      data: { driveId, roleId: role.id, roundId: round.id, label: 'Panel A', interviewerId: intA.id, status: 'idle', active: true }
    });
    panelAId = panelA.id;

    const panelB = await prisma.panel.create({
      data: { driveId, roleId: role.id, roundId: round.id, label: 'Panel B', interviewerId: intB.id, status: 'idle', active: true }
    });

    tokenBWithPanel = jwt.sign({ role: 'interviewer', interviewerId: intB.id, panelId: panelB.id }, JWT_SECRET);
    tokenBWithoutPanelInJwt = jwt.sign({ role: 'interviewer', id: intB.id }, JWT_SECRET);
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
    await prisma.$disconnect();
    await redis.quit();
    io.close();
    server.close();
  });

  it('rejects Interviewer B calling callNext on Panel A at middleware layer (403)', async () => {
    const res = await request(app)
      .post('/api/actions/callNext')
      .set('Authorization', `Bearer ${tokenBWithPanel}`)
      .send({ panelId: panelAId });

    expect(res.status).toBe(403);
  });

  it('rejects Interviewer B calling callNext on Panel A at service layer even if JWT omits panelId (403)', async () => {
    const res = await request(app)
      .post('/api/actions/callNext')
      .set('Authorization', `Bearer ${tokenBWithoutPanelInJwt}`)
      .send({ panelId: panelAId });

    expect(res.status).toBe(403);
    expect(res.body.error).toContain('Forbidden');
  });

  it('rejects Interviewer B recording result on Panel A at middleware layer (403)', async () => {
    const res = await request(app)
      .post('/api/actions/recordResult')
      .set('Authorization', `Bearer ${tokenBWithPanel}`)
      .send({ panelId: panelAId, studentId: 'stu1', result: 'pass' });

    expect(res.status).toBe(403);
  });

  it('rejects Interviewer B recording result on Panel A at service layer even if JWT omits panelId (403)', async () => {
    const student = await prisma.student.create({
      data: {
        rollNo: 'SCOPE_STU_1',
        name: 'Scoped Student',
        roleId,
        currentRoundId: roundId,
        status: 'in_progress',
        currentPanelId: panelAId
      }
    });

    const res = await request(app)
      .post('/api/actions/recordResult')
      .set('Authorization', `Bearer ${tokenBWithoutPanelInJwt}`)
      .send({ panelId: panelAId, studentId: student.id, result: 'pass' });

    expect(res.status).toBe(403);
    expect(res.body.error).toContain('Forbidden');

    await prisma.student.delete({ where: { id: student.id } });
  });

  it('rejects Interviewer B calling coordinator endpoint /api/actions/reassignPanelRole (403)', async () => {
    const res = await request(app)
      .post('/api/actions/reassignPanelRole')
      .set('Authorization', `Bearer ${tokenBWithPanel}`)
      .send({ panelId: panelAId, newRole: roleId, newRound: roundId });

    expect(res.status).toBe(403);
  });

  it('rejects Interviewer B calling coordinator endpoint /api/actions/override (403)', async () => {
    const res = await request(app)
      .post('/api/actions/override')
      .set('Authorization', `Bearer ${tokenBWithPanel}`)
      .send({ panelId: panelAId, studentId: 'stu1' });

    expect(res.status).toBe(403);
  });

  it('rejects Interviewer B calling SPC endpoint /api/actions/mark-absent (403)', async () => {
    const res = await request(app)
      .post('/api/actions/mark-absent')
      .set('Authorization', `Bearer ${tokenBWithPanel}`)
      .send({ studentId: 'stu1' });

    expect(res.status).toBe(403);
  });

  it('rejects Interviewer B resolving pending decision owned by Interviewer A (403)', async () => {
    const student = await prisma.student.create({
      data: {
        rollNo: 'TEST_HELD_1',
        name: 'Held Student',
        status: 'on_hold',
        pendingDecisionByInterviewerId: interviewerAId,
        roleId,
        currentRoundId: roundId
      }
    });

    const res = await request(app)
      .post(`/api/interviewer/resolve-held/${student.id}`)
      .set('Authorization', `Bearer ${tokenBWithPanel}`)
      .send({ result: 'pass' });

    expect(res.status).toBe(403);

    await prisma.student.delete({ where: { id: student.id } });
  });

  it('rejects SPC role calling /api/actions/callNext (403)', async () => {
    const spcToken = jwt.sign({ role: 'spc', panelId: panelAId }, JWT_SECRET);
    const res = await request(app)
      .post('/api/actions/callNext')
      .set('Authorization', `Bearer ${spcToken}`)
      .send({ panelId: panelAId });

    expect(res.status).toBe(403);
  });
});
