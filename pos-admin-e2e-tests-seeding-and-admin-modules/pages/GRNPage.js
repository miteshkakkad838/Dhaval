// pages/GRNPage.js
// Seeding only: create a Goods Received Note to add stock to a location.
//
// Locator derivation:
//  - Create form /admin/goods-received-notes/create. Location via the Store/Warehouse/All
//    tab + its multiselect ("Please select stores" / "Please select warehouse").
//  - Vendor is required ("-- Select Vendor --"); any vendor is fine for seeding.
//  - Products: "Manual Products" tab → "+ Add New Manual Product" → row with a
//    "Product Name/UPC to search…" multiselect (search is by NAME or UPC, NOT article
//    number) + a Quantity input.
//  - Per-action timeouts are set so a blocked control fails fast instead of consuming
//    the whole test budget (this form is heavy).

class GRNPage {
  constructor(page) {
    this.page = page;
  }

  async _dismiss() {
    const d = this.page.locator('[role="dialog"]');
    if (await d.isVisible({ timeout: 500 }).catch(() => false)) {
      const c = this.page.locator('[role="dialog"] button:has-text("Close")');
      if (await c.count() > 0) { await c.first().click({ timeout: 4000 }).catch(() => {}); await d.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {}); }
    }
  }

  async _pick(placeholder, value) {
    const ms = this.page.locator(`.multiselect:has(input[placeholder="${placeholder}"])`).first();
    await ms.click({ timeout: 15000 });
    await ms.locator('input').first().fill(value);
    await this.page.waitForTimeout(1200);
    const firstOpt = await this.page.locator('.multiselect__option').first().textContent().catch(() => '');
    if (/No elements found|List is empty/i.test(firstOpt || '')) {
      throw new Error(`GRN: no option for "${value}" in "${placeholder}"`);
    }
    await this.page.locator('.multiselect__option').filter({ hasText: value }).first().click({ timeout: 10000 })
      .catch(async () => { await this.page.locator('.multiselect__option').first().click({ timeout: 10000 }); });
    await this.page.waitForTimeout(500);
  }

  /**
   * Create a GRN that receives `qty` of `productSearch` into store `location`.
   * `locationType` = 'Store' | 'Warehouse'. Returns { ref, toast } (ref may be null).
   */
  async createGRN(location, productSearch, qty, locationType = 'Store') {
    const page = this.page;
    page.setDefaultTimeout(25000);
    await page.goto('/admin/goods-received-notes/create', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2800);
    await this._dismiss();

    // location tab + selection
    if (locationType === 'Warehouse') {
      await page.locator('button:has-text("Warehouse")').first().click({ timeout: 10000 }).catch(() => {});
      await page.waitForTimeout(400);
      await this._pick('Please select warehouse', location);
    } else {
      await this._pick('Please select stores', location);
    }

    // vendor (any)
    const vendor = page.locator('.multiselect:has(input[placeholder="-- Select Vendor --"])').first();
    await vendor.click({ timeout: 10000 });
    await page.waitForTimeout(500);
    await page.locator('.multiselect__option').first().click({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(500);

    // Manual product row. The form starts with ONE default row — do NOT click
    // "+ Add New Manual Product" (that appends an empty row which fails validation).
    await page.locator('button:has-text("Manual Products")').first().click({ timeout: 8000 }).catch(() => {});
    await page.waitForTimeout(500);
    let prod = page.locator('tbody .multiselect:has(input[placeholder="Product Name/UPC to search..."])').first();
    if (await prod.count() === 0) {
      await page.locator('button:has-text("Add New Manual Product")').first().click({ timeout: 8000 });
      await page.waitForTimeout(700);
      prod = page.locator('tbody .multiselect:has(input[placeholder="Product Name/UPC to search..."])').first();
    }
    await prod.click({ timeout: 12000 });
    await prod.locator('input').first().fill(productSearch);
    await page.waitForTimeout(1600);
    const firstOpt = await page.locator('.multiselect__option').first().textContent().catch(() => '');
    if (/No elements found|List is empty/i.test(firstOpt || '')) {
      throw new Error(`GRN: product "${productSearch}" not found in search`);
    }
    await page.locator('.multiselect__option').first().click({ timeout: 10000 });
    await page.waitForTimeout(700);

    // quantity (numeric input in the row)
    await page.locator('tbody input[type="number"]').first().fill(String(qty));
    await page.waitForTimeout(300);

    await this._dismiss();
    await page.locator('button:has-text("Submit")').last().click({ timeout: 12000 });
    await page.waitForTimeout(3800);

    const result = await page.evaluate(() => ({
      url: location.href.replace('https://posqa.artisanscloud.com.my', ''),
      toast: (document.querySelector('.alertify-notifier .ajs-message') || {}).textContent?.replace(/\s+/g, ' ').trim() || null,
      errors: Array.from(document.querySelectorAll('.text-danger, .invalid-feedback')).map(e => e.textContent.replace(/\s+/g, ' ').trim()).filter(t => t.length > 1).slice(0, 6),
      grnRef: (() => { const tr = document.querySelector('tbody tr'); if (!tr) return null; const heads = Array.from(document.querySelectorAll('th')).map(t => t.textContent.trim()); const i = heads.indexOf('GRN Ref'); const tds = Array.from(tr.querySelectorAll('td')); return i >= 0 && tds[i] ? tds[i].textContent.trim() : null; })(),
    }));
    return { ref: result.grnRef, success: result.errors.length === 0 && /goods-received-notes(?!\/create)/.test(result.url), ...result };
  }
}

module.exports = { GRNPage };
