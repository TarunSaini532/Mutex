import { test, expect } from '@playwright/test';

// These tests rely on the database being seeded by seed-e2e.ts
test.describe('Mutex Hydration Tests', () => {
  
  test('Coordinator page survives hard refresh', async ({ page }) => {
    await page.goto('/staff/login');
    await page.fill('input[type="email"]', 'coord@test.com');
    await page.fill('input[type="password"]', 'password123');
    await page.click('button[type="submit"]');

    await page.waitForURL('**/coordinator');

    // Hard refresh
    await page.reload({ waitUntil: 'networkidle' });

    // Ensure we are STILL on coordinator
    expect(page.url()).toContain('/coordinator');
  });

  test('SPC page survives hard refresh', async ({ page }) => {
    await page.goto('/staff/login');
    await page.fill('input[type="email"]', 'spc@test.com');
    await page.fill('input[type="password"]', 'password123');
    await page.click('button[type="submit"]');

    await page.waitForURL('**/spc');

    // Hard refresh
    await page.reload({ waitUntil: 'networkidle' });

    // Ensure we are STILL on spc
    expect(page.url()).toContain('/spc');
  });

  test('Interviewer page survives hard refresh', async ({ page }) => {
    await page.goto('/interviewer/login');
    await page.fill('input[type="text"]', 'Interviewer A');
    await page.fill('input[type="password"]', 'password123');
    await page.click('button[type="submit"]');

    await page.waitForTimeout(2000);
    await page.screenshot({ path: 'C:/Users/tarun/.gemini/antigravity-ide/brain/66183973-65f1-426d-bb87-ef9fead48d8e/hydration_interviewer_debug.png', fullPage: true });

    await page.waitForURL('**/interviewer');

    // Hard refresh
    await page.reload({ waitUntil: 'networkidle' });

    // Ensure we are STILL on interviewer
    expect(page.url()).toContain('/interviewer');
  });
});
