import { test, expect } from '@playwright/test';
import { PrismaClient } from '../../backend/node_modules/@prisma/client';
import bcrypt from '../../backend/node_modules/bcryptjs';

const prisma = new PrismaClient();
const artifactDir = 'C:/Users/tarun/.gemini/antigravity-ide/brain/777dd691-87d0-46dd-bb17-4c0243c87f9f/';

test.describe('Mutex Confirm UI', () => {
  let driveId: string;
  let panelA: any;
  let intA: any;
  let student: any;
  let round1: any;

  test.beforeAll(async () => {
    // Clear and Setup minimal data
    await prisma.student.deleteMany({});
    await prisma.panel.deleteMany({});
    await prisma.interviewer.deleteMany({});
    await prisma.drive.deleteMany({});

    const drive = await prisma.drive.create({
      data: { date: new Date(), driveStatus: 'live' }
    });
    driveId = drive.id;

    const role = await prisma.role.create({
      data: { driveId, name: 'SWE' }
    });
    round1 = await prisma.round.create({
      data: { driveId, roleId: role.id, roundNumber: 1, name: 'Round 1' }
    });
    
    student = await prisma.student.create({
      data: {
        rollNo: `TEST_CONFIRM`,
        name: 'Confirm Test Student',
        roleId: role.id,
        currentRoundId: round1.id,
        credential: { create: { passwordHash: 'hash' } }
      }
    });

    const hash = await bcrypt.hash('password123', 10);
    intA = await prisma.interviewer.create({
      data: { driveId, name: 'Confirm Interviewer', company: 'Co', credentialHash: hash }
    });

    panelA = await prisma.panel.create({
      data: { driveId, roleId: role.id, roundId: round1.id, label: 'Confirm Panel', status: 'busy', currentStudentId: student.id, interviewerId: intA.id, active: true }
    });
  });

  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test('Take sequence of screenshots for confirm interaction', async ({ page }) => {
    // Navigate to interviewer login
    await page.goto('http://localhost:3000/interviewer/login');
    
    // Login
    await page.fill('input[type="text"]', intA.name);
    await page.fill('input[type="password"]', 'password123');
    await page.click('button[type="submit"]');

    // Wait for dashboard to load
    await page.waitForURL('**/interviewer');
    await page.waitForTimeout(2000); // wait for data to load

    // 1. Initial State
    await page.screenshot({ path: `${artifactDir}/step1_initial.png`, fullPage: true });

    // 2. Click Pass (First click)
    await page.click('button:has-text("Pass")');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${artifactDir}/step2_confirm_pass.png`, fullPage: true });

    // 3. Click Reject (switches to Confirm Reject, canceling Pass)
    await page.click('button:has-text("Reject")');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${artifactDir}/step3_switched_to_reject.png`, fullPage: true });

    // 4. Click anywhere outside (cancels the reject)
    await page.click('body', { position: { x: 10, y: 10 } });
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${artifactDir}/step4_canceled_by_outside_click.png`, fullPage: true });

    // 5. Click Reject again
    await page.click('button:has-text("Reject")');
    await page.waitForTimeout(500);
    await page.screenshot({ path: `${artifactDir}/step5_confirm_reject_again.png`, fullPage: true });

    // 6. Click the confirm button itself (clicks inside, shouldn't cancel if they click the button, wait - the second click submits)
    // The user asked to "(3) confirm you manually tested clicking the confirming button itself doesn't get cancelled by the outside click."
    // Let's click the same button again to submit
    await page.click('button:has-text("Confirm Reject?")');
    await page.waitForTimeout(1000);
    await page.screenshot({ path: `${artifactDir}/step6_submitted.png`, fullPage: true });
  });
});
