import request from 'supertest';
import { app } from '../src/server';
import jwt from 'jsonwebtoken';
import { redis } from '../src/redis';
import { prisma } from '../src/prisma';

describe('Role Authorization and Execution for reassignPanelRole', () => {
  const coordToken = jwt.sign(
    { id: 'coord123', role: 'coordinator', email: 'coord@test.com' },
    process.env.JWT_SECRET || 'supersecret'
  );

  const spcToken = jwt.sign(
    { id: 'spc123', role: 'spc', email: 'spc@test.com' },
    process.env.JWT_SECRET || 'supersecret'
  );

  let driveId: string;
  let roleAId: string;
  let roleBId: string;
  let round1Id: string;
  let round2Id: string;
  let panelId: string;

  beforeAll(async () => {
    // Clear and create DB fixtures
    await prisma.studentCredential.deleteMany();
    await prisma.student.deleteMany();
    await prisma.panel.deleteMany();
    await prisma.round.deleteMany();
    await prisma.role.deleteMany();
    await prisma.drive.deleteMany();

    const drive = await prisma.drive.create({
      data: { date: new Date(), driveStatus: 'live' }
    });
    driveId = drive.id;

    const roleA = await prisma.role.create({
      data: { driveId, name: 'Frontend' }
    });
    roleAId = roleA.id;

    const roleB = await prisma.role.create({
      data: { driveId, name: 'Backend' }
    });
    roleBId = roleB.id;

    const round1 = await prisma.round.create({
      data: { driveId, roleId: roleAId, roundNumber: 1, name: 'Frontend Tech' }
    });
    round1Id = round1.id;

    const round2 = await prisma.round.create({
      data: { driveId, roleId: roleBId, roundNumber: 1, name: 'Backend Tech' }
    });
    round2Id = round2.id;

    const panel = await prisma.panel.create({
      data: { driveId, roleId: roleAId, roundId: round1Id, label: 'Panel 1', status: 'idle' }
    });
    panelId = panel.id;
  });

  beforeEach(async () => {
    await redis.flushdb();
    // Reset panel in Redis to idle with Role A / Round 1
    await redis.hmset(`panel:${panelId}`, {
      status: 'idle',
      role: roleAId,
      round: round1Id
    });
    // Reset panel in Postgres
    await prisma.panel.update({
      where: { id: panelId },
      data: { roleId: roleAId, roundId: round1Id, status: 'idle' }
    });
  });

  it('rejects an SPC token attempting to call reassignPanelRole (403)', async () => {
    const res = await request(app)
      .post('/api/actions/reassignPanelRole')
      .set('Authorization', `Bearer ${spcToken}`)
      .send({ panelId, newRole: roleBId, newRound: round2Id });

    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Forbidden: Insufficient role');
  });

  it('returns 400 if required fields are missing', async () => {
    const res = await request(app)
      .post('/api/actions/reassignPanelRole')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ panelId });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('required');
  });

  it('returns 400 if target round does not exist and leaves Redis and DB unchanged', async () => {
    const res = await request(app)
      .post('/api/actions/reassignPanelRole')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ panelId, newRole: roleBId, newRound: 'non-existent-round-id' });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('does not exist');

    // Assert Redis was NOT touched
    const redisPanel = await redis.hgetall(`panel:${panelId}`);
    expect(redisPanel.role).toBe(roleAId);
    expect(redisPanel.round).toBe(round1Id);

    // Assert DB was NOT touched
    const dbPanel = await prisma.panel.findUnique({ where: { id: panelId } });
    expect(dbPanel?.roleId).toBe(roleAId);
    expect(dbPanel?.roundId).toBe(round1Id);
  });

  it('returns 400 if target round does not belong to specified role and leaves stores unchanged', async () => {
    // Attempt to assign round1 (which belongs to roleA) under roleB
    const res = await request(app)
      .post('/api/actions/reassignPanelRole')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ panelId, newRole: roleBId, newRound: round1Id });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('does not belong to the specified role');

    // Assert Redis was NOT touched
    const redisPanel = await redis.hgetall(`panel:${panelId}`);
    expect(redisPanel.role).toBe(roleAId);
    expect(redisPanel.round).toBe(round1Id);

    // Assert DB was NOT touched
    const dbPanel = await prisma.panel.findUnique({ where: { id: panelId } });
    expect(dbPanel?.roleId).toBe(roleAId);
    expect(dbPanel?.roundId).toBe(round1Id);
  });

  it('returns 409 Conflict if panel is currently busy and leaves stores unchanged', async () => {
    // Mark panel as busy in Redis
    await redis.hset(`panel:${panelId}`, 'status', 'busy');

    const res = await request(app)
      .post('/api/actions/reassignPanelRole')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ panelId, newRole: roleBId, newRound: round2Id });

    expect(res.status).toBe(409);
    expect(res.body.success).toBe(false);
    expect(res.body.error).toContain('Conflict');

    // Assert Redis role/round was NOT modified
    const redisPanel = await redis.hgetall(`panel:${panelId}`);
    expect(redisPanel.role).toBe(roleAId);
    expect(redisPanel.round).toBe(round1Id);
    expect(redisPanel.status).toBe('busy');

    // Assert DB was NOT touched
    const dbPanel = await prisma.panel.findUnique({ where: { id: panelId } });
    expect(dbPanel?.roleId).toBe(roleAId);
    expect(dbPanel?.roundId).toBe(round1Id);
  });

  it('returns 400 if assigned interviewer is not eligible for new role/round', async () => {
    const interviewer = await prisma.interviewer.create({
      data: {
        driveId,
        name: 'Frontend Specialist',
        company: 'WebCorp',
        credentialHash: 'hashFE',
        eligibilities: {
          create: [{ roleId: roleAId, roundId: null }]
        }
      }
    });

    await prisma.panel.update({
      where: { id: panelId },
      data: { interviewerId: interviewer.id }
    });

    const res = await request(app)
      .post('/api/actions/reassignPanelRole')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ panelId, newRole: roleBId, newRound: round2Id });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain('not eligible');

    const redisPanel = await redis.hgetall(`panel:${panelId}`);
    expect(redisPanel.role).toBe(roleAId);
    expect(redisPanel.round).toBe(round1Id);

    const dbPanel = await prisma.panel.findUnique({ where: { id: panelId } });
    expect(dbPanel?.roleId).toBe(roleAId);
    expect(dbPanel?.roundId).toBe(round1Id);

    await prisma.panel.update({ where: { id: panelId }, data: { interviewerId: null } });
    await prisma.interviewer.delete({ where: { id: interviewer.id } });
  });

  it('allows a Coordinator to reassign an idle panel with valid role and round (200 OK + both stores updated)', async () => {
    const res = await request(app)
      .post('/api/actions/reassignPanelRole')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ panelId, newRole: roleBId, newRound: round2Id });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    // Verify Redis state changed atomically
    const redisPanel = await redis.hgetall(`panel:${panelId}`);
    expect(redisPanel.role).toBe(roleBId);
    expect(redisPanel.round).toBe(round2Id);
    expect(redisPanel.status).toBe('idle');

    // Verify Postgres state was updated
    const dbPanel = await prisma.panel.findUnique({ where: { id: panelId } });
    expect(dbPanel?.roleId).toBe(roleBId);
    expect(dbPanel?.roundId).toBe(round2Id);
  });

  afterAll(async () => {
    await prisma.studentCredential.deleteMany();
    await prisma.student.deleteMany();
    await prisma.panel.deleteMany();
    await prisma.round.deleteMany();
    await prisma.role.deleteMany();
    await prisma.drive.deleteMany();
    await prisma.$disconnect();
    const { io, server } = require('../src/server');
    await redis.quit();
    io.close();
    server.close();
  });
});
