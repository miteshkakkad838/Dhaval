// tests/admin/login.spec.js
const { test, expect } = require('@playwright/test');

const USERNAME = process.env.POS_USERNAME;
const PASSWORD = process.env.POS_PASSWORD;

// A login test must run WITHOUT the saved auth state — otherwise the chromium project's
// storageState logs us straight into the dashboard and there is no login form to drive.
// Override to a clean (logged-out) context for this file. SLOWMO (ms) is optional and only
// used to make a headed run watchable; it defaults to 0 (normal speed). Must be top-level
// (Playwright forbids launchOptions in test.use inside a describe group).
test.use({
  storageState: { cookies: [], origins: [] },
  launchOptions: { slowMo: Number(process.env.SLOWMO) || 0 },
});

test.describe('POS Login', () => {

  test('should login with valid credentials', async ({ page }) => {
    await page.goto('/admin');                        // opens your POS login page
    await page.fill('[name="username"]', USERNAME);   // type username
    await page.fill('[name="password"]', PASSWORD);   // type password
    await page.click('button[type="submit"]');        // click Login
    // The QA server's post-login redirect can take several seconds (the Login button stays
    // disabled while the submit is in flight). Default toHaveURL timeout is only 5s; match the
    // 15s wait proven in auth.setup.js so a slow-but-successful login isn't a false failure.
    await expect(page).toHaveURL('/admin/dashboard', { timeout: 15000 }); // verify it went to dashboard
  });

   // test('should show error for wrong password', async ({ page }) => {
    // await page.goto('/admin');
    // await page.fill('[name="username"]', 'admin');
    // await page.fill('[name="password"]', 'wrongpass');
    // await page.click('button[type="submit"]');
    // await expect(page.locator('.error-message')).toBeVisible();
  // });

});