import { test, expect, BrowserContext, Page, ConsoleMessage } from '@playwright/test';
import { execSync } from 'child_process';
import crypto from 'crypto';
import path from 'path';
import { io } from 'socket.io-client';

interface SyncSocketPayload {
  students?: unknown;
  panels?: { currentStudentId?: string | null; interviewer?: unknown }[];
}

interface SyncSocketResponse {
  data?: SyncSocketPayload;
  error?: string;
}

function signHs256Jwt(payload: Record<string, unknown>, secret: string): string {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + 3600 })).toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(`${header}.${body}`).digest('base64url');
  return `${header}.${body}.${signature}`;
}

test.describe('Part 5: Full End-to-End Walkthrough', () => {
  // Use sequential mode since this is a complex stateful flow
  test.describe.configure({ mode: 'serial' });

  let coordContext: BrowserContext;
  let intContext: BrowserContext;
  let coordPage: Page;
  let intPage: Page;

  test.beforeAll(async ({ browser }) => {
    console.log('Running reset-zero.ts...');
    const backendDir = path.resolve(__dirname, '../../backend');
    execSync('npx.cmd ts-node scripts/reset-zero.ts', { cwd: backendDir, stdio: 'inherit' });

    coordContext = await browser.newContext();
    intContext = await browser.newContext();
    coordPage = await coordContext.newPage();
    intPage = await intContext.newPage();
    
    intPage.on('console', (msg: ConsoleMessage) => console.log('[intPage]', msg.text()));

    console.log('--- BEFORE BOOTSTRAP COUNTS ---');
    execSync('npx.cmd ts-node scripts/check-counts.ts', { cwd: backendDir, stdio: 'inherit' });
  });

  test.afterAll(async () => {
    await coordContext.close();
    await intContext.close();
  });

  const ss = async (page: Page, name: string) => {
    await page.screenshot({ path: `screenshots/part5-${name}.png`, fullPage: true });
  };

  test('Coordinator builds drive from scratch', async () => {
    // 1. Coordinator Logs in
    await coordPage.goto('http://localhost:3000/staff/login');
    await coordPage.fill('input[type="email"]', 'coord@chitkara.edu.in');
    await coordPage.fill('input[type="password"]', 'password123');
    await coordPage.click('button[type="submit"]');
    await coordPage.waitForURL('**/coordinator');
    await expect(coordPage.locator('text=Drive Management')).toBeVisible();

    // 2. Create Drive from hub
    await coordPage.click('button:has-text("New Drive")');
    await coordPage.waitForURL('**/coordinator/drive/**');
    await expect(coordPage.locator('text=Guided Drive Configuration')).toBeVisible();
    await ss(coordPage, '1-drive-created');

    // 3. Create Role
    await coordPage.fill('[data-testid="input-role-name"]', 'Senior Software Engineer');
    await coordPage.click('[data-testid="btn-create-role"]');
    await expect(coordPage.locator('text=Role Created: Senior Software Engineer')).toBeVisible();
    await ss(coordPage, '2-role-created');

    // 4. Create Rounds (Technical + HR)
    await coordPage.click('button:has-text("+ Technical")');
    await coordPage.click('button:has-text("+ HR")');
    await coordPage.click('[data-testid="btn-create-rounds"]');
    await expect(coordPage.locator('text=Provisioned 2 Rounds')).toBeVisible();
    await ss(coordPage, '3-rounds-created');

    // 5. Create Panels
    await coordPage.click('[data-testid="btn-create-panels"]');
    await expect(coordPage.locator('text=Provisioned Panels successfully')).toBeVisible();
    await ss(coordPage, '4-panels-created');

    // 6. Import Data (Interviewers and Students CSV)
    const intCsv = 'name,company,password,eligibleRoles\nTechInt,TechCorp,password123,Senior Software Engineer\nHRInt,HRCorp,password123,Senior Software Engineer';
    await coordPage.fill('[data-testid="input-interviewers"]', intCsv);

    const stuCsv = 'rollNo,name\n21BCS100,Alice\n21BCS101,Bob\n21BCS102,Charlie';
    await coordPage.fill('[data-testid="input-students"]', stuCsv);

    await coordPage.click('[data-testid="btn-import-data"]');
    await expect(coordPage.locator('text=Imported 2 interviewers')).toBeVisible();
    await expect(coordPage.locator('text=Imported 3 students')).toBeVisible();
    await ss(coordPage, '5-data-imported');

    // 7. Visual Assignment
    const selects = coordPage.locator('select');
    await selects.nth(0).selectOption({ index: 1 });
    await selects.nth(1).selectOption({ index: 2 });
    await coordPage.click('[data-testid="btn-save-assignments"]');
    await expect(coordPage.locator('text=Saved interviewer assignments')).toBeVisible();

    // 8. Start Drive (Go Live)
    await coordPage.click('[data-testid="btn-start-drive"]');
    await expect(coordPage.locator('text=Live Additions')).toBeVisible();
    await ss(coordPage, '7-drive-live');

    console.log('--- AFTER BOOTSTRAP COUNTS ---');
    const backendDir = path.resolve(__dirname, '../../backend');
    execSync('npx.cmd ts-node scripts/check-counts.ts', { cwd: backendDir, stdio: 'inherit' });
  });

  test('Readonly client socket payload is securely scoped', async () => {
    const token = signHs256Jwt({ role: 'readonly' }, process.env.JWT_SECRET || 'supersecret');

    const socketResponse = await new Promise<SyncSocketResponse>((resolve) => {
      const socket = io('http://localhost:3001', { auth: { token } });
      socket.on('connect', () => {
        socket.emit('sync:full_state', (res: SyncSocketResponse) => {
          socket.disconnect();
          resolve(res);
        });
      });
      setTimeout(() => { resolve({ error: 'timeout' }); }, 3000);
    });

    console.log('[Security Check] sync:full_state payload for readonly:', JSON.stringify(socketResponse, null, 2));
    
    const data = socketResponse.data;
    expect(data).toBeDefined();
    // Assert students array is absent
    expect(data?.students).toBeUndefined();
    // Assert sensitive panel fields are stripped
    expect(data?.panels?.[0]?.currentStudentId).toBeUndefined();
    expect(data?.panels?.[0]?.interviewer).toBeUndefined();
  });

  test('Interviewer conducts interviews, Pass and Hold', async () => {
    // 1. Interviewer Logs in (TechInt)
    await intPage.goto('http://localhost:3000/interviewer/login');
    await intPage.fill('input[type="text"]', 'TechInt');
    await intPage.fill('input[type="password"]', 'password123');
    await intPage.click('button[type="submit"]');
    await intPage.waitForURL('**/interviewer');

    await expect(intPage.locator('text=Ready for next candidate')).toBeVisible();
    
    // 2. Call Next
    await intPage.click('button:has-text("Call Next")');
    await expect(intPage.locator('text=21BCS100')).toBeVisible(); // Alice
    await ss(intPage, '8-first-callnext');

    // 3. Pass Student (two-step confirmation)
    await intPage.fill('textarea', 'Great technical skills. Passed.');
    await intPage.click('button:has-text("Pass")');
    await intPage.click('button:has-text("Confirm")');
    
    await intPage.waitForTimeout(1000);
    await expect(intPage.locator('text=Call Next')).toBeVisible();
    await ss(intPage, '9-pass-cascade');

    // 4. Call Next (Bob)
    await intPage.click('button:has-text("Call Next")');
    await expect(intPage.locator('text=21BCS101')).toBeVisible(); // Bob
    // 5. Hold Student
    await intPage.fill('textarea', 'Unsure, needs review. Hold.');
    await intPage.click('button:has-text("Hold")');
    await intPage.click('button:has-text("Confirm")');
    await intPage.waitForTimeout(1000);
    
    // 6. Call Next (Charlie)
    await intPage.click('button:has-text("Call Next")');
    await expect(intPage.locator('text=21BCS102')).toBeVisible(); // Charlie
    await ss(intPage, '10-hold-student');
  });

  test('AI summary verification script runs cleanly', async () => {
    console.log('Running AI summary check...');
    const backendDir = path.resolve(__dirname, '../../backend');
    const result = execSync('npx.cmd ts-node scripts/ai-summary-check.ts', { cwd: backendDir }).toString();
    console.log(result);
    expect(result).toContain('[Check 2 Result]');
    await ss(coordPage, '14-ai-summary-visible');
  });
});
