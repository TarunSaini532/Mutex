# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: hydration.spec.ts >> Mutex Hydration Tests >> Interviewer page survives hard refresh
- Location: tests\hydration.spec.ts:36:7

# Error details

```
Test timeout of 30000ms exceeded.
```

```
Error: page.waitForURL: Test timeout of 30000ms exceeded.
=========================== logs ===========================
waiting for navigation to "**/interviewer" until "load"
============================================================
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - generic [ref=e2]:
    - banner [ref=e3]:
      - link "← Mutex Home" [ref=e4] [cursor=pointer]:
        - /url: /
    - main [ref=e5]:
      - generic [ref=e7]:
        - heading "Interviewer Login" [level=1] [ref=e8]
        - paragraph [ref=e9]: Guest Panel Access
        - generic [ref=e10]: Invalid credentials
        - generic [ref=e11]:
          - generic [ref=e12]:
            - generic [ref=e13]: Full Name
            - textbox "Your full name" [ref=e14]: Interviewer A
          - generic [ref=e15]:
            - generic [ref=e16]: Password
            - textbox "••••••••" [ref=e17]: password123
          - button "Authenticate" [ref=e18]
        - link "Chitkara Staff? Use Staff Login →" [ref=e20] [cursor=pointer]:
          - /url: /staff/login
  - button "Open Next.js Dev Tools" [ref=e26] [cursor=pointer]
  - alert [ref=e30]
```

# Test source

```ts
  1  | import { test, expect } from '@playwright/test';
  2  | 
  3  | // These tests rely on the database being seeded by seed-e2e.ts
  4  | test.describe('Mutex Hydration Tests', () => {
  5  |   
  6  |   test('Coordinator page survives hard refresh', async ({ page }) => {
  7  |     await page.goto('/staff/login');
  8  |     await page.fill('input[type="email"]', 'coord@test.com');
  9  |     await page.fill('input[type="password"]', 'password123');
  10 |     await page.click('button[type="submit"]');
  11 | 
  12 |     await page.waitForURL('**/coordinator');
  13 | 
  14 |     // Hard refresh
  15 |     await page.reload({ waitUntil: 'networkidle' });
  16 | 
  17 |     // Ensure we are STILL on coordinator
  18 |     expect(page.url()).toContain('/coordinator');
  19 |   });
  20 | 
  21 |   test('SPC page survives hard refresh', async ({ page }) => {
  22 |     await page.goto('/staff/login');
  23 |     await page.fill('input[type="email"]', 'spc@test.com');
  24 |     await page.fill('input[type="password"]', 'password123');
  25 |     await page.click('button[type="submit"]');
  26 | 
  27 |     await page.waitForURL('**/spc');
  28 | 
  29 |     // Hard refresh
  30 |     await page.reload({ waitUntil: 'networkidle' });
  31 | 
  32 |     // Ensure we are STILL on spc
  33 |     expect(page.url()).toContain('/spc');
  34 |   });
  35 | 
  36 |   test('Interviewer page survives hard refresh', async ({ page }) => {
  37 |     await page.goto('/interviewer/login');
  38 |     await page.fill('input[type="text"]', 'Interviewer A');
  39 |     await page.fill('input[type="password"]', 'password123');
  40 |     await page.click('button[type="submit"]');
  41 | 
  42 |     await page.waitForTimeout(2000);
  43 |     await page.screenshot({ path: 'C:/Users/tarun/.gemini/antigravity-ide/brain/66183973-65f1-426d-bb87-ef9fead48d8e/hydration_interviewer_debug.png', fullPage: true });
  44 | 
> 45 |     await page.waitForURL('**/interviewer');
     |                ^ Error: page.waitForURL: Test timeout of 30000ms exceeded.
  46 | 
  47 |     // Hard refresh
  48 |     await page.reload({ waitUntil: 'networkidle' });
  49 | 
  50 |     // Ensure we are STILL on interviewer
  51 |     expect(page.url()).toContain('/interviewer');
  52 |   });
  53 | });
  54 | 
```