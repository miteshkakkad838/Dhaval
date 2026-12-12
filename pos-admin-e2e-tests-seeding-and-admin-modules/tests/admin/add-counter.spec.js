// tests/admin/add-counter.spec.js
// Module: Account Setup → Company Structure → Counters → Add New
// URL: https://posqa.artisanscloud.com.my/admin/counters/create

const { test, expect } = require('@playwright/test');
const { CounterPage } = require('../../pages/admin/CounterPage');

// ─── Test Data ──────────────────────────────────────────────────────────────

// Unique "Brandelier Premium Store" substring avoids the en-dash in the full
// option text ("Brandelier Premium Store – Ahmedabad") while still matching it.
const LOCATION = 'Brandelier Premium Store';

// Each test mints its own unique values so tests stay independent.
const unique = (prefix) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

// ─── Hooks ───────────────────────────────────────────────────────────────────

test.beforeEach(async ({ page }) => {
  // Block the notification APIs so the Notifications modal never auto-opens
  await page.route('**/admin/fetch-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) })
  );
  await page.route('**/admin/fetch-read-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) })
  );

  await page.goto('/admin/counters/create');
  await page.waitForLoadState('networkidle');

  // Fallback: dismiss modal if it somehow still appeared
  const dialog = page.locator('[role="dialog"]');
  if (await dialog.isVisible({ timeout: 1000 }).catch(() => false)) {
    await page.locator('[role="dialog"] button:has-text("Close")').first().click().catch(() => {});
    await dialog.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
  }
});

// ─── Test Suite ───────────────────────────────────────────────────────────────

