// tests/admin/add-location.spec.js
// Module: Account Setup → Company Structure → Locations → Add New
// URL: https://posqa.artisanscloud.com.my/admin/locations/create

const { test, expect } = require('@playwright/test');
const { LocationPage } = require('../../pages/admin/LocationPage');

// ─── Test Data ──────────────────────────────────────────────────────────────

const VALID_LOCATION = {
  name:               'KL Central Store',
  code:               'KL-001',
  brand:              'Adidas',
  region:             'West India',
  registrationNumber: 'REG-2024-001',
  sstNumber:          'SST-001-2024',
  email:              'klcentral@brandelier.com',
  phone:              '60312345678',
  mobile:             '60112345678',
  fax:                '60312345679',
  addressLine1:       'No. 1, Jalan Bukit Bintang',
  addressLine2:       'Bukit Bintang',
  areaCode:           '50200',
  country:            'Malaysia',
  state:              'Kuala Lumpur',
  city:               'Kuala Lumpur',
  website:            'https://artisans.com',
  salesReturnDays:    '30',
  creditNoteExpiry:   '90',
  receiptFooter:      'Thank you for shopping with Artisans!',
  disclaimer:         'All sales are final unless defective.',
  cashOutLimitInfo:   '500',
  cashOutLimitWarning:'1000',
  cashOutLimitRestrict:'2000',
  openTime:           '10:00',
  closeTime:          '22:00',
};

const MANDATORY_ONLY_LOCATION = {
  name:               'Test Store Mandatory',
  code:               'TST-001',
  brand:              'Adidas',
  registrationNumber: 'REG-TEST-001',
  sstNumber:          'SST-TEST-001',
  email:              'test@brandelier.com',
  addressLine1:       'No. 5, Test Street',
  areaCode:           '10000',
  country:            'Malaysia',
  state:              'Selangor',
  city:               'Shah Alam',
  salesReturnDays:    '0',
  receiptFooter:      'Test Footer',
  disclaimer:         'Test Disclaimer',
  openTime:           '09:00',
  closeTime:          '18:00',
};

// ─── Hooks ───────────────────────────────────────────────────────────────────

test.beforeEach(async ({ page }) => {
  // Block the notification APIs so the Notifications modal never auto-opens
  await page.route('**/admin/fetch-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) })
  );
  await page.route('**/admin/fetch-read-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) })
  );

  await page.goto('/admin/locations/create');
  await page.waitForLoadState('networkidle');

  // Fallback: dismiss modal if it somehow still appeared
  const dialog = page.locator('[role="dialog"]');
  if (await dialog.isVisible({ timeout: 1000 }).catch(() => false)) {
    await page.locator('[role="dialog"] button:has-text("Close")').first().click().catch(() => {});
    await dialog.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
  }
});

// ─── Test Suite ───────────────────────────────────────────────────────────────

