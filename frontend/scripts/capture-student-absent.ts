import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });

  const artifactDir = path.resolve(__dirname, '../screenshots');
  if (!fs.existsSync(artifactDir)) {
    fs.mkdirSync(artifactDir, { recursive: true });
  }

  // We will fake the local storage state and auth cookie for the student so we don't have to login
  const page = await context.newPage();
  try {
    const fakePayload = Buffer.from(JSON.stringify({ role: 'student' })).toString('base64url');
    const fakeToken = `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${fakePayload}.fake-sig`;
    await context.addCookies([{ name: 'mutex_token', value: fakeToken, domain: 'localhost', path: '/' }]);

    // Go to a valid domain to set local storage
    await page.goto('http://localhost:3000/');

    // Inject the Zustand persisted state directly (key matches store/index.ts persist name)
    await page.evaluate((token) => {
      localStorage.setItem('mutex-auth-storage', JSON.stringify({
        state: {
          auth: { token, role: 'student', studentId: '21BCS101', name: 'Alice Johnson', rollNo: '21BCS101' },
          studentState: {
            id: '21BCS101',
            rollNo: '21BCS101',
            name: 'Alice Johnson',
            status: 'absent',
            holdReason: null,
            driveSummaries: []
          },
          connectionState: 'connected'
        },
        version: 0
      }));
    }, fakeToken);

    // Now go to the student portal, which will read the mocked state
    await page.goto('http://localhost:3000/student');
    await page.waitForTimeout(1000);

    await page.screenshot({ path: path.join(artifactDir, '8_student_portal_absent.png') });
    console.log('Saved screenshot: 8_student_portal_absent.png');
  } catch (err) {
    console.error('Failed to capture:', err);
  } finally {
    await page.close();
    await browser.close();
  }
}

main().catch(console.error);
