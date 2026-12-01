import dotenv from 'dotenv';
dotenv.config();

process.env.NODE_ENV = 'test';

import { io as Client } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import { server } from '../src/server';
import { prisma } from '../src/prisma';
import { redis } from '../src/redis';
import { actionService } from '../src/services/action.service';

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error('FATAL: JWT_SECRET environment variable is missing.');
}

async function main() {
  await prisma.$connect();
  const testPort = 3998;
  await new Promise<void>((resolve) => server.listen(testPort, resolve));

  const SEEDED_NAME = 'John Sensitive Candidate Doe';
  const SEEDED_EMAIL = 'john.doe.private@example.com';
  const SEEDED_NOTES = 'Outstanding DSA problem solving but weak system design';
  const SEEDED_TAGS = ['strong-coder', 'needs-round-2'];
  const SEEDED_RATING = 4.5;
  const SEEDED_INTERVIEWER_NAME = 'Alice Staff Lead';

  try {
    const displayToken = jwt.sign({ role: 'readonly', id: 'display_term_1' }, JWT_SECRET!, { expiresIn: '1h' });

    const drive = await prisma.drive.upsert({
      where: { id: 'test_drive_lifecycle' },
      update: { driveStatus: 'live' },
      create: { id: 'test_drive_lifecycle', date: new Date(), driveStatus: 'live' }
    });
    const role = await prisma.role.upsert({
      where: { id: 'test_role_lifecycle' },
      update: {},
      create: { id: 'test_role_lifecycle', name: 'Software Engineer', driveId: drive.id }
    });
    const round1 = await prisma.round.upsert({
      where: { id: 'test_round1_lifecycle' },
      update: {},
      create: { id: 'test_round1_lifecycle', name: 'Technical R1', roundNumber: 1, roleId: role.id, driveId: drive.id, isFinal: false }
    });
    await prisma.round.upsert({
      where: { id: 'test_round2_lifecycle' },
      update: {},
      create: { id: 'test_round2_lifecycle', name: 'Technical R2', roundNumber: 2, roleId: role.id, driveId: drive.id, isFinal: true }
    });
    const interviewer = await prisma.interviewer.upsert({
      where: { id: 'test_interviewer_lifecycle' },
      update: {},
      create: { id: 'test_interviewer_lifecycle', name: SEEDED_INTERVIEWER_NAME, company: 'TopCorp', credentialHash: 'hashAlice', driveId: drive.id }
    });
    const panel = await prisma.panel.upsert({
      where: { id: 'test_panel_lifecycle' },
      update: { status: 'idle', currentStudentId: null, roleId: role.id, roundId: round1.id, interviewerId: interviewer.id, active: true },
      create: { id: 'test_panel_lifecycle', label: 'Panel Alpha', driveId: drive.id, roleId: role.id, roundId: round1.id, interviewerId: interviewer.id, status: 'idle', active: true }
    });
    const student1 = await prisma.student.upsert({
      where: { id: 'STU_LIFECYCLE_1' },
      update: { rollNo: 'CS_001', name: SEEDED_NAME, email: SEEDED_EMAIL, roleId: role.id, currentRoundId: round1.id, status: 'waiting', currentPanelId: null },
      create: { id: 'STU_LIFECYCLE_1', rollNo: 'CS_001', name: SEEDED_NAME, email: SEEDED_EMAIL, roleId: role.id, currentRoundId: round1.id, status: 'waiting' }
    });
    const student2 = await prisma.student.upsert({
      where: { id: 'STU_LIFECYCLE_2' },
      update: { rollNo: 'CS_002', name: 'Bob Candidate', email: 'bob@example.com', roleId: role.id, currentRoundId: round1.id, status: 'waiting', currentPanelId: null },
      create: { id: 'STU_LIFECYCLE_2', rollNo: 'CS_002', name: 'Bob Candidate', email: 'bob@example.com', roleId: role.id, currentRoundId: round1.id, status: 'waiting' }
    });

    await redis.flushdb();
    await actionService.rebuildRedisState();
    await redis.hset(`panel:${panel.id}`, 'status', 'idle', 'role', role.id, 'round', round1.id);
    await redis.hdel(`panel:${panel.id}`, 'currentStudentId');
    await redis.zadd(`waiting:${role.id}:${round1.id}`, 1000, student1.id);
    await redis.zadd(`waiting:${role.id}:${round1.id}`, 2000, student2.id);

    const displayClient = Client(`http://localhost:${testPort}`, {
      auth: { token: displayToken },
      transports: ['websocket']
    });
    const wireLog: Array<{ step: string; event: string; payload: any }> = [];

    await new Promise<void>((resolve, reject) => {
      displayClient.on('connect', resolve);
      displayClient.on('connect_error', reject);
    });

    let stepName = 'initial';
    displayClient.onAny((event, ...args) => {
      wireLog.push({ step: stepName, event, payload: args[0] });
    });

    stepName = '1_callNext';
    await actionService.callNext(panel.id, interviewer.id, 'interviewer');
    await new Promise((r) => setTimeout(r, 150));

    stepName = '2_recordResult_hold';
    await actionService.recordResult(panel.id, student1.id, 'hold', SEEDED_NOTES, SEEDED_RATING, SEEDED_TAGS, interviewer.id, 'interviewer', 'hr_pending');
    await new Promise((r) => setTimeout(r, 150));

    stepName = '3_manualOverride';
    await actionService.manualOverride(panel.id, student2.id, 'coord_admin', 'coordinator');
    await new Promise((r) => setTimeout(r, 150));

    stepName = '4_recordResult_pass';
    await actionService.recordResult(panel.id, student2.id, 'pass', 'Passed tech interview cleanly', 5.0, ['pass'], interviewer.id, 'interviewer');
    await new Promise((r) => setTimeout(r, 150));

    stepName = '5_markAbsent';
    await actionService.markAbsent(student1.id, 'coord_admin', 'coordinator');
    await new Promise((r) => setTimeout(r, 150));

    console.log(JSON.stringify(wireLog, null, 2));

    const serialized = JSON.stringify(wireLog);
    const probes = [SEEDED_NAME, SEEDED_EMAIL, SEEDED_NOTES, String(SEEDED_RATING), SEEDED_TAGS[0], SEEDED_TAGS[1], SEEDED_INTERVIEWER_NAME, 'Passed tech interview cleanly'];
    for (const p of probes) {
      if (serialized.includes(p)) {
        throw new Error(`SENSITIVE DATA LEAKED to display wire: ${p}`);
      }
    }
    console.log('VERIFIED: Zero PII/ratings/notes leaked across lifecycle events.');
    displayClient.disconnect();
  } finally {
    await prisma.drive.deleteMany({ where: { id: 'test_drive_lifecycle' } }).catch(() => {});
    server.close();
    await prisma.$disconnect();
    await redis.quit();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
