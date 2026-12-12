// @ts-check
// tests/stock-take/global.setup.js
//
// Log in once, save the storage state, and fail loudly about anything the run
// cannot proceed without.
//
// This runs before every other project. It deliberately checks the environment
// up front: a missing BASE_URL or password should stop the run here with one
// clear message, not surface as 139 mystery failures.

const { test: setup, expect } = require('@playwright/test');
const fs = require('fs');
const path = require('path');
const { LoginPage } = require('../../src/pages/LoginPage');
const { ENV, hasAccount, pendingCatalogue } = require('../../src/config/testData');
const {
  pendingSelectors,
  pendingRoutes,
  pendingEndpoints,
  selectorCount,
} = require('../../src/config/selectors');
const { STORAGE_STATE } = require('../../src/config/paths');

setup('authenticate and save storage state', async ({ page }) => {
  const missing = [
    !ENV.baseUrl && 'BASE_URL',
    !ENV.username && 'POS_USERNAME',
    !ENV.password && 'POS_PASSWORD',
  ].filter(Boolean);

  if (missing.length) {
    throw new Error(
      `Cannot start: missing .env value(s): ${missing.join(', ')}.\n` +
        `Copy .env.example to .env and fill them in.`,
    );
  }

  // Visibility, not gating: these are P3 work, and the run should say so once
  // rather than have every spec discover it separately.
  const selectors = pendingSelectors();
  const routes = pendingRoutes();
  const endpoints = pendingEndpoints();
  const catalogue = pendingCatalogue();
  if (selectors.length || routes.length || endpoints.length || catalogue.length) {
    console.log(
      [
        '',
        '  ⚠ Scaffold not yet complete (phase P3):',
        `      selectors unfilled : ${selectors.length}/${selectorCount()}`,
        `      routes unfilled    : ${routes.length}`,
        `      endpoints unfilled : ${endpoints.length}`,
        `      catalogue unfilled : ${catalogue.length}`,
        '    Failures citing SELECTOR_NOT_CONFIGURED / DATA_NOT_CONFIGURED are',
        '    scaffold gaps, not product defects. The reporter separates them.',
        '',
      ].join('\n'),
    );
  }

  for (const kind of ['second', 'readonly', 'noperm']) {
    if (!hasAccount(/** @type {'second'|'readonly'|'noperm'} */ (kind))) {
      console.log(`  ⚠ No ${kind} account configured — @needs-account cases will fail as blocked.`);
    }
  }

  const login = new LoginPage(page);
  await login.loginAndVerify(ENV.username, ENV.password);

  fs.mkdirSync(path.dirname(STORAGE_STATE), { recursive: true });
  await page.context().storageState({ path: STORAGE_STATE });
  expect(fs.existsSync(STORAGE_STATE)).toBe(true);
});
