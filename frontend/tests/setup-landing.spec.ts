import { test, expect } from '@playwright/test';
import { execSync } from 'child_process';
import path from 'path';

test('Capture Drive Management Landing Screenshot', async ({ page }) => {
  console.log('--- Wiping Database (Zero Seed) ---');
  const backendDir = path.resolve(__dirname, '../../backend');
  execSync('npx.cmd ts-node scripts/reset-zero.ts', { cwd: backendDir, stdio: 'inherit' });

  // Create two historical ended drives via API to bypass UI
  const getHeaders = async (token: string) => ({
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${token}`
  });

  // Login via API to get token
  const loginRes = await page.request.post('http://localhost:3001/api/auth/staff/login', {
    data: { email: 'coord@chitkara.edu.in', password: 'password123' }
  });
  const loginData = await loginRes.json();
  if (!loginData.success) {
    throw new Error('Login failed: ' + JSON.stringify(loginData));
  }
  const token = loginData.token;
  const headers = await getHeaders(token);

  // Drive 1
  const d1Res = await page.request.post('http://localhost:3001/api/setup/drives', { headers, data: { date: new Date('2026-08-01').toISOString() } });
  const d1 = await d1Res.json();
  console.log('d1', d1);
  await page.request.put(`http://localhost:3001/api/setup/drives/${d1.data.id}/status`, { headers, data: { driveStatus: 'ended' } });

  // Drive 2
  const d2Res = await page.request.post('http://localhost:3001/api/setup/drives', { headers, data: { date: new Date('2026-08-05').toISOString() } });
  const d2 = await d2Res.json();
  await page.request.put(`http://localhost:3001/api/setup/drives/${d2.data.id}/status`, { headers, data: { driveStatus: 'ended' } });

  // Now login via UI
  await page.goto('http://localhost:3000/staff/login');
  await page.fill('input[type="email"]', 'coord@chitkara.edu.in');
  await page.fill('input[type="password"]', 'password123');
  await page.click('button[type="submit"]');
  await page.waitForURL('**/coordinator');

  // Verify Drive Management hub loads with both ended drives
  await expect(page.locator('text=Drive Management')).toBeVisible();
  await expect(page.locator('text=ENDED')).toHaveCount(2);

  // Screenshot landing view
  await page.screenshot({ path: 'screenshots/landing-view.png' });

  // Create a new drive and enter setup wizard
  await page.click('button:has-text("New Drive")');
  await page.waitForURL(/\/coordinator\/drive\/.+/);
  await expect(page.getByRole('heading', { name: 'System Setup' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Role Provisioning' })).toBeVisible();
});
