// pages/StockTransferPage.js
// Stock Transfer list + Transfer/Request Order creation.
//
// Locator derivation (dense forms — noted):
//  - List: /admin/stock-transfers (columns incl. Transfer Number, Transfer Type, From,
//    To, Status, Items). Row actions via the 3-dot kebab (an <a href="javascript:;">).
//  - Create TO: /admin/stock-transfers/create/transfer_order ; RO: .../request_order.
//    From/To each have Store/Warehouse/All tabs + a multiselect. Store placeholders:
//    "Select the origin store for this request." / "Select where the stock will be
//    transferred to.". After From+To are set the product section renders under the
//    "Registered Products" tab (a default row appears — do NOT click "+ Add").
//    In the product row: Product Selection = "Product Name/UPC to search…" multiselect;
//    the "Transfer Stock" qty is a TEXT input (class w-24 text-center), NOT type=number
//    (type=number in that row is "Package Type Quantity").
//  - The product section render is timing-flaky, so createOrder() retries with a reload.
//  - Per-action timeouts are set so a blocked control fails fast.

const PROD_SEL = 'tbody .multiselect:has(input[placeholder="Product Name/UPC to search..."])';

class StockTransferPage {
  constructor(page) { this.page = page; }

  async _dismiss() {
    const d = this.page.locator('[role="dialog"]');
    if (await d.isVisible({ timeout: 400 }).catch(() => false)) {
      const c = this.page.locator('[role="dialog"] button:has-text("Close")');
      if (await c.count() > 0) { await c.first().click({ timeout: 4000 }).catch(() => {}); await d.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {}); }
    }
  }

  async _pickMs(placeholder, value) {
    const ms = this.page.locator(`.multiselect:has(input[placeholder="${placeholder}"])`).first();
    await ms.click({ timeout: 12000 });
    await ms.locator('input').first().fill(value);
    await this.page.waitForTimeout(1000);
    await this.page.locator('.multiselect__option').filter({ hasText: value }).first().click({ timeout: 10000 });
    await this.page.waitForTimeout(800);
  }

  // ─── navigation ─────────────────────────────────────────────────────────────
  async openTransferOrder() {
    await this.page.goto('/admin/stock-transfers/create/transfer_order', { waitUntil: 'domcontentloaded' });
    await this.page.waitForTimeout(3000); await this._dismiss();
  }
  async openRequestOrder() {
    await this.page.goto('/admin/stock-transfers/create/request_order', { waitUntil: 'domcontentloaded' });
    await this.page.waitForTimeout(3000); await this._dismiss();
  }

  // ─── header fields ───────────────────────────────────────────────────────────
  async setFromLocation(type, name) {
    if (type && type !== 'Store') { await this.page.locator(`button:has-text("${type}")`).first().click({ timeout: 8000 }).catch(() => {}); await this.page.waitForTimeout(400); }
    const ph = type === 'Warehouse' ? 'Select the origin warehouse for this request.' : 'Select the origin store for this request.';
    await this._pickMs(ph, name);
  }
  async setToLocation(type, name) {
    if (type && type !== 'Store') { await this.page.locator(`button:has-text("${type}")`).nth(1).click({ timeout: 8000 }).catch(() => {}); await this.page.waitForTimeout(400); }
    await this._pickMs('Select where the stock will be transferred to.', name);
  }
  async fillReferenceNumber(ref) { await this.page.locator('[name="reference_number"]').fill(ref).catch(() => {}); }
  async selectReason(reason) { await this._pickMs('-- Select Reason --', reason).catch(() => {}); }
  async fillAttention(v) { await this.page.locator('[name="attention"]').fill(v).catch(() => {}); }
  async fillRemarks(v) { await this.page.locator('[name="remarks"]').fill(v).catch(() => {}); }
  async setTransferDate() {
    await this.page.locator('.dp__input, input[placeholder="Select Date"]').first().click().catch(() => {});
    await this.page.waitForTimeout(500);
    await this.page.locator('.dp__today').first().click().catch(() => {});
    await this.page.locator('.dp__action_select, button:has-text("Select")').first().click().catch(() => {});
    await this.page.keyboard.press('Escape').catch(() => {});
  }

  /** Add one registered product by name/UPC with a transfer quantity. */
  async addProductManual(productSearch, qty) {
    const page = this.page;
    await page.locator('button:has-text("Registered Products")').first().click().catch(() => {});
    await page.waitForTimeout(700);
    // The TO product table starts EMPTY — must click "+ Add New Transfer Product" to
    // create a row (unlike GRN, which has a default row).
    if (await page.locator(PROD_SEL).count() === 0) {
      await page.locator('button:has-text("Add New Transfer Product")').first().click({ timeout: 10000 });
      await page.waitForTimeout(1200);
    }
    await page.locator(PROD_SEL).first().waitFor({ state: 'visible', timeout: 12000 });
    const prod = page.locator(PROD_SEL).first();
    await prod.click({ timeout: 12000 });
    await prod.locator('input').first().fill(productSearch);
    await page.waitForTimeout(1600);
    const opt = await page.locator('.multiselect__option').first().textContent().catch(() => '');
    if (/No elements found|List is empty/i.test(opt || '')) throw new Error(`TO: product "${productSearch}" not found`);
    await page.locator('.multiselect__option').first().click({ timeout: 10000 });
    await page.waitForTimeout(1000);
    await page.locator('tbody input[class*="text-center"]').first().fill(String(qty));
    await page.waitForTimeout(400);
  }

  /**
   * Add one CUSTOM product line (Custom Products tab). Unlike Registered Products this is
   * pure free text — "Enter Product Name" + "Enter Quantity" with NO product search, NO
   * inventory link and NO available-stock cap. Used to probe for negative-stock / phantom
   * accounting defects (the live "To: -145" screenshot).
   */
  async addProductCustom(name, qty, remarks = 'auto-custom') {
    const page = this.page;
    await page.locator('button:has-text("Custom Products")').first().click({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(900);
    if (await page.locator('tbody input[placeholder="Enter Product Name"]').count() === 0) {
      await page.locator('button:has-text("Add New Custom Transfer Product")').first().click({ timeout: 10000 });
      await page.waitForTimeout(1200);
    }
    await page.locator('tbody input[placeholder="Enter Product Name"]').first().fill(name);
    await page.locator('tbody input[placeholder="Enter Quantity"]').first().fill(String(qty));
    if (remarks) await page.locator('tbody textarea[placeholder="Enter Remarks"]').first().fill(remarks).catch(() => {});
    await page.waitForTimeout(400);
  }

  /** Create a transfer using the CUSTOM Products entry method. */
  async createCustomOrder(config) {
    const { kind = 'transfer', from, to, product, qty, reference, reason } = config;
    if (kind === 'request') await this.openRequestOrder(); else await this.openTransferOrder();
    await this.setFromLocation(from.type, from.name);
    await this.setToLocation(to.type, to.name);
    await this.page.waitForTimeout(1000); await this._dismiss();
    await this.addProductCustom(product, qty);
    if (reference) await this.fillReferenceNumber(reference);
    if (reason) await this.selectReason(reason);
    return this.saveDraft();
  }

  async saveDraft() {
    await this._dismiss();
    await this.page.locator('button:has-text("Submit")').last().click({ timeout: 12000 });
    await this.page.waitForTimeout(4500);
    return this.page.evaluate(() => ({
      url: location.href.replace('https://posqa.artisanscloud.com.my', ''),
      toast: (document.querySelector('.alertify-notifier .ajs-message') || {}).textContent?.replace(/\s+/g, ' ').trim() || null,
      errors: Array.from(document.querySelectorAll('.text-danger, .invalid-feedback')).map(e => e.textContent.replace(/\s+/g, ' ').trim()).filter(t => t.length > 1).slice(0, 6),
    }));
  }

  /**
   * High-level: create a Transfer (or Request) Order draft with one product.
   * Retries the whole From/To/product build once if the product section fails to render.
   * config = { kind:'transfer'|'request', from:{type,name}, to:{type,name}, product, qty, reference, reason }
   * Returns the saveDraft() result (toast/errors/url).
   */
  async createOrder(config) {
    const { kind = 'transfer', from, to, product, qty, reference, reason } = config;
    let lastErr;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        if (kind === 'request') await this.openRequestOrder(); else await this.openTransferOrder();
        await this.setFromLocation(from.type, from.name);
        await this.setToLocation(to.type, to.name);
        await this.page.waitForTimeout(1000); await this._dismiss();
        await this.addProductManual(product, qty);
        if (reference) await this.fillReferenceNumber(reference);
        if (reason) await this.selectReason(reason);
        return await this.saveDraft();
      } catch (e) {
        lastErr = e;
        console.log(`createOrder attempt ${attempt} failed: ${e.message}`);
      }
    }
    throw lastErr;
  }

  // ─── list / row actions ───────────────────────────────────────────────────────
  async gotoList() {
    await this.page.goto('/admin/stock-transfers', { waitUntil: 'domcontentloaded' });
    await this.page.waitForTimeout(2600); await this._dismiss();
  }
  _row(key) { return this.page.locator('tbody tr', { hasText: key }).first(); }

  async getRowStatus(key) {
    await this.gotoList();
    return this.page.evaluate((k) => {
      const tr = Array.from(document.querySelectorAll('tbody tr')).find(x => x.textContent.includes(k));
      if (!tr) return null;
      const heads = Array.from(document.querySelectorAll('th')).map(t => t.textContent.trim());
      const tds = Array.from(tr.querySelectorAll('td')).map(td => td.textContent.replace(/\s+/g, ' ').trim());
      return { number: tds[heads.indexOf('Transfer Number')], status: tds[heads.indexOf('Status')] };
    }, key);
  }

  /** Open the kebab for the row and return the visible action labels. */
  async openRowActions(key) {
    await this.gotoList();
    await this._row(key).locator('td:last-child a[href="javascript:;"], td:last-child button').last().click({ timeout: 10000 });
    await this.page.waitForTimeout(800);
    return this.page.evaluate(() => [...new Set(Array.from(document.querySelectorAll('[role="menuitem"], .dropdown-menu a, .dropdown-menu button, [class*="dropdown"] a, [class*="dropdown"] button'))
      .map(i => i.textContent.replace(/\s+/g, ' ').trim()).filter(t => t && t.length < 32 && !/\d\d/.test(t)))]);
  }

  /** Click a kebab action by (partial) label. Assumes kebab already opened via openRowActions, or opens it. */
  async action(key, label) {
    await this.openRowActions(key);
    await this.page.locator(`[role="menuitem"]:has-text("${label}"), .dropdown-menu a:has-text("${label}"), .dropdown-menu button:has-text("${label}"), a:has-text("${label}")`).filter({ hasNotText: /\d\d/ }).first().click({ timeout: 10000 });
    await this.page.waitForTimeout(1200);
  }
}

module.exports = { StockTransferPage };
