// tests/admin/add-cashier.spec.js
// Module: Account Setup → User Management → Cashiers → Add New Cashier
// URL: https://posqa.artisanscloud.com.my/admin/cashiers/create
//
// ─── Read this before running ────────────────────────────────────────────────
// A cashier CANNOT be deleted through the admin UI (row actions are Edit and
// Change Pin only), and the server enforces ONE CASHIER PER EMPLOYEE
// ("The employee id has already been taken."). So every passing create-test
// permanently consumes one employee.
//
// This run consumes 5 employees: TC-CSH-001, -002, -003 and the two
// known-defect tests (-014, -015). The suite draws from the seeded pool
// E080227011…E080227100 and skips anyone who is already a cashier, so it stays
// rerunnable until that pool is exhausted (~17 runs from a full pool).
//
// Expected messages below are the server's own wording, captured from the live
// form — not guesses.

const { test, expect } = require('@playwright/test');
const { CashierPage } = require('../../pages/admin/CashierPage');

// ─── Test Data ──────────────────────────────────────────────────────────────

const GROUP = 'Front Desk Cashiers';
const LOCATION_A = 'Test Store Mandatory';
const LOCATION_B = 'Check Save CHK-1782811097689';

// The seeded employee pool this suite draws from (scripts/seed-employees.js).
const POOL_PREFIX = 'E080227';
const POOL_FIRST = 11;   // 001–010 were promoted to cashiers during seeding
const POOL_LAST = 100;

const staffIdOf = (n) => `${POOL_PREFIX}${String(n).padStart(3, '0')}`;

/**
 * seed-employees.js sets `active: n % 5 !== 0`, so every 5th seeded employee is
 * inactive. TC-CSH-003 needs one of those deliberately.
 */
const isSeededInactive = (n) => n % 5 === 0;

const unique = (prefix) => `${prefix}.${Date.now()}.${Math.floor(Math.random() * 1000)}`.toLowerCase();

// ─── Employee pool ───────────────────────────────────────────────────────────

/**
 * Staff ids from the seeded pool that are not yet cashiers, in ascending order.
 *
 * Each create-test claims a FIXED slot in this list rather than "the next free
 * one", so two parallel workers computing the same list still pick different
 * employees instead of colliding on one.
 */
