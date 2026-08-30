import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

async function run() {
  const browser = await chromium.launch();
  const artifactsDir = 'C:\\Users\\tarun\\.gemini\\antigravity-ide\\brain\\0acd36eb-2795-422b-940f-5439ecfc5213';

  // 1. Coordinator Screenshot
  const contextCoord = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pageCoord = await contextCoord.newPage();
  await pageCoord.goto('http://localhost:3000/staff/login');
  await pageCoord.fill('input[type="email"]', 'coord@chitkara.edu.in');
  await pageCoord.fill('input[type="password"]', 'password123');
  await pageCoord.click('button:has-text("Authenticate")');
  await pageCoord.waitForURL('**/coordinator');
  await pageCoord.waitForTimeout(2000); // telemetry load
  await pageCoord.screenshot({ path: path.join(artifactsDir, 'coordinator_dashboard_rajdhani.png') });
  
  // Snap IBM Plex variation for Coordinator to allow the choice
  await pageCoord.evaluate(() => {
    document.body.style.setProperty('--font-rajdhani', 'var(--font-plex)');
    document.body.style.display = 'none';
    document.body.offsetHeight; 
    document.body.style.display = '';
  });
  await pageCoord.waitForTimeout(500);
  await pageCoord.screenshot({ path: path.join(artifactsDir, 'coordinator_dashboard_plex.png') });
  await contextCoord.close();
  console.log('Saved Coordinator screenshots');

  // 2. SPC Screenshot
  const contextSpc = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pageSpc = await contextSpc.newPage();
  await pageSpc.goto('http://localhost:3000/staff/login');
  await pageSpc.fill('input[type="email"]', 'spc@chitkara.edu.in');
  await pageSpc.fill('input[type="password"]', 'password123');
  await pageSpc.click('button:has-text("Authenticate")');
  await pageSpc.waitForURL('**/spc');
  await pageSpc.waitForTimeout(2000); // Wait for connection/data
  await pageSpc.screenshot({ path: path.join(artifactsDir, 'spc_dashboard.png') });
  await contextSpc.close();
  console.log('Saved SPC screenshot');

  // 3. Interviewer Screenshot
  const contextInt = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pageInt = await contextInt.newPage();
  await pageInt.goto('http://localhost:3000/interviewer/login');
  await pageInt.fill('input[type="text"]', 'Interviewer A');
  await pageInt.fill('input[type="password"]', 'password123');
  await pageInt.click('button[type="submit"]');
  await pageInt.waitForURL('**/interviewer');
  await pageInt.waitForTimeout(2000);
  await pageInt.screenshot({ path: path.join(artifactsDir, 'interviewer_dashboard.png') });
  await contextInt.close();
  console.log('Saved Interviewer screenshot');

  // 4. Student Screenshot
  const contextStud = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const pageStud = await contextStud.newPage();
  await pageStud.goto('http://localhost:3000/login');
  await pageStud.fill('input[type="text"]', '21BCS101');
  await pageStud.fill('input[type="password"]', '123456');
  await pageStud.click('button:has-text("Enter Portal")');
  await pageStud.waitForURL('**/student');
  await pageStud.waitForTimeout(2000);
  await pageStud.screenshot({ path: path.join(artifactsDir, 'student_dashboard.png') });
  await contextStud.close();
  console.log('Saved Student screenshot');

  await browser.close();
}

run().catch(console.error);
