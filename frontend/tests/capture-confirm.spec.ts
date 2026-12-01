import { test, expect } from '@playwright/test';
import fs from 'fs';
import path from 'path';
import Redis from '../../backend/node_modules/ioredis';
import { PrismaClient } from '../../backend/node_modules/@prisma/client';
import bcrypt from '../../backend/node_modules/bcryptjs';

const prisma = new PrismaClient();
const redis = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');
const artifactDir = path.resolve(__dirname, '../screenshots/confirm-ui');

test.describe('Mutex Confirm UI', () => {
  let driveId: string;
  let intA: { id: string; name: string };
  let round1: { id: string };

  test.beforeAll(async () => {
    if (!fs.existsSync(artifactDir)) {
      fs.mkdirSync(artifactDir, { recursive: true });
    }

    // Clear and Setup minimal data
    await prisma.review.deleteMany({});
    await prisma.student.deleteMany({});
    await prisma.panel.deleteMany({});
    await prisma.interviewer.deleteMany({});
    await prisma.drive.deleteMany({});
    await redis.flushdb();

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

    const student = await prisma.student.create({
      data: {
        rollNo: `TEST_CONFIRM`,
        name: 'Confirm Test Student',
        status: 'in_progress',
        roleId: role.id,
        currentRoundId: round1.id,
        credential: { create: { passwordHash: 'hash' } }
      }
    });

    const hash = await bcrypt.hash('password123', 10);
    intA = await prisma.interviewer.create({
      data: { driveId, name: 'Confirm Interviewer', company: 'Co', credentialHash: hash }
    });

    const panel = await prisma.panel.create({
      data: { driveId, roleId: role.id, roundId: round1.id, label: 'Confirm Panel', status: 'busy', currentStudentId: student.id, interviewerId: intA.id, active: true }
    });
    await prisma.student.update({ where: { id: student.id }, data: { currentPanelId: panel.id } });
    await redis.hset(`panel:${panel.id}`, {
      role: role.id,
      round: round1.id,
      status: 'busy',
      currentStudentId: student.id
    });
  });

  test.afterAll(async () => {
    await prisma.$disconnect();
    await redis.quit();
  });

  test('Verify two-step confirm transitions, outside-click cancel, and submission', async ({ page }) => {
    // Navigate to interviewer login
    await page.goto('http://localhost:3000/interviewer/login');

    // Login
    await page.fill('input[type="text"]', intA.name);
    await page.fill('input[type="password"]', 'password123');
    await page.click('button[type="submit"]');

    // Wait for dashboard to load
    await page.waitForURL('**/interviewer');
    await expect(page.locator('text=TEST_CONFIRM')).toBeVisible();

    // 1. Initial State: Pass and Reject idle, zero Confirm? buttons active
    await expect(page.locator('button:has-text("Pass")')).toBeVisible();
    await expect(page.locator('button:has-text("Reject")')).toBeVisible();
    await expect(page.locator('button:has-text("Confirm?")')).toHaveCount(0);
    await page.screenshot({ path: `${artifactDir}/step1_initial.png`, fullPage: true });

    // 2. Click Pass (First click -> active emerald Confirm?)
    await page.click('button:has-text("Pass")');
    await expect(page.locator('button:has-text("Confirm?")')).toHaveCount(1);
    await expect(page.locator('button.bg-emerald-600:has-text("Confirm?")')).toBeVisible();
    await page.screenshot({ path: `${artifactDir}/step2_confirm_pass.png`, fullPage: true });

    // 3. Click Reject (switches active confirm to red Reject, restoring Pass)
    await page.click('button:has-text("Reject")');
    await expect(page.locator('button:has-text("Confirm?")')).toHaveCount(1);
    await expect(page.locator('button.bg-red-600:has-text("Confirm?")')).toBeVisible();
    await expect(page.locator('button:has-text("Pass")')).toBeVisible();
    await page.screenshot({ path: `${artifactDir}/step3_switched_to_reject.png`, fullPage: true });

    // 4. Click anywhere outside (cancels active confirm back to Reject)
    await page.click('body', { position: { x: 10, y: 10 } });
    await expect(page.locator('button:has-text("Confirm?")')).toHaveCount(0);
    await expect(page.locator('button:has-text("Reject")')).toBeVisible();
    await page.screenshot({ path: `${artifactDir}/step4_canceled_by_outside_click.png`, fullPage: true });

    // 5. Click Reject again
    await page.click('button:has-text("Reject")');
    await expect(page.locator('button.bg-red-600:has-text("Confirm?")')).toBeVisible();
    await page.screenshot({ path: `${artifactDir}/step5_confirm_reject_again.png`, fullPage: true });

    // 6. Click Confirm? -> submits POST /api/actions/recordResult 200 and panel becomes idle
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/actions/recordResult') && r.request().method() === 'POST'),
      page.click('button:has-text("Confirm?")'),
    ]);
    expect(res.status()).toBe(200);
    await expect(page.locator('button:has-text("Call Next")')).toBeVisible();
    await page.screenshot({ path: `${artifactDir}/step6_submitted.png`, fullPage: true });
  });
});
