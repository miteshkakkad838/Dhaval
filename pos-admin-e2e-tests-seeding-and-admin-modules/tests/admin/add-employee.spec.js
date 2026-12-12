// tests/admin/add-employee.spec.js
// Module: Account Setup → User Management → Employees → Add New Employee
// URL: https://posqa.artisanscloud.com.my/admin/employees/create

const { test, expect } = require('@playwright/test');
const { EmployeePage } = require('../../pages/admin/EmployeePage');

// ─── Test Data ──────────────────────────────────────────────────────────────
// Values below are real options read off the QA dropdowns.

const JOB_TYPE = 'Full Time';
const DESIGNATION = 'Sales Executive';
const EMPLOYEE_GROUP = 'High Table';
// Substring avoids the en-dash in "Brandelier Premium Store – Ahmedabad".
const LOCATION = 'Brandelier Premium Store';
const COUNTRY = 'Malaysia';
const STATE = 'Kuala Lumpur';

const unique = (prefix) => `${prefix}-${Date.now()}-${Math.floor(Math.random() * 1000)}`;

/** Mobile/staff id/email must not collide with an existing employee */
const uniqueMobile = () => `1${String(Date.now()).slice(-8)}`; // national part, +60 is fixed
const uniqueStaffId = () => `STF${String(Date.now()).slice(-7)}${Math.floor(Math.random() * 90 + 10)}`;
// The server validates the domain, not just the shape — a reserved domain like
// example.com is rejected with "must be a valid email address".
const uniqueEmail = () => `qa.employee.${Date.now()}${Math.floor(Math.random() * 1000)}@gmail.com`;

/** The minimum set of fields the form marks with * */
const requiredData = () => ({
  firstName: unique('QAEmp'),
  mobileNumber: uniqueMobile(),
  jobType: JOB_TYPE,
  designation: DESIGNATION,
  staffId: uniqueStaffId(),
  addressLine1: '12 Jalan Automation',
  areaCode: '50450',
});

// ─── Hooks ───────────────────────────────────────────────────────────────────

test.beforeEach(async ({ page }) => {
  // Block the notification APIs so the Notifications modal never auto-opens
  await page.route('**/admin/fetch-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) })
  );
  await page.route('**/admin/fetch-read-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) })
  );

  await page.goto('/admin/employees/create');
  await page.waitForLoadState('networkidle').catch(() => {});

  // Fallback: dismiss modal if it somehow still appeared
  const dialog = page.locator('[role="dialog"]');
  if (await dialog.isVisible({ timeout: 1000 }).catch(() => false)) {
    await page.locator('[role="dialog"] button:has-text("Close")').first().click().catch(() => {});
    await dialog.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
  }
});

// ─── Test Suite ───────────────────────────────────────────────────────────────

