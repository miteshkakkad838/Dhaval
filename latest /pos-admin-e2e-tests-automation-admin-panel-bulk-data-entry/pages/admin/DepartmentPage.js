// pages/admin/DepartmentPage.js
// Module: Inventory → Departments → Add New Department
// URL: https://posqa.artisanscloud.com.my/admin/departments/create
//
// Form shape (as rendered by QA):
//   Name*, Code, Commission Type* (Percentage | Flat), and ONE commission field
//   whose identity depends on the type:
//     Percentage -> input[name="commission_percentage"]  ("Promoter Commission Percentage")
//     Flat       -> input[name="flat_commission"]        ("Promoter Flat Commission")
//
// Things worth knowing:
//
//  * Commission Type is a pair of BUTTONS, not radios, and neither carries
//    aria-pressed or a distinguishing class — so the reliable way to tell which
//    is active is WHICH FIELD EXISTS. `commissionType()` does exactly that.
//
//  * Switching type REPLACES the field; anything typed into the other one is
//    gone. Always set the type before filling the amount.
//
//  * The create form persists a draft to localStorage under the key
//    `department` — the same defect as the Templates (`template`) and Seasons
//    (`season`) forms. `openCreateForm()` clears it.
//
//  * Delete DOES work here, confirmed through an AlertifyJS dialog
//    (`.alertify .ajs-dialog`, YES = `button.ajs-ok`).

class DepartmentPage {
  constructor(page) {
    this.page = page;

    // ─── Fields ───
    this.nameField = page.locator('[name="name"]');
    this.codeField = page.locator('[name="code"]');
    this.percentageField = page.locator('[name="commission_percentage"]');
    this.flatField = page.locator('[name="flat_commission"]');

    // ─── Commission type toggle ───
    this.percentageButton = page.locator('button').filter({ hasText: /^Percentage$/ }).first();
    this.flatButton = page.locator('button').filter({ hasText: /^Flat$/ }).first();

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

    // ─── Confirmation dialog (AlertifyJS — NOT role="dialog") ───
    this.confirmDialog = page.locator('.alertify .ajs-dialog');
    this.confirmYesButton = this.confirmDialog.locator('button.ajs-ok');
    this.confirmNoButton = this.confirmDialog.locator('button.ajs-cancel');

    // ─── List page ───
    this.listSearchField = page.locator('input[placeholder="Search…"], input[placeholder="Search..."]').first();
  }

  // ─── Navigation ──────────────────────────────────────────────────────────────

  /** Open a GUARANTEED-EMPTY create form (the draft in localStorage survives navigation). */
  async openCreateForm() {
    await this.page.goto('/admin/departments/create', { waitUntil: 'domcontentloaded' });
    await this.page.evaluate(() => {
      try { localStorage.removeItem('department'); } catch { /* private mode */ }
    });
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(700);
  }

  async gotoList() {
    await this.page.goto('/admin/departments');
    await this.page.waitForLoadState('networkidle').catch(() => {});
  }

  // ─── Field actions ───────────────────────────────────────────────────────────

  async fillName(value) {
    await this.nameField.fill(value);
  }

  async fillCode(value) {
    await this.codeField.fill(value);
  }

  /**
   * Which commission type is active, inferred from the field on screen — the
   * toggle buttons give away nothing useful in their markup.
   * @returns {Promise<'Percentage'|'Flat'|'unknown'>}
   */
  async commissionType() {
    if (await this.percentageField.count()) return 'Percentage';
    if (await this.flatField.count()) return 'Flat';
    return 'unknown';
  }

  /** Switch the commission type; switching REPLACES the amount field. */
  async setCommissionType(type) {
    if (await this.commissionType() === type) return;
    await (type === 'Flat' ? this.flatButton : this.percentageButton).click();
    await this.page.waitForTimeout(800);
  }

  /** Set the commission amount for whichever type is currently active. */
  async fillCommission(value) {
    const type = await this.commissionType();
    if (type === 'Flat') await this.flatField.fill(String(value));
    else await this.percentageField.fill(String(value));
  }

  /** Fill the whole form. Type is set BEFORE the amount, because switching wipes it. */
  async fillDepartment({ name, code, commissionType = 'Percentage', commission }) {
    await this.fillName(name);
    if (code !== undefined && code !== null) await this.fillCode(code);
    await this.setCommissionType(commissionType);
    if (commission !== undefined && commission !== null) await this.fillCommission(commission);
  }

  async submit() {
    await this.submitButton.click();
  }

  async cancel() {
    await this.cancelButton.click();
  }

  async clearForm() {
    await this.clearFormButton.click();
  }

  // ─── Verification helpers ─────────────────────────────────────────────────────

  async expectCreated(timeout = 20000) {
    await this.page.waitForURL(/\/admin\/departments(\?.*)?$/, { timeout });
  }

  /** Submit and wait for a real outcome rather than reading mid-request. */
  async submitAndSettle() {
    await this.submit();
    await Promise.race([
      this.page.waitForURL(/\/admin\/departments(\?.*)?$/, { timeout: 15000 }).then(() => 'created'),
      this.validationMessages.first().waitFor({ state: 'visible', timeout: 15000 }).then(() => 'rejected'),
    ]).catch(() => 'blocked-natively');
    await this.page.waitForTimeout(400);
  }

