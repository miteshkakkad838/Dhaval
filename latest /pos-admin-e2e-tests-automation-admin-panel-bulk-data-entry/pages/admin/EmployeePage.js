// pages/admin/EmployeePage.js
// Module: Account Setup → User Management → Employees → Add New Employee
// URL: https://posqa.artisanscloud.com.my/admin/employees/create
//
// Form shape (as rendered by QA):
//   Employee Details          First Name*, Last Name, Email, Mobile Number*,
//                             Employee Group, Job Type*, Designation*, Staff Id*
//   Location & Contact        Location, Address Line 1*, Address Line 2, Home Contact,
//                             Country → State → City (cascading), City (free text),
//                             Area Code*, Date of Joining, Primary Contact Name,
//                             Primary Contact Phone, IC Number, Photo, Status
//
// Two things here differ from the other admin forms in this suite:
//   • Status is a plain CHECKBOX (unchecked on load), not a `.form-switch` toggle.
//   • State and City are VueMultiselects that render `multiselect--disabled`
//     until their parent (Country, then State) has been picked.

class EmployeePage {
  constructor(page) {
    this.page = page;

    // ─── Employee Details ───
    this.firstNameField = page.locator('[name="first_name"]');
    this.lastNameField = page.locator('[name="last_name"]');
    this.emailField = page.locator('[name="email"]');
    this.staffIdField = page.locator('[name="staff_id"]');

    // vue-tel-input: the visible box carries the name, the +60 dial code sits
    // in a sibling button, so we only ever type the national part.
    this.mobileNumberField = page.locator('[name="mobile_number"]');
    this.homeContactField = page.locator('[name="home_contact"]');
    this.primaryContactPhoneField = page.locator('[name="primary_contact_phone"]');

    // ─── Location & Contact Details ───
    this.addressLine1Field = page.locator('[name="address_line_1"]');
    this.addressLine2Field = page.locator('[name="address_line_2"]');
    this.cityTextField = page.locator('[name="city"]');
    this.areaCodeField = page.locator('[name="area_code"]');
    this.primaryContactNameField = page.locator('[name="primary_contact_name"]');
    this.icNumberField = page.locator('[name="ic_number"]');
    this.photoField = page.locator('input[type="file"]');

    // ─── VueMultiselects — anchored on their placeholder, never on index ───
    this.employeeGroupDropdown = this._multiselect('Select Employee Group');
    this.jobTypeDropdown = this._multiselect('Select Job Type');
    this.designationDropdown = this._multiselect('Select Designation');
    this.locationDropdown = this._multiselect('Select Location');
    this.countryDropdown = this._multiselect('Select Country');
    this.stateDropdown = this._multiselect('Select State');
    this.cityDropdown = this._multiselect('Select City');

    // ─── Date of Joining (@vuepic/vue-datepicker, readonly input) ───
    // Note this build uses the `dp--` class prefix, not the older `dp__`.
    this.dateOfJoiningField = page.locator('input[data-test-id="dp-input"]').first();

    // ─── Status — a checkbox, OFF by default ───
    this.statusCheckbox = page.locator('input.form-check-input[type="checkbox"]').first();

    // ─── Buttons ───
    this.submitButton = page.locator('button[type="submit"]').last();
    this.cancelButton = page.locator('button:has-text("Cancel"), a:has-text("Cancel")').last();
    this.clearFormButton = page.locator('button:has-text("Clear Form")').last();

    // ─── Feedback ───
    this.validationErrors =
      page.locator('.invalid-feedback, .text-danger, [class*="error-msg"], span.text-red-500');
    // The required-field markers next to the labels are themselves red "*" spans
    // and match the selector above, so anything asserting on a real message
    // should use this instead.
    this.validationMessages = this.validationErrors.filter({ hasNotText: /^\s*\*\s*$/ });
    this.errorToast =
      page.locator('.alertify-notifier .ajs-error, .alertify-notifier .ajs-danger, .alertify-notifier .ajs-warning').first();

    // ─── List page ───
    this.addNewButton = page.locator('a:has-text("Add New Employee")').first();
    this.listSearchField = page.locator('input[placeholder="Search…"], input[placeholder="Search..."]').first();
  }

  _multiselect(placeholder) {
    return this.page.locator(`.multiselect:has(input[placeholder="${placeholder}"])`);
  }

  // ─── Internal helpers ───────────────────────────────────────────────────────

