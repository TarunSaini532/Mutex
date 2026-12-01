import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();

  const artifactDir = path.resolve(__dirname, '../screenshots');
  if (!fs.existsSync(artifactDir)) {
    fs.mkdirSync(artifactDir, { recursive: true });
  }

  try {
    console.log('Navigating to student login...');
    await page.goto('http://localhost:3000/login');

    console.log('Logging in...');
    await page.fill('input[type="text"]', '21BCS101');
    await page.fill('input[type="password"]', '123456');
    await page.click('button[type="submit"]');

    console.log('Waiting for student portal...');
    await page.waitForURL('http://localhost:3000/student', { timeout: 10000 });
    await page.waitForTimeout(1000); // Wait for aggregate stats to fetch

    await page.screenshot({ path: path.join(artifactDir, '8_student_portal_aggregate.png') });
    console.log('Saved screenshot: 8_student_portal_aggregate.png');

    // Now test navigation bug fix
    console.log('Navigating away and back...');
    await page.goto('http://localhost:3000/');
    await page.waitForTimeout(500);
    await page.goto('http://localhost:3000/student');
    await page.waitForURL('http://localhost:3000/student', { timeout: 5000 });
    console.log('Navigation test passed! Session persisted.');

  } catch (err) {
    console.error('Failed to capture:', err);
  } finally {
    await page.close();
    await browser.close();
  }
}

main().catch(console.error);
