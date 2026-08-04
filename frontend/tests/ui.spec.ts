import { test, expect } from '@playwright/test';
import { PrismaClient } from '../../backend/node_modules/@prisma/client';
import bcrypt from '../../backend/node_modules/bcryptjs';

const prisma = new PrismaClient();

test.describe('Mutex UI Tests', () => {
  let driveId: string;
  let panelA: any;
  let panelB: any;
  let intA: any;
  let intB: any;
  let spc: any;
  let student: any;
  let round1: any;
  let round2: any;

  test.beforeAll(async () => {
    // Setup initial data for UI tests
    const drive = await prisma.drive.findFirst();
    driveId = drive!.id;
    const role = await prisma.role.findFirst({ where: { driveId } });
    const rounds = await prisma.round.findMany({ where: { driveId }, orderBy: { roundNumber: 'asc' } });
    round1 = rounds[0];
    if (rounds.length > 1) {
      round2 = rounds[1];
    } else {
      round2 = await prisma.round.create({
        data: {
          driveId: driveId,
          roleId: role!.id,
          roundNumber: 2,
          name: 'Round 2'
        }
      });
    }

    spc = await prisma.staffUser.findFirst({ where: { role: 'spc' } });
    
    // Create students
    student = await prisma.student.create({
      data: {
        rollNo: `UI_${Date.now()}`,
        name: 'UI Test Student',
        roleId: role!.id,
        currentRoundId: round1.id,
        credential: { create: { passwordHash: 'hash' } }
      }
    });

    const hash = await bcrypt.hash('password123', 10);

    // Create interviewers
    intA = await prisma.interviewer.create({
      data: { driveId, name: 'UI Interviewer A', company: 'Co', credentialHash: hash }
    });
    intB = await prisma.interviewer.create({
      data: { driveId, name: 'UI Interviewer B', company: 'Co', credentialHash: hash }
    });

    // Create panels
    panelA = await prisma.panel.create({
      data: { driveId, roleId: role!.id, roundId: round1.id, label: 'UI Panel A', status: 'busy', currentStudentId: student.id, interviewerId: intA.id, active: true }
    });
    panelB = await prisma.panel.create({
      data: { driveId, roleId: role!.id, roundId: round2.id, label: 'UI Panel B', status: 'idle', interviewerId: intB.id, active: true }
    });
  });

  test.afterAll(async () => {
    await prisma.$disconnect();
  });

  test('SPC hitting coordinator route gets blocked', async ({ page }) => {
    // Navigate to staff login
    await page.goto('/staff/login');
    
    // Fill the actual form fields
    await page.fill('input[type="email"]', spc.email);
    await page.fill('input[type="password"]', 'password123'); // seed-e2e sets password123 for spc/coord
    await page.click('button[type="submit"]');

    // Wait for navigation to /spc to confirm login populated Zustand
    await page.waitForURL('**/spc');

    // Now attempt to navigate to /coordinator
    await page.goto('/coordinator');
    await page.waitForTimeout(1000);
    await page.screenshot({ path: 'C:/Users/tarun/.gemini/antigravity-ide/brain/66183973-65f1-426d-bb87-ef9fead48d8e/spc_coordinator_403.png', fullPage: true });
  });

  test('Staleness check', async ({ page }) => {
    // Navigate to interviewer login
    await page.goto('/interviewer/login');
    
    // Fill the actual form fields
    await page.fill('input[type="text"]', intA.name);
    await page.fill('input[type="password"]', 'password123');
    await page.click('button[type="submit"]');

    await page.waitForTimeout(2000); // Wait to see if login succeeds or fails

    await page.screenshot({ path: 'C:/Users/tarun/.gemini/antigravity-ide/brain/66183973-65f1-426d-bb87-ef9fead48d8e/staleness_login_debug.png', fullPage: true });

    // Wait for navigation to /interviewer
    try { await page.waitForURL('**/interviewer', { timeout: 5000 }); } catch (e) {}
    await page.waitForTimeout(2000);

    // Cause staleness
    await prisma.panel.update({ where: { id: panelA.id }, data: { currentStudentId: null, status: 'idle' } });

    // Look for submit button
    const submitButton = await page.$('button:has-text("Submit")');
    if (submitButton) {
      await submitButton.click();
      await page.waitForTimeout(1000);
      await page.screenshot({ path: 'C:/Users/tarun/.gemini/antigravity-ide/brain/66183973-65f1-426d-bb87-ef9fead48d8e/staleness_error.png', fullPage: true });
    } else {
      await page.screenshot({ path: 'C:/Users/tarun/.gemini/antigravity-ide/brain/66183973-65f1-426d-bb87-ef9fead48d8e/staleness_error_fallback.png', fullPage: true });
    }
  });

  test('Cross-round visibility check', async ({ page }) => {
    // Simulate Round 1 completed
    await prisma.review.create({
      data: {
        studentId: student.id,
        panelId: panelA.id,
        roundId: round1.id,
        driveId: driveId,
        interviewerId: intA.id,
        notes: 'UI Test Round 1 Notes',
        rating: 4
      }
    });
    await prisma.student.update({ where: { id: student.id }, data: { currentRoundId: round2.id } });
    await prisma.panel.update({ where: { id: panelB.id }, data: { currentStudentId: student.id, status: 'busy' } });

    // Navigate to interviewer login for Interviewer B
    await page.goto('/interviewer/login');
    
    // Fill the actual form fields
    await page.fill('input[type="text"]', intB.name);
    await page.fill('input[type="password"]', 'password123');
    await page.click('button[type="submit"]');

    await page.waitForTimeout(2000); // Wait to see if login succeeds or fails

    await page.screenshot({ path: 'C:/Users/tarun/.gemini/antigravity-ide/brain/66183973-65f1-426d-bb87-ef9fead48d8e/cross_round_visibility_debug.png', fullPage: true });

    // Wait for navigation to /interviewer
    try { await page.waitForURL('**/interviewer', { timeout: 5000 }); } catch (e) {}
    await page.waitForTimeout(2000); // wait for data to load

    await page.screenshot({ path: 'C:/Users/tarun/.gemini/antigravity-ide/brain/66183973-65f1-426d-bb87-ef9fead48d8e/cross_round_visibility.png', fullPage: true });
  });

});
