import { chromium } from 'playwright';
import * as fs from 'fs';

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext();
  const page = await context.newPage();

  const outDir = 'C:/Users/tarun/.gemini/antigravity-ide/brain/ec4ec12d-6e5b-4481-8d83-10624f5db499/scratch/screens';
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }
  
  const snap = async (name) => {
    console.log(`Taking screenshot: ${name}`);
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${outDir}/${name}.png` });
  };

  page.on('console', msg => console.log(`BROWSER LOG: ${msg.type()} - ${msg.text()}`));
  page.on('pageerror', error => console.log(`BROWSER ERROR: ${error.message}`));
  page.on('requestfailed', request => console.log(`BROWSER REQUEST FAILED: ${request.url()} - ${request.failure()?.errorText}`));
  page.on('response', response => {
    if (!response.url().includes('_next') && !response.url().includes('favicon') && response.status() >= 400) {
      console.log(`HTTP ${response.status()} - ${response.url()}`);
    }
  });

  try {
    console.log('1. Auth & Session');
    await page.goto('http://localhost:3000/staff/login');
    await page.fill('input[type="email"]', 'test@chitkara.edu.in');
    await page.fill('input[type="password"]', 'password');
    await page.click('button:has-text("Login"), button:has-text("Authenticate")');
    await page.waitForURL('**/coordinator', { timeout: 10000 });
    await snap('01_logged_in');

    await page.reload();
    await page.waitForLoadState('networkidle');
    await snap('02_hard_refresh_persists');
    
    // Clear cookies to test redirect
    await context.clearCookies();
    await page.goto('http://localhost:3000/coordinator/drive/dummy-123');
    await page.waitForLoadState('networkidle');
    await snap('03_redirected_to_login');
  } catch (err) {
    console.error(err);
    await snap('error_auth');
  }

  try {
    console.log('2. Drive Creation');
    await page.goto('http://localhost:3000/staff/login');
    await page.fill('input[type="email"]', 'test@chitkara.edu.in');
    await page.fill('input[type="password"]', 'password');
    await page.click('button:has-text("Login"), button:has-text("Authenticate")');
    await page.waitForURL('**/coordinator', { timeout: 10000 });

    // Drive 1
    await page.click('button:has-text("New Drive")');
    await page.waitForURL('**/coordinator/drive/*', { timeout: 10000 });
    await snap('04_drive_1_setup');

    // Drive 2
    await page.goto('http://localhost:3000/coordinator');
    await page.waitForLoadState('networkidle');
    await page.click('button:has-text("New Drive")');
    await page.waitForURL('**/coordinator/drive/*', { timeout: 10000 });
    await snap('05_drive_2_setup');

    // Setup Role in Drive 2
    await page.fill('input[placeholder="Role Name (e.g. Software Engineer)"]', 'Software Engineer');
    await page.click('button:has-text("Create Role"), button:has-text("Save Role")');
    await page.waitForTimeout(1000);
    await page.click('button:has-text("Continue to Rounds")');
    await snap('06_role_created');

  } catch (err) {
    console.error(err);
    await snap('error_drives');
  }

  try {
    console.log('3. Round/Panel Setup');
    // Add Rounds
    await page.fill('input[placeholder="Round Name"]', 'Technical');
    await page.fill('input[placeholder="1"]', '3'); // Technical: 3 panels
    await page.click('button:has-text("Add Round"), button:has-text("+ Add Round")');

    await page.fill('input[placeholder="Round Name"]', 'HR');
    await page.fill('input[placeholder="1"]', '1'); // HR: 1 panel
    await page.click('button:has-text("Add Round"), button:has-text("+ Add Round")');
    await snap('07_two_rounds');

    await page.fill('input[placeholder="Round Name"]', 'Managerial');
    await page.fill('input[placeholder="1"]', '2');
    await page.click('button:has-text("Add Round"), button:has-text("+ Add Round")');
    await snap('08_three_rounds');

    // Remove HR Round
    await page.click('button:has-text("Remove")'); // Just click the first remove button
    await snap('09_round_removed');

    // Continue to panels
    await page.click('button:has-text("Continue to Panels")');
    await snap('10_panels_step');

  } catch (err) {
    console.error(err);
    await snap('error_rounds');
  }

  await browser.close();
})();
