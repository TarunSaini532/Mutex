import { test, expect } from '@playwright/test';
import { execSync } from 'child_process';
import path from 'path';

// Use headed mode so the user can watch the magic happen!
test.use({ 
  headless: false,
  launchOptions: { slowMo: 700 } // Slow down typing/clicks so they are visible
});

test.describe('Live Visual Demonstration for User', () => {
  test.describe.configure({ mode: 'serial', timeout: 120000 });

  let coordContext: any;
  let intContext1: any;
  let intContext2: any;
  let coordPage: any;
  let int1Page: any;
  let int2Page: any;

  test.beforeAll(async ({ browser }) => {
    console.log('--- Wiping Database (Zero Seed) ---');
    const backendDir = path.resolve(__dirname, '../../backend');
    execSync('npx.cmd ts-node scripts/reset-zero.ts', { cwd: backendDir, stdio: 'inherit' });

    // Open multiple contexts to simulate multiple computers side-by-side
    coordContext = await browser.newContext({ viewport: { width: 1200, height: 800 } });
    intContext1 = await browser.newContext({ viewport: { width: 800, height: 800 } });
    intContext2 = await browser.newContext({ viewport: { width: 800, height: 800 } });
    
    coordPage = await coordContext.newPage();
    int1Page = await intContext1.newPage();
    int2Page = await intContext2.newPage();
  });

  test.afterAll(async () => {
    await coordContext.close();
    await intContext1.close();
    await intContext2.close();
  });

  test('Watch Coordinator Bootstrap the Drive', async () => {
    // Bring coordinator page to front
    await coordPage.bringToFront();
    await coordPage.goto('http://localhost:3000/staff/login');
    await coordPage.fill('input[type="email"]', 'coord@chitkara.edu.in');
    await coordPage.fill('input[type="password"]', 'password123');
    await coordPage.click('button[type="submit"]');
    await coordPage.waitForURL('**/coordinator');

    await coordPage.click('button:has-text("System Setup")');
    await coordPage.waitForTimeout(1000);

    // 1. Create Drive
    await coordPage.click('[data-testid="btn-create-drive"]');
    await coordPage.waitForTimeout(1000);

    // 2. Create Role
    await coordPage.fill('[data-testid="input-role-name"]', 'Senior Software Engineer');
    await coordPage.click('[data-testid="btn-create-role"]');
    await coordPage.waitForTimeout(1000);

    // 3. Create Rounds
    await coordPage.click('[data-testid="btn-create-rounds"]');
    await coordPage.waitForTimeout(1000);

    // 4. Create Panels
    await coordPage.fill('[data-testid="input-panel1-label"]', 'Tech Panel 1');
    await coordPage.fill('[data-testid="input-panel2-label"]', 'HR Panel 1');
    await coordPage.click('[data-testid="btn-create-panels"]');
    await coordPage.waitForTimeout(1000);

    // 5. Import Data
    const intCsv = 'name,company,password,panel\nTechInt,TechCorp,password123,Tech Panel 1\nHRInt,HRCorp,password123,HR Panel 1';
    await coordPage.fill('[data-testid="input-interviewers"]', intCsv);
    const stuCsv = 'rollNo,name\n21BCS100,Alice\n21BCS101,Bob\n21BCS102,Charlie\n21BCS103,David';
    await coordPage.fill('[data-testid="input-students"]', stuCsv);
    await coordPage.click('[data-testid="btn-import-data"]');
    await coordPage.waitForTimeout(1500);

    // 6. Go Live
    await coordPage.click('[data-testid="btn-start-drive"]');
    
    // Switch to Telemetry Tab
    await coordPage.click('button:has-text("Drive Telemetry")');
    await coordPage.waitForTimeout(2000);
  });

  test('Watch Edge Cases During Interviews', async () => {
    // Setup Interviewer 1 (Tech Panel)
    await int1Page.bringToFront();
    await int1Page.goto('http://localhost:3000/interviewer/login');
    await int1Page.fill('input[type="text"]', 'TechInt');
    await int1Page.fill('input[type="password"]', 'password123');
    await int1Page.click('button[type="submit"]');
    await int1Page.waitForURL('**/interviewer');
    await int1Page.waitForTimeout(1500);

    // Setup Interviewer 2 (HR Panel)
    await int2Page.bringToFront();
    await int2Page.goto('http://localhost:3000/interviewer/login');
    await int2Page.fill('input[type="text"]', 'HRInt');
    await int2Page.fill('input[type="password"]', 'password123');
    await int2Page.click('button[type="submit"]');
    await int2Page.waitForURL('**/interviewer');
    await int2Page.waitForTimeout(1500);

    // ----------------------------------------------------
    // Scenario 1: Straight Pass (Alice)
    // ----------------------------------------------------
    await int1Page.bringToFront();
    await int1Page.click('button:has-text("Call Next")'); // Calls Alice
    await int1Page.waitForTimeout(1000);
    // Switch briefly to Coordinator to see Alice active
    await coordPage.bringToFront();
    await coordPage.waitForTimeout(2000);
    
    await int1Page.bringToFront();
    await int1Page.fill('textarea', 'Perfect answers. Pass.');
    await int1Page.click('button:has-text("Pass")');
    await int1Page.waitForTimeout(2000);

    // Now Alice is in HR queue. Let HR Panel call her!
    await int2Page.bringToFront();
    await int2Page.click('button:has-text("Call Next")'); // HR Calls Alice
    await int2Page.waitForTimeout(1000);

    // ----------------------------------------------------
    // Scenario 2: Hold / Edge Case (Bob)
    // ----------------------------------------------------
    await int1Page.bringToFront();
    await int1Page.click('button:has-text("Call Next")'); // Tech Calls Bob
    await int1Page.waitForTimeout(1000);
    await int1Page.fill('textarea', 'Needs review from team lead. Hold.');
    await int1Page.click('button:has-text("Hold")');
    await int1Page.waitForTimeout(1500);

    // ----------------------------------------------------
    // Scenario 3: Reject (Charlie)
    // ----------------------------------------------------
    await int1Page.click('button:has-text("Call Next")'); // Tech Calls Charlie
    await int1Page.waitForTimeout(1000);
    await int1Page.fill('textarea', 'Did not know basics. Reject.');
    await int1Page.click('button:has-text("Reject")');
    await int1Page.waitForTimeout(1500);

    // ----------------------------------------------------
    // Scenario 4: HR clears Alice
    // ----------------------------------------------------
    await int2Page.bringToFront();
    await int2Page.fill('textarea', 'Great culture fit. Passed HR.');
    await int2Page.click('button:has-text("Pass")');
    await int2Page.waitForTimeout(1500);

    // Let user watch final telemetry state
    await coordPage.bringToFront();
    await coordPage.waitForTimeout(5000);
  });

  test('Watch End Drive Auto-Resolution', async () => {
    await coordPage.click('button:has-text("System Setup")');
    await coordPage.click('[data-testid="btn-end-drive"]');
    
    // Wait so user can read the auto-reject confirmation
    await coordPage.waitForTimeout(4000);
  });
});
