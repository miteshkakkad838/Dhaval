// pages/admin/UnitOfMeasurePage.js
// Module: Inventory → Unit of Measures (UOM) and their Derivatives
// URLs:   https://posqa.artisanscloud.com.my/admin/unit-of-measures
//         https://posqa.artisanscloud.com.my/admin/unit-of-measures/<id>/derivatives
//
// Form shape (as rendered by QA):
//   UOM         Name*, Allow Decimal Quantity? (checkbox)
//   Derivative  Name*, Type* (Ratio | Flat), Quantity*
//
// ─── Read this before automating ─────────────────────────────────────────────
//
//  * THERE IS NO DELETE FOR A UOM — the row action is ARCHIVE, and archiving is
//    ONE WAY. There is no archived view, no filter and no restore route
//    (`/<id>/edit` on an archived row is a 404), yet the archived row KEEPS its
//    name reserved: re-creating it is refused with "The name has already been
//    taken." So every UOM name this suite archives is consumed permanently.
//    That is why nothing here archives a record it did not create, and why the
//    archive test uses a throwaway `QA UOM …` name it is content to burn.
//    Derivatives, by contrast, DO delete properly.
//
//  * The create form PERSISTS A DRAFT to localStorage under the key
//    `unitOfMeasure` and restores it on load — the same defect as Templates
//    (`template`), Seasons (`season`) and Departments (`department`).
//    `openCreateForm()` clears that key; without it a test submits the previous
//    attempt's Name.
//
//  * THE TYPE PICKER IS A TOGGLE. It is a vue-multiselect that arrives with
//    "Ratio" already chosen, and clicking the option that is ALREADY selected
//    DESELECTS it, leaving Type empty. `selectType()` therefore reads the
//    current value first and only clicks when a change is actually needed.
//    (When Type is empty the third label falls back from "Ratio *"/"Flat *" to
//    the generic "Quantity *" — that is the picker being empty, not a bug.)
//
//  * Quantity is `input[name="ratio"]` for BOTH types. Server rules: required,
//    numeric, at least 0.01, and at most SEVEN integer digits — 9999999.99 is
//    accepted, 99999999 is not, though the message claims a 9-digit limit.
//
//  * THE PARENT'S "Allow Decimal Quantity?" FLAG SWAPS THE WHOLE QUANTITY
//    RULESET on its derivatives — not merely whether fractions are allowed:
//
//               decimals OFF                 decimals ON
//      minimum  "must be at least 1."        "must be at least 0.01."
//      bad text "must be an integer."        "must be a number."
//      0.25     refused                      accepted
//
//    Confirmed both ways on QA. So a test that wants 0.25, or that asserts the
//    0.01 floor or the "must be a number" wording, has to create its unit with
//    decimals ENABLED first.
//
//  * The server's validation messages call the field "ratio" while the form
//    labels it "Quantity" — expect that mismatch when matching on text.
//
//  * Derivative names are unique PER UOM, not globally — the same derivative
//    name can hang off two different units.
//
//  * Confirmations are AlertifyJS (`.alertify .ajs-dialog`, YES = `button.ajs-ok`)
//    with no `role="dialog"` and not in `#headlessui-portal-root`.
//
//  * Endpoints, for reference:
//      POST /admin/unit-of-measures                  {name, allow_decimal_qty}
//      POST /admin/unit-of-measures/<id>/derivatives {name, ratio, derivative_type}
//           derivative_type: 1 = Ratio, 2 = Flat
//      POST /admin/unit-of-measures/<id>/delete      (archive)

const DERIVATIVE_TYPE = { Ratio: 1, Flat: 2 };

class UnitOfMeasurePage {
  constructor(page) {
    this.page = page;

    // ─── UOM fields ───
    this.nameField = page.locator('[name="name"]');
    // The only checkbox on the form; it defaults to OFF (unlike the Counter
    // switch, which defaults ON).
    this.decimalCheckbox = page.locator('input.form-check-input').first();

    // ─── Derivative fields ───
    this.derivativeNameField = page.locator('[name="name"]');
    this.typePicker = page.locator('.multiselect').first();
    this.quantityField = page.locator('[name="ratio"]');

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
    this.addDerivativeButton = page.locator('a:has-text("Add Derivative")').first();
  }

