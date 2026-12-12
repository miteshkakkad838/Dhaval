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

    // ─── Toggles ─── each lives in its own ".form-check.form-switch" with its label text,
    // so we anchor by the visible label rather than a fragile index.
    this.isLockedToggle =
      page.locator('.form-check.form-switch', { hasText: 'Is Locked?' }).locator('input.form-check-input');
    this.isSelfCheckoutToggle =
      page.locator('.form-check.form-switch', { hasText: 'Is Self Checkout?' }).locator('input.form-check-input');
    this.statusToggle =
      page.locator('.form-check.form-switch', { hasText: 'Status' }).locator('input.form-check-input');

    // ─── Buttons ───
    this.submitButton = page.locator('button[type="submit"]').last();
    this.cancelButton = page.locator('button:has-text("Cancel")').last();

    // ─── Feedback ───
    this.validationErrors =
      page.locator('.invalid-feedback, .text-danger, [class*="error-msg"], span.text-red-500');
    this.errorToast =
      page.locator('.alertify-notifier .ajs-error, .alertify-notifier .ajs-danger, .alertify-notifier .ajs-warning').first();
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