test.describe('Counters → Add New Counter', () => {

  // ── TC-CNT-001 ─────────────────────────────────────────────────
  test('TC-CNT-001 | Should create counter with required fields only (Code auto-generated)', async ({ page }) => {
    const counterPage = new CounterPage(page);
    const name = unique('Counter Auto');

    await counterPage.fillName(name);
    // Code left blank → server should auto-generate it
    await counterPage.selectLocation(LOCATION);
    await counterPage.submit();

    await counterPage.expectCreated();

    // Re-open the created counter and confirm a code was auto-generated
    await counterPage.gotoEditByTerm(name);
    await expect(counterPage.codeField).toHaveValue(/.+/);
  });

  // ── TC-CNT-002 ─────────────────────────────────────────────────
  test('TC-CNT-002 | Should create counter with all fields filled and both toggles ON', async ({ page }) => {
    const counterPage = new CounterPage(page);
    const name = unique('Counter Full');
    const code = unique('CNT');

    await counterPage.fillName(name);
    await counterPage.fillCode(code);
    await counterPage.selectLocation(LOCATION);
    await counterPage.toggleIsLocked();        // OFF → ON
    await counterPage.toggleIsSelfCheckout();  // OFF → ON
    // Status stays ON (default)
    await counterPage.submit();

    await counterPage.expectCreated();

    // Re-open and confirm both toggles persisted as ON
    await counterPage.gotoEditByTerm(name);
    await expect(counterPage.isLockedToggle).toBeChecked();
    await expect(counterPage.isSelfCheckoutToggle).toBeChecked();
  });

  // ── TC-CNT-003 ─────────────────────────────────────────────────
  test('TC-CNT-003 | Submitting with Name empty should show validation error and not navigate', async ({ page }) => {
    const counterPage = new CounterPage(page);

    // Name left empty
    await counterPage.fillCode(unique('CNT'));
    await counterPage.selectLocation(LOCATION);
    await counterPage.submit();

    await expect(counterPage.validationErrors.first()).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/counters\/create/);
  });

  // ── TC-CNT-004 ─────────────────────────────────────────────────
  test('TC-CNT-004 | Submitting with Location empty should show validation error', async ({ page }) => {
    const counterPage = new CounterPage(page);

    await counterPage.fillName(unique('Counter NoLoc'));
    await counterPage.fillCode(unique('CNT'));
    // Location left empty
    await counterPage.submit();

    await expect(counterPage.validationErrors.first()).toBeVisible();
    await expect(page).toHaveURL(/\/admin\/counters\/create/);
  });

  // ── TC-CNT-005 ─────────────────────────────────────────────────
  test('TC-CNT-005 | Cancel should discard data and return to the Counters list', async ({ page }) => {
    const counterPage = new CounterPage(page);

    await counterPage.fillName('Discarded Counter');
    await counterPage.fillCode('DISCARD-001');
    await counterPage.cancel();

    // Should leave the create page and land on the counters list
    await expect(page).toHaveURL(/\/admin\/counters(\?.*)?$/);
  });

  // ── TC-CNT-006 ─────────────────────────────────────────────────
  test('TC-CNT-006 | Default toggle states on load (Locked OFF, Self Checkout OFF, Status ON)', async ({ page }) => {
    const counterPage = new CounterPage(page);

    await expect(counterPage.isLockedToggle).not.toBeChecked();
    await expect(counterPage.isSelfCheckoutToggle).not.toBeChecked();
    await expect(counterPage.statusToggle).toBeChecked();
  });

  // ── TC-CNT-007 ─────────────────────────────────────────────────
  test('TC-CNT-007 | Creating with Status OFF should save the counter as inactive', async ({ page }) => {
    const counterPage = new CounterPage(page);
    const name = unique('Counter Inactive');
    const code = unique('CNT-INACTIVE');

    await counterPage.fillName(name);
    await counterPage.fillCode(code);
    await counterPage.selectLocation(LOCATION);
    await counterPage.toggleStatus(); // ON → OFF
    await counterPage.submit();

    await counterPage.expectCreated();

    // Re-open and confirm the status persisted as OFF (inactive)
    await counterPage.gotoEditByTerm(name);
    await expect(counterPage.statusToggle).not.toBeChecked();
  });

  // ── TC-CNT-008 ─────────────────────────────────────────────────
  test('TC-CNT-008 | Duplicate Code entered manually should show validation error', async ({ page }) => {
    const counterPage = new CounterPage(page);
    const duplicateCode = unique('DUP');

    // First: create a counter so the code exists (should redirect to list)
    await counterPage.fillName(unique('Counter Dup A'));
    await counterPage.fillCode(duplicateCode);
    await counterPage.selectLocation(LOCATION);
    await counterPage.submit();
    await counterPage.expectCreated();

    // Back to the create page for a second attempt with the SAME code
    await page.goto('/admin/counters/create');
    await page.waitForLoadState('networkidle');
    const dialog = page.locator('[role="dialog"]');
    if (await dialog.isVisible({ timeout: 1000 }).catch(() => false)) {
      await page.locator('[role="dialog"] button:has-text("Close")').first().click().catch(() => {});
      await dialog.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
    }

    await counterPage.fillName(unique('Counter Dup B'));
    await counterPage.fillCode(duplicateCode);
    await counterPage.selectLocation(LOCATION);
    await counterPage.submit();
    await page.waitForTimeout(2000);

    // Duplicate must be rejected: stays on /create and/or shows an error
    const stillOnCreate = /\/create/.test(page.url());
    const hasError = await counterPage.validationErrors.first().isVisible().catch(() => false);
    const hasToast = await counterPage.errorToast.isVisible().catch(() => false);

    expect(stillOnCreate || hasError || hasToast).toBeTruthy();
  });

  // ── TC-CNT-009 ─────────────────────────────────────────────────
  test('TC-CNT-009 | Newly created counter should appear in the list with correct values', async ({ page }) => {
    const counterPage = new CounterPage(page);
    const name = unique('Counter Listed');
    const code = unique('CNT-LIST');

    await counterPage.fillName(name);
    await counterPage.fillCode(code);
    await counterPage.selectLocation(LOCATION);
    await counterPage.submit();
    await counterPage.expectCreated();

    // Search the list and assert the row shows the correct name, code and location
    const row = await counterPage.findInList(code);
    await expect(row).toBeVisible();
    await expect(row).toContainText(name);
    await expect(row).toContainText(code);
    await expect(row).toContainText('Ahmedabad'); // from "Brandelier Premium Store – Ahmedabad"
  });

});