  // ─── List page helpers ────────────────────────────────────────────────────────

  async searchList(term) {
    if (!/\/admin\/departments(\?.*)?$/.test(this.page.url())) await this.gotoList();
    await this.listSearchField.fill(term);
    await this.page.waitForTimeout(1800); // debounced server-side search
  }

  async findInList(term) {
    await this.searchList(term);
    return this.page.locator('tbody tr', { hasText: term }).first();
  }

  /** Row values keyed by column header, matched on an EXACT name */
  async readRow(name) {
    await this.searchList(name);
    return this.page.evaluate((wanted) => {
      const heads = [...document.querySelectorAll('thead th')].map((h) => h.innerText.replace(/\s+/g, ' ').trim());
      const iName = heads.indexOf('Name');
      const tr = [...document.querySelectorAll('tbody tr')].find((r) => {
        const cells = [...r.querySelectorAll('td')];
        return cells[iName] && cells[iName].innerText.trim() === wanted;
      });
      if (!tr) return null;
      const tds = [...tr.querySelectorAll('td')];
      const out = {};
      heads.forEach((h, i) => { if (tds[i]) out[h] = tds[i].innerText.replace(/\s+/g, ' ').trim(); });
      const edit = tr.querySelector('a[href*="/edit"]');
      out._editUrl = edit ? edit.getAttribute('href') : null;
      out._id = edit ? (edit.getAttribute('href').match(/departments\/(\d+)\/edit/) || [])[1] : null;
      return out;
    }, name);
  }

  /** Every department currently listed, at the largest page size the grid offers */
  async allDepartments() {
    await this.gotoList();
    await this.page.waitForTimeout(2000);
    const sizeToggle = this.page.locator('button.dropdown-toggle').filter({ hasText: /^\s*\d+\s*$/ }).first();
    if (await sizeToggle.count()) {
      await sizeToggle.click().catch(() => {});
      await this.page.waitForTimeout(1000);
      const sizes = this.page.locator('.dropdown-menu a, .dropdown-menu button, [role="menu"] a, [role="menu"] button')
        .filter({ hasText: /^\s*\d+\s*$/ });
      const n = await sizes.count();
      if (n) { await sizes.nth(n - 1).click().catch(() => {}); await this.page.waitForTimeout(3000); }
    }
    // The grid caps page size at 100, so anything longer needs paging. Reading
    // one page and treating the rest as missing is exactly the mistake that
    // produced a false bug report earlier in this project.
    const out = [];
    for (let guard = 0; guard < 40; guard += 1) {
      const rows = await this.page.evaluate(() => {
        const heads = [...document.querySelectorAll('thead th')].map((h) => h.innerText.replace(/\s+/g, ' ').trim());
        const iName = heads.indexOf('Name');
        const iCode = heads.indexOf('Code');
        const iId = heads.indexOf('Id');
        return [...document.querySelectorAll('tbody tr')]
          .filter((r) => !/No records to show/i.test(r.innerText))
          .map((r) => {
            const c = [...r.querySelectorAll('td')].map((x) => x.innerText.replace(/\s+/g, ' ').trim());
            return { id: c[iId], name: c[iName], code: c[iCode] };
          });
      });
      out.push(...rows);

      // The pager renders icon-only `.page-link` buttons with NO text —
      // first/prev lead and next/last trail — so "next" is second from the end.
      const arrows = this.page.locator('.page-link').filter({ hasText: /^\s*$/ });
      const n = await arrows.count();
      if (n < 2) break;
      const next = arrows.nth(n - 2);
      if (!(await next.isEnabled().catch(() => false))) break;

      const before = rows[0] ? rows[0].id : null;
      await next.click().catch(() => {});
      await this.page.waitForTimeout(2500);
      const after = await this.page.evaluate(() => document.querySelector('tbody tr td')?.innerText.trim());
      if (after === before) break;   // pagination did not actually move
    }
    return out;
  }

  async gotoEditByName(name) {
    const row = await this.readRow(name);
    if (!row || !row._editUrl) throw new Error(`DepartmentPage: no department named "${name}"`);
    await this.page.goto(row._editUrl, { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(800);
    return row;
  }

  /** Delete a department; returns true when the row is gone afterwards. */
  async deleteByName(name, { confirm = true } = {}) {
    const row = await this.findInList(name);
    if (!(await row.count())) return true;

    await row.locator('button.action-pill--delete, button:has-text("Delete")').first().click();
    await this.confirmDialog.waitFor({ state: 'visible', timeout: 15000 });
    await (confirm ? this.confirmYesButton : this.confirmNoButton).click();
    await this.page.waitForTimeout(2500);

    // The app refreshes the list itself after a delete, so an explicit reload
    // races it and aborts ("maybe frame was detached?"). Navigate instead.
    await this.gotoList();
    await this.searchList(name);
    return (await this.page.locator('tbody tr', { hasText: name }).count()) === 0;
  }
}

module.exports = { DepartmentPage };
