// pages/admin/TagPage.js
// Module: Inventory → Tags → Add New Tag
// URL: https://posqa.artisanscloud.com.my/admin/tags/create
//
// The simplest form in the admin: a single Name field.
//
// Worth knowing:
//  * Save is `POST /admin/tags` with `{"name": "..."}`. Sending an `x-inertia`
//    header makes the app answer **409** (asset-version conflict) even though
//    the record IS created — so never judge success by status when that header
//    is set. Without it the reply is a 200 carrying the rendered page, which
//    means a duplicate also returns 200: the BODY is what distinguishes them.
//  * This form does NOT leak a draft to localStorage, unlike Templates,
//    Seasons and Departments. There is no `tag` key.
//  * Delete works, confirmed through an AlertifyJS dialog.

class TagPage {
  constructor(page) {
    this.page = page;

    this.nameField = page.locator('[name="name"]');

    this.submitButton = page.locator('button[type="submit"]').last();
    this.cancelButton = page.locator('button:has-text("Cancel"), a:has-text("Cancel")').last();

    this.validationErrors =
      page.locator('.invalid-feedback, .text-danger, [class*="error-msg"], span.text-red-500');
    // The red "*" required markers match the selector above, so assert on this.
    this.validationMessages = this.validationErrors.filter({ hasNotText: /^\s*\*\s*$/ });
    this.toast = page.locator('.alertify-notifier .ajs-message').first();

    // ─── Confirmation dialog (AlertifyJS — NOT role="dialog") ───
    this.confirmDialog = page.locator('.alertify .ajs-dialog');
    this.confirmYesButton = this.confirmDialog.locator('button.ajs-ok');
    this.confirmNoButton = this.confirmDialog.locator('button.ajs-cancel');

    this.listSearchField = page.locator('input[placeholder="Search…"], input[placeholder="Search..."]').first();
  }

  // ─── Navigation ──────────────────────────────────────────────────────────────

  async openCreateForm() {
    await this.page.goto('/admin/tags/create', { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(600);
  }

  async gotoList() {
    await this.page.goto('/admin/tags');
    await this.page.waitForLoadState('networkidle').catch(() => {});
  }

  // ─── Field actions ───────────────────────────────────────────────────────────

  async fillName(value) {
    await this.nameField.fill(value);
  }

  async submit() {
    await this.submitButton.click();
  }

  async cancel() {
    await this.cancelButton.click();
  }

  async expectCreated(timeout = 20000) {
    await this.page.waitForURL(/\/admin\/tags(\?.*)?$/, { timeout });
  }

  /** Submit and wait for a real outcome rather than reading mid-request. */
  async submitAndSettle() {
    await this.submit();
    await Promise.race([
      this.page.waitForURL(/\/admin\/tags(\?.*)?$/, { timeout: 15000 }).then(() => 'created'),
      this.validationMessages.first().waitFor({ state: 'visible', timeout: 15000 }).then(() => 'rejected'),
    ]).catch(() => 'blocked-natively');
    await this.page.waitForTimeout(400);
  }

  // ─── List page helpers ────────────────────────────────────────────────────────

  async searchList(term) {
    if (!/\/admin\/tags(\?.*)?$/.test(this.page.url())) await this.gotoList();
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
      out._id = edit ? (edit.getAttribute('href').match(/tags\/(\d+)\/edit/) || [])[1] : null;
      return out;
    }, name);
  }

  /** The total the list footer reports — cheaper and safer than counting rows. */
  async totalFromFooter() {
    await this.gotoList();
    await this.page.waitForTimeout(2200);
    const text = await this.page.evaluate(() =>
      document.querySelector('.jtable-footer__count')?.innerText.replace(/\s+/g, ' ').trim() || '');
    const m = text.match(/of\s+([\d,]+)\s+entries/i);
    return m ? parseInt(m[1].replace(/,/g, ''), 10) : null;
  }

  /**
   * Every tag name, paging to the end. The grid caps page size at 100, so a
   * single read silently under-reports a list this size.
   */
  async allTagNames() {
    await this.gotoList();
    await this.page.waitForTimeout(2200);

    const sizeToggle = this.page.locator('button.dropdown-toggle').filter({ hasText: /^\s*\d+\s*$/ }).first();
    if (await sizeToggle.count()) {
      await sizeToggle.click().catch(() => {});
      await this.page.waitForTimeout(1000);
      const sizes = this.page.locator('.dropdown-menu a, .dropdown-menu button, [role="menu"] a, [role="menu"] button')
        .filter({ hasText: /^\s*\d+\s*$/ });
      const n = await sizes.count();
      if (n) { await sizes.nth(n - 1).click().catch(() => {}); await this.page.waitForTimeout(3500); }
    }

    // Page count comes from the FOOTER, not from walking until the next arrow
    // looks spent. A next-arrow walk stopped early on this list and reported a
    // seeded tag as missing when it was simply on an uncollected page.
    const read = () => this.page.evaluate(() => {
      const heads = [...document.querySelectorAll('thead th')].map((h) => h.innerText.trim());
      const iName = heads.indexOf('Name');
      const footer = document.querySelector('.jtable-footer__count')?.innerText.replace(/\s+/g, ' ').trim() || '';
      const m = footer.match(/Showing\s+([\d,]+)[–-]([\d,]+)\s+of\s+([\d,]+)/i);
      return {
        names: [...document.querySelectorAll('tbody tr')]
          .filter((r) => !/No records to show/i.test(r.innerText))
          .map((r) => (r.querySelectorAll('td')[iName]?.innerText || '').trim())
          .filter(Boolean),
        total: m ? parseInt(m[3].replace(/,/g, ''), 10) : null,
      };
    });

    const names = [];
    const first = await read();
    names.push(...first.names);
    const perPage = first.names.length || 1;
    const pages = first.total ? Math.ceil(first.total / perPage) : 1;

    for (let p = 2; p <= pages && p <= 60; p += 1) {
      const numbered = this.page.locator('.page-link').filter({ hasText: new RegExp(`^\\s*${p}\\s*$`) }).first();
      if (await numbered.count() && await numbered.isEnabled().catch(() => false)) {
        await numbered.click().catch(() => {});
      } else {
        // Icon-only `.page-link` buttons carry no text: first/prev lead,
        // next/last trail, so "next" is second from the end.
        const arrows = this.page.locator('.page-link').filter({ hasText: /^\s*$/ });
        const n = await arrows.count();
        if (n < 2) break;
        await arrows.nth(n - 2).click().catch(() => {});
      }
      await this.page.waitForTimeout(2300);
      const cur = await read();
      names.push(...cur.names);
    }
    return names;
  }

  async gotoEditByName(name) {
    const row = await this.readRow(name);
    if (!row || !row._editUrl) throw new Error(`TagPage: no tag named "${name}"`);
    await this.page.goto(row._editUrl, { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(800);
    return row;
  }

  /** Delete a tag; returns true when the row is gone afterwards. */
  async deleteByName(name, { confirm = true } = {}) {
    const row = await this.findInList(name);
    if (!(await row.count())) return true;

    await row.locator('button.action-pill--danger, button.action-pill--delete, button:has-text("Delete")').first().click();
    await this.confirmDialog.waitFor({ state: 'visible', timeout: 15000 });
    await (confirm ? this.confirmYesButton : this.confirmNoButton).click();
    await this.page.waitForTimeout(2500);

    // The app refreshes the list itself; an explicit reload here races it.
    await this.gotoList();
    await this.searchList(name);
    return (await this.page.locator('tbody tr', { hasText: name }).count()) === 0;
  }
}

module.exports = { TagPage };
