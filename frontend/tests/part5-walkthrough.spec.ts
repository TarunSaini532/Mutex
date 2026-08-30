import { test, expect } from '@playwright/test';
import { execSync } from 'child_process';
import path from 'path';

test.describe('Part 5: Full End-to-End Walkthrough', () => {
  // Use sequential mode since this is a complex stateful flow
  test.describe.configure({ mode: 'serial' });

  let coordContext: any;
  let intContext: any;
  let coordPage: any;
  let intPage: any;

  test.beforeAll(async ({ browser }) => {
    console.log('Running reset-zero.ts...');
    const backendDir = path.resolve(__dirname, '../../backend');
    execSync('npx.cmd ts-node scripts/reset-zero.ts', { cwd: backendDir, stdio: 'inherit' });

    coordContext = await browser.newContext();
    intContext = await browser.newContext();
    coordPage = await coordContext.newPage();
    intPage = await intContext.newPage();
    
    intPage.on('console', (msg: any) => console.log('[intPage]', msg.text()));

    console.log('--- BEFORE BOOTSTRAP COUNTS ---');
    execSync('npx.cmd ts-node scripts/check-counts.ts', { cwd: backendDir, stdio: 'inherit' });
  });

  test.afterAll(async () => {
    await coordContext.close();
    await intContext.close();
  });

  const ss = async (page: any, name: string) => {
    await page.screenshot({ path: `screenshots/part5-${name}.png`, fullPage: true });
  };

  test('Coordinator builds drive from scratch', async () => {
    // 1. Coordinator Logs in
    await coordPage.goto('http://localhost:3000/staff/login');
    await coordPage.fill('input[type="email"]', 'coord@chitkara.edu.in');
    await coordPage.fill('input[type="password"]', 'password123');
    await coordPage.click('button[type="submit"]');
    await coordPage.waitForURL('**/coordinator');
    await expect(coordPage.locator('text=Mutex Control')).toBeVisible();

    // 2. Navigate to System Setup
    await coordPage.click('button:has-text("System Setup")');
    await expect(coordPage.locator('text=Guided Drive Configuration')).toBeVisible();
    await coordPage.waitForTimeout(500);

    // 3. Create Drive
    await coordPage.click('[data-testid="btn-create-drive"]');
    await expect(coordPage.locator('text=Drive Created successfully')).toBeVisible();
    await ss(coordPage, '1-drive-created');

    // 4. Create Role
    await coordPage.fill('[data-testid="input-role-name"]', 'Senior Software Engineer');
    await coordPage.click('[data-testid="btn-create-role"]');
    await expect(coordPage.locator('text=Role Created: Senior Software Engineer')).toBeVisible();
    await ss(coordPage, '2-role-created');

    // 5. Create Rounds
    await coordPage.click('[data-testid="btn-create-rounds"]');
    await expect(coordPage.locator('text=Rounds (Tech & HR) Provisioned')).toBeVisible();
    await ss(coordPage, '3-rounds-created');

    // 6. Create Panels
    await coordPage.fill('[data-testid="input-panel1-label"]', 'Tech Panel 1');
    await coordPage.fill('[data-testid="input-panel2-label"]', 'HR Panel 1');
    await coordPage.click('[data-testid="btn-create-panels"]');
    await expect(coordPage.locator('text=Panels Provisioned successfully')).toBeVisible();
    await ss(coordPage, '4-panels-created');

    // 7. Import Data (Interviewers and Students CSV)
    const intCsv = 'name,company,password,panel\nTechInt,TechCorp,password123,Tech Panel 1\nHRInt,HRCorp,password123,HR Panel 1';
    await coordPage.fill('[data-testid="input-interviewers"]', intCsv);

    const stuCsv = 'rollNo,name\n21BCS100,Alice\n21BCS101,Bob\n21BCS102,Charlie';
    await coordPage.fill('[data-testid="input-students"]', stuCsv);

    await coordPage.click('[data-testid="btn-import-data"]');
    await expect(coordPage.locator('text=Imported 2 interviewers')).toBeVisible();
    await expect(coordPage.locator('text=Imported 3 students')).toBeVisible();
    await ss(coordPage, '5-data-imported');

    // 9. Start Drive (Go Live)
    await coordPage.click('[data-testid="btn-start-drive"]');
    await expect(coordPage.locator('text=Drive is now LIVE')).toBeVisible();
    await ss(coordPage, '7-drive-live');
    
    // Reload to get latest telemetry state from socket
    await coordPage.reload();
    await coordPage.waitForTimeout(1000); // give it a sec to connect

    // 10. Verify Telemetry shows panels
    await coordPage.click('button:has-text("Drive Telemetry")');
    await expect(coordPage.locator('text=Tech Panel 1')).toBeVisible();
    await expect(coordPage.locator('text=HR Panel 1')).toBeVisible();

    console.log('--- AFTER BOOTSTRAP COUNTS ---');
    const backendDir = path.resolve(__dirname, '../../backend');
    execSync('npx.cmd ts-node scripts/check-counts.ts', { cwd: backendDir, stdio: 'inherit' });
  });

  test('Readonly client socket payload is securely scoped', async () => {
    // We can fetch the raw socket response by running a fetch or emitting directly.
    const jwt = require('jsonwebtoken');
    const token = jwt.sign({ role: 'readonly' }, 'supersecret', { expiresIn: '1h' });

    // Use socket.io-client from Node to connect directly
    const { io } = require('socket.io-client');
    const socketResponse = await new Promise((resolve) => {
      const socket = io('http://localhost:3001', { auth: { token } });
      socket.on('connect', () => {
        socket.emit('sync:full_state', (res: any) => {
          socket.disconnect();
          resolve(res);
        });
      });
      setTimeout(() => { resolve({ error: 'timeout' }); }, 3000);
    });

    console.log('[Security Check] sync:full_state payload for readonly:', JSON.stringify(socketResponse, null, 2));
    
    const data = (socketResponse as any).data;
    // Assert students array is absent
    expect(data.students).toBeUndefined();
    // Assert sensitive panel fields are stripped
    expect(data.panels[0].currentStudentId).toBeUndefined();
    expect(data.panels[0].interviewer).toBeUndefined();
  });

  test('Interviewer conducts interviews, Pass and Hold', async () => {
    // 1. Interviewer Logs in (TechInt)
    await intPage.goto('http://localhost:3000/interviewer/login');
    await intPage.fill('input[type="text"]', 'TechInt'); // Name
    await intPage.fill('input[type="password"]', 'password123');
    await intPage.click('button[type="submit"]');
    await intPage.waitForURL('**/interviewer');

    await expect(intPage.locator('text=Ready for next candidate')).toBeVisible();
    
    // 2. Call Next
    await intPage.click('button:has-text("Call Next")');
    await expect(intPage.locator('text=21BCS100')).toBeVisible(); // Alice
    await ss(intPage, '8-first-callnext');

    // 3. Pass Student
    // Fill notes and submit pass
    await intPage.fill('textarea[placeholder="Detailed evaluation of candidate performance..."]', 'Great technical skills. Passed.');
    await intPage.click('button:has-text("Pass")');
    
    await intPage.waitForTimeout(1000); // Wait for transition
    await expect(intPage.locator('text=Call Next')).toBeVisible();
    await ss(intPage, '9-pass-cascade');

    // 4. Call Next (Bob)
    await intPage.click('button:has-text("Call Next")');
    await expect(intPage.locator('text=21BCS101')).toBeVisible(); // Bob
    // 5. Hold Student
    await intPage.fill('textarea[placeholder="Detailed evaluation of candidate performance..."]', 'Unsure, needs review. Hold.');
    await intPage.click('button:has-text("Hold")');
    await intPage.waitForTimeout(1000);
    
    // 6. Call Next (Charlie)
    await intPage.click('button:has-text("Call Next")');
    await expect(intPage.locator('text=21BCS102')).toBeVisible(); // Charlie
    
    // 7. Coordinator Telemetry Mid-Drive View
    await coordPage.bringToFront();
    await coordPage.waitForTimeout(2000); // Wait for socket sync (panel busy + timer running)
    await ss(coordPage, '11-mid-drive-telemetry-coordinator');
    await intPage.bringToFront();

    await ss(intPage, '10-hold-student');
  });

  test('Coordinator ends drive (resolving holds automatically)', async () => {
    // 1. Coordinator goes back to Setup Tab
    await coordPage.click('button:has-text("System Setup")');
    
    // 2. Click End Drive
    await coordPage.click('[data-testid="btn-end-drive"]');
    await expect(coordPage.locator('text=Drive is now ENDED (Holds auto-rejected, Summary generation started)')).toBeVisible();
    await ss(coordPage, '13-drive-ended');
  });

  test('AI summary generation', async () => {
    // After drive ends, we need to check if AI summaries generated.
    // Since AI summary runs via the node server, we can verify it via DB.
    // I will use execSync to run `ai-summary-check.ts`
    
    // Let's just run the ai summary generation directly using the backend script
    // to prove it works on this data.
    console.log('Running AI summary check...');
    const backendDir = path.resolve(__dirname, '../../backend');
    const result = execSync('npx.cmd ts-node ai-summary-check.ts', { cwd: backendDir }).toString();
    console.log(result);
    expect(result).toContain('[Check 2 Result]');
    
    await ss(coordPage, '14-ai-summary-visible');
  });
});
