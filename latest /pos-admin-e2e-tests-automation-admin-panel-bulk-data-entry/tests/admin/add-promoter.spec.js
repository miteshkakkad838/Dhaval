// tests/admin/add-promoter.spec.js
// Module: Account Setup → User Management → Promoters → Add New Promoter
// URL: https://posqa.artisanscloud.com.my/admin/promoters/create
//
// ─── Read this before running ────────────────────────────────────────────────
// A promoter CANNOT be deleted through the admin UI (row actions are Edit and
// Change Password only), and the server enforces ONE PROMOTER PER EMPLOYEE
// ("The employee id has already been taken."). Every passing create-test
// permanently consumes one employee.
//
// This run consumes 3 employees: TC-PRM-001, -002 and the known-defect -012.
//
// The pool is drawn from the seeded employees E080227011…E080227100, minus
// anyone the Promoters list shows. NOTE that list is not a complete picture —
// see TC-PRM-012: a promoter whose employee is inactive is created but never
// listed, so its employee id is consumed invisibly. That is why the
// inactive-employee test walks candidates until it finds an unconsumed one.
//
// Expected messages are the server's own wording, captured from the live form.

const { test, expect } = require('@playwright/test');
const { PromoterPage } = require('../../pages/admin/PromoterPage');

// ─── Test Data ──────────────────────────────────────────────────────────────

const GROUP = 'Fast Fashion Promoters';
const LOCATION_A = 'Test Store Mandatory';
const LOCATION_B = 'Check Save CHK-1782811097689';
const VALID_PASSWORD = 'Password@123';

const POOL_PREFIX = 'E080227';
const POOL_FIRST = 11;
const POOL_LAST = 100;

const staffIdOf = (n) => `${POOL_PREFIX}${String(n).padStart(3, '0')}`;

/** seed-employees.js sets `active: n % 5 !== 0` — every 5th seeded employee is inactive. */
const isSeededInactive = (n) => n % 5 === 0;

const unique = (prefix) => `${prefix}.${Date.now()}.${Math.floor(Math.random() * 1000)}`.toLowerCase();

// ─── Helpers ─────────────────────────────────────────────────────────────────

/** Seeded staff ids the Promoters list does not already show, ascending. */
async function freeEmployees(page, { inactive = false } = {}) {
  await page.goto('/admin/promoters');
  await page.waitForLoadState('networkidle').catch(() => {});

  const sizeToggle = page.locator('button.dropdown-toggle').filter({ hasText: /^\s*\d+\s*$/ }).first();
  if (await sizeToggle.count()) {
    await sizeToggle.click().catch(() => {});
    await page.waitForTimeout(1000);
    const sizes = page.locator('.dropdown-menu a, .dropdown-menu button, [role="menu"] a, [role="menu"] button')
      .filter({ hasText: /^\s*\d+\s*$/ });
    const n = await sizes.count();
    if (n) { await sizes.nth(n - 1).click().catch(() => {}); await page.waitForTimeout(3000); }
  }

  const taken = new Set(await page.evaluate(() =>
    [...document.querySelectorAll('tbody tr')].map((r) => (r.querySelector('td')?.innerText || '').trim())));

  const free = [];
  for (let n = POOL_FIRST; n <= POOL_LAST; n += 1) {
    if (isSeededInactive(n) !== inactive) continue;
    const id = staffIdOf(n);
    if (!taken.has(id)) free.push(id);
  }
  return free;
}

/**
 * Submit and wait for a real outcome. Username and Password are enforced by the
 * browser's own `required`, which produces NO DOM message and no navigation, so
 * a plain "still on /create" read would pass before the app had even responded.
 */
async function submitAndSettle(promoter, page) {
  await promoter.submit();
  await Promise.race([
    page.waitForURL(/\/admin\/promoters(\?.*)?$/, { timeout: 8000 }).then(() => 'created'),
    promoter.validationMessages.first().waitFor({ state: 'visible', timeout: 8000 }).then(() => 'rejected'),
  ]).catch(() => 'blocked-natively');
  await page.waitForTimeout(400);
}

/** First list row's cell, once the grid holds real data (it paints empty skeleton rows first). */
async function firstListCell(page, columnIndex = 0) {
  const cell = page.locator('tbody tr td').nth(columnIndex);
  await expect(cell).not.toHaveText('', { timeout: 30000 });
  return (await cell.innerText()).trim();
}

async function fillRequired(promoter, { staffId, username, password = VALID_PASSWORD, locations = [LOCATION_A] }) {
  await promoter.selectEmployeeByStaffId(staffId);
  await promoter.fillUsername(username);
  await promoter.fillPassword(password);
  await promoter.selectLocations(locations);
}

async function openCreateForm(page) {
  await page.goto('/admin/promoters/create');
  await page.waitForLoadState('networkidle').catch(() => {});
  const dialog = page.locator('[role="dialog"]');
  if (await dialog.isVisible({ timeout: 1000 }).catch(() => false)) {
    await page.locator('[role="dialog"] button:has-text("Close")').first().click().catch(() => {});
    await dialog.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
  }
}

