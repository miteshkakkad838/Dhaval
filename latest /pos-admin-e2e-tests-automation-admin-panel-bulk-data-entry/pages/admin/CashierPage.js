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

  /**
   * Open the dropdown via its CARET.
   *
   * Clicking `.multiselect__tags` works only while nothing is selected — once a
   * tag exists that click REMOVES the tag instead of reopening the list, which
   * silently undoes the previous selection. The caret always toggles the list.
   */
  async _openMultiselect(ms) {
    const cls = (await ms.getAttribute('class')) || '';
    if (cls.includes('multiselect--active')) return;

    if (await ms.locator('.multiselect__tag').count() > 0) {
      // Something is already selected, so the tags area is off limits — use the
      // caret. `force` because the sticky top bar overlays whatever Playwright
      // scrolls to the top of the viewport.
      await ms.locator('.multiselect__select').first().click({ force: true });
    } else {
      await ms.locator('.multiselect__tags').first().click();
    }
    await this.page.waitForTimeout(600);
  }

  /**
   * Options are scoped to THIS multiselect: a page-wide `.multiselect__option`
   * also matches the hidden "No elements found." rows of every other closed
   * dropdown on the form, and clicking one of those times out.
   */
  /**
   * The option list is fetched server-side and debounced, and a `.fill()`
   * sometimes lands before the component is listening — leaving the unfiltered
   * list (or none) and no match for `term`. Retry the type-and-look cycle, the
   * same way StockPositionPage and GRNPage already do for this app.
   */
  async _pickFromMultiselect(dropdown, term) {
    await this._dismissModal();
    const ms = dropdown.first();

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await this._openMultiselect(ms);

      // Once a value is selected the search box collapses to `width: 0px`, so
      // it cannot be typed into — pick from the open list instead.
      // Do NOT touch the search box once something is selected: on a
      // multi-select the box is collapsed to width 0 and writing to it clears
      // the existing tags, so a second pick silently replaces the first
      // instead of adding to it.
      const hasTags = await ms.locator('.multiselect__tag').count() > 0;
      const input = ms.locator('.multiselect__input').first();
      if (term && !hasTags && await input.isVisible().catch(() => false)) {
        await input.fill('');
        await this.page.waitForTimeout(200);
        await input.fill(term);
        await this.page.waitForTimeout(1600);
      }

      const real = ms.locator('.multiselect__option')
        .filter({ hasNotText: /No elements found|List is empty/i });
      const option = term ? real.filter({ hasText: term }).first() : real.first();

      if (await option.count() && await option.isVisible().catch(() => false)) {
        await option.click();
        await this.page.waitForTimeout(500);
        return;
      }

      // Close and retry — the list was still catching up
      await this.page.keyboard.press('Escape').catch(() => {});
      await this.page.waitForTimeout(900);
    }
    throw new Error(`CashierPage: could not select "${term}" after 3 attempts`);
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

  /**
   * Assign one or more locations. The list closes after each pick, so each
   * name reopens it via the caret — see `_openMultiselect` for why the tags
   * area must not be used for that.
   */
  async selectLocations(names) {
    const list = Array.isArray(names) ? names : [names];
    for (const name of list) {
      await this._pickFromMultiselect(this.locationsDropdown, name);
    }
    // Close the picker so it cannot swallow the next click
    await this.page.keyboard.press('Escape').catch(() => {});
  }

  /** The locations currently attached, as shown by the picker's tags */
  async selectedLocations() {
    return this.locationsDropdown.first().locator('.multiselect__tag')
      .allInnerTexts()
      .then((t) => t.map((x) => x.replace(/\s+/g, ' ').trim()))
      .catch(() => []);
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
