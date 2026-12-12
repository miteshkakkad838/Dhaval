// tests/admin/add-department.spec.js
// Module: Inventory → Departments → Add New Department
// URL: https://posqa.artisanscloud.com.my/admin/departments/create
//
// ─── Read this before running ────────────────────────────────────────────────
// Departments CAN be deleted (confirmed through an AlertifyJS dialog), so this
// suite cleans up after itself: every department it creates is named
// `QA Dept …` and removed in afterAll.
//
// Commission Type is a pair of buttons with nothing useful in their markup, so
// the active type is inferred from WHICH FIELD EXISTS:
//   Percentage -> input[name="commission_percentage"]
//   Flat       -> input[name="flat_commission"]
// Switching type REPLACES the field, so the type must be set before the amount.
//
// The create form also persists a draft to localStorage (`department`), the
// same defect as Templates and Seasons — `openCreateForm()` clears it.
//
// Expected messages are the server's own wording, captured from the live form.

const { test, expect } = require('@playwright/test');
const { DepartmentPage } = require('../../pages/admin/DepartmentPage');

// ─── Test Data ──────────────────────────────────────────────────────────────

// Seeded and expected to exist; used for the duplicate checks.
const SEEDED_NAME = 'Womens - Dresses';
const SEEDED_CODE = 'DEPT-WDRS';

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 100)}`;
const createdHere = new Set();
const uniqueName = (p) => { const n = `QA Dept ${p} ${stamp()}`; createdHere.add(n); return n; };
const uniqueCode = (p) => `QD${p}${String(Date.now()).slice(-6)}`.toUpperCase();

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

test.describe('Departments → Add New Department', () => {
  test.describe.configure({ timeout: 120000 });

  // ── TC-DEP-001 ─────────────────────────────────────────────────
  test('TC-DEP-001 | Should create a department with a name only', async ({ page }) => {
    const dept = new DepartmentPage(page);
    const name = uniqueName('NameOnly');

    await dept.openCreateForm();
    await dept.fillName(name);
    await dept.submit();
    await dept.expectCreated();

    const row = await dept.readRow(name);
    expect(row, 'the new department should be in the list').toBeTruthy();
    expect(row.Name).toBe(name);
    expect(row.Code, 'Code should be saved blank when omitted').toBe('');
  });

  // ── TC-DEP-002 ─────────────────────────────────────────────────
  test('TC-DEP-002 | Should create a department with a percentage commission', async ({ page }) => {
    const dept = new DepartmentPage(page);
    const name = uniqueName('Pct');
    const code = uniqueCode('P');

    await dept.openCreateForm();
    await dept.fillDepartment({ name, code, commissionType: 'Percentage', commission: 7.5 });
    await dept.submit();
    await dept.expectCreated();

    const row = await dept.readRow(name);
    expect(row).toBeTruthy();
    expect(row.Code).toBe(code);

    // and it persisted as a percentage department
    await page.goto(row._editUrl);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(1200);
    expect(await dept.commissionType()).toBe('Percentage');
    expect(await dept.percentageField.inputValue()).toBe('7.50');
  });

  // ── TC-DEP-003 ─────────────────────────────────────────────────
  test('TC-DEP-003 | Should create a department with a flat commission', async ({ page }) => {
    const dept = new DepartmentPage(page);
    const name = uniqueName('Flat');
    const code = uniqueCode('F');

    await dept.openCreateForm();
    await dept.fillDepartment({ name, code, commissionType: 'Flat', commission: 25 });
    await dept.submit();
    await dept.expectCreated();

    const row = await dept.readRow(name);
    expect(row).toBeTruthy();

    await page.goto(row._editUrl);
    await page.waitForLoadState('networkidle').catch(() => {});
    await page.waitForTimeout(1200);
    expect(await dept.commissionType(), 'should reopen as a Flat department').toBe('Flat');
    expect(await dept.flatField.inputValue()).toBe('25.00');
  });

  // ── TC-DEP-004 ─────────────────────────────────────────────────
  test('TC-DEP-004 | Submitting without a Name should be rejected', async ({ page }) => {
    const dept = new DepartmentPage(page);
    await dept.openCreateForm();

    await dept.fillCode(uniqueCode('N'));
    await dept.submitAndSettle();

    await expect(page).toHaveURL(/\/admin\/departments\/create/);
    expect(await page.locator('form :invalid').count(),
      'the browser should be blocking submit on the empty Name').toBeGreaterThan(0);
  });

  // ── TC-DEP-005 ─────────────────────────────────────────────────
  test('TC-DEP-005 | A duplicate Name should be rejected', async ({ page }) => {
    const dept = new DepartmentPage(page);
    await dept.openCreateForm();

    await dept.fillDepartment({ name: SEEDED_NAME, code: uniqueCode('D') });
    await dept.submitAndSettle();

    await expect(dept.validationMessages
      .filter({ hasText: /name has already been taken/i }).first()).toBeVisible({ timeout: 30000 });
    await expect(page).toHaveURL(/\/admin\/departments\/create/);
  });

  // ── TC-DEP-006 ─────────────────────────────────────────────────
  test('TC-DEP-006 | A duplicate Code should be rejected', async ({ page }) => {
    const dept = new DepartmentPage(page);
    await dept.openCreateForm();

    await dept.fillDepartment({ name: uniqueName('DupCode'), code: SEEDED_CODE });
    await dept.submitAndSettle();

    await expect(dept.validationMessages
      .filter({ hasText: /code has already been taken/i }).first()).toBeVisible({ timeout: 30000 });
    await expect(page).toHaveURL(/\/admin\/departments\/create/);
  });

  // ── TC-DEP-007 ─────────────────────────────────────────────────
  test('TC-DEP-007 | A commission percentage above 100 should be rejected', async ({ page }) => {
    const dept = new DepartmentPage(page);
    await dept.openCreateForm();

    await dept.fillDepartment({ name: uniqueName('Over'), code: uniqueCode('O'), commission: 150 });
    await dept.submitAndSettle();

    await expect(dept.validationMessages
      .filter({ hasText: /must not be greater than 100/i }).first()).toBeVisible({ timeout: 30000 });
    await expect(page).toHaveURL(/\/admin\/departments\/create/);
  });

  // ── TC-DEP-008 ─────────────────────────────────────────────────
  test('TC-DEP-008 | A negative commission percentage should be rejected', async ({ page }) => {
    const dept = new DepartmentPage(page);
    await dept.openCreateForm();

    await dept.fillDepartment({ name: uniqueName('Neg'), code: uniqueCode('G'), commission: -5 });
    await dept.submitAndSettle();

    await expect(dept.validationMessages
      .filter({ hasText: /must be at least 0/i }).first()).toBeVisible({ timeout: 30000 });
    await expect(page).toHaveURL(/\/admin\/departments\/create/);
  });

  // ── TC-DEP-009 ─────────────────────────────────────────────────
  // The toggle exposes nothing in its markup, so this pins the real contract:
  // the type decides which field exists, and switching replaces it.
  test('TC-DEP-009 | Commission Type should default to Percentage and swap the field when changed', async ({ page }) => {
    const dept = new DepartmentPage(page);
    await dept.openCreateForm();

    expect(await dept.commissionType(), 'Percentage should be the default').toBe('Percentage');
    await expect(dept.percentageField).toHaveCount(1);
    await expect(dept.flatField).toHaveCount(0);

    await dept.setCommissionType('Flat');
    expect(await dept.commissionType()).toBe('Flat');
    await expect(dept.flatField).toHaveCount(1);
    await expect(dept.percentageField, 'the percentage field should be gone').toHaveCount(0);

    await dept.setCommissionType('Percentage');
    expect(await dept.commissionType()).toBe('Percentage');
    await expect(dept.percentageField).toHaveCount(1);
  });

  // ── TC-DEP-010 ─────────────────────────────────────────────────
  test('TC-DEP-010 | Clear Form should reset the entered values', async ({ page }) => {
    const dept = new DepartmentPage(page);
    await dept.openCreateForm();

    await dept.fillDepartment({ name: uniqueName('Clear'), code: uniqueCode('C'), commission: 5 });
    await dept.clearForm();

    await expect(dept.nameField).toHaveValue('');
    await expect(dept.codeField).toHaveValue('');
  });

  // ── TC-DEP-011 ─────────────────────────────────────────────────
  test('TC-DEP-011 | Cancel should discard the form and return to the Departments list', async ({ page }) => {
    const dept = new DepartmentPage(page);
    const name = uniqueName('Cancelled');
    await dept.openCreateForm();

    await dept.fillDepartment({ name, code: uniqueCode('X') });
    await dept.cancel();

    await expect(page).toHaveURL(/\/admin\/departments(\?.*)?$/);
    await dept.searchList(name);
    await expect(page.locator('tbody tr', { hasText: name })).toHaveCount(0);
  });

  // ── TC-DEP-012 ─────────────────────────────────────────────────
  test('TC-DEP-012 | An existing department should be editable', async ({ page }) => {
    const dept = new DepartmentPage(page);
    const name = uniqueName('Edit');
    const code = uniqueCode('E');

    await dept.openCreateForm();
    await dept.fillDepartment({ name, code, commission: 4 });
    await dept.submit();
    await dept.expectCreated();

    const renamed = `${name} Renamed`;
    createdHere.add(renamed);
    await dept.gotoEditByName(name);
    await dept.fillName(renamed);
    await page.locator('button:has-text("Update"), button[type="submit"]').last().click();
    await page.waitForURL(/\/admin\/departments(\?.*)?$/, { timeout: 30000 });

    const row = await dept.readRow(renamed);
    expect(row).toBeTruthy();
    expect(row.Name).toBe(renamed);
    expect(row.Code).toBe(code);
  });

  // ── TC-DEP-013 ─────────────────────────────────────────────────
  test('TC-DEP-013 | Delete should ask for confirmation and remove the department on YES', async ({ page }) => {
    const dept = new DepartmentPage(page);
    const name = uniqueName('Deletable');

    await dept.openCreateForm();
    await dept.fillDepartment({ name, code: uniqueCode('K') });
    await dept.submit();
    await dept.expectCreated();

    const row = await dept.findInList(name);
    await row.locator('button.action-pill--delete').first().click();
    await expect(dept.confirmDialog).toBeVisible({ timeout: 15000 });
    await expect(dept.confirmDialog).toContainText(/are you sure you want to delete/i);
    await dept.confirmYesButton.click();
    await page.waitForTimeout(2500);

    // The app refreshes the list itself after a delete, so an explicit reload
    // here races it and aborts ("maybe frame was detached?"). Navigate instead.
    await dept.gotoList();
    await dept.searchList(name);
    await expect(page.locator('tbody tr', { hasText: name })).toHaveCount(0);
  });

  // ── TC-DEP-014 ─────────────────────────────────────────────────
  test('TC-DEP-014 | Answering NO to the delete confirmation should keep the department', async ({ page }) => {
    const dept = new DepartmentPage(page);
    const name = uniqueName('Kept');

    await dept.openCreateForm();
    await dept.fillDepartment({ name, code: uniqueCode('J') });
    await dept.submit();
    await dept.expectCreated();

    const removed = await dept.deleteByName(name, { confirm: false });
    expect(removed, 'answering NO must not delete the department').toBe(false);

    const row = await dept.readRow(name);
    expect(row).toBeTruthy();
    expect(row.Name).toBe(name);
  });

  // ── TC-DEP-015 ── KNOWN DEFECT ─────────────────────────────────
  // The create form persists a draft to localStorage under the key
  // `department` and restores it — the same defect as the Templates (`template`)
  // and Seasons (`season`) forms. See issues-report.md #58, #62 and #64.
  // Marked expected-to-fail so it reports when the draft is cleared properly.
  test('TC-DEP-015 | An abandoned create form should not reappear on the next visit', async ({ page }) => {
    test.fail();
    const dept = new DepartmentPage(page);
    const leaked = `LEAK-${stamp()}`;

    await dept.openCreateForm();
    await dept.fillCode(leaked);

    await dept.gotoList();
    await page.waitForTimeout(1200);
    await page.goto('/admin/departments/create', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);

    await expect(dept.codeField, 'a fresh create form should be empty').toHaveValue('');
  });

  // ── TC-DEP-016 ─────────────────────────────────────────────────
  test('TC-DEP-016 | The seeded merchandise departments should all be present', async ({ page }) => {
    const dept = new DepartmentPage(page);
    const all = await dept.allDepartments();
    const names = new Set(all.map((d) => d.name));

    for (const expected of [
      'Womens - Dresses', 'Mens - Shirts', 'Kids - Baby', 'Footwear - Trainers',
      'Accessories - Sunglasses', 'Beauty - Skincare', 'Jewellery - Rings',
      'Watches - Luxury Timepieces', 'Bags - Backpacks', 'Sports - Running',
      'Home - Bedding', 'Seasonal - Festive Gifting', 'Services - Alterations',
    ]) {
      expect(names.has(expected), `department "${expected}" should exist`).toBe(true);
    }

    const codes = all.map((d) => d.code).filter(Boolean);
    expect(new Set(codes).size, 'department codes should be unique').toBe(codes.length);
  });

});

// Remove everything this worker created — departments do support delete.
test.afterAll(async ({ browser }) => {
  test.setTimeout(180000);
  const context = await browser.newContext({ storageState: 'playwright/.auth/user.json' });
  const page = await context.newPage();
  try {
    for (const r of ['**/admin/fetch-notifications', '**/admin/fetch-read-notifications']) {
      await page.route(r, (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: '{"data":[],"unread_count":0}' }));
    }
    const dept = new DepartmentPage(page);
    for (const name of createdHere) {
      await dept.deleteByName(name).catch(() => {});
    }
  } catch {
    // best effort — teardown must never fail the run
  } finally {
    await context.close().catch(() => {});
  }
});