test.describe('Employees → Add New Employee', () => {

  // ── TC-EMP-001 ─────────────────────────────────────────────────
  test('TC-EMP-001 | Should create an employee with required fields only', async ({ page }) => {
    const employeePage = new EmployeePage(page);
    const data = requiredData();

    await employeePage.fillRequired(data);
    await employeePage.submit();

    await employeePage.expectCreated();

    // The new employee is findable in the list by its unique Staff Id
    const row = await employeePage.findInList(data.staffId);
    await expect(row).toBeVisible();
    await expect(row).toContainText(data.firstName);
  });

  // ── TC-EMP-002 ─────────────────────────────────────────────────
  test('TC-EMP-002 | Should create an employee with all fields filled', async ({ page }) => {
    const employeePage = new EmployeePage(page);
    const data = requiredData();
    const lastName = 'Tester';
    const email = uniqueEmail();

    await employeePage.fillRequired(data);
    await employeePage.fillLastName(lastName);
    await employeePage.fillEmail(email);
    await employeePage.selectEmployeeGroup(EMPLOYEE_GROUP);
    await employeePage.selectLocation(LOCATION);
    await employeePage.fillAddressLine2('Level 3, Block B');
    await employeePage.fillHomeContact('312345678');
    await employeePage.selectCountry(COUNTRY);
    await employeePage.selectState(STATE);
    await employeePage.selectDateOfJoiningToday();
    await employeePage.fillPrimaryContactName('Emergency Contact');
    await employeePage.fillPrimaryContactPhone('198765432');
    await employeePage.fillIcNumber('900101145678');
    await employeePage.toggleStatus(); // OFF → ON (active)
    await employeePage.submit();

    await employeePage.expectCreated();

    // Re-open the created employee and confirm the values persisted
    await employeePage.gotoEditByTerm(data.staffId);
    await expect(employeePage.firstNameField).toHaveValue(data.firstName);
    await expect(employeePage.lastNameField).toHaveValue(lastName);
    await expect(employeePage.emailField).toHaveValue(email);
    await expect(employeePage.staffIdField).toHaveValue(data.staffId);
  });

  // ── TC-EMP-003 ─────────────────────────────────────────────────
  test('TC-EMP-003 | Submitting with First Name empty should be rejected', async ({ page }) => {
    const employeePage = new EmployeePage(page);
    const data = requiredData();

    // Everything required except First Name
    await employeePage.fillMobileNumber(data.mobileNumber);
    await employeePage.selectJobType(data.jobType);
    await employeePage.selectDesignation(data.designation);
    await employeePage.fillStaffId(data.staffId);
    await employeePage.fillAddressLine1(data.addressLine1);
    await employeePage.fillAreaCode(data.areaCode);
    await employeePage.submit();

    expect(await employeePage.wasRejected()).toBeTruthy();
    await expect(page).toHaveURL(/\/admin\/employees\/create/);
  });

  // ── TC-EMP-004 ─────────────────────────────────────────────────
  test('TC-EMP-004 | Submitting with Staff Id empty should be rejected', async ({ page }) => {
    const employeePage = new EmployeePage(page);
    const data = requiredData();

    await employeePage.fillFirstName(data.firstName);
    await employeePage.fillMobileNumber(data.mobileNumber);
    await employeePage.selectJobType(data.jobType);
    await employeePage.selectDesignation(data.designation);
    // Staff Id left empty
    await employeePage.fillAddressLine1(data.addressLine1);
    await employeePage.fillAreaCode(data.areaCode);
    await employeePage.submit();

    expect(await employeePage.wasRejected()).toBeTruthy();
    await expect(page).toHaveURL(/\/admin\/employees\/create/);
  });

  // ── TC-EMP-005 ─────────────────────────────────────────────────
  test('TC-EMP-005 | Submitting with Job Type and Designation empty should be rejected', async ({ page }) => {
    const employeePage = new EmployeePage(page);
    const data = requiredData();

    await employeePage.fillFirstName(data.firstName);
    await employeePage.fillMobileNumber(data.mobileNumber);
    // Job Type and Designation left empty
    await employeePage.fillStaffId(data.staffId);
    await employeePage.fillAddressLine1(data.addressLine1);
    await employeePage.fillAreaCode(data.areaCode);
    await employeePage.submit();

    expect(await employeePage.wasRejected()).toBeTruthy();
    await expect(page).toHaveURL(/\/admin\/employees\/create/);
  });

  // ── TC-EMP-006 ─────────────────────────────────────────────────
  test('TC-EMP-006 | Invalid email format should be rejected', async ({ page }) => {
    const employeePage = new EmployeePage(page);
    const data = requiredData();

    await employeePage.fillRequired(data);
    await employeePage.fillEmail('not-an-email');
    await employeePage.submit();

    expect(await employeePage.wasRejected()).toBeTruthy();
    await expect(page).toHaveURL(/\/admin\/employees\/create/);
  });

  // ── TC-EMP-007 ─────────────────────────────────────────────────
  test('TC-EMP-007 | Duplicate Staff Id should be rejected', async ({ page }) => {
    const employeePage = new EmployeePage(page);
    const first = requiredData();

    // First employee establishes the Staff Id
    await employeePage.fillRequired(first);
    await employeePage.submit();
    await employeePage.expectCreated();

    // Second attempt reuses that Staff Id with otherwise-fresh data
    await page.goto('/admin/employees/create');
    await page.waitForLoadState('networkidle').catch(() => {});

    const second = { ...requiredData(), staffId: first.staffId };
    await employeePage.fillRequired(second);
    await employeePage.submit();

    // The server names the clash explicitly, so assert on that rather than
    // settling for "we did not navigate away".
    await expect(employeePage.validationMessages.filter({ hasText: /staff id has already been taken/i }).first())
      .toBeVisible({ timeout: 15000 });
    await expect(page).toHaveURL(/\/admin\/employees\/create/);
  });

  // ── TC-EMP-008 ─────────────────────────────────────────────────
  test('TC-EMP-008 | State and City stay disabled until their parent is picked', async ({ page }) => {
    const employeePage = new EmployeePage(page);

    // On load, both cascade dropdowns are inert
    await expect(employeePage.stateDropdown).toHaveClass(/multiselect--disabled/);
    await expect(employeePage.cityDropdown).toHaveClass(/multiselect--disabled/);

    // Country unlocks State (City still waits for a State)
    await employeePage.selectCountry(COUNTRY);
    await expect(employeePage.stateDropdown).not.toHaveClass(/multiselect--disabled/);
    await expect(employeePage.cityDropdown).toHaveClass(/multiselect--disabled/);

    // State unlocks City
    await employeePage.selectState(STATE);
    await expect(employeePage.cityDropdown).not.toHaveClass(/multiselect--disabled/);
  });

  // ── TC-EMP-009 ─────────────────────────────────────────────────
  test('TC-EMP-009 | Clear Form should reset the entered values', async ({ page }) => {
    const employeePage = new EmployeePage(page);
    const data = requiredData();

    await employeePage.fillRequired(data);
    await expect(employeePage.firstNameField).toHaveValue(data.firstName);

    await employeePage.clearForm();

    await expect(employeePage.firstNameField).toHaveValue('');
    await expect(employeePage.staffIdField).toHaveValue('');
    await expect(employeePage.addressLine1Field).toHaveValue('');
  });

  // ── TC-EMP-010 ─────────────────────────────────────────────────
  test('TC-EMP-010 | Cancel should discard data and return to the Employees list', async ({ page }) => {
    const employeePage = new EmployeePage(page);

    await employeePage.fillFirstName('Discarded Employee');
    await employeePage.fillStaffId('DISCARD-001');
    await employeePage.cancel();

    await expect(page).toHaveURL(/\/admin\/employees(\?.*)?$/);
  });

  // ── TC-EMP-011 ─────────────────────────────────────────────────
  test('TC-EMP-011 | Status is OFF by default on the create form', async ({ page }) => {
    const employeePage = new EmployeePage(page);

    await expect(employeePage.statusCheckbox).not.toBeChecked();
  });

});
