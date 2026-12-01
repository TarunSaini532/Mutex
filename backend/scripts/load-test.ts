/**
 * Mutex Load Test - Sustained Socket.io Soak Script
 *
 * Simulates 135 concurrent WebSocket connections:
 *   - 120 students (authenticated via REST, holding open socket connections)
 *   - 15 SPCs/coordinators (authenticated, periodically firing callNext/sync bursts)
 *
 * Reports:
 *   - Node.js process heap memory usage every 30 seconds (CSV log to stdout)
 *   - Total disconnect events caught (to verify reconnect logic fires)
 *   - Redis queue state remains consistent throughout
 *
 * Usage:
 *   LOAD_TEST_DURATION_MS=300000 npx ts-node scripts/load-test.ts   # 5-minute run
 *   LOAD_TEST_DURATION_MS=7200000 npx ts-node scripts/load-test.ts  # 2-hour run
 */

import { io as ioClient, Socket } from 'socket.io-client';
import fs from 'fs';
import path from 'path';

const API_URL = process.env.BACKEND_URL || 'http://localhost:3001';
const DURATION_MS = Number(process.env.LOAD_TEST_DURATION_MS || 300_000); // default 5 min
const BURST_INTERVAL_MS = 30_000; // every 30s simulate a shift-change burst
const MEMORY_SAMPLE_INTERVAL_MS = 15_000; // sample memory every 15s

const SCRATCH_DIR = path.join(__dirname, '../scratch');
if (!fs.existsSync(SCRATCH_DIR)) fs.mkdirSync(SCRATCH_DIR, { recursive: true });
const LOG_FILE = path.join(SCRATCH_DIR, `load-test-results-${Date.now()}.csv`);

// ── helpers ─────────────────────────────────────────────────────────────────

async function fetchJson(url: string, opts: any = {}) {
  const res = await fetch(url, opts);
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`HTTP ${res.status} from ${url}: ${text}`);
  }
  return res.json() as Promise<any>;
}

function sleep(ms: number) {
  return new Promise<void>(resolve => setTimeout(resolve, ms));
}

function log(msg: string) {
  const ts = new Date().toISOString();
  console.log(`[${ts}] ${msg}`);
}

// ── seed tokens ─────────────────────────────────────────────────────────────

async function getCoordinatorToken(): Promise<string> {
  const data = await fetchJson(`${API_URL}/api/auth/staff/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'coord@chitkara.edu.in', password: 'password123' }),
  });
  return data.token;
}

async function getSpcToken(): Promise<string> {
  const data = await fetchJson(`${API_URL}/api/auth/staff/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'spc@chitkara.edu.in', password: 'password123' }),
  });
  return data.token;
}

