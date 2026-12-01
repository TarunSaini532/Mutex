import dotenv from 'dotenv';
dotenv.config();

process.env.NODE_ENV = 'test'; // prevent server.listen auto-starting

import http from 'http';
import { io as Client } from 'socket.io-client';
import jwt from 'jsonwebtoken';
import { app, server, io } from '../src/server';
import { prisma } from '../src/prisma';
import { redis } from '../src/redis';
import { actionService } from '../src/services/action.service';

const JWT_SECRET = process.env.JWT_SECRET!;

async function main() {
  await prisma.$connect();
  const testPort = 3999;
  await new Promise<void>((resolve) => server.listen(testPort, resolve));
  console.log(`Test Socket.IO Server listening on ${testPort}`);

  try {
    // 1. Create tokens
    const displayToken = jwt.sign({ role: 'readonly', id: 'display_terminal_1' }, JWT_SECRET, { expiresIn: '1h' });

    // 2. Setup DB fixtures
    const drive = await prisma.drive.upsert({
      where: { id: 'test_drive_display' },
      update: { driveStatus: 'live' },
      create: {
        id: 'test_drive_display',
        driveStatus: 'live',
        date: new Date()
      }
    });

    const role = await prisma.role.upsert({
      where: { id: 'test_role_display' },
      update: {},
      create: {
        id: 'test_role_display',
        name: 'Software Engineer',
        driveId: drive.id
      }
    });

    const round = await prisma.round.upsert({
      where: { id: 'test_round_display' },
      update: {},
      create: {
        id: 'test_round_display',
        name: 'Technical Round 1',
        roundNumber: 1,
        roleId: role.id,
        driveId: drive.id
      }
    });

    const panel = await prisma.panel.upsert({
      where: { id: 'test_panel_display' },
      update: { status: 'idle', currentStudentId: null, roleId: role.id, roundId: round.id, active: true },
      create: {
        id: 'test_panel_display',
        label: 'Panel A1',
        driveId: drive.id,
        roleId: role.id,
        roundId: round.id,
        status: 'idle',
        active: true
      }
    });

    const student = await prisma.student.upsert({
      where: { id: 'STU_SECRET_42' },
      update: {
        rollNo: 'CS2026_042',
        status: 'waiting',
        roleId: role.id,
        currentRoundId: round.id,
        name: 'John Sensitive Candidate Doe',
        email: 'john.doe.private@example.com',
        supersetId: 'SUPERSET_SECRET_99'
      },
      create: {
        id: 'STU_SECRET_42',
        rollNo: 'CS2026_042',
        name: 'John Sensitive Candidate Doe',
        email: 'john.doe.private@example.com',
        supersetId: 'SUPERSET_SECRET_99',
        roleId: role.id,
        currentRoundId: round.id,
        status: 'waiting'
      }
    });

    // Populate Redis
    await redis.flushdb();
    await actionService.rebuildRedisState();
    await redis.hset(`panel:${panel.id}`, 'status', 'idle');
    await redis.hdel(`panel:${panel.id}`, 'currentStudentId');
    await redis.zadd(`waiting:${role.id}:${round.id}`, Date.now(), student.id);

    // 3. Connect Display Client (Role: readonly)
    const displayClient = Client(`http://localhost:${testPort}`, {
      auth: { token: displayToken },
      transports: ['websocket']
    });

    const receivedEvents: Array<{ event: string; payload: any }> = [];

    await new Promise<void>((resolve, reject) => {
      displayClient.on('connect', () => {
        console.log('[Display Client] Connected successfully');
        resolve();
      });
      displayClient.on('connect_error', reject);
    });

    // Capture every socket event delivered to display client
    displayClient.onAny((event, ...args) => {
      console.log(`[Display Wire Captured Event]: ${event}`);
      receivedEvents.push({ event, payload: args[0] });
    });

    // Also get sync:full_state
    const initialSyncState: any = await new Promise((resolve) => {
      displayClient.emit('sync:full_state', (res: any) => resolve(res));
    });

    console.log('\n--- 1. INITIAL SYNC:FULL_STATE (Display Client) ---');
    console.log(JSON.stringify(initialSyncState, null, 2));

    // 4. Trigger LIVE callNext
    console.log('\n--- 2. TRIGGERING LIVE callNext (Coordinator / Interviewer) ---');
    const calledStudentId = await actionService.callNext(panel.id, 'coord_1', 'coordinator');
    console.log(`callNext completed. Assigned student: ${calledStudentId}`);

    // Wait 600ms for all socket packets to be processed on wire
    await new Promise((r) => setTimeout(r, 600));

    console.log('\n--- 3. ALL SOCKET EVENTS CAPTURED BY DISPLAY CLIENT DURING LIVE callNext ---');
    console.log(JSON.stringify(receivedEvents, null, 2));

    // 5. PII Assertion Audit
    console.log('\n--- 4. PII AUDIT OF ALL DISPLAY WIRE MESSAGES ---');
    const fullWirePayload = JSON.stringify({ initialSyncState, receivedEvents });
    
    const piiChecklist = [
      { field: 'Candidate Full Name', probe: 'John Sensitive Candidate Doe' },
      { field: 'Candidate Email', probe: 'john.doe.private@example.com' },
      { field: 'Superset Secret ID', probe: 'SUPERSET_SECRET_99' },
      { field: 'Interviewer Identity / Hash', probe: 'credentialHash' }
    ];

    let leakDetected = false;
    for (const check of piiChecklist) {
      const leaked = fullWirePayload.includes(check.probe);
      if (leaked) {
        console.error(`❌ LEAK DETECTED: ${check.field} ("${check.probe}") was found in display wire data!`);
        leakDetected = true;
      } else {
        console.log(`✔ SECURE: ${check.field} is NOT present in any event sent to display.`);
      }
    }

    if (!leakDetected) {
      console.log('\n✅ VERIFIED: Zero PII leaked across initial state and live callNext socket events.');
    }

    displayClient.disconnect();
  } finally {
    server.close();
    await prisma.$disconnect();
    await redis.quit();
  }
}

main().catch((err) => {
  console.error('Fatal in test:', err);
  process.exit(1);
});
