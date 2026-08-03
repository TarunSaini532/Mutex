import { test, expect } from '@playwright/test';

test.describe('Critical Path: Call Next', () => {
  test('SPC calls next -> dashboard updates -> display updates', async ({ browser }) => {
    // This test assumes a seeded backend environment where:
    // 1. SPC credentials (spc@test.com) exist
    // 2. Coordinator credentials (coord@test.com) exist
    // 3. Students are in the queue for the SPC's panel.
    
    // Create 3 isolated browser contexts for SPC, Coordinator, and Display
    const spcContext = await browser.newContext();
    const coordContext = await browser.newContext();
    const displayContext = await browser.newContext();

    const spcPage = await spcContext.newPage();
    const coordPage = await coordContext.newPage();
    const displayPage = await displayContext.newPage();

    // 1. Coordinator Logs in and opens Dashboard
    await coordPage.goto('/staff/login');
    await coordPage.fill('input[type="email"]', 'coord@test.com');
    await coordPage.fill('input[type="password"]', 'password123');
    await coordPage.click('button[type="submit"]');
    await expect(coordPage).toHaveURL('/coordinator');
    await expect(coordPage.locator('text=Mutex Control')).toBeVisible();

    // 2. Display Board is opened (using Coordinator credentials as fallback, 
    // or just assume it is open with readonly token if seeded)
    await displayPage.goto('/staff/login');
    await displayPage.fill('input[type="email"]', 'coord@test.com'); // assuming coord can view it
    await displayPage.fill('input[type="password"]', 'password123');
    await displayPage.click('button[type="submit"]');
    await displayPage.waitForURL('/coordinator');
    await displayPage.goto('/display');
    await expect(displayPage.locator('text=Holding Room Status')).toBeVisible();

    // Verify initial states (Panel B is busy with Bob Smith / 21BCS100)
    await expect(displayPage.locator('text=21BCS100')).toBeVisible();
    await expect(coordPage.locator('text=Busy / Interviewing').locator('..').locator('.text-indigo-400')).toHaveText('1');

    // 3. SPC Logs in and calls next
    await spcPage.goto('/staff/login');
    await spcPage.fill('input[type="email"]', 'spc@test.com');
    await spcPage.fill('input[type="password"]', 'password123');
    await spcPage.click('button[type="submit"]');
    await expect(spcPage).toHaveURL('/spc');
    
    // Verify panel name is loaded
    await expect(spcPage.locator('text=SPC Console')).toBeVisible();
    
    // Click "Call Next"
    await spcPage.click('button:has-text("Call Next")');

    // 4. Verify updates
    // SPC View: Current student should no longer be NONE
    await expect(spcPage.locator('text=Status: busy')).toBeVisible();
    
    // Dashboard: Busy panels count should increment to 2
    await expect(coordPage.locator('text=Busy / Interviewing').locator('..').locator('.text-indigo-400')).toHaveText('2');
    
    // Display: Should now show the newly called student (Alice / 21BCS101)
    try {
      await expect(displayPage.locator('text=21BCS101')).toBeVisible();
    } catch (err) {
      console.log('DISPLAY PAGE HTML:');
      console.log(await displayPage.content());
      throw err;
    }
    
    // Clean up
    await spcContext.close();
    await coordContext.close();
    await displayContext.close();
  });
});