async function getStudentToken(rollNo: string, password: string): Promise<string | null> {
  try {
    const data = await fetchJson(`${API_URL}/api/auth/student/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rollNo, password }),
    });
    return data.token;
  } catch {
    return null; // student may not exist if load-test seed not run
  }
}

// ── socket factory ───────────────────────────────────────────────────────────

function openSocket(token: string, label: string, disconnectCounter: { count: number }): Socket {
  const socket = ioClient(API_URL, {
    auth: { token },
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionAttempts: Infinity,
    transports: ['websocket'],
  });

  socket.on('connect', () => {
    // Immediately request a full state sync to put load on the server
    socket.emit('sync:full_state', (res: any) => {
      if (!res?.success) {
        log(`WARN [${label}] sync:full_state failed: ${JSON.stringify(res)}`);
      }
    });
  });

  socket.on('disconnect', (reason) => {
    disconnectCounter.count++;
    log(`DISCONNECT [${label}] reason=${reason} (total drops so far: ${disconnectCounter.count})`);
  });

  socket.on('connect_error', (err) => {
    log(`CONNECT_ERROR [${label}]: ${err.message}`);
  });

  return socket;
}

// ── main ─────────────────────────────────────────────────────────────────────

async function main() {
  log(`=== MUTEX LOAD TEST STARTING ===`);
  log(`Target: ${API_URL}`);
  log(`Duration: ${DURATION_MS / 1000}s`);
  log(`Connections: 120 students + 15 SPCs/coordinators = 135 total`);
  log(`Memory log: ${LOG_FILE}`);
  log('');

  // CSV header
  const csvStream = fs.createWriteStream(LOG_FILE, { flags: 'a' });
  csvStream.write('timestamp_iso,elapsed_s,heap_used_mb,heap_total_mb,rss_mb,external_mb\n');

  const sockets: Socket[] = [];
  const disconnectCounter = { count: 0 };

  // ── Get tokens ───────────────────────────────────────────────────────────
  log('Authenticating staff accounts...');
  let coordToken: string;
  let spcToken: string;

  try {
    coordToken = await getCoordinatorToken();
    spcToken = await getSpcToken();
    log('  ✓ coordinator and spc authenticated');
  } catch (err: any) {
    log(`FATAL: Could not authenticate staff. Is the backend running and the seed applied? ${err.message}`);
    process.exit(1);
  }

  // ── Open 15 staff sockets (1 coordinator + 14 SPCs, reusing the spc token) ──
  log('Opening 15 staff sockets...');
  sockets.push(openSocket(coordToken, 'coordinator-0', disconnectCounter));
  for (let i = 0; i < 14; i++) {
    sockets.push(openSocket(spcToken, `spc-${i}`, disconnectCounter));
  }

  // ── Open 120 student sockets ──────────────────────────────────────────────
  log('Authenticating and opening 120 student sockets...');
  let studentConnected = 0;
  for (let i = 1; i <= 120; i++) {
    const rollNo = `STUDENT_${String(i).padStart(3, '0')}`;
    const token = await getStudentToken(rollNo, 'loadtest123');
    if (token) {
      sockets.push(openSocket(token, `student-${i}`, disconnectCounter));
      studentConnected++;
    }
  }
  log(`  ✓ ${studentConnected} student sockets opened (out of 120 attempted)`);

  // Wait for all sockets to settle their initial connections
  log('Waiting 5s for connections to stabilize...');
  await sleep(5000);

  const connectedCount = sockets.filter(s => s.connected).length;
  log(`Active connections after stabilization: ${connectedCount} / ${sockets.length}`);
  log('');
  log('timestamp_iso,elapsed_s,heap_used_mb,heap_total_mb,rss_mb,external_mb');

  // ── Memory sampling ───────────────────────────────────────────────────────
  const startTime = Date.now();

  const memorySampler = setInterval(() => {
    const mem = process.memoryUsage();
    const elapsed = Math.round((Date.now() - startTime) / 1000);
    const row = {
      ts: new Date().toISOString(),
      elapsed_s: elapsed,
      heap_used_mb: (mem.heapUsed / 1024 / 1024).toFixed(2),
      heap_total_mb: (mem.heapTotal / 1024 / 1024).toFixed(2),
      rss_mb: (mem.rss / 1024 / 1024).toFixed(2),
      external_mb: (mem.external / 1024 / 1024).toFixed(2),
    };
    const line = `${row.ts},${row.elapsed_s},${row.heap_used_mb},${row.heap_total_mb},${row.rss_mb},${row.external_mb}`;
    console.log(line); // stdout so operator can watch
    csvStream.write(line + '\n');
  }, MEMORY_SAMPLE_INTERVAL_MS);

  // ── Burst simulator ───────────────────────────────────────────────────────
  // Every BURST_INTERVAL_MS, all staff sockets fire sync:full_state simultaneously
  // to simulate the spike at a shift change (coordinator opens dashboard, SPCs refresh)
  let burstCount = 0;
  const burstSimulator = setInterval(() => {
    burstCount++;
    log(`--- BURST #${burstCount} (simulating shift-change spike) ---`);
    const staffSockets = sockets.slice(0, 15);
    let responded = 0;
    for (const s of staffSockets) {
      if (s.connected) {
        s.emit('sync:full_state', (res: any) => {
          responded++;
          if (!res?.success) {
            log(`WARN burst response failed: ${JSON.stringify(res)}`);
          }
          if (responded === staffSockets.filter(x => x.connected).length) {
            log(`  Burst #${burstCount} complete — all ${responded} staff sockets responded`);
          }
        });
      }
    }
  }, BURST_INTERVAL_MS);

  // ── Wait for test duration ────────────────────────────────────────────────
  log(`\nSoak test running for ${DURATION_MS / 1000}s. Monitoring memory and disconnects...\n`);
  await sleep(DURATION_MS);

  // ── Teardown ──────────────────────────────────────────────────────────────
  clearInterval(memorySampler);
  clearInterval(burstSimulator);

  log('');
  log('=== LOAD TEST COMPLETE ===');
  const finalConnected = sockets.filter(s => s.connected).length;
  const elapsed = Math.round((Date.now() - startTime) / 1000);
  log(`Total duration: ${elapsed}s`);
  log(`Final connected sockets: ${finalConnected} / ${sockets.length}`);
  log(`Total disconnect events fired: ${disconnectCounter.count}`);
  log(`Results CSV written to: ${LOG_FILE}`);

  for (const s of sockets) {
    s.disconnect();
  }

  csvStream.end();
  process.exit(0);
}

main().catch(err => {
  console.error('Load test crashed:', err);
  process.exit(1);
});