  /** Close the Notifications modal if it is blocking the page */
  async _dismissModal() {
    const dialog = this.page.locator('[role="dialog"]');
    if (await dialog.isVisible({ timeout: 500 }).catch(() => false)) {
      await this.page.locator('[role="dialog"] button:has-text("Close")').first().click({ timeout: 5000 }).catch(() => {});
      await dialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    }
  }

  /**
   * VueMultiselect: open, type to filter, click the matching option.
   * Waits for the option list to settle first — the Country/State/City lists
   * are fetched on demand and arrive a beat after the dropdown opens.
   */
  async _pickFromMultiselect(dropdown, term) {
    await this._dismissModal();
    await dropdown.click();
    await dropdown.locator('.multiselect__input').fill(term);
    const option = dropdown.locator('.multiselect__option span').filter({ hasText: term }).first();
    await option.waitFor({ state: 'visible', timeout: 15000 });
    await option.click();
  }

  // ─── Employee Details ────────────────────────────────────────────────────────

  async fillFirstName(value) {
    await this.firstNameField.fill(value);
  }

  async fillLastName(value) {
    await this.lastNameField.fill(value);
  }

  async fillEmail(value) {
    await this.emailField.fill(value);
  }

  /** National part only — the +60 dial code is fixed by the widget */
  async fillMobileNumber(value) {
    await this.mobileNumberField.fill(value);
  }

  async fillStaffId(value) {
    await this.staffIdField.fill(value);
  }

  async selectEmployeeGroup(name) {
    await this._pickFromMultiselect(this.employeeGroupDropdown, name);
  }

  async selectJobType(name) {
    await this._pickFromMultiselect(this.jobTypeDropdown, name);
  }

  async selectDesignation(name) {
    await this._pickFromMultiselect(this.designationDropdown, name);
  }

  // ─── Location & Contact Details ───────────────────────────────────────────────

  async selectLocation(name) {
    await this._pickFromMultiselect(this.locationDropdown, name);
  }

  async fillAddressLine1(value) {
    await this.addressLine1Field.fill(value);
  }

  async fillAddressLine2(value) {
    await this.addressLine2Field.fill(value);
  }

  async fillHomeContact(value) {
    await this.homeContactField.fill(value);
  }

  async selectCountry(name) {
    await this._pickFromMultiselect(this.countryDropdown, name);
    // State only wakes up once the country's states have loaded
    await this.stateDropdown.locator('.multiselect--disabled')
      .waitFor({ state: 'detached', timeout: 15000 }).catch(() => {});
  }

  async selectState(name) {
    await this._pickFromMultiselect(this.stateDropdown, name);
  }

  async selectCity(name) {
    await this._pickFromMultiselect(this.cityDropdown, name);
  }

  /** The free-text City box that sits alongside the City dropdown */
  async fillCityText(value) {
    await this.cityTextField.fill(value);
  }

  async fillAreaCode(value) {
    await this.areaCodeField.fill(value);
  }

  /** The date input is readonly, so pick today from the calendar instead of typing */
  async selectDateOfJoiningToday() {
    await this._dismissModal();
    await this.dateOfJoiningField.click();
    const menu = this.page.locator('.dp--menu');
    await menu.waitFor({ state: 'visible', timeout: 10000 });

    // `dp--today` sits on the cell inner; fall back to any enabled cell if the
    // calendar happens to open on a month where today is not selectable.
    const today = menu.locator('.dp--today').first();
    const cell = (await today.count())
      ? today
      : menu.locator('.dp--cell-inner:not(.dp--cell-disabled):not(.dp--cell-offset)').first();
    await cell.click();

    // Some datepicker configs need the explicit Select confirmation
    const confirm = this.page.locator('[data-test-id="select-button"], .dp--action-select');
    if (await confirm.isVisible({ timeout: 1000 }).catch(() => false)) {
      await confirm.click();
    }
    await menu.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  }

