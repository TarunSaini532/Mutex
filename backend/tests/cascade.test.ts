import request from 'supertest';
import { app } from '../src/server';
import { prisma } from '../src/prisma';
import jwt from 'jsonwebtoken';
import { redis } from '../src/redis';

const secret = process.env.JWT_SECRET || 'supersecret';
const coordinatorToken = jwt.sign({ role: 'coordinator' }, secret);
const spcToken = jwt.sign({ role: 'spc' }, secret);

describe('Cascade Bug Investigation', () => {
  let driveId: string;
  let roleId: string;
  let r1Id: string;
  let r2Id: string;
  let p1Id: string;
  let p2Id: string;
  let studentId: string;
  let int1Id: string;
  let int2Id: string;

  beforeAll(async () => {
    // Clear DB
    await prisma.studentCredential.deleteMany();
    await prisma.student.deleteMany();
    await prisma.panel.deleteMany();
    await prisma.round.deleteMany();
    await prisma.role.deleteMany();
    await prisma.drive.deleteMany();
    await redis.flushall();

    // Setup 2-round drive
    const driveRes = await request(app).post('/api/setup/drives').set('Authorization', `Bearer ${coordinatorToken}`).send({ date: new Date() });
    driveId = driveRes.body.data.id;

    const roleRes = await request(app).post('/api/setup/roles').set('Authorization', `Bearer ${coordinatorToken}`).send({ driveId, name: 'Cascade Role' });
    roleId = roleRes.body.data.id;

    const roundsRes = await request(app).put(`/api/setup/drives/${driveId}/rounds`).set('Authorization', `Bearer ${coordinatorToken}`).send({
      roleId,
      rounds: [
        { name: 'R1', isFinal: false, panelCount: 1 },
        { name: 'R2', isFinal: true, panelCount: 1 }
      ]
    });
    r1Id = roundsRes.body.data[0].id;
    r2Id = roundsRes.body.data[1].id;

    const panelsRes1 = await request(app).post(`/api/setup/panels`).set('Authorization', `Bearer ${coordinatorToken}`).send({
      driveId, roleId, roundId: r1Id, label: 'Panel A'
    });
    p1Id = panelsRes1.body.data.id;

    const panelsRes2 = await request(app).post(`/api/setup/panels`).set('Authorization', `Bearer ${coordinatorToken}`).send({
      driveId, roleId, roundId: r2Id, label: 'Panel B'
    });
    p2Id = panelsRes2.body.data.id;

    const intRes = await request(app).post('/api/setup/interviewers/bulk').set('Authorization', `Bearer ${coordinatorToken}`).send({
      driveId, interviewers: [
        { driveId, name: 'I1', company: 'C1', password: 'p1', eligibleRoles: 'Cascade Role' },
        { driveId, name: 'I2', company: 'C2', password: 'p2', eligibleRoles: 'Cascade Role' }
      ]
    });
    int1Id = intRes.body.data[0].id;
    int2Id = intRes.body.data[1].id;

    const assignRes = await request(app).put(`/api/setup/drives/${driveId}/panels/assignments`).set('Authorization', `Bearer ${coordinatorToken}`).send({
      assignments: [
        { panelId: p1Id, interviewerId: int1Id },
        { panelId: p2Id, interviewerId: int2Id }
      ]
    });
    expect(assignRes.status).toBe(200);

    const stuRes = await request(app).post('/api/setup/students/bulk').set('Authorization', `Bearer ${coordinatorToken}`).send({
      driveId, students: [
        { rollNo: 'CASCADE1', name: 'Student 1', roleId, currentRoundId: r1Id }
      ]
    });
    studentId = stuRes.body.data[0].id;
    
    // Push student to redis queue (No, wait! rebuildRedisState will clear the queue and rebuild it from students in the database!)
    // So we don't need to manually rpush!

    // Make live
    await request(app).put(`/api/setup/drives/${driveId}/status`).set('Authorization', `Bearer ${coordinatorToken}`).send({ driveStatus: 'live' });
  });

  afterAll(async () => {
    await prisma.$disconnect();
    const { io, server } = require('../src/server');
    await redis.quit();
    io.close();
    server.close();
  });

  it('should successfully pass a student and they should appear in the next round', async () => {
    const int1Token = jwt.sign({ id: int1Id, role: 'interviewer' }, secret);
    const int2Token = jwt.sign({ id: int2Id, role: 'interviewer' }, secret);

    // Call student in R1
    let callRes = await request(app).post(`/api/actions/callNext`).set('Authorization', `Bearer ${int1Token}`).send({ panelId: p1Id });
    if (callRes.status !== 200) {
      console.error('callNext Error:', callRes.body);
    }
    expect(callRes.status).toBe(200);
    expect(callRes.body.studentId).toBe(studentId);

    // Pass student in R1
    let passRes = await request(app).post(`/api/actions/recordResult`).set('Authorization', `Bearer ${int1Token}`).send({
      panelId: p1Id, studentId, result: 'pass', notes: 'good'
    });
    expect(passRes.status).toBe(200);

    // Assert student is in next round in Postgres
    const stu = await prisma.student.findUnique({ where: { id: studentId } });
    console.log(`Student postgres currentRoundId: ${stu?.currentRoundId} (Expected: ${r2Id})`);
    expect(stu?.currentRoundId).toBe(r2Id);

    // Assert student is in next round in Redis
    const queue = await redis.zrange(`waiting:${roleId}:${r2Id}`, 0, -1);
    console.log(`Redis queue for next round:`, queue);
    expect(queue).toContain(studentId);

    // Call student in R2
    let callRes2 = await request(app).post(`/api/actions/callNext`).set('Authorization', `Bearer ${int2Token}`).send({ panelId: p2Id });
    expect(callRes2.status).toBe(200);
    expect(callRes2.body?.studentId).toBe(studentId);
  });
});
