import request from 'supertest';
import { app } from '../src/server';
import { prisma } from '../src/prisma';
import { redis } from '../src/redis';
import { sign } from 'jsonwebtoken';

const JWT_SECRET = process.env.JWT_SECRET || 'supersecret';

const getInterviewerToken = (id: string, panelId: string) => 
  sign({ id, role: 'interviewer', interviewerId: id, panelId }, JWT_SECRET, { expiresIn: '1h' });

describe('Pending Decisions (Hold for Later)', () => {
  let driveId: string, roleId: string, roundId: string, p1: string, p2: string;
  let s1: string, s2: string;
  let int1Token: string, int2Token: string;

  beforeAll(async () => {
    // Basic setup
    await prisma.student.deleteMany();
    await prisma.panel.deleteMany();
    await prisma.round.deleteMany();
    await prisma.role.deleteMany();
    await prisma.drive.deleteMany();

    const d = await prisma.drive.create({ data: { date: new Date(), driveStatus: 'live' } });
    driveId = d.id;

    const r = await prisma.role.create({ data: { driveId, name: 'SWE' } });
    roleId = r.id;

    const rnd = await prisma.round.create({ data: { driveId, roleId, roundNumber: 1, name: 'Round 1', isFinal: false } });
    roundId = rnd.id;

    const int1 = await prisma.interviewer.create({ data: { id: 'int1', driveId, name: 'I1', company: 'C1', credentialHash: 'hash' } });
    const panel1 = await prisma.panel.create({ data: { driveId, roleId, roundId, label: 'P1', interviewerId: 'int1', status: 'idle' } });
    p1 = panel1.id;
    int1Token = getInterviewerToken('int1', p1);

    const int2 = await prisma.interviewer.create({ data: { id: 'int2', driveId, name: 'I2', company: 'C2', credentialHash: 'hash' } });
    const panel2 = await prisma.panel.create({ data: { driveId, roleId, roundId, label: 'P2', interviewerId: 'int2', status: 'idle' } });
    p2 = panel2.id;
    int2Token = getInterviewerToken('int2', p2);
  });

  beforeEach(async () => {
    await prisma.student.deleteMany();
    const st1 = await prisma.student.create({ data: { rollNo: '101', name: 'S1', roleId, currentRoundId: roundId, status: 'waiting' } });
    s1 = st1.id;
    const st2 = await prisma.student.create({ data: { rollNo: '102', name: 'S2', roleId, currentRoundId: roundId, status: 'waiting' } });
    s2 = st2.id;
  });

  afterAll(async () => {
    await prisma.$disconnect();
    await redis.quit();
    const { io, server } = require('../src/server');
    io.close();
    server.close();
  });

  it('allows interviewer 1 to park S1 with hr_pending (Hold for Later)', async () => {
    // 1. Manually assign S1 to P1 in progress (DB + Redis)
    await prisma.student.update({ where: { id: s1 }, data: { status: 'in_progress', currentPanelId: p1 } });
    await prisma.panel.update({ where: { id: p1 }, data: { status: 'busy', currentStudentId: s1 } });
    await redis.hmset(`panel:${p1}`, { status: 'busy', currentStudentId: s1 });

    const res = await request(app)
      .post('/api/actions/recordResult')
      .set('Authorization', `Bearer ${int1Token}`)
      .send({ panelId: p1, studentId: s1, result: 'hold', notes: 'Needs HR check' });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const student = await prisma.student.findUnique({ where: { id: s1 } });
    expect(student?.status).toBe('on_hold');
    expect(student?.holdReason).toBe('hr_pending');
    expect(student?.pendingDecisionByInterviewerId).toBe('int1');
  });

  it('prevents interviewer 2 from resolving interviewer 1\'s held student', async () => {
    await prisma.student.update({ where: { id: s2 }, data: { status: 'on_hold', holdReason: 'hr_pending', pendingDecisionByInterviewerId: 'int1', currentRoundId: roundId } });

    const res = await request(app)
      .post(`/api/interviewer/resolve-held/${s2}`)
      .set('Authorization', `Bearer ${int2Token}`)
      .send({ result: 'pass', notes: 'Looks good' });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatch(/Forbidden: You do not own this pending decision/);
  });

  it('allows interviewer 1 to resolve S1 to pass and adds them to next round', async () => {
    await prisma.student.update({ where: { id: s1 }, data: { status: 'on_hold', holdReason: 'hr_pending', pendingDecisionByInterviewerId: 'int1', currentRoundId: roundId } });

    // Ensure round 2 exists
    const rnd2 = await prisma.round.create({ data: { driveId, roleId, roundNumber: 2, name: 'Round 2', isFinal: true } });

    const res = await request(app)
      .post(`/api/interviewer/resolve-held/${s1}`)
      .set('Authorization', `Bearer ${int1Token}`)
      .send({ result: 'pass', notes: 'HR Approved' });

    expect(res.status).toBe(200);
    
    const student = await prisma.student.findUnique({ where: { id: s1 } });
    expect(student?.status).toBe('waiting');
    expect(student?.currentRoundId).toBe(rnd2.id);
    expect(student?.pendingDecisionByInterviewerId).toBeNull();
  });
});
