// pages/admin/SeasonPage.js
// Module: Inventory → Seasons → Add New Season
// URL: https://posqa.artisanscloud.com.my/admin/seasons/create
//
// Form shape (as rendered by QA):
//   Season Details    Name*, Code
//
// Two things to know before automating this form:
//
//  * There is NO DELETE. The row action is Edit only, so every season created
//    here is permanent. `deleteByName()` deliberately does not exist — use
//    `renameByName()` to repurpose a stray row instead of abandoning it.
//
//  * The create form PERSISTS A DRAFT to localStorage under the key `season`
//    and restores it on load, so stale values survive navigation and a reload —
//    the same behaviour as the Templates form. `openCreateForm()` clears that
//    key; without it a test can submit the previous attempt's Code.

class SeasonPage {
  constructor(page) {
    this.page = page;

    // ─── Season Details ───
    this.nameField = page.locator('[name="name"]');
    this.codeField = page.locator('[name="code"]');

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

    // ─── List page ───
    this.listSearchField = page.locator('input[placeholder="Search…"], input[placeholder="Search..."]').first();
    this.addNewButton = page.locator('a:has-text("Add New Season"), button:has-text("Add New Season")').first();
  }

  // ─── Navigation ──────────────────────────────────────────────────────────────

  /**
   * Open a GUARANTEED-EMPTY create form. The draft in localStorage survives a
   * plain navigation, so clearing it is the only way to be sure the fields are
   * blank — otherwise a test can submit last attempt's values and pass for the
   * wrong reason.
   */
  async openCreateForm() {
    await this.page.goto('/admin/seasons/create', { waitUntil: 'domcontentloaded' });
    await this.page.evaluate(() => {
      try { localStorage.removeItem('season'); } catch { /* private mode */ }
    });
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(700);
  }

  async gotoList() {
    await this.page.goto('/admin/seasons');
    await this.page.waitForLoadState('networkidle').catch(() => {});
  }

  /** The draft the app has stashed for this form, if any */
  async storedDraft() {
    return this.page.evaluate(() => {
      try { return localStorage.getItem('season'); } catch { return null; }
    });
  }

  // ─── Field actions ───────────────────────────────────────────────────────────

  async fillName(value) {
    await this.nameField.fill(value);
  }

  async fillCode(value) {
    await this.codeField.fill(value);
  }

  async fillSeason({ name, code }) {
    await this.fillName(name);
    if (code !== undefined && code !== null) await this.fillCode(code);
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

  /** A successful save redirects to the seasons list; a failure stays on /create */
  async expectCreated(timeout = 20000) {
    await this.page.waitForURL(/\/admin\/seasons(\?.*)?$/, { timeout });
  }

  /** Submit and wait for a real outcome rather than reading mid-request */
  async submitAndSettle() {
    await this.submit();
    await Promise.race([
      this.page.waitForURL(/\/admin\/seasons(\?.*)?$/, { timeout: 15000 }).then(() => 'created'),
      this.validationMessages.first().waitFor({ state: 'visible', timeout: 15000 }).then(() => 'rejected'),
    ]).catch(() => 'blocked-natively');
    await this.page.waitForTimeout(400);
  }

  // ─── List page helpers ────────────────────────────────────────────────────────

  async searchList(term) {
    if (!/\/admin\/seasons(\?.*)?$/.test(this.page.url())) await this.gotoList();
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
      const tr = [...document.querySelectorAll('tbody tr')]
        .find((r) => {
          const cells = [...r.querySelectorAll('td')];
          const nameIdx = heads.indexOf('Name');
          return cells[nameIdx] && cells[nameIdx].innerText.trim() === wanted;
        });
      if (!tr) return null;
      const tds = [...tr.querySelectorAll('td')];
      const out = {};
      heads.forEach((h, i) => { if (tds[i]) out[h] = tds[i].innerText.replace(/\s+/g, ' ').trim(); });
      const edit = tr.querySelector('a[href*="/edit"]');
      out._editUrl = edit ? edit.getAttribute('href') : null;
      out._id = edit ? (edit.getAttribute('href').match(/seasons\/(\d+)\/edit/) || [])[1] : null;
      return out;
    }, name);
  }

  /** Every season currently listed, at the largest page size the grid offers */
  async allSeasons() {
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
    // The grid caps page size at 100, so anything longer needs paging — reading
    // only the first page would silently under-report the list.
    const out = [];
    for (let guard = 0; guard < 40; guard += 1) {
      const rows = await this.page.evaluate(() => {
        const heads = [...document.querySelectorAll('thead th')].map((h) => h.innerText.replace(/\s+/g, ' ').trim());
        const iName = heads.indexOf('Name');
        const iCode = heads.indexOf('Code');
        const iId = heads.indexOf('ID');
        return [...document.querySelectorAll('tbody tr')]
          .filter((r) => !/No records to show/i.test(r.innerText))
          .map((r) => {
            const c = [...r.querySelectorAll('td')].map((x) => x.innerText.replace(/\s+/g, ' ').trim());
            return { id: c[iId], name: c[iName], code: c[iCode] };
          });
      });
      out.push(...rows);

      // Icon-only `.page-link` buttons with NO text: first/prev lead,
      // next/last trail — so "next" is second from the end.
      const arrows = this.page.locator('.page-link').filter({ hasText: /^\s*$/ });
      const n = await arrows.count();
      if (n < 2) break;
      const next = arrows.nth(n - 2);
      if (!(await next.isEnabled().catch(() => false))) break;

      const before = rows[0] ? rows[0].id : null;
      await next.click().catch(() => {});
      await this.page.waitForTimeout(2500);
      const after = await this.page.evaluate(() => document.querySelector('tbody tr td')?.innerText.trim());
      if (after === before) break;
    }
    return out;
  }

  async gotoEditByName(name) {
    const row = await this.readRow(name);
    if (!row || !row._editUrl) throw new Error(`SeasonPage: no season named "${name}"`);
    await this.page.goto(row._editUrl, { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(800);
    return row;
  }

  /**
   * Rename an existing season. With no delete available, this is how a stray
   * row gets folded back into the real data instead of being left as litter.
   */
  async renameByName(oldName, { name, code }) {
    await this.gotoEditByName(oldName);
    if (name !== undefined) await this.fillName(name);
    if (code !== undefined) await this.fillCode(code);
    await this.page.locator('button:has-text("Update"), button[type="submit"]').last().click();
    await this.page.waitForURL(/\/admin\/seasons(\?.*)?$/, { timeout: 30000 }).catch(() => {});
    await this.page.waitForTimeout(1500);
    return (await this.readRow(name)) !== null;
  }
}

module.exports = { SeasonPage };
