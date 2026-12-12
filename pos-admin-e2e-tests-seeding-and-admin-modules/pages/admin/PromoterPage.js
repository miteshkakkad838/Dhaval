// pages/admin/PromoterPage.js
// Module: Account Setup → User Management → Promoters → Add New Promoter
// URL: https://posqa.artisanscloud.com.my/admin/promoters/create
//
// Form shape (as rendered by QA):
//   Basic Information   Employee*, Code, Username*, Password*, Confirm Password*
//   Assignment          Promoter Group, Locations* (multi-select)
//
// The Employee picker labels people `Full Name (Staff Id)`, so select by staff
// id — names repeat across seeded data. An employee who is already a cashier is
// still offered here, so the two roles can share one employee.
//
// Promoters CANNOT be deleted through the admin UI; the row actions are Edit
// and Change Password only.

class PromoterPage {
  constructor(page) {
    this.page = page;

    // ─── Basic Information ───
    this.employeeDropdown = this._multiselect('Select Employee');
    this.codeField = page.locator('[name="code"]');
    this.usernameField = page.locator('[name="username"]');
    this.passwordField = page.locator('[name="password"]');
    this.passwordConfirmationField = page.locator('[name="password_confirmation"]');

    // ─── Assignment ───
    this.promoterGroupDropdown = this._multiselect('Select Promoter Group');
    this.locationsDropdown = this._multiselect('Select Locations');

    // ─── Buttons ───
    this.submitButton = page.locator('button[type="submit"]').last();
    this.cancelButton = page.locator('button:has-text("Cancel"), a:has-text("Cancel")').last();
    this.clearButton = page.locator('button:has-text("Clear")').last();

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

  /**
   * Options are scoped to THIS multiselect: a page-wide `.multiselect__option`
   * also matches the hidden "No elements found." rows of every other closed
   * dropdown on the form, and clicking one of those times out.
   */
  async _pickFromMultiselect(dropdown, term) {
    await this._dismissModal();
    const ms = dropdown.first();
    await ms.click({ timeout: 20000 });
    if (term) await ms.locator('.multiselect__input').first().fill(term);
    await this.page.waitForTimeout(1200);
    const real = ms.locator('.multiselect__option').filter({ hasNotText: /No elements found|List is empty/i });
    const option = term ? real.filter({ hasText: term }).first() : real.first();
    await option.waitFor({ state: 'visible', timeout: 20000 });
    await option.click();
    await this.page.waitForTimeout(400);
  }

  // ─── Field actions ───────────────────────────────────────────────────────────

  /** Select the employee by Staff Id — names repeat, staff ids do not */
  async selectEmployeeByStaffId(staffId) {
    await this._pickFromMultiselect(this.employeeDropdown, staffId);
  }

  async fillCode(value) {
    await this.codeField.fill(value);
  }

  async fillUsername(value) {
    await this.usernameField.fill(value);
  }

  /** Sets Password and Confirm Password to the same value */
  async fillPassword(value) {
    await this.passwordField.fill(value);
    await this.passwordConfirmationField.fill(value);
  }

  async selectPromoterGroup(name) {
    await this._pickFromMultiselect(this.promoterGroupDropdown, name);
  }

  /** Assign one or more locations; the picker stays open between selections */
  async selectLocations(names) {
    const list = Array.isArray(names) ? names : [names];
    for (const name of list) {
      await this._pickFromMultiselect(this.locationsDropdown, name);
    }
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

  async clear() {
    await this._dismissModal();
    await this.clearButton.click();
  }

  // ─── Verification helpers ─────────────────────────────────────────────────────

  /** A successful save redirects to the promoters list; a failure stays on /create */
  async expectCreated(timeout = 20000) {
    await this.page.waitForURL(/\/admin\/promoters(\?.*)?$/, { timeout });
  }

  async wasRejected() {
    const stillOnCreate = /\/admin\/promoters\/create/.test(this.page.url());
    const hasError = await this.validationMessages.first().isVisible().catch(() => false);
    const hasToast = await this.errorToast.isVisible().catch(() => false);
    const nativeInvalid = await this.page.locator('form :invalid').count().catch(() => 0);
    return stillOnCreate || hasError || hasToast || nativeInvalid > 0;
  }

  // ─── List page helpers ────────────────────────────────────────────────────────

  async _ensureOnList() {
    if (!/\/admin\/promoters(\?.*)?$/.test(this.page.url())) {
      await this.page.goto('/admin/promoters');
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

module.exports = { PromoterPage };
