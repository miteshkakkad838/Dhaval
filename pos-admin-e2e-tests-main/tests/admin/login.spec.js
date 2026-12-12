// tests/admin/login.spec.js
const { test, expect } = require('@playwright/test');

const USERNAME = process.env.POS_USERNAME;
const PASSWORD = process.env.POS_PASSWORD;

test.describe('POS Login', () => {

  test('should login with valid credentials', async ({ page }) => {
    await page.goto('/admin');                        // opens your POS login page
    await page.fill('[name="username"]', USERNAME);   // type username
    await page.fill('[name="password"]', PASSWORD);   // type password
    await page.click('button[type="submit"]');        // click Login
    await expect(page).toHaveURL('/admin/dashboard');       // verify it went to dashboard
  });

   // test('should show error for wrong password', async ({ page }) => {
    // await page.goto('/admin');
    // await page.fill('[name="username"]', 'admin');
    // await page.fill('[name="password"]', 'wrongpass');
    // await page.click('button[type="submit"]');
    // await expect(page.locator('.error-message')).toBeVisible();
  // });

});