  // ─── Navigation ──────────────────────────────────────────────────────────────

  /** Open a GUARANTEED-EMPTY create form (the draft in localStorage survives navigation). */
  async openCreateForm() {
    await this.page.goto('/admin/unit-of-measures/create', { waitUntil: 'domcontentloaded' });
    await this.page.evaluate(() => {
      try { localStorage.removeItem('unitOfMeasure'); } catch { /* private mode */ }
    });
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(800);
  }

  async gotoList() {
    await this.page.goto('/admin/unit-of-measures');
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.waitForGrid();
  }

  async gotoEdit(id) {
    await this.page.goto(`/admin/unit-of-measures/${id}/edit`, { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(900);
  }

  async gotoDerivatives(id) {
    await this.page.goto(`/admin/unit-of-measures/${id}/derivatives`, { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.waitForGrid();
  }

  /**
   * Wait for a grid to hold REAL content.
   *
   * These lists paint skeleton rows first: `tbody tr` exists immediately but
   * every `<td>` is empty, so reading a cell straight after navigating returns
   * "" — which surfaces as a null edit href, a null Status checkbox or a NaN
   * Value rather than as an obvious failure. Settle for either a row whose
   * first cell has text, or the explicit empty-state row.
   */
  async waitForGrid(timeout = 30000) {
    await this.page.waitForFunction(() => {
      const rows = [...document.querySelectorAll('tbody tr')];
      if (!rows.length) return false;
      if (rows.some((r) => /No records to show/i.test(r.innerText))) return true;
      return rows.some((r) => {
        const td = r.querySelector('td');
        return td && td.innerText.trim() !== '';
      });
    }, undefined, { timeout }).catch(() => { /* fall through and let the caller assert */ });
    await this.page.waitForTimeout(300);
  }

  async openDerivativeCreateForm(id) {
    await this.page.goto(`/admin/unit-of-measures/${id}/derivatives/create`, { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(1000);
  }

  // ─── Field actions ───────────────────────────────────────────────────────────

  async fillName(value) {
    await this.nameField.fill(value);
  }

  async setAllowDecimal(on) {
    if ((await this.decimalCheckbox.isChecked()) !== on) {
      await this.decimalCheckbox.click();
    }
  }

  async allowDecimal() {
    return this.decimalCheckbox.isChecked();
  }

  /** The Type currently showing, or null when the picker is empty. */
  async selectedType() {
    const txt = (await this.typePicker.innerText()).replace(/\s+/g, ' ').trim();
    const m = txt.match(/\b(Ratio|Flat)\b/);
    return m ? m[1] : null;
  }

  /**
   * Choose a derivative Type. The picker TOGGLES — clicking the already-selected
   * option clears it — so this only clicks when the value actually differs.
   */
  async selectType(type) {
    if ((await this.selectedType()) === type) return;
    await this.typePicker.click();
    await this.page.waitForTimeout(500);
    await this.page.locator('.multiselect__element', { hasText: new RegExp(`^${type}$`) }).first().click();
    await this.page.waitForTimeout(400);
  }

  /** Deliberately clear the Type by clicking the option that is already chosen. */
  async clearType() {
    const current = await this.selectedType();
    if (!current) return;
    await this.typePicker.click();
    await this.page.waitForTimeout(500);
    await this.page.locator('.multiselect__element', { hasText: new RegExp(`^${current}$`) }).first().click();
    await this.page.waitForTimeout(400);
  }

  async fillQuantity(value) {
    await this.quantityField.fill(String(value));
  }

  async fillDerivative({ name, type = 'Ratio', quantity }) {
    if (name !== undefined) await this.derivativeNameField.fill(name);
    if (type !== undefined && type !== null) await this.selectType(type);
    if (quantity !== undefined) await this.fillQuantity(quantity);
  }

  // ─── Submitting ──────────────────────────────────────────────────────────────

  async submit() {
    await this.submitButton.click();
  }

  async cancel() {
    await this.cancelButton.click();
  }

  async expectCreated(timeout = 25000) {
    await this.page.waitForURL(/\/admin\/unit-of-measures(\?.*)?$/, { timeout });
  }

  async expectDerivativeCreated(uomId, timeout = 25000) {
    await this.page.waitForURL(
      new RegExp(`/admin/unit-of-measures/${uomId}/derivatives(\\?.*)?$`), { timeout });
  }

  /**
   * Submit and wait for a real OUTCOME rather than reading mid-request.
   * "Still on /create" is also true while the POST is in flight, so racing the
   * redirect against a visible validation message is the only safe read.
   */
  async submitAndSettle(successPattern = /\/admin\/unit-of-measures(\?.*)?$/) {
    await this.submit();
    // 30s, not 15 — this QA box degrades to 30-45s per request under load, and
    // a duplicate-name check that answers slowly otherwise looks like a form
    // that produced no message at all.
    await Promise.race([
      this.page.waitForURL(successPattern, { timeout: 30000 }).then(() => 'created'),
      this.validationMessages.first().waitFor({ state: 'visible', timeout: 30000 }).then(() => 'rejected'),
    ]).catch(() => 'blocked-natively');
    await this.page.waitForTimeout(500);
  }

  /** Visible server-side validation text, with the red "*" markers stripped out. */
  async errorMessages() {
    return this.page.evaluate(() =>
      [...document.querySelectorAll('.invalid-feedback, .text-danger, span.text-red-500, [class*="error-msg"]')]
        .map((e) => e.innerText.replace(/\s+/g, ' ').trim())
        .filter((t) => t && t !== '*'));
  }

  // ─── UOM list helpers ─────────────────────────────────────────────────────────

  async searchList(term) {
    if (!/\/admin\/unit-of-measures(\?.*)?$/.test(this.page.url())) await this.gotoList();
    await this.listSearchField.fill(term);
    await this.page.waitForTimeout(1800); // debounced server-side search
    await this.waitForGrid();
  }

  async findInList(term) {
    await this.searchList(term);
    return this.page.locator('tbody tr', { hasText: term }).first();
  }

  /** Row values keyed by column header, matched on an EXACT name. */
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
      out._editUrl = edit ? edit.getAttribute('href').replace(/^https?:\/\/[^/]+/, '') : null;
      out._id = edit ? (edit.getAttribute('href').match(/unit-of-measures\/(\d+)\/edit/) || [])[1] : null;
      return out;
    }, name);
  }

  async idByName(name) {
    const row = await this.readRow(name);
    return row ? row._id : null;
  }

  /** The total the list footer reports — cheaper and safer than counting rows. */
  async totalFromFooter() {
    await this.gotoList();
    await this.page.waitForTimeout(2000);
    const text = await this.page.evaluate(() =>
      document.querySelector('.jtable-footer__count')?.innerText.replace(/\s+/g, ' ').trim() || '');
    const m = text.match(/of\s+([\d,]+)\s+entries/i);
    return m ? parseInt(m[1].replace(/,/g, ''), 10) : null;
  }

  /**
   * Every UOM name, paging to the end. The grid caps page size at 100, so a
   * single read silently under-reports once the list outgrows one page —
   * the page count comes from the FOOTER, never from walking until the next
   * arrow looks spent.
   */
  async allNames() {
    return (await this.allNamesWithTotal()).names;
  }

  /**
   * Names AND the footer total from the SAME traversal. Reading the total in a
   * separate visit is racy whenever anything else is creating or archiving
   * units — which two parallel workers certainly are.
   */
  async allNamesWithTotal() {
    await this.gotoList();
    await this.page.waitForTimeout(2000);
    await this._maximisePageSize();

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
      await this.page.waitForTimeout(2200);
      names.push(...(await read()).names);
    }
    return { names, total: first.total };
  }

  async _maximisePageSize() {
    const toggle = this.page.locator('button.dropdown-toggle').filter({ hasText: /^\s*\d+\s*$/ }).first();
    if (!(await toggle.count())) return;
    await toggle.click().catch(() => {});
    await this.page.waitForTimeout(900);
    const sizes = this.page.locator('.dropdown-menu a, .dropdown-menu button, [role="menu"] a, [role="menu"] button')
      .filter({ hasText: /^\s*\d+\s*$/ });
    const n = await sizes.count();
    if (n) { await sizes.nth(n - 1).click().catch(() => {}); await this.page.waitForTimeout(2500); }
  }

  /**
   * ARCHIVE a UOM. One way — there is no restore and the name stays reserved.
   * Returns true when the row has gone from the list.
   */
  async archiveByName(name, { confirm = true } = {}) {
    const row = await this.findInList(name);
    if (!(await row.count())) return true;

    await row.locator('button.action-pill--danger, button:has-text("Archive")').first().click();
    await this.confirmDialog.waitFor({ state: 'visible', timeout: 15000 });
    await (confirm ? this.confirmYesButton : this.confirmNoButton).click();
    await this.page.waitForTimeout(2500);

    // The app refreshes the list itself; an explicit reload here races it.
    await this.gotoList();
    await this.searchList(name);
    return (await this.page.locator('tbody tr', { hasText: name }).count()) === 0;
  }

  // ─── Derivative list helpers ──────────────────────────────────────────────────

  /** The UOM name the derivatives screen is scoped to ("Derivatives: Pieces"). */
  async derivativeScopeName() {
    const t = await this.page.locator('h1, h2, h3').first().innerText();
    return t.replace(/\s+/g, ' ').replace(/^Derivatives:\s*/i, '').trim();
  }

  /** Every derivative row on a UOM, keyed by column header. */
  async derivativeRows() {
    // The caller may have arrived here via a form redirect rather than
    // gotoDerivatives(), so wait for real cells here too.
    await this.waitForGrid();
    return this.page.evaluate(() => {
      const heads = [...document.querySelectorAll('thead th')].map((h) => h.innerText.replace(/\s+/g, ' ').trim());
      const iStatus = heads.indexOf('Status');
      return [...document.querySelectorAll('tbody tr')]
        .filter((r) => !/No records to show/i.test(r.innerText))
        .map((r) => {
          const tds = [...r.querySelectorAll('td')];
          const o = {};
          heads.forEach((h, i) => { if (tds[i]) o[h] = tds[i].innerText.replace(/\s+/g, ' ').trim(); });
          // Status is a SWITCH, so it has no text — read the checkbox instead.
          const sw = tds[iStatus]?.querySelector('input[type="checkbox"]');
          o._active = sw ? sw.checked : null;
          const a = r.querySelector('a[href]');
          o._editUrl = a ? a.getAttribute('href').replace(/^https?:\/\/[^/]+/, '') : null;
          return o;
        });
    });
  }

  async derivativeNames(uomId) {
    if (uomId !== undefined) await this.gotoDerivatives(uomId);
    return (await this.derivativeRows()).map((r) => r.Name);
  }

  /** Add one derivative to a UOM. Returns true when the list took it. */
  async addDerivative(uomId, { name, type = 'Ratio', quantity }) {
    await this.openDerivativeCreateForm(uomId);
    await this.fillDerivative({ name, type, quantity });
    await this.submitAndSettle(new RegExp(`/admin/unit-of-measures/${uomId}/derivatives(\\?.*)?$`));
    return new RegExp(`/admin/unit-of-measures/${uomId}/derivatives(\\?.*)?$`).test(this.page.url());
  }

  /** Flip a derivative's Status switch and wait for the server to confirm. */
  async toggleDerivativeStatus(name) {
    const row = this.page.locator('tbody tr', { hasText: name }).first();
    const sw = row.locator('input[type="checkbox"]').first();
    const before = await sw.isChecked();
    await sw.click();
    await this.page.waitForTimeout(2500);
    return before;
  }

  /** Delete a derivative — unlike a UOM, this really does remove it. */
  async deleteDerivative(uomId, name, { confirm = true } = {}) {
    await this.gotoDerivatives(uomId);
    const row = this.page.locator('tbody tr', { hasText: name }).first();
    if (!(await row.count())) return true;

    await row.locator('button.action-pill--danger, button:has-text("Delete")').first().click();
    await this.confirmDialog.waitFor({ state: 'visible', timeout: 15000 });
    await (confirm ? this.confirmYesButton : this.confirmNoButton).click();
    await this.page.waitForTimeout(2500);

    await this.gotoDerivatives(uomId);
    return (await this.page.locator('tbody tr', { hasText: name }).count()) === 0;
  }
}

module.exports = { UnitOfMeasurePage, DERIVATIVE_TYPE };
