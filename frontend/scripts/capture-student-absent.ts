import { chromium } from 'playwright';
import path from 'path';

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  
  const artifactDir = 'c:/Users/tarun/.gemini/antigravity-ide/brain/66183973-65f1-426d-bb87-ef9fead48d8e';

  // We will fake the local storage state for the student so we don't have to login
  const page = await context.newPage();
  try {
    // Go to a valid domain to set local storage
    await page.goto('http://localhost:3000/');
    
    // Inject the Zustand persisted state directly
    await page.evaluate(() => {
      localStorage.setItem('mutex-store', JSON.stringify({
        state: {
          auth: { token: 'fake-token', role: 'student' },
          studentState: {
            id: '21BCS101',
            rollNo: '21BCS101',
            name: 'Alice Johnson',
            status: 'absent', // Setting status to absent to show the color!
            holdReason: null,
            driveSummaries: []
          },
          connectionState: 'connected'
        },
        version: 0
      }));
    });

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
