import { chromium } from 'playwright';
import path from 'path';
import fs from 'fs';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });

  const artifactDir = path.resolve(__dirname, '../screenshots');
  if (!fs.existsSync(artifactDir)) {
    fs.mkdirSync(artifactDir, { recursive: true });
  }

  const capture = async (url: string, name: string, waitForSelector?: string) => {
    const page = await context.newPage();
    try {
      await page.goto(`http://localhost:3000${url}`);
      if (waitForSelector) {
        await page.waitForSelector(waitForSelector, { timeout: 5000 });
      } else {
        await page.waitForTimeout(1000); // give it a sec for fonts/animations
      }
      await page.screenshot({ path: path.join(artifactDir, `${name}.png`) });
      console.log(`Saved screenshot: ${name}.png`);
    } catch (err) {
      console.error(`Failed to capture ${name}:`, err);
    } finally {
      await page.close();
    }
  };

  // Unauthenticated pages
  await capture('/', '1_landing_page');
  await capture('/staff/login', '2_staff_login');
  await capture('/login', '3_student_login');
  await capture('/interviewer/login', '4_interviewer_login');
  await capture('/display', '5_display_board');

  // To capture authenticated pages, we need to inject the auth token into localStorage
  // Or we can just log in manually. It's easier to inject the token.
  // Wait, these tokens come from the backend. We'd have to actually login.
  // The fastest way is to login via API, get token, set localstorage, then navigate.

  const injectAndCapture = async (
    roleLoginUrl: string,
    creds: { email?: string; rollNo?: string; name?: string; password: string },
    targetUrl: string,
    name: string
  ) => {
    const page = await context.newPage();
    try {
      await page.goto(`http://localhost:3000${roleLoginUrl}`);

      if (roleLoginUrl.includes('staff')) {
        await page.fill('input[type="email"]', creds.email ?? '');
        await page.fill('input[type="password"]', creds.password);
      } else if (roleLoginUrl.includes('student')) {
        await page.fill('input[type="text"]', creds.rollNo ?? '');
        await page.fill('input[type="password"]', creds.password);
      } else if (roleLoginUrl.includes('interviewer')) {
        await page.fill('input[type="text"]', creds.name ?? '');
        await page.fill('input[type="password"]', creds.password);
      }

      await page.click('button[type="submit"]');
      await page.waitForURL(`http://localhost:3000${targetUrl}`, { timeout: 8000 });
      await page.waitForTimeout(1500); // wait for socket connection banner
      await page.screenshot({ path: path.join(artifactDir, `${name}.png`) });
      console.log(`Saved screenshot: ${name}.png`);
    } catch (err) {
      console.error(`Failed to capture ${name}:`, err);
    } finally {
      await page.close();
    }
  };

  // We rely on the seed data being present
  await injectAndCapture('/staff/login', { email: 'coord@chitkara.edu.in', password: 'password123' }, '/coordinator', '6_coordinator_dashboard');
  await injectAndCapture('/staff/login', { email: 'spc@chitkara.edu.in', password: 'password123' }, '/spc', '7_spc_dashboard');
  await injectAndCapture('/login', { rollNo: '21BCS101', password: '123456' }, '/student', '8_student_portal');

  // Note: interviewer names have to exactly match. In seed data it's "Interviewer A", "Interviewer B".
  await injectAndCapture('/interviewer/login', { name: 'Interviewer A', password: 'password123' }, '/interviewer', '9_interviewer_portal');

  await browser.close();
}

main().catch(console.error);
