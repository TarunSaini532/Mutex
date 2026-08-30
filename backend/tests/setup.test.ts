import request from 'supertest';
import { app } from '../src/server';
import { prisma } from '../src/prisma';
import jwt from 'jsonwebtoken';

const secret = process.env.JWT_SECRET || 'supersecret';
const coordinatorToken = jwt.sign({ role: 'coordinator' }, secret);
const spcToken = jwt.sign({ role: 'spc' }, secret);

describe('Setup API (Phase 4)', () => {
  let driveId: string;
  let roleId: string;
  let roundId: string;

  beforeAll(async () => {
    // Clear DB for a clean slate
    await prisma.studentCredential.deleteMany();
    await prisma.student.deleteMany();
    await prisma.panel.deleteMany();
    await prisma.round.deleteMany();
    await prisma.role.deleteMany();
    await prisma.drive.deleteMany();
  });

  afterAll(async () => {
    await prisma.$disconnect();
    const { io, server } = require('../src/server');
    const { redis } = require('../src/redis');
    await redis.quit();
    io.close();
    server.close();
  });

  it('should reject unauthorized access (no token)', async () => {
    const res = await request(app).post('/api/setup/drives').send({ date: new Date() });
    expect(res.status).toBe(401);
  });

  it('should reject SPC access', async () => {
    const res = await request(app)
      .post('/api/setup/drives')
      .set('Authorization', `Bearer ${spcToken}`)
      .send({ date: new Date() });
    expect(res.status).toBe(403);
  });

  it('should create a drive as coordinator', async () => {
    const res = await request(app)
      .post('/api/setup/drives')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ date: new Date() });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data.id).toBeDefined();
    driveId = res.body.data.id;
  });

  it('should create a role', async () => {
    const res = await request(app)
      .post('/api/setup/roles')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId, name: 'SDE 1' });
    expect(res.status).toBe(201);
    expect(res.body.data.id).toBeDefined();
    roleId = res.body.data.id;
  });

  it('should reject role creation with invalid driveId (P2003)', async () => {
    const res = await request(app)
      .post('/api/setup/roles')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId: 'invalid-id', name: 'SDE 2' });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Drive is no longer in setup phase. Operation forbidden.');
  });

  it('should create a round', async () => {
    const res = await request(app)
      .post('/api/setup/rounds')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId, roleId, roundNumber: 1, name: 'Technical', isFinal: false });
    expect(res.status).toBe(201);
    expect(res.body.data.id).toBeDefined();
    roundId = res.body.data.id;
  });

  it('should create a panel', async () => {
    const res = await request(app)
      .post('/api/setup/panels')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId, roleId, roundId, label: 'Panel A' });
    expect(res.status).toBe(201);
    expect(res.body.data.id).toBeDefined();
  });

  it('should bulk import students with 6-digit PINs', async () => {
    const students = [
      { rollNo: '101', name: 'Alice', roleId, currentRoundId: roundId },
      { rollNo: '102', name: 'Bob', roleId, currentRoundId: roundId }
    ];
    const res = await request(app)
      .post('/api/setup/students/bulk')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId, students });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].pin).toBeDefined();
    expect(res.body.data[0].pin).toMatch(/^\d{6}$/); // ensure 6 digit PIN
  });

  it('should block structural changes when drive is live', async () => {
    await prisma.drive.update({ where: { id: driveId }, data: { driveStatus: 'live' } });
    const res = await request(app)
      .post('/api/setup/roles')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId, name: 'SDE 2' });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Drive is no longer in setup phase. Operation forbidden.');
  });

  it('should allow student import even when drive is live', async () => {
    const students = [
      { rollNo: '103', name: 'Charlie', roleId, currentRoundId: roundId }
    ];
    const res = await request(app)
      .post('/api/setup/students/bulk')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId, students });
    expect(res.status).toBe(201);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toHaveLength(1);
  });

  it('should reject student import with invalid roleId (P2003)', async () => {
    const students = [
      { rollNo: '104', name: 'Dave', roleId: 'invalid-role', currentRoundId: roundId }
    ];
    const res = await request(app)
      .post('/api/setup/students/bulk')
      .set('Authorization', `Bearer ${coordinatorToken}`)
      .send({ driveId, students });
    expect(res.status).toBe(400);
    expect(res.body.error).toContain('Foreign key constraint failed');
  });
});
