import { io as Client } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import { server, io } from '../src/server';
import { prisma } from '../src/prisma';
import { redis } from '../src/redis';
import { actionService } from '../src/services/action.service';

const JWT_SECRET = process.env.JWT_SECRET || 'supersecret';

describe('Socket.IO Authorization & Display Wire PII Isolation', () => {
  let driveId: string;
  let roleId: string;
  let r1Id: string;
  let r2Id: string;
  let panelId: string;
  let intId: string;
  let stu1Id: string;
  let stu2Id: string;
  let port: number;

  const SEEDED_NAME = 'Confidential Student Name';
  const SEEDED_EMAIL = 'secret.candidate@example.com';
  const SEEDED_NOTES = 'Secret interviewer notes 123';
  const SEEDED_RATING = 4.75;
  const SEEDED_INT_NAME = 'Private Interviewer Name';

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

    await new Promise<void>((resolve) => {
      server.listen(0, () => {
        const addr = server.address() as any;
        port = addr.port;
        resolve();
      });
    });

    const drive = await prisma.drive.create({ data: { date: new Date(), driveStatus: 'live' } });
    driveId = drive.id;
    const role = await prisma.role.create({ data: { driveId, name: 'SWE' } });
    roleId = role.id;
    const r1 = await prisma.round.create({ data: { driveId, roleId, roundNumber: 1, name: 'R1', isFinal: false } });
    r1Id = r1.id;
    const r2 = await prisma.round.create({ data: { driveId, roleId, roundNumber: 2, name: 'R2', isFinal: true } });
    r2Id = r2.id;

    const interviewer = await prisma.interviewer.create({
      data: { driveId, name: SEEDED_INT_NAME, company: 'Corp', credentialHash: 'h1' }
    });
    intId = interviewer.id;

    const panel = await prisma.panel.create({
      data: { driveId, roleId, roundId: r1Id, label: 'Display Panel 1', interviewerId: intId, status: 'idle', active: true }
    });
    panelId = panel.id;

    const stu1 = await prisma.student.create({
      data: { rollNo: 'SOCK_01', name: SEEDED_NAME, email: SEEDED_EMAIL, roleId, currentRoundId: r1Id, status: 'waiting' }
    });
    stu1Id = stu1.id;

    const stu2 = await prisma.student.create({
      data: { rollNo: 'SOCK_02', name: 'Other Student', email: 'other@example.com', roleId, currentRoundId: r1Id, status: 'waiting' }
    });
    stu2Id = stu2.id;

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

  it('scopes student sync:full_state strictly to their own JWT studentId', async () => {
    const tokenStu1 = jwt.sign({ role: 'student', studentId: stu1Id }, JWT_SECRET);
    const client = Client(`http://localhost:${port}`, { auth: { token: tokenStu1 }, transports: ['websocket'] });

    await new Promise<void>((resolve, reject) => {
      client.on('connect', resolve);
      client.on('connect_error', reject);
    });

    const syncRes: any = await new Promise((resolve) => {
      client.emit('sync:full_state', (res: any) => resolve(res));
    });

    client.disconnect();
    expect(syncRes.success).toBe(true);
    expect(syncRes.data.id).toBe(stu1Id);
    expect(JSON.stringify(syncRes)).not.toContain(stu2Id);
  });

  it('strips student PII, ratings, notes, and interviewer info on readonly display socket across lifecycle events', async () => {
    const displayToken = jwt.sign({ role: 'readonly', id: 'display_board' }, JWT_SECRET);
    const displayClient = Client(`http://localhost:${port}`, { auth: { token: displayToken }, transports: ['websocket'] });
    const capturedEvents: Array<{ event: string; payload: any }> = [];

    await new Promise<void>((resolve, reject) => {
      displayClient.on('connect', resolve);
      displayClient.on('connect_error', reject);
    });

    displayClient.onAny((event, ...args) => {
      capturedEvents.push({ event, payload: args[0] });
    });

    const initialSync: any = await new Promise((resolve) => {
      displayClient.emit('sync:full_state', (res: any) => resolve(res));
    });
    expect(initialSync.success).toBe(true);
    expect(initialSync.data.students).toBeUndefined();
    expect(initialSync.data.panels[0].currentStudentId).toBeUndefined();
    expect(initialSync.data.panels[0].interviewer).toBeUndefined();

    // Execute lifecycle actions
    await actionService.callNext(panelId, intId, 'interviewer');
    await actionService.recordResult(panelId, stu1Id, 'hold', SEEDED_NOTES, SEEDED_RATING, ['secret-tag'], intId, 'interviewer', 'hr_pending');
    await actionService.manualOverride(panelId, stu2Id, 'coord1', 'coordinator');
    await actionService.recordResult(panelId, stu2Id, 'pass', 'Pass note', 5, ['good'], intId, 'interviewer');
    await actionService.markAbsent(stu1Id, 'coord1', 'coordinator');

    await new Promise((r) => setTimeout(r, 200));
    displayClient.disconnect();

    expect(capturedEvents.length).toBeGreaterThan(0);
    const wire = JSON.stringify({ initialSync, capturedEvents });
    expect(wire).not.toContain(SEEDED_NAME);
    expect(wire).not.toContain(SEEDED_EMAIL);
    expect(wire).not.toContain(SEEDED_NOTES);
    expect(wire).not.toContain(String(SEEDED_RATING));
    expect(wire).not.toContain('secret-tag');
    expect(wire).not.toContain(SEEDED_INT_NAME);
    expect(wire).not.toContain('Pass note');
  });

  it('scopes sync:full_state to requested company driveId and lists drives without leaking PII on readonly socket', async () => {
    const secondDrive = await prisma.drive.create({
      data: { name: 'Second Company Drive', date: new Date(Date.now() - 86400000), driveStatus: 'ended' }
    });
    const secondRole = await prisma.role.create({ data: { driveId: secondDrive.id, name: 'PM' } });
    const secondRound = await prisma.round.create({ data: { driveId: secondDrive.id, roleId: secondRole.id, roundNumber: 1, name: 'Product Round', isFinal: true } });
    await prisma.panel.create({
      data: { driveId: secondDrive.id, roleId: secondRole.id, roundId: secondRound.id, label: 'Second Co Panel', status: 'idle', active: false }
    });

    const displayToken = jwt.sign({ role: 'readonly', id: 'display_board' }, JWT_SECRET);
    const displayClient = Client(`http://localhost:${port}`, { auth: { token: displayToken }, transports: ['websocket'] });

    await new Promise<void>((resolve, reject) => {
      displayClient.on('connect', resolve);
      displayClient.on('connect_error', reject);
    });

    const scopedSync: any = await new Promise((resolve) => {
      displayClient.emit('sync:full_state', { driveId: secondDrive.id }, (res: any) => resolve(res));
    });

    displayClient.disconnect();

    expect(scopedSync.success).toBe(true);
    expect(scopedSync.data.drive?.id).toBe(secondDrive.id);
    expect(scopedSync.data.drive?.name).toBe('Second Company Drive');
    expect(Array.isArray(scopedSync.data.drives)).toBe(true);
    expect(scopedSync.data.drives.length).toBeGreaterThanOrEqual(2);
    expect(scopedSync.data.panels).toHaveLength(1);
    expect(scopedSync.data.panels[0].label).toBe('Second Co Panel');
    expect(scopedSync.data.students).toBeUndefined();
    expect(scopedSync.data.panels[0].currentStudentId).toBeUndefined();
    expect(scopedSync.data.panels[0].interviewer).toBeUndefined();
    const wire = JSON.stringify(scopedSync);
    expect(wire).not.toContain(SEEDED_NAME);
    expect(wire).not.toContain(SEEDED_EMAIL);
  });
});
