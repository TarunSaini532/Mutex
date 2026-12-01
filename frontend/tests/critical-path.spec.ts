import { test, expect } from '@playwright/test';

test.describe('Critical Path: Call Next', () => {
  test('Interviewer calls next -> display board updates', async ({ browser }) => {
    // Assumes seeded backend environment (seed-e2e.ts):
    // 1. Coordinator: coord@chitkara.edu.in / password123
    // 2. Interviewer: "Interviewer A" / password123 on an idle panel with queued students
    // 3. Display board accessible at /display

    const coordContext = await browser.newContext();
    const intContext = await browser.newContext();
    const displayContext = await browser.newContext();

    const coordPage = await coordContext.newPage();
    const intPage = await intContext.newPage();
    const displayPage = await displayContext.newPage();

    // 1. Coordinator logs in and verifies Drive Management hub
    await coordPage.goto('/staff/login');
    await coordPage.fill('input[type="email"]', 'coord@chitkara.edu.in');
    await coordPage.fill('input[type="password"]', 'password123');
    await coordPage.click('button[type="submit"]');
    await expect(coordPage).toHaveURL(/\/coordinator/);
    await expect(coordPage.locator('text=Drive Management')).toBeVisible();

    // 2. Display Board logs in as staff and opens /display
    await displayPage.goto('/staff/login');
    await displayPage.fill('input[type="email"]', 'coord@chitkara.edu.in');
    await displayPage.fill('input[type="password"]', 'password123');
    await displayPage.click('button[type="submit"]');
    await displayPage.waitForURL('**/coordinator');
    await displayPage.goto('/display');
    await expect(displayPage.locator('text=Holding Room Status')).toBeVisible();
    await expect(displayPage.getByTestId('display-company-title')).toContainText('Microsoft Placement Drive');
    await expect(displayPage.getByTestId('display-active-panels').locator('text=21BCS100')).toBeVisible();
    await expect(displayPage.getByTestId('display-active-panels').locator('text=21BCS101')).toHaveCount(0);

    // 3. Interviewer logs in and calls next candidate
    await intPage.goto('/interviewer/login');
    await intPage.fill('input[type="text"]', 'Interviewer A');
    await intPage.fill('input[type="password"]', 'password123');
    await intPage.click('button[type="submit"]');
    await expect(intPage).toHaveURL(/\/interviewer/);

    await intPage.click('button:has-text("Call Next")');

    // 4. Display board moves Alice (21BCS101) into Active Interview Panels
    await expect(displayPage.getByTestId('display-active-panels').locator('text=21BCS101')).toBeVisible();

    await coordContext.close();
    await intContext.close();
    await displayContext.close();
  });
});
