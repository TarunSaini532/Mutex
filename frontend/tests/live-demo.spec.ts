import { test, BrowserContext, Page } from '@playwright/test';
import { execSync } from 'child_process';
import path from 'path';

// Use headed mode so the user can watch the magic happen!
test.use({
  headless: false,
  launchOptions: { slowMo: 700 } // Slow down typing/clicks so they are visible
});

test.describe('Live Visual Demonstration for User', () => {
  test.describe.configure({ mode: 'serial', timeout: 120000 });

  let coordContext: BrowserContext;
  let intContext1: BrowserContext;
  let intContext2: BrowserContext;
  let coordPage: Page;
  let int1Page: Page;
  let int2Page: Page;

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

    // 1. Create Drive from Drive Management hub
    await coordPage.click('button:has-text("New Drive")');
    await coordPage.waitForURL('**/coordinator/drive/**');
    await coordPage.waitForTimeout(1000);

    // 2. Create Role
    await coordPage.fill('[data-testid="input-role-name"]', 'Senior Software Engineer');
    await coordPage.click('[data-testid="btn-create-role"]');
    await coordPage.waitForTimeout(1000);

    // 3. Create Rounds (Technical + HR)
    await coordPage.click('button:has-text("+ Technical")');
    await coordPage.click('button:has-text("+ HR")');
    await coordPage.click('[data-testid="btn-create-rounds"]');
    await coordPage.waitForTimeout(1000);

    // 4. Create Panels
    await coordPage.click('[data-testid="btn-create-panels"]');
    await coordPage.waitForTimeout(1000);

    // 5. Import Data
    const intCsv = 'name,company,password,eligibleRoles\nTechInt,TechCorp,password123,Senior Software Engineer\nHRInt,HRCorp,password123,Senior Software Engineer';
    await coordPage.fill('[data-testid="input-interviewers"]', intCsv);
    const stuCsv = 'rollNo,name\n21BCS100,Alice\n21BCS101,Bob\n21BCS102,Charlie\n21BCS103,David';
    await coordPage.fill('[data-testid="input-students"]', stuCsv);
    await coordPage.click('[data-testid="btn-import-data"]');
    await coordPage.waitForTimeout(1500);

    // 6. Visual Interviewer Assignment
    const selects = coordPage.locator('select');
    await selects.nth(0).selectOption({ index: 1 });
    await selects.nth(1).selectOption({ index: 2 });
    await coordPage.click('[data-testid="btn-save-assignments"]');
    await coordPage.waitForTimeout(1000);

    // 7. Go Live
    await coordPage.click('[data-testid="btn-start-drive"]');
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

    // Scenario 1: Straight Pass (Alice)
    await int1Page.bringToFront();
    await int1Page.click('button:has-text("Call Next")');
    await int1Page.waitForTimeout(1000);
    await coordPage.bringToFront();
    await coordPage.waitForTimeout(2000);

    await int1Page.bringToFront();
    await int1Page.fill('textarea', 'Perfect answers. Pass.');
    await int1Page.click('button:has-text("Pass")');
    await int1Page.click('button:has-text("Confirm")');
    await int1Page.waitForTimeout(2000);

    // Now Alice is in HR queue. Let HR Panel call her!
    await int2Page.bringToFront();
    await int2Page.click('button:has-text("Call Next")');
    await int2Page.waitForTimeout(1000);

    // Scenario 2: Hold / Edge Case (Bob)
    await int1Page.bringToFront();
    await int1Page.click('button:has-text("Call Next")');
    await int1Page.waitForTimeout(1000);
    await int1Page.fill('textarea', 'Needs review from team lead. Hold.');
    await int1Page.click('button:has-text("Hold")');
    await int1Page.click('button:has-text("Confirm")');
    await int1Page.waitForTimeout(1500);

    // Scenario 3: Reject (Charlie)
    await int1Page.click('button:has-text("Call Next")');
    await int1Page.waitForTimeout(1000);
    await int1Page.fill('textarea', 'Did not know basics. Reject.');
    await int1Page.click('button:has-text("Reject")');
    await int1Page.click('button:has-text("Confirm")');
    await int1Page.waitForTimeout(1500);

    // Scenario 4: HR clears Alice
    await int2Page.bringToFront();
    await int2Page.fill('textarea', 'Great culture fit. Passed HR.');
    await int2Page.click('button:has-text("Pass")');
    await int2Page.click('button:has-text("Confirm")');
    await int2Page.waitForTimeout(1500);

    await coordPage.bringToFront();
    await coordPage.waitForTimeout(5000);
  });
});