async function freeEmployees(page, { inactive = false } = {}) {
  await page.goto('/admin/cashiers');
  await page.waitForLoadState('networkidle').catch(() => {});

  // Show every cashier in one read so the "already taken" set is complete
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
 * Submit, then wait until the form has actually resolved — either it navigated
 * to the list or a message appeared. Without this an assertion can read the
 * page while the request is still in flight and see "still on /create", which
 * makes a rejection-check pass for the wrong reason.
 */
async function submitAndSettle(cashier, page) {
  await cashier.submit();
  // Kept well under Playwright's 30s test timeout: when the browser's own
  // `required` blocks submit, NEITHER branch ever resolves, and a 30s race here
  // would consume the whole test budget before any assertion ran.
  await Promise.race([
    page.waitForURL(/\/admin\/cashiers(\?.*)?$/, { timeout: 8000 }).then(() => 'created'),
    cashier.validationMessages.first().waitFor({ state: 'visible', timeout: 8000 }).then(() => 'rejected'),
  ]).catch(() => 'blocked-natively');
  await page.waitForTimeout(400);
}

/**
 * First cell of the first list row, once the table holds real data.
 * The grid paints skeleton rows with empty cells first, so waiting on
 * `tbody tr` alone returns "" .
 */
async function firstListCell(page, columnIndex = 0) {
  const cell = page.locator('tbody tr td').nth(columnIndex);
  await expect(cell).not.toHaveText('', { timeout: 30000 });
  return (await cell.innerText()).trim();
}

/** Fill every required field, leaving Code blank (it is optional). */
async function fillRequired(cashier, { staffId, username, pin = '1234', locations = [LOCATION_A] }) {
  await cashier.selectEmployeeByStaffId(staffId);
  await cashier.fillUsername(username);
  await cashier.fillPin(pin);
  await cashier.selectCashierGroup(GROUP);
  await cashier.selectLocations(locations);
}

// ─── Hooks ───────────────────────────────────────────────────────────────────

test.beforeEach(async ({ page }) => {
  // Block the notification APIs so the Notifications modal never auto-opens
  await page.route('**/admin/fetch-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) })
  );
  await page.route('**/admin/fetch-read-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) })
  );
});

async function openCreateForm(page) {
  await page.goto('/admin/cashiers/create');
  await page.waitForLoadState('networkidle').catch(() => {});
  const dialog = page.locator('[role="dialog"]');
  if (await dialog.isVisible({ timeout: 1000 }).catch(() => false)) {
    await page.locator('[role="dialog"] button:has-text("Close")').first().click().catch(() => {});
    await dialog.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
  }
}

// ─── Test Suite ───────────────────────────────────────────────────────────────

test.describe('Cashiers → Add New Cashier', () => {

  // ── TC-CSH-001 ─────────────────────────────────────────────────
  test('TC-CSH-001 | Should create a cashier with required fields only', async ({ page }) => {
    const cashier = new CashierPage(page);
    const staffId = (await freeEmployees(page))[0];
    expect(staffId, 'no un-used employee left in the seeded pool').toBeTruthy();

    const username = unique('qa.cashier.req');
    await openCreateForm(page);
    await fillRequired(cashier, { staffId, username });
    await cashier.submit();

    await cashier.expectCreated();

    // The new cashier is findable and carries the values we set
    const row = await cashier.findInList(username);
    await expect(row).toBeVisible();
    await expect(row).toContainText(staffId);
    await expect(row).toContainText(LOCATION_A);
  });

  // ── TC-CSH-002 ─────────────────────────────────────────────────
  test('TC-CSH-002 | Should create a cashier with an explicit Code and multiple Locations', async ({ page }) => {
    const cashier = new CashierPage(page);
    const staffId = (await freeEmployees(page))[1];
    expect(staffId, 'no un-used employee left in the seeded pool').toBeTruthy();

    const username = unique('qa.cashier.full');
    const code = `CSH${Date.now().toString().slice(-7)}`;

    await openCreateForm(page);
    await cashier.selectEmployeeByStaffId(staffId);
    await cashier.fillUsername(username);
    await cashier.fillCode(code);
    await cashier.fillPin('4321');
    await cashier.selectCashierGroup(GROUP);
    await cashier.selectLocations([LOCATION_A, LOCATION_B]);
    await cashier.submit();

    await cashier.expectCreated();

    // Both locations persisted, and the explicit code was kept
    const row = await cashier.findInList(username);
    await expect(row).toContainText(code);
    await expect(row).toContainText(LOCATION_A);
    await expect(row).toContainText(LOCATION_B);
  });

  // ── TC-CSH-003 ─────────────────────────────────────────────────
  // Deliberate contrast with Promoters, where an inactive employee is accepted
  // by the form and then silently not saved. Cashiers must not do that.
  test('TC-CSH-003 | An inactive employee should still be usable, and flagged Inactive', async ({ page }) => {
    const cashier = new CashierPage(page);
    const staffId = (await freeEmployees(page, { inactive: true }))[0];
    expect(staffId, 'no un-used INACTIVE employee left in the seeded pool').toBeTruthy();

    const username = unique('qa.cashier.inactive');
    await openCreateForm(page);
    await fillRequired(cashier, { staffId, username });
    await cashier.submit();

    await cashier.expectCreated();

    // It must genuinely exist — not merely have redirected as if it saved
    const row = await cashier.findInList(username);
    await expect(row).toBeVisible();
    await expect(row).toContainText(staffId);
    await expect(row).toContainText('Inactive');
  });

  // ── TC-CSH-004 ─────────────────────────────────────────────────
  test('TC-CSH-004 | Submitting without an Employee should be rejected', async ({ page }) => {
    const cashier = new CashierPage(page);
    await openCreateForm(page);

    await cashier.fillUsername(unique('qa.cashier.noemp'));
    await cashier.fillPin('1234');
    await cashier.selectCashierGroup(GROUP);
    await cashier.selectLocations([LOCATION_A]);
    await submitAndSettle(cashier, page);

    await expect(cashier.validationMessages
      .filter({ hasText: /employee id field is required/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/cashiers\/create/);
  });

  // ── TC-CSH-005 ─────────────────────────────────────────────────
  // Username and PIN rely on the browser's own `required` attribute, which
  // shows a native bubble and puts NOTHING in the DOM — so the only evidence
  // of rejection is that the form never left /create and nothing was saved.
  test('TC-CSH-005 | Submitting without a Username should be rejected', async ({ page }) => {
    const cashier = new CashierPage(page);
    const staffId = (await freeEmployees(page))[2];
    await openCreateForm(page);

    await cashier.selectEmployeeByStaffId(staffId);
    await cashier.fillPin('1234');
    await cashier.selectCashierGroup(GROUP);
    await cashier.selectLocations([LOCATION_A]);
    await submitAndSettle(cashier, page);

    await expect(page).toHaveURL(/\/admin\/cashiers\/create/);
    expect(await page.locator('form :invalid').count(),
      'the browser should be blocking submit on the empty Username').toBeGreaterThan(0);
  });

  // ── TC-CSH-006 ─────────────────────────────────────────────────
  test('TC-CSH-006 | Submitting without a PIN should be rejected', async ({ page }) => {
    const cashier = new CashierPage(page);
    const staffId = (await freeEmployees(page))[2];
    await openCreateForm(page);

    await cashier.selectEmployeeByStaffId(staffId);
    await cashier.fillUsername(unique('qa.cashier.nopin'));
    await cashier.selectCashierGroup(GROUP);
    await cashier.selectLocations([LOCATION_A]);
    await submitAndSettle(cashier, page);

    await expect(page).toHaveURL(/\/admin\/cashiers\/create/);
    expect(await page.locator('form :invalid').count(),
      'the browser should be blocking submit on the empty PIN').toBeGreaterThan(0);
  });

  // ── TC-CSH-007 ─────────────────────────────────────────────────
  test('TC-CSH-007 | A PIN shorter than 4 characters should be rejected', async ({ page }) => {
    const cashier = new CashierPage(page);
    const staffId = (await freeEmployees(page))[2];
    await openCreateForm(page);

    await fillRequired(cashier, { staffId, username: unique('qa.cashier.pin3'), pin: '123' });
    await submitAndSettle(cashier, page);

    await expect(cashier.validationMessages
      .filter({ hasText: /pin field must be at least 4 characters/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/cashiers\/create/);
  });

  // ── TC-CSH-008 ─────────────────────────────────────────────────
  test('TC-CSH-008 | A PIN longer than 4 characters should be rejected', async ({ page }) => {
    const cashier = new CashierPage(page);
    const staffId = (await freeEmployees(page))[2];
    await openCreateForm(page);

    await fillRequired(cashier, { staffId, username: unique('qa.cashier.pin5'), pin: '12345' });
    await submitAndSettle(cashier, page);

    await expect(cashier.validationMessages
      .filter({ hasText: /pin field must not be greater than 4 characters/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/cashiers\/create/);
  });

  // ── TC-CSH-009 ─────────────────────────────────────────────────
  test('TC-CSH-009 | A PIN that does not match Confirm PIN should be rejected', async ({ page }) => {
    const cashier = new CashierPage(page);
    const staffId = (await freeEmployees(page))[2];
    await openCreateForm(page);

    await cashier.selectEmployeeByStaffId(staffId);
    await cashier.fillUsername(unique('qa.cashier.mismatch'));
    await cashier.pinField.fill('1234');
    await cashier.pinConfirmationField.fill('4321');
    await cashier.selectCashierGroup(GROUP);
    await cashier.selectLocations([LOCATION_A]);
    await submitAndSettle(cashier, page);

    await expect(cashier.validationMessages
      .filter({ hasText: /pin field confirmation does not match/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/cashiers\/create/);
  });

  // ── TC-CSH-010 ─────────────────────────────────────────────────
  test('TC-CSH-010 | Submitting without a Cashier Group should be rejected', async ({ page }) => {
    const cashier = new CashierPage(page);
    const staffId = (await freeEmployees(page))[2];
    await openCreateForm(page);

    await cashier.selectEmployeeByStaffId(staffId);
    await cashier.fillUsername(unique('qa.cashier.nogroup'));
    await cashier.fillPin('1234');
    await cashier.selectLocations([LOCATION_A]);
    await submitAndSettle(cashier, page);

    await expect(cashier.validationMessages
      .filter({ hasText: /cashier group id field is required/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/cashiers\/create/);
  });

  // ── TC-CSH-011 ─────────────────────────────────────────────────
  test('TC-CSH-011 | Submitting without a Location should be rejected', async ({ page }) => {
    const cashier = new CashierPage(page);
    const staffId = (await freeEmployees(page))[2];
    await openCreateForm(page);

    await cashier.selectEmployeeByStaffId(staffId);
    await cashier.fillUsername(unique('qa.cashier.noloc'));
    await cashier.fillPin('1234');
    await cashier.selectCashierGroup(GROUP);
    await submitAndSettle(cashier, page);

    await expect(cashier.validationMessages
      .filter({ hasText: /location ids field is required/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/cashiers\/create/);
  });

  // ── TC-CSH-012 ─────────────────────────────────────────────────
  test('TC-CSH-012 | An employee who is already a cashier should be rejected', async ({ page }) => {
    const cashier = new CashierPage(page);

    // Reuse an employee the list already shows, so this test creates nothing
    await page.goto('/admin/cashiers');
    const existingStaffId = await firstListCell(page, 0);
    expect(existingStaffId, 'expected at least one existing cashier').toBeTruthy();

    await openCreateForm(page);
    await fillRequired(cashier, {
      staffId: existingStaffId,
      username: unique('qa.cashier.dupemp'),
    });
    await submitAndSettle(cashier, page);

    await expect(cashier.validationMessages
      .filter({ hasText: /employee id has already been taken/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/cashiers\/create/);
  });

  // ── TC-CSH-013 ─────────────────────────────────────────────────
  test('TC-CSH-013 | A duplicate Username should be rejected', async ({ page }) => {
    const cashier = new CashierPage(page);

    // Borrow a username already in the list, so this test creates nothing
    await page.goto('/admin/cashiers');
    const existingUsername = await firstListCell(page, 3);
    expect(existingUsername, 'expected at least one existing cashier username').toBeTruthy();

    const staffId = (await freeEmployees(page))[2];
    await openCreateForm(page);
    await fillRequired(cashier, { staffId, username: existingUsername });
    await submitAndSettle(cashier, page);

    await expect(cashier.validationMessages
      .filter({ hasText: /username already exists/i }).first()).toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/cashiers\/create/);
  });

  // ── TC-CSH-014 ── KNOWN DEFECT ─────────────────────────────────
  // The Code placeholder reads "e.g. ABC123 (auto-generated if empty)", but a
  // blank Code is saved blank — in the list AND on the edit form. Counter Code
  // and employee Card Number both DO auto-generate, so this is inconsistent.
  // Marked expected-to-fail so it reports when the product is fixed.
  test('TC-CSH-014 | Code left blank should be auto-generated', async ({ page }) => {
    test.fail();
    const cashier = new CashierPage(page);
    const staffId = (await freeEmployees(page))[3];
    expect(staffId, 'no un-used employee left in the seeded pool').toBeTruthy();

    const username = unique('qa.cashier.autocode');
    await openCreateForm(page);
    await fillRequired(cashier, { staffId, username });  // Code deliberately blank
    await cashier.submit();
    await cashier.expectCreated();

    const row = await cashier.findInList(username);
    const code = (await row.locator('td').nth(4).innerText()).trim();
    expect(code, 'Cashier Code should have been auto-generated').not.toBe('');
  });

  // ── TC-CSH-015 ── KNOWN DEFECT ─────────────────────────────────
  // The field is labelled "PIN (4 digits)" and the server checks LENGTH only,
  // so a 4-letter PIN such as "abcd" is accepted and saved. Marked
  // expected-to-fail so it reports when the product enforces digits.
  test('TC-CSH-015 | A non-numeric PIN should be rejected', async ({ page }) => {
    test.fail();
    const cashier = new CashierPage(page);
    const staffId = (await freeEmployees(page))[4];
    expect(staffId, 'no un-used employee left in the seeded pool').toBeTruthy();

    await openCreateForm(page);
    await fillRequired(cashier, { staffId, username: unique('qa.cashier.alphapin'), pin: 'abcd' });
    await submitAndSettle(cashier, page);

    // Assert on where we ended up, not on a snapshot taken mid-request: a bare
    // "still on /create" check passes while the POST is merely in flight.
    await expect(page, 'a PIN of letters should not have been accepted')
      .toHaveURL(/\/admin\/cashiers\/create/);
  });

  // ── TC-CSH-016 ─────────────────────────────────────────────────
  test('TC-CSH-016 | Cancel should discard the form and return to the Cashiers list', async ({ page }) => {
    const cashier = new CashierPage(page);
    await openCreateForm(page);

    await cashier.fillUsername('discarded.cashier');
    await cashier.fillPin('1234');
    await cashier.cancel();

    await expect(page).toHaveURL(/\/admin\/cashiers(\?.*)?$/);
    // and nothing was created
    await cashier.searchList('discarded.cashier');
    await expect(page.locator('tbody tr', { hasText: 'discarded.cashier' })).toHaveCount(0);
  });

});