// ─── Hooks ───────────────────────────────────────────────────────────────────

test.beforeEach(async ({ page }) => {
  await page.route('**/admin/fetch-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) })
  );
  await page.route('**/admin/fetch-read-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) })
  );
});

// ─── Test Suite ───────────────────────────────────────────────────────────────

test.describe('Promoters → Add New Promoter', () => {

  // ── TC-PRM-001 ─────────────────────────────────────────────────
  // Promoter Group carries no asterisk on the form; omitting it here proves it
  // really is optional (unlike Cashier Group, which is required).
  test('TC-PRM-001 | Should create a promoter with required fields only, no Promoter Group', async ({ page }) => {
    const promoter = new PromoterPage(page);
    const staffId = (await freeEmployees(page))[0];
    expect(staffId, 'no un-used employee left in the seeded pool').toBeTruthy();

    const username = unique('qa.promoter.req');
    await openCreateForm(page);
    await fillRequired(promoter, { staffId, username });
    await promoter.submit();

    await promoter.expectCreated();

    const row = await promoter.findInList(username);
    await expect(row).toBeVisible();
    await expect(row).toContainText(staffId);
    await expect(row).toContainText(LOCATION_A);
  });

  // ── TC-PRM-002 ─────────────────────────────────────────────────
  test('TC-PRM-002 | Should create a promoter with Code, Group and multiple Locations', async ({ page }) => {
    const promoter = new PromoterPage(page);
    const staffId = (await freeEmployees(page))[1];
    expect(staffId, 'no un-used employee left in the seeded pool').toBeTruthy();

    const username = unique('qa.promoter.full');
    const code = `PRM${Date.now().toString().slice(-7)}`;

    await openCreateForm(page);
    await promoter.selectEmployeeByStaffId(staffId);
    await promoter.fillCode(code);
    await promoter.fillUsername(username);
    await promoter.fillPassword(VALID_PASSWORD);
    await promoter.selectPromoterGroup(GROUP);
    await promoter.selectLocations([LOCATION_A, LOCATION_B]);
    await promoter.submit();

    await promoter.expectCreated();

    const row = await promoter.findInList(username);
    await expect(row).toContainText(LOCATION_A);
    await expect(row).toContainText(LOCATION_B);
    await expect(row).toContainText(GROUP);
  });

  // ── TC-PRM-003 ─────────────────────────────────────────────────
  test('TC-PRM-003 | Submitting without an Employee should be rejected', async ({ page }) => {
    const promoter = new PromoterPage(page);
    await openCreateForm(page);

    await promoter.fillUsername(unique('qa.promoter.noemp'));
    await promoter.fillPassword(VALID_PASSWORD);
    await promoter.selectLocations([LOCATION_A]);
    await submitAndSettle(promoter, page);

    await expect(promoter.validationMessages
      .filter({ hasText: /employee id field is required/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/promoters\/create/);
  });

  // ── TC-PRM-004 ─────────────────────────────────────────────────
  test('TC-PRM-004 | Submitting without a Username should be rejected', async ({ page }) => {
    const promoter = new PromoterPage(page);
    const staffId = (await freeEmployees(page))[2];
    await openCreateForm(page);

    await promoter.selectEmployeeByStaffId(staffId);
    await promoter.fillPassword(VALID_PASSWORD);
    await promoter.selectLocations([LOCATION_A]);
    await submitAndSettle(promoter, page);

    await expect(page).toHaveURL(/\/admin\/promoters\/create/);
    expect(await page.locator('form :invalid').count(),
      'the browser should be blocking submit on the empty Username').toBeGreaterThan(0);
  });

  // ── TC-PRM-005 ─────────────────────────────────────────────────
  test('TC-PRM-005 | Submitting without a Password should be rejected', async ({ page }) => {
    const promoter = new PromoterPage(page);
    const staffId = (await freeEmployees(page))[2];
    await openCreateForm(page);

    await promoter.selectEmployeeByStaffId(staffId);
    await promoter.fillUsername(unique('qa.promoter.nopass'));
    await promoter.selectLocations([LOCATION_A]);
    await submitAndSettle(promoter, page);

    await expect(page).toHaveURL(/\/admin\/promoters\/create/);
    expect(await page.locator('form :invalid').count(),
      'the browser should be blocking submit on the empty Password').toBeGreaterThan(0);
  });

  // ── TC-PRM-006 ─────────────────────────────────────────────────
  test('TC-PRM-006 | A password shorter than 8 characters should be rejected', async ({ page }) => {
    const promoter = new PromoterPage(page);
    const staffId = (await freeEmployees(page))[2];
    await openCreateForm(page);

    await fillRequired(promoter, { staffId, username: unique('qa.promoter.short'), password: 'abc' });
    await submitAndSettle(promoter, page);

    await expect(promoter.validationMessages
      .filter({ hasText: /password field must be at least 8 characters/i }).first())
      .toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/promoters\/create/);
  });

  // ── TC-PRM-007 ─────────────────────────────────────────────────
  test('TC-PRM-007 | A password that does not match Confirm Password should be rejected', async ({ page }) => {
    const promoter = new PromoterPage(page);
    const staffId = (await freeEmployees(page))[2];
    await openCreateForm(page);

    await promoter.selectEmployeeByStaffId(staffId);
    await promoter.fillUsername(unique('qa.promoter.mismatch'));
    await promoter.passwordField.fill(VALID_PASSWORD);
    await promoter.passwordConfirmationField.fill('Different@456');
    await promoter.selectLocations([LOCATION_A]);
    await submitAndSettle(promoter, page);

    await expect(promoter.validationMessages
      .filter({ hasText: /confirmed password does not match/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/promoters\/create/);
  });

  // ── TC-PRM-008 ─────────────────────────────────────────────────
  test('TC-PRM-008 | Submitting without a Location should be rejected', async ({ page }) => {
    const promoter = new PromoterPage(page);
    const staffId = (await freeEmployees(page))[2];
    await openCreateForm(page);

    await promoter.selectEmployeeByStaffId(staffId);
    await promoter.fillUsername(unique('qa.promoter.noloc'));
    await promoter.fillPassword(VALID_PASSWORD);
    await submitAndSettle(promoter, page);

    await expect(promoter.validationMessages
      .filter({ hasText: /location ids field is required/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/promoters\/create/);
  });

  // ── TC-PRM-009 ─────────────────────────────────────────────────
  test('TC-PRM-009 | An employee who is already a promoter should be rejected', async ({ page }) => {
    const promoter = new PromoterPage(page);

    await page.goto('/admin/promoters');
    const existingStaffId = await firstListCell(page, 0);
    expect(existingStaffId, 'expected at least one existing promoter').toBeTruthy();

    await openCreateForm(page);
    await fillRequired(promoter, { staffId: existingStaffId, username: unique('qa.promoter.dupemp') });
    await submitAndSettle(promoter, page);

    await expect(promoter.validationMessages
      .filter({ hasText: /employee id has already been taken/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/promoters\/create/);
  });

  // ── TC-PRM-010 ─────────────────────────────────────────────────
  test('TC-PRM-010 | A duplicate Username should be rejected', async ({ page }) => {
    const promoter = new PromoterPage(page);

    await page.goto('/admin/promoters');
    const existingUsername = await firstListCell(page, 3);
    expect(existingUsername, 'expected at least one existing promoter username').toBeTruthy();

    const staffId = (await freeEmployees(page))[2];
    await openCreateForm(page);
    await fillRequired(promoter, { staffId, username: existingUsername });
    await submitAndSettle(promoter, page);

    await expect(promoter.validationMessages
      .filter({ hasText: /username already exists/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/promoters\/create/);
  });

  // ── TC-PRM-011 ─────────────────────────────────────────────────
  test('TC-PRM-011 | Cancel should discard the form and return to the Promoters list', async ({ page }) => {
    const promoter = new PromoterPage(page);
    await openCreateForm(page);

    await promoter.fillUsername('discarded.promoter');
    await promoter.fillPassword(VALID_PASSWORD);
    await promoter.cancel();

    await expect(page).toHaveURL(/\/admin\/promoters(\?.*)?$/);
    await promoter.searchList('discarded.promoter');
    await expect(page.locator('tbody tr', { hasText: 'discarded.promoter' })).toHaveCount(0);
  });

  // ── TC-PRM-012 ── KNOWN DEFECT ─────────────────────────────────
  // A promoter for an INACTIVE employee is created — the employee id is
  // consumed, and a retry says "The employee id has already been taken." — but
  // the record never appears in the Promoters list or its search, so it cannot
  // be edited or have its password changed. Activating the employee reveals it.
  // Cashiers, by contrast, list such records with an "Inactive" badge.
  // Marked expected-to-fail so it reports when the product surfaces them.
  test('TC-PRM-012 | A promoter for an inactive employee should be visible in the list', async ({ page }) => {
    test.fail();
    // Walks candidates and submits each, so it needs more than the default 30s
    test.setTimeout(180000);
    const promoter = new PromoterPage(page);
    const candidates = await freeEmployees(page, { inactive: true });
    expect(candidates.length, 'no inactive employee candidates left').toBeGreaterThan(0);

    // The list cannot tell us which inactive employees are already consumed
    // (that is the defect), so walk candidates until one is accepted.
    let username = null;
    for (const staffId of candidates.slice(0, 6)) {
      username = unique('qa.promoter.inactive');
      await openCreateForm(page);
      await fillRequired(promoter, { staffId, username });
      await submitAndSettle(promoter, page);

      const taken = await promoter.validationMessages
        .filter({ hasText: /employee id has already been taken/i }).first()
        .isVisible().catch(() => false);
      if (!taken) break;
      username = null;
    }
    expect(username, 'every inactive candidate was already consumed').toBeTruthy();

    // The form behaved exactly as a success, so the record should be listed
    const row = await promoter.findInList(username);
    await expect(row, 'promoter created for an inactive employee should appear in the list')
      .toBeVisible({ timeout: 15000 });
  });

});
