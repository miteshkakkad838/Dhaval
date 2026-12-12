// pages/admin/CounterPage.js
// Module: Account Setup → Company Structure → Counters → Add New
// URL: https://posqa.artisanscloud.com.my/admin/counters/create

class CounterPage {
  constructor(page) {
    this.page = page;

    // ─── Text inputs ───
    this.nameField = page.locator('[name="name"]').first();          // required ("Name *")
    this.codeField = page.locator('[name="code"]').first();          // optional (auto-generated if empty)

    // ─── Location — VueMultiselect (placeholder "Select Location"), required ───
    this.locationDropdown = page.locator('.multiselect:has(input[placeholder="Select Location"])');

    // ─── Toggles ───
    // The label no longer lives inside ".form-check.form-switch" — that div is
    // now empty of text, so a `hasText` filter on it matches nothing. Each
    // toggle sits in its own card ("div.p-4.rounded-xl") which carries the
    // label and its help text, so anchor there instead of on a fragile index.
    // Note the third toggle is labelled "Active Status", not "Status".
    this.isLockedToggle = this._switchByLabel('Is Locked?');
    this.isSelfCheckoutToggle = this._switchByLabel('Is Self Checkout?');
    this.statusToggle = this._switchByLabel('Active Status');

    // ─── Buttons ───
    this.submitButton = page.locator('button[type="submit"]').last();
    // Cancel renders as an anchor on this form, not a button
    this.cancelButton = page.locator('button:has-text("Cancel"), a:has-text("Cancel")').last();

    // ─── Feedback ───
    this.validationErrors =
      page.locator('.invalid-feedback, .text-danger, [class*="error-msg"], span.text-red-500');
    this.errorToast =
      page.locator('.alertify-notifier .ajs-error, .alertify-notifier .ajs-danger, .alertify-notifier .ajs-warning').first();
  }

  // ─── Internal helpers ───────────────────────────────────────────────────────

  /** The switch inside the labelled card for `text` */
  _switchByLabel(text) {
    return this.page
      .locator('div.p-4.rounded-xl', { hasText: text })
      .locator('input.form-check-input')
      .first();
  }

  /** Close the Notifications modal if it is blocking the page */
  async _dismissModal() {
    const dialog = this.page.locator('[role="dialog"]');
    if (await dialog.isVisible({ timeout: 500 }).catch(() => false)) {
      await this.page.locator('[role="dialog"] button:has-text("Close")').first().click({ timeout: 5000 }).catch(() => {});
      await dialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    }
  }

  // ─── Field actions (the API requested) ───────────────────────────────────────

  async fillName(name) {
    await this.nameField.fill(name);
  }

  async fillCode(code) {
    await this.codeField.fill(code);
  }

  /** VueMultiselect: dismiss modal, open, type the term, click the matching option */
  async selectLocation(name) {
    await this._dismissModal();
    await this.locationDropdown.click();
    await this.locationDropdown.locator('.multiselect__input').fill(name);
    await this.page.locator('.multiselect__option span').filter({ hasText: name }).first().click();
  }

  async toggleIsLocked() {
    await this._dismissModal();
    await this.isLockedToggle.click();
  }

  async toggleIsSelfCheckout() {
    await this._dismissModal();
    await this.isSelfCheckoutToggle.click();
  }

  async toggleStatus() {
    await this._dismissModal();
    await this.statusToggle.click();
  }

  async submit() {
    await this._dismissModal();
    await this.submitButton.click();
  }

  async cancel() {
    await this._dismissModal();
    await this.cancelButton.click();
  }

  // ─── Convenience + verification helpers ───────────────────────────────────────

  /**
   * Reliable success signal: a real save returns 302 → redirects to the
   * counters LIST (/admin/counters). A failed save stays on /create.
   */
  async expectCreated(timeout = 10000) {
    await this.page.waitForURL(/\/admin\/counters(\?.*)?$/, { timeout });
  }

  /** Make sure we are on the counters list page (the table is loaded) */
  async _ensureOnList() {
    if (!/\/admin\/counters(\?.*)?$/.test(this.page.url())) {
      await this.page.goto('/admin/counters');
      await this.page.waitForLoadState('networkidle');
    }
    await this._dismissModal();
  }

  /**
   * Open the edit page of a previously-created counter by matching its unique
   * name or code in the list. The list is sorted newest-first, so a just-created
   * counter is always on page 1 — no (unreliable) search box needed.
   */
  async gotoEditByTerm(term) {
    await this._ensureOnList();
    const row = this.page.locator('tbody tr', { hasText: term }).first();
    await row.locator('a:has-text("Edit"), a[href*="/edit"], button:has-text("Edit")').first().click();
    await this.page.waitForLoadState('networkidle');
    await this._dismissModal();
  }

  /** Returns the matching list row locator (for value assertions) */
  async findInList(term) {
    await this._ensureOnList();
    return this.page.locator('tbody tr', { hasText: term }).first();
  }
}

module.exports = { CounterPage };
