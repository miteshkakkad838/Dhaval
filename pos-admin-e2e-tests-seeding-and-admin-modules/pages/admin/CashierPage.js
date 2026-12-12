// pages/admin/CashierPage.js
// Module: Account Setup → User Management → Cashiers → Add New Cashier
// URL: https://posqa.artisanscloud.com.my/admin/cashiers/create
//
// Form shape (as rendered by QA):
//   Account Details   Employee*, Username*, Code (auto-generated if empty)
//   Security          PIN (4 digits)*, Confirm PIN*
//   Assignment        Cashier Group*, Locations* (multi-select)
//
// The Employee picker labels people `Full Name (Staff Id)`, so a staff id is
// the reliable way to select one — names repeat across the seeded data.
//
// Like Employees, cashiers CANNOT be deleted through the admin UI; the row
// actions are Edit and Change Pin only.

class CashierPage {
  constructor(page) {
    this.page = page;

    // ─── Account Details ───
    this.usernameField = page.locator('[name="username"]');
    this.codeField = page.locator('[name="code"]');
    this.employeeDropdown = this._multiselect('Select Employee');

    // ─── Security ───
    this.pinField = page.locator('[name="pin"]');
    this.pinConfirmationField = page.locator('[name="pin_confirmation"]');

    // ─── Assignment ───
    this.cashierGroupDropdown = this._multiselect('Select Cashier Group');
    // Multi-select (`jmulti-wrap`): picking an option adds a tag and leaves the
    // list open, so several locations can be assigned to one cashier.
    this.locationsDropdown = this._multiselect('Select Locations');

    // ─── Buttons ───
    this.submitButton = page.locator('button[type="submit"]').last();
    this.cancelButton = page.locator('button:has-text("Cancel"), a:has-text("Cancel")').last();

    // ─── Feedback ───
    this.validationErrors =
      page.locator('.invalid-feedback, .text-danger, [class*="error-msg"], span.text-red-500');
    // The red "*" required markers match the selector above, so assert on this.
    this.validationMessages = this.validationErrors.filter({ hasNotText: /^\s*\*\s*$/ });
    this.errorToast =
      page.locator('.alertify-notifier .ajs-error, .alertify-notifier .ajs-danger, .alertify-notifier .ajs-warning').first();

    // ─── List page ───
    this.listSearchField = page.locator('input[placeholder="Search…"], input[placeholder="Search..."]').first();
  }

  _multiselect(placeholder) {
    return this.page.locator(`.multiselect:has(input[placeholder="${placeholder}"])`);
  }

  // ─── Internal helpers ───────────────────────────────────────────────────────

  async _dismissModal() {
    const dialog = this.page.locator('[role="dialog"]');
    if (await dialog.isVisible({ timeout: 500 }).catch(() => false)) {
      await this.page.locator('[role="dialog"] button:has-text("Close")').first().click({ timeout: 5000 }).catch(() => {});
      await dialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    }
  }

  async _pickFromMultiselect(dropdown, term) {
    await this._dismissModal();
    await dropdown.click();
    await dropdown.locator('.multiselect__input').fill(term);
    const option = dropdown.locator('.multiselect__option span').filter({ hasText: term }).first();
    await option.waitFor({ state: 'visible', timeout: 15000 });
    await option.click();
  }

  // ─── Field actions ───────────────────────────────────────────────────────────

  /** Select the employee by Staff Id — names repeat, staff ids do not */
  async selectEmployeeByStaffId(staffId) {
    await this._pickFromMultiselect(this.employeeDropdown, staffId);
  }

  async fillUsername(value) {
    await this.usernameField.fill(value);
  }

  async fillCode(value) {
    await this.codeField.fill(value);
  }

  /** Sets PIN and Confirm PIN to the same 4-digit value */
  async fillPin(pin) {
    await this.pinField.fill(pin);
    await this.pinConfirmationField.fill(pin);
  }

  async fillPinConfirmation(value) {
    await this.pinConfirmationField.fill(value);
  }

  async selectCashierGroup(name) {
    await this._pickFromMultiselect(this.cashierGroupDropdown, name);
  }

  /** Assign one or more locations; the picker stays open between selections */
  async selectLocations(names) {
    const list = Array.isArray(names) ? names : [names];
    for (const name of list) {
      await this._pickFromMultiselect(this.locationsDropdown, name);
    }
    // Close the still-open multi-select so it cannot swallow the next click
    await this.page.keyboard.press('Escape').catch(() => {});
  }

  async submit() {
    await this._dismissModal();
    await this.submitButton.click();
  }

  async cancel() {
    await this._dismissModal();
    await this.cancelButton.click();
  }

  // ─── Verification helpers ─────────────────────────────────────────────────────

  /** A successful save redirects to the cashiers list; a failure stays on /create */
  async expectCreated(timeout = 20000) {
    await this.page.waitForURL(/\/admin\/cashiers(\?.*)?$/, { timeout });
  }

  async wasRejected() {
    const stillOnCreate = /\/admin\/cashiers\/create/.test(this.page.url());
    const hasError = await this.validationMessages.first().isVisible().catch(() => false);
    const hasToast = await this.errorToast.isVisible().catch(() => false);
    const nativeInvalid = await this.page.locator('form :invalid').count().catch(() => 0);
    return stillOnCreate || hasError || hasToast || nativeInvalid > 0;
  }

  // ─── List page helpers ────────────────────────────────────────────────────────

  async _ensureOnList() {
    if (!/\/admin\/cashiers(\?.*)?$/.test(this.page.url())) {
      await this.page.goto('/admin/cashiers');
      await this.page.waitForLoadState('networkidle').catch(() => {});
    }
    await this._dismissModal();
  }

  async searchList(term) {
    await this._ensureOnList();
    await this.listSearchField.fill(term);
    await this.page.waitForTimeout(1500); // debounced server-side search
  }

  async findInList(term) {
    await this.searchList(term);
    return this.page.locator('tbody tr', { hasText: term }).first();
  }
}

module.exports = { CashierPage };
