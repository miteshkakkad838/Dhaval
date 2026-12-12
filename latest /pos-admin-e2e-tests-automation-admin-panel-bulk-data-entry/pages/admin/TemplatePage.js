// pages/admin/TemplatePage.js
// Module: Inventory → Templates → Add New Template
// URL: https://posqa.artisanscloud.com.my/admin/templates/create
//
// Form shape (as rendered by QA):
//   General Details          Name*, Description, Code*
//   Configuration & Rules    Is Variant? (checkbox, OFF by default), Select Modules (multi-select)
//
// Two things to know before automating this form:
//
//  * The create form PERSISTS A DRAFT to localStorage under the key `template`
//    and restores it on load, so stale values survive navigation, a hard reload
//    and even a new tab. Always use `openCreateForm()`, which clears that key,
//    or a stale Code / Is Variant will be submitted.
//
//  * Delete opens an ALERTIFYJS confirmation — `.alertify .ajs-dialog`, with
//    YES as `button.ajs-ok` and NO as `button.ajs-cancel`. It carries no
//    `role="dialog"` and never renders into `#headlessui-portal-root`, so the
//    usual dialog selectors find nothing and Delete looks broken when it is
//    not. `deleteByName()` handles it.

class TemplatePage {
  constructor(page) {
    this.page = page;

    // ─── General Details ───
    this.nameField = page.locator('[name="name"]');
    this.descriptionField = page.locator('[name="description"]');
    this.codeField = page.locator('[name="code"]');

    // ─── Configuration & Rules ───
    this.isVariantToggle = page.locator('input.form-check-input[type="checkbox"]').first();
    this.modulesDropdown = page.locator('.multiselect:has(input[placeholder="Please select modules"])');

    // ─── Buttons ───
    this.submitButton = page.locator('button[type="submit"]').last();
    this.cancelButton = page.locator('button:has-text("Cancel"), a:has-text("Cancel")').last();
    this.clearFormButton = page.locator('button:has-text("Clear Form")').last();

    // ─── Feedback ───
    this.validationErrors =
      page.locator('.invalid-feedback, .text-danger, [class*="error-msg"], span.text-red-500');
    // The red "*" required markers match the selector above, so assert on this.
    this.validationMessages = this.validationErrors.filter({ hasNotText: /^\s*\*\s*$/ });
    this.toast = page.locator('.alertify-notifier .ajs-message').first();

    // ─── Confirmation dialog (AlertifyJS) ───
    // Deliberately NOT [role="dialog"] or #headlessui-portal-root — this app
    // uses AlertifyJS for confirms, which sets neither.
    this.confirmDialog = page.locator('.alertify .ajs-dialog');
    this.confirmYesButton = this.confirmDialog.locator('button.ajs-ok');
    this.confirmNoButton = this.confirmDialog.locator('button.ajs-cancel');
    this.errorToast =
      page.locator('.alertify-notifier .ajs-error, .alertify-notifier .ajs-danger, .alertify-notifier .ajs-warning').first();

    // ─── List page ───
    this.listSearchField = page.locator('input[placeholder="Search…"], input[placeholder="Search..."]').first();
  }

  // ─── Internal helpers ───────────────────────────────────────────────────────

  async _dismissModal() {
    const dialog = this.page.locator('[role="dialog"]');
    if (await dialog.isVisible({ timeout: 500 }).catch(() => false)) {
      await this.page.locator('[role="dialog"] button:has-text("Close")').first().click({ timeout: 5000 }).catch(() => {});
      await dialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
    }
  }

  /** Open the dropdown; once a tag exists the tags area removes it, so use the caret. */
  async _openMultiselect(ms) {
    const cls = (await ms.getAttribute('class')) || '';
    if (cls.includes('multiselect--active')) return;
    if (await ms.locator('.multiselect__tag').count() > 0) {
      await ms.locator('.multiselect__select').first().click({ force: true });
    } else {
      await ms.locator('.multiselect__tags').first().click();
    }
    await this.page.waitForTimeout(600);
  }