test.describe('Locations → Add New Location', () => {

  // ── TC-LOC-001 ─────────────────────────────────────────────────
  test('TC-LOC-001 | Page should load with correct title and empty form', async ({ page }) => {
    const locationPage = new LocationPage(page);

    await expect(page).toHaveURL(/\/admin\/locations\/create/);
    await expect(locationPage.nameField).toBeVisible();
    await expect(locationPage.nameField).toBeEmpty();
    await expect(locationPage.codeField).toBeEmpty();
    await expect(locationPage.emailField).toBeEmpty();
    await expect(locationPage.saveButton).toBeVisible();
    await expect(locationPage.cancelButton).toBeVisible();
  });

  // ── TC-LOC-002 ─────────────────────────────────────────────────
  test('TC-LOC-002 | All mandatory fields should be marked as required', async ({ page }) => {
    const locationPage = new LocationPage(page);

    // Check * labels are present for required fields
    const requiredLabels = [
      'Name *', 'Code *', 'Brands *',
      'Registration Number *', 'SST Number *', 'Email *',
      'Address Line 1 *', 'Area Code *',
      'Country *', 'State *', 'City *',
      'Sales Return Days Limit *', 'Receipt Footer *', 'Disclaimer *',
      'Status *', 'Open Time *', 'Close Time *'
    ];

    for (const label of requiredLabels) {
      const labelEl = page.locator(`text=${label}`).first();
      await expect(labelEl).toBeVisible();
    }
  });

  // ── TC-LOC-003 ─────────────────────────────────────────────────
  test('TC-LOC-003 | Submitting empty form should show validation errors', async ({ page }) => {
    const locationPage = new LocationPage(page);

    await locationPage.save();

    // Validation errors should appear for all required fields
    await expect(locationPage.validationErrors.first()).toBeVisible();

    // Form should not navigate away
    await expect(page).toHaveURL(/\/admin\/locations\/create/);
  });

  // ── TC-LOC-004 ─────────────────────────────────────────────────
  test('TC-LOC-004 | Should create location with mandatory fields only', async ({ page }) => {
    const locationPage = new LocationPage(page);

    await locationPage.fillForm({ ...MANDATORY_ONLY_LOCATION, code: 'TST-' + Date.now() });
    await locationPage.save();

    // A real save redirects to the locations list (/admin/locations)
    await locationPage.expectCreated();
  });

  // ── TC-LOC-005 ─────────────────────────────────────────────────
  test('TC-LOC-005 | Should create location with all fields filled', async ({ page }) => {
    const locationPage = new LocationPage(page);

    await locationPage.fillForm({ ...VALID_LOCATION, code: 'KL-' + Date.now() });
    await locationPage.save();

    await locationPage.expectCreated();
  });

  // ── TC-LOC-006 ─────────────────────────────────────────────────
  test('TC-LOC-006 | Name field should not accept empty value', async ({ page }) => {
    const locationPage = new LocationPage(page);

    await locationPage.fillForm({ ...MANDATORY_ONLY_LOCATION, name: '' });
    await locationPage.save();

    await expect(locationPage.nameField).toBeFocused();
    await expect(locationPage.validationErrors.first()).toBeVisible();
  });

  // ── TC-LOC-007 ─────────────────────────────────────────────────
  test('TC-LOC-007 | Code field should not accept empty value', async ({ page }) => {
    const locationPage = new LocationPage(page);

    await locationPage.fillForm({ ...MANDATORY_ONLY_LOCATION, code: '' });
    await locationPage.save();

    await expect(locationPage.validationErrors.first()).toBeVisible();
  });

  // ── TC-LOC-008 ─────────────────────────────────────────────────
  test('TC-LOC-008 | Email field should reject invalid email format', async ({ page }) => {
    const locationPage = new LocationPage(page);

    const invalidEmails = ['notanemail', 'missing@', '@nodomain.com', 'spaces @test.com'];

    for (const invalidEmail of invalidEmails) {
      await locationPage.emailField.fill(invalidEmail);
      await locationPage.save();
      await expect(locationPage.validationErrors.first()).toBeVisible();
      await locationPage.emailField.clear();
    }
  });

  // ── TC-LOC-009 ─────────────────────────────────────────────────
  test('TC-LOC-009 | Email field should accept valid email format', async ({ page }) => {
    const locationPage = new LocationPage(page);

    await locationPage.fillForm({ ...MANDATORY_ONLY_LOCATION, code: 'TST-E-' + Date.now() });
    await locationPage.emailField.fill('valid.email@brandelier.com');
    await locationPage.save();

    await locationPage.expectCreated();
  });

  // ── TC-LOC-010 ─────────────────────────────────────────────────
  test('TC-LOC-010 | Country → State → City dropdowns should cascade correctly', async ({ page }) => {
    const locationPage = new LocationPage(page);

    // Select country first
    await locationPage.selectDropdownOption(locationPage.countryDropdown, 'Malaysia');

    // State dropdown should now be enabled and populated
    await expect(locationPage.stateDropdown).toBeEnabled();
    await locationPage.selectDropdownOption(locationPage.stateDropdown, 'Selangor');

    // City dropdown should now be enabled and populated
    await expect(locationPage.cityDropdown).toBeEnabled();
    await locationPage.selectDropdownOption(locationPage.cityDropdown, 'Shah Alam');
  });

  // ── TC-LOC-011 ─────────────────────────────────────────────────
  test('TC-LOC-011 | Sales Return Days Limit should not accept negative values', async ({ page }) => {
    const locationPage = new LocationPage(page);

    await locationPage.fillForm(MANDATORY_ONLY_LOCATION);
    await locationPage.salesReturnDaysField.fill('-1');
    await locationPage.save();

    await expect(locationPage.validationErrors.first()).toBeVisible();
  });

  // ── TC-LOC-012 ─────────────────────────────────────────────────
  test('TC-LOC-012 | Cash Out Limit — Info should be less than Warning', async ({ page }) => {
    const locationPage = new LocationPage(page);

    await locationPage.fillForm(MANDATORY_ONLY_LOCATION);
    // Set info higher than warning — should fail validation
    await locationPage.cashOutLimitInfoField.fill('2000');
    await locationPage.cashOutLimitWarningField.fill('500');
    await locationPage.save();

    // Expect validation error or toast error
    const hasError = await locationPage.validationErrors.first().isVisible()
      .catch(() => false);
    const hasToast = await locationPage.errorToast.isVisible()
      .catch(() => false);

    expect(hasError || hasToast).toBeTruthy();
  });

  // ── TC-LOC-013 ─────────────────────────────────────────────────
  test('TC-LOC-013 | Price Fall Down Percentage default should be 80', async ({ page }) => {
    const locationPage = new LocationPage(page);

    await expect(locationPage.priceFallDownField).toHaveValue('80');
  });

  // ── TC-LOC-014 ─────────────────────────────────────────────────
  test('TC-LOC-014 | Open Time should be before Close Time', async ({ page }) => {
    const locationPage = new LocationPage(page);

    await locationPage.fillForm(MANDATORY_ONLY_LOCATION);
    // Set open time after close time
    await locationPage.openTimeField.fill('22:00');
    await locationPage.closeTimeField.fill('10:00');
    await locationPage.save();

    const hasError = await locationPage.validationErrors.first().isVisible()
      .catch(() => false);
    const hasToast = await locationPage.errorToast.isVisible()
      .catch(() => false);

    expect(hasError || hasToast).toBeTruthy();
  });

  // ── TC-LOC-015 ─────────────────────────────────────────────────
  test('TC-LOC-015 | Print Configuration toggles should be visible for all sale types', async ({ page }) => {
    // The app combines Regular/Layaway/Credit/Sale Return into one heading
    const printSections = [
      'Print Configuration for Regular Sale',
      'Print Configuration for Sale Estimation',
      'Print Configuration for Booking Payment',
    ];

    for (const section of printSections) {
      await expect(page.locator(`text=${section}`)).toBeVisible();
    }
  });

  // ── TC-LOC-016 ─────────────────────────────────────────────────
  test('TC-LOC-016 | Cancel button should return to Locations list without saving', async ({ page }) => {
    const locationPage = new LocationPage(page);

    // Fill some data
    await locationPage.nameField.fill('Test Cancel Location');
    await locationPage.codeField.fill('CANCEL-001');

    // Click cancel
    await locationPage.cancelButton.click();

    // Should navigate away from create page
    await expect(page).not.toHaveURL(/\/create/);
  });

  // ── TC-LOC-017 ─────────────────────────────────────────────────
  test('TC-LOC-017 | Status toggle should be present and togglable', async ({ page }) => {
    const locationPage = new LocationPage(page);

    const toggle = locationPage.statusToggle;
    await expect(toggle).toBeVisible();

    const initialState = await toggle.isChecked();
    await toggle.click();
    const newState = await toggle.isChecked();

    expect(newState).not.toBe(initialState);
  });

  // ── TC-LOC-018 ─────────────────────────────────────────────────
  test('TC-LOC-018 | Duplicate location code should show error', async ({ page }) => {
    const locationPage = new LocationPage(page);
    const duplicateCode = 'DUP-' + Date.now();

    // First: create the location so the code exists (should redirect to list)
    await locationPage.fillForm({ ...MANDATORY_ONLY_LOCATION, code: duplicateCode });
    await locationPage.save();
    await locationPage.expectCreated();

    // Navigate back to the create page for a second attempt with the same code
    await page.goto('/admin/locations/create');
    await page.waitForLoadState('networkidle');
    const dialog = page.locator('[role="dialog"]');
    if (await dialog.isVisible({ timeout: 1000 }).catch(() => false)) {
      await page.locator('[role="dialog"] button:has-text("Close")').first().click().catch(() => {});
      await dialog.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
    }

    // Second attempt with same code — server should reject as duplicate:
    // it must NOT redirect to the list (stays on /create) and/or shows an error.
    await locationPage.fillForm({ ...MANDATORY_ONLY_LOCATION, code: duplicateCode });
    await locationPage.save();
    await page.waitForTimeout(2000);

    const stillOnCreate = /\/create/.test(page.url());
    const hasError = await locationPage.validationErrors.first().isVisible()
      .catch(() => false);
    const hasToast = await locationPage.errorToast.isVisible()
      .catch(() => false);

    expect(stillOnCreate || hasError || hasToast).toBeTruthy();
  });

  // ── TC-LOC-019 ─────────────────────────────────────────────────
  test('TC-LOC-019 | Optional fields should be saved and persisted', async ({ page }) => {
    const locationPage = new LocationPage(page);
    const code = 'OPT-' + Date.now();

    // Mandatory fields + every OPTIONAL field a customer might use
    await locationPage.fillForm({
      name:                'Optional Fields Store ' + code,
      code,
      brand:               'Adidas',
      region:              'West India',
      registrationNumber:  'REG-' + code,
      sstNumber:           'SST-' + code,
      email:               'optional@brandelier.com',
      // ─── optional ───
      phone:               '60312345678',
      mobile:              '60112345678',
      fax:                 '60312345679',
      website:             'https://example.com',
      addressLine2:        'Suite 200, Second Floor',
      creditNoteExpiry:    '90',
      cashOutLimitInfo:    '500',
      cashOutLimitWarning: '1000',
      cashOutLimitRestrict:'2000',
      // ─── remaining mandatory ───
      addressLine1:        'No. 1, Main Street',
      areaCode:            '50200',
      country:             'Malaysia',
      state:               'Selangor',
      city:                'Shah Alam',
      salesReturnDays:     '30',
      receiptFooter:       'Optional Footer',
      disclaimer:          'Optional Disclaimer',
      openTime:            '09:00',
      closeTime:           '18:00',
    });
    await locationPage.save();
    await locationPage.expectCreated();

    // Re-open the created location and confirm every optional value persisted
    await locationPage.gotoEditByCode(code);

    await expect(locationPage.phoneField).toHaveValue('60312345678');
    await expect(locationPage.mobileField).toHaveValue('60112345678');
    await expect(locationPage.faxField).toHaveValue('60312345679');
    await expect(locationPage.websiteField).toHaveValue('https://example.com');
    await expect(locationPage.addressLine2Field).toHaveValue('Suite 200, Second Floor');
    await expect(locationPage.creditNoteExpiryField).toHaveValue('90');
    // Cash-out limits are normalised to 2 decimals by the server (e.g. "500.00")
    await expect(locationPage.cashOutLimitInfoField).toHaveValue(/^500(\.00)?$/);
    await expect(locationPage.cashOutLimitWarningField).toHaveValue(/^1000(\.00)?$/);
    await expect(locationPage.cashOutLimitRestrictField).toHaveValue(/^2000(\.00)?$/);
  });

});