  /**
   * Pick a joining date in the past: step back `monthsBack` months, then click
   * `day`. Falls back to today if that day is not selectable, so a seeding run
   * never dies on a calendar edge case.
   */
  async selectDateOfJoining({ monthsBack = 0, day = 1 } = {}) {
    await this._dismissModal();
    await this.dateOfJoiningField.click();
    const menu = this.page.locator('.dp--menu');
    await menu.waitFor({ state: 'visible', timeout: 10000 });

    const prev = menu.locator('[data-dp-element="action-prev"]').first();
    for (let i = 0; i < monthsBack; i += 1) {
      await prev.click();
      await this.page.waitForTimeout(120);
    }

    // `dp--cell-offset` marks the greyed leading/trailing days of adjacent months
    const cell = menu
      .locator('.dp--cell-inner:not(.dp--cell-offset):not(.dp--cell-disabled)')
      .filter({ hasText: new RegExp(`^${day}$`) })
      .first();

    if (await cell.count()) {
      await cell.click();
    } else {
      await menu.locator('.dp--today').first().click();
    }

    const confirm = this.page.locator('[data-test-id="select-button"], .dp--action-select');
    if (await confirm.isVisible({ timeout: 1000 }).catch(() => false)) {
      await confirm.click();
    }
    await menu.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    return this.dateOfJoiningField.inputValue().catch(() => '');
  }

  async fillPrimaryContactName(value) {
    await this.primaryContactNameField.fill(value);
  }

  async fillPrimaryContactPhone(value) {
    await this.primaryContactPhoneField.fill(value);
  }

  async fillIcNumber(value) {
    await this.icNumberField.fill(value);
  }

  /** Status is OFF on load — calling this makes the employee active */
  async toggleStatus() {
    await this._dismissModal();
    await this.statusCheckbox.click();
  }

  // ─── Form actions ─────────────────────────────────────────────────────────────

  async submit() {
    await this._dismissModal();
    await this.submitButton.click();
  }

  async cancel() {
    await this._dismissModal();
    await this.cancelButton.click();
  }

  async clearForm() {
    await this._dismissModal();
    await this.clearFormButton.click();
  }

  /**
   * Fill every required field in one call. Returns the values used so the
   * caller can assert on them or reuse them for a duplicate check.
   */
  async fillRequired({ firstName, mobileNumber, jobType, designation, staffId, addressLine1, areaCode }) {
    await this.fillFirstName(firstName);
    await this.fillMobileNumber(mobileNumber);
    await this.selectJobType(jobType);
    await this.selectDesignation(designation);
    await this.fillStaffId(staffId);
    await this.fillAddressLine1(addressLine1);
    await this.fillAreaCode(areaCode);
    return { firstName, mobileNumber, jobType, designation, staffId, addressLine1, areaCode };
  }

  // ─── Verification helpers ─────────────────────────────────────────────────────

  /**
   * Reliable success signal: a real save redirects to the employees LIST
   * (/admin/employees). A failed save stays on /create.
   */
  async expectCreated(timeout = 20000) {
    await this.page.waitForURL(/\/admin\/employees(\?.*)?$/, { timeout });
  }

  /**
   * Was the submit rejected? Several required fields rely on the browser's own
   * `required` attribute, which shows a native bubble rather than a DOM node —
   * so a bare "an error element is visible" check is not enough here.
   */
  async wasRejected() {
    const stillOnCreate = /\/admin\/employees\/create/.test(this.page.url());
    const hasError = await this.validationMessages.first().isVisible().catch(() => false);
    const hasToast = await this.errorToast.isVisible().catch(() => false);
    const nativeInvalid = await this.page.locator('form :invalid').count().catch(() => 0);
    return stillOnCreate || hasError || hasToast || nativeInvalid > 0;
  }

  // ─── List page helpers ────────────────────────────────────────────────────────

  async _ensureOnList() {
    if (!/\/admin\/employees(\?.*)?$/.test(this.page.url())) {
      await this.page.goto('/admin/employees');
      await this.page.waitForLoadState('networkidle').catch(() => {});
    }
    await this._dismissModal();
  }

  /** Type into the list's search box and wait for the table to re-render */
  async searchList(term) {
    await this._ensureOnList();
    await this.listSearchField.fill(term);
    await this.page.waitForTimeout(1500); // debounced server-side search
  }

  /** Returns the list row matching a unique term (staff id, email, name) */
  async findInList(term) {
    await this.searchList(term);
    return this.page.locator('tbody tr', { hasText: term }).first();
  }

  /** Open the edit page of a previously-created employee */
  async gotoEditByTerm(term) {
    const row = await this.findInList(term);
    await row.locator('a.action-pill--edit, a:has-text("Edit"), a[href*="/edit"]').first().click();
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this._dismissModal();
  }
}

module.exports = { EmployeePage };