  async _pickFromMultiselect(dropdown, term) {
    await this._dismissModal();
    const ms = dropdown.first();

    for (let attempt = 1; attempt <= 3; attempt += 1) {
      await this._openMultiselect(ms);

      // Never write to the search box once a tag exists — it is collapsed to
      // width 0 and filling it clears the existing tags.
      const hasTags = await ms.locator('.multiselect__tag').count() > 0;
      const input = ms.locator('.multiselect__input').first();
      if (term && !hasTags && await input.isVisible().catch(() => false)) {
        await input.fill('');
        await this.page.waitForTimeout(200);
        await input.fill(term);
        await this.page.waitForTimeout(1400);
      }

      const real = ms.locator('.multiselect__option')
        .filter({ hasNotText: /No elements found|List is empty/i });
      const option = term ? real.filter({ hasText: term }).first() : real.first();

      if (await option.count() && await option.isVisible().catch(() => false)) {
        await option.click();
        await this.page.waitForTimeout(400);
        return;
      }
      await this.page.keyboard.press('Escape').catch(() => {});
      await this.page.waitForTimeout(800);
    }
    throw new Error(`TemplatePage: could not select module "${term}" after 3 attempts`);
  }

  // ─── Navigation ──────────────────────────────────────────────────────────────

  /**
   * Open a GUARANTEED-EMPTY create form.
   *
   * The form persists a draft to `localStorage` under the key `template` and
   * restores it on load, so a stale Name/Code/Is Variant survives navigation,
   * a hard reload AND a brand new tab. Clearing that key is the only way to
   * get a genuinely blank form; without it a test can submit last run's values
   * and "pass" for entirely the wrong reason.
   */
  async openCreateForm() {
    await this.page.goto('/admin/templates/create', { waitUntil: 'domcontentloaded' });
    await this.page.evaluate(() => {
      try { localStorage.removeItem('template'); } catch { /* private mode */ }
    });
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(800);
    await this._dismissModal();
  }

  /** The draft the app has stashed for this form, if any */
  async storedDraft() {
    return this.page.evaluate(() => {
      try { return localStorage.getItem('template'); } catch { return null; }
    });
  }

  async gotoList() {
    await this.page.goto('/admin/templates');
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this._dismissModal();
  }

  // ─── Field actions ───────────────────────────────────────────────────────────

  async fillName(value) {
    await this.nameField.fill(value);
  }

  async fillDescription(value) {
    await this.descriptionField.fill(value);
  }

  async fillCode(value) {
    await this.codeField.fill(value);
  }

  /** Is Variant? is OFF on load */
  async toggleIsVariant() {
    await this._dismissModal();
    await this.isVariantToggle.click();
  }

  async setIsVariant(on) {
    const current = await this.isVariantToggle.isChecked();
    if (current !== on) await this.toggleIsVariant();
  }

  async selectModules(names) {
    const list = Array.isArray(names) ? names : [names];
    for (const name of list) {
      await this._pickFromMultiselect(this.modulesDropdown, name);
    }
    await this.page.keyboard.press('Escape').catch(() => {});
  }

