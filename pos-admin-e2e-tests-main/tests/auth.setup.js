// tests/auth.setup.js
// Logs in once and saves cookies/storage so other tests can skip login.

const { test: setup } = require('@playwright/test');

const USERNAME = process.env.POS_USERNAME;
const PASSWORD = process.env.POS_PASSWORD;

setup('authenticate', async ({ page }) => {
  if (!USERNAME || !PASSWORD) {
    throw new Error('Missing POS_USERNAME / POS_PASSWORD. Copy .env.example to .env and fill them in.');
  }

  await page.goto('/admin');
  await page.fill('[name="username"]', USERNAME);
  await page.fill('[name="password"]', PASSWORD);
  await page.click('button[type="submit"]');
  await page.waitForURL('**/admin/dashboard', { timeout: 15000 });
  await page.context().storageState({ path: 'playwright/.auth/user.json' });
});
