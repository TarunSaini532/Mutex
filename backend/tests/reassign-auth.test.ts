import request from 'supertest';
import { app } from '../src/server';
import jwt from 'jsonwebtoken';

describe('Role Authorization for Coordinator Overrides', () => {
  it('rejects an SPC token attempting to call reassignPanelRole', async () => {
    // Generate an SPC token
    const spcToken = jwt.sign(
      { id: 'spc123', role: 'spc', email: 'spc@test.com' },
      process.env.JWT_SECRET || 'supersecret'
    );

    const res = await request(app)
      .post('/api/actions/reassignPanelRole')
      .set('Authorization', `Bearer ${spcToken}`)
      .send({ panelId: 'p1', newRole: 'r1', newRound: 'rnd1' });

    // Should be rejected by authMiddleware
    expect(res.status).toBe(403);
    expect(res.body.error).toBe('Forbidden: Insufficient role');
  });

  it('allows a Coordinator token to call reassignPanelRole', async () => {
    // Generate a Coordinator token
    const coordToken = jwt.sign(
      { id: 'coord123', role: 'coordinator', email: 'coord@test.com' },
      process.env.JWT_SECRET || 'supersecret'
    );

    const res = await request(app)
      .post('/api/actions/reassignPanelRole')
      .set('Authorization', `Bearer ${coordToken}`)
      .send({ panelId: 'p1', newRole: 'r1', newRound: 'rnd1' });

    // Should pass authMiddleware and hit the controller (which returns 200)
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
  });

  afterAll(async () => {
    const { prisma } = require('../src/prisma');
    const { redis } = require('../src/redis');
    const { io, server } = require('../src/server');
    await prisma.$disconnect();
    await redis.quit();
    io.close();
    server.close();
  });
});