  /** The modules currently attached, as the picker's tags show them */
  async selectedModules() {
    return this.modulesDropdown.first().locator('.multiselect__tag')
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

  async clearForm() {
    await this._dismissModal();
    await this.clearFormButton.click();
  }

  /**
   * Fill the whole form in one call.
   *
   * ORDER MATTERS: modules must be chosen BEFORE "Is Variant?" is switched on.
   * Enabling Is Variant puts `multiselect--disabled` on the Modules picker, so
   * nothing can be added afterwards — but a selection made beforehand is kept
   * and saved. Toggling first is how you end up unable to set a module at all.
   */
  async fillTemplate({ name, code, description, isVariant = true, modules = ['Master Product'] }) {
    await this.fillName(name);
    if (description !== undefined) await this.fillDescription(description);
    await this.fillCode(code);
    if (modules && modules.length) await this.selectModules(modules);
    await this.setIsVariant(isVariant);
  }

  /** True when the Modules picker is disabled (Is Variant? switches this) */
  async modulesDisabled() {
    const cls = (await this.modulesDropdown.first().getAttribute('class')) || '';
    return cls.includes('multiselect--disabled');
  }

  // ─── Verification helpers ─────────────────────────────────────────────────────

  /** A successful save redirects to the templates list; a failure stays on /create */
  async expectCreated(timeout = 20000) {
    await this.page.waitForURL(/\/admin\/templates(\?.*)?$/, { timeout });
  }

  async wasRejected() {
    const stillOnCreate = /\/admin\/templates\/(create|\d+\/edit)/.test(this.page.url());
    const hasError = await this.validationMessages.first().isVisible().catch(() => false);
    const nativeInvalid = await this.page.locator('form :invalid').count().catch(() => 0);
    return stillOnCreate || hasError || nativeInvalid > 0;
  }

  // ─── List page helpers ────────────────────────────────────────────────────────

  async searchList(term) {
    if (!/\/admin\/templates(\?.*)?$/.test(this.page.url())) await this.gotoList();
    await this.listSearchField.fill(term);
    await this.page.waitForTimeout(1800); // debounced server-side search
  }

  async findInList(term) {
    await this.searchList(term);
    return this.page.locator('tbody tr', { hasText: term }).first();
  }

  /** Row values keyed by column header, for a template matched by name */
  async readRow(name) {
    await this.searchList(name);
    return this.page.evaluate((wanted) => {
      const heads = [...document.querySelectorAll('thead th')].map((h) => h.innerText.replace(/\s+/g, ' ').trim());
      const tr = [...document.querySelectorAll('tbody tr')].find((r) => r.innerText.includes(wanted));
      if (!tr) return null;
      const tds = [...tr.querySelectorAll('td')];
      const out = {};
      heads.forEach((h, i) => { if (tds[i]) out[h] = tds[i].innerText.replace(/\s+/g, ' ').trim(); });
      const edit = tr.querySelector('a[href*="/edit"]');
      const attrs = tr.querySelector('a[href*="/attributes"]');
      out._editUrl = edit ? edit.getAttribute('href') : null;
      out._attributesUrl = attrs ? attrs.getAttribute('href') : null;
      out._id = edit ? (edit.getAttribute('href').match(/templates\/(\d+)\/edit/) || [])[1] : null;
      return out;
    }, name);
  }

  async gotoEditByName(name) {
    const row = await this.findInList(name);
    await row.locator('a[href*="/edit"]').first().click();
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this._dismissModal();
  }

  /**
   * Delete a template and report whether the row actually disappeared.
   *
   * The confirmation is an **AlertifyJS** dialog (`.alertify .ajs-dialog`), NOT
   * a HeadlessUI one: it carries no `role="dialog"` and never enters
   * `#headlessui-portal-root`, so the usual dialog selectors find nothing and
   * it looks as though Delete does nothing at all. YES is `button.ajs-ok`.
   */
  async deleteByName(name, { confirm = true } = {}) {
    const row = await this.findInList(name);
    const del = row.locator('button.action-pill--delete, button:has-text("Delete"), a:has-text("Delete")').first();
    if (!(await del.count())) return false;
    await del.click();

    await this.confirmDialog.waitFor({ state: 'visible', timeout: 15000 });
    await (confirm ? this.confirmYesButton : this.confirmNoButton).click();
    await this.page.waitForTimeout(2500);

    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.searchList(name);
    return (await this.page.locator('tbody tr', { hasText: name }).count()) === 0;
  }

  /** Open the delete confirmation without answering it */
  async clickDelete(name) {
    const row = await this.findInList(name);
    await row.locator('button.action-pill--delete').first().click();
    await this.confirmDialog.waitFor({ state: 'visible', timeout: 15000 });
  }
}

module.exports = { TemplatePage };
