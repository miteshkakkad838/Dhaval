// pages/StockPositionPage.js
// Reads the four stock buckets for a product at a location from /admin/stock-positions.
//
// Locator derivation (dense screen — noted for maintainers):
//  - The four buckets are literal table columns: "Current Stock", "Reserved Stock",
//    "Transit Stock", "Available Stock". We map header text → column index at read
//    time (indices are NOT hard-coded; the table has ~20 columns and can shift).
//  - Location is the "Location" column; product identified by the "Item Name" column.
//  - We filter by PRODUCT via the Filters panel (the "Product Name/UPC to search…"
//    multiselect), then pick the row whose Location matches — the store filter alone
//    did not reliably narrow to one row.
//  - Every read does a FRESH navigation (no cached UI) per the assertion model.

class StockPositionPage {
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

  /**
   * Fresh-load Stock Positions, filter by product, and return the four buckets for
   * the row at `locationName`. Numbers are returned as Numbers (Available "75.00" → 75).
   * Returns null if no matching row is found (caller asserts on that).
   */
  async getStock(productSearch, locationName) {
    const page = this.page;
    await page.goto('/admin/stock-positions', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2500);
    await this._dismiss();

    await page.locator('button:has-text("Filters")').first().click({ timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(900);
    const prod = page.locator('.multiselect:has(input[placeholder="Product Name/UPC to search..."])').first();
    await prod.click({ timeout: 15000 });
    // Type the search term and wait for options to resolve — retry if the async option
    // list is still "No elements found" (the search debounces/loads server-side).
    let matched = false;
    for (let attempt = 0; attempt < 4 && !matched; attempt++) {
      await prod.locator('input').first().fill('');
      await page.waitForTimeout(200);
      await prod.locator('input').first().fill(productSearch);
      await page.waitForTimeout(1600);
      const firstOpt = await page.locator('.multiselect__option').first().textContent().catch(() => '');
      if (!/No elements found|List is empty/i.test(firstOpt || '')) matched = true;
    }
    if (!matched) { await page.keyboard.press('Escape').catch(() => {}); return null; }
    await page.locator('.multiselect__option').first().click({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(400);
    await page.locator('button:has-text("Apply"), button:has-text("Filter")').last().click({ timeout: 10000 }).catch(() => {});
    await page.waitForTimeout(2500);
    await this._dismiss();

    return page.evaluate((loc) => {
      const heads = Array.from(document.querySelectorAll('th')).map(t => t.textContent.replace(/\s+/g, ' ').trim());
      const idx = (n) => heads.findIndex(h => h === n);
      const rows = Array.from(document.querySelectorAll('tbody tr')).filter(r => !/No records/i.test(r.textContent));
      const row = rows.find(r => r.textContent.includes(loc));
      if (!row) return null;
      const tds = Array.from(row.querySelectorAll('td')).map(td => td.textContent.replace(/\s+/g, ' ').trim());
      const num = (n) => { const v = tds[idx(n)]; return v === undefined ? null : Number(String(v).replace(/,/g, '')); };
      return {
        location: tds[idx('Location')],
        itemName: tds[idx('Item Name')],
        current: num('Current Stock'),
        reserved: num('Reserved Stock'),
        transit: num('Transit Stock'),
        available: num('Available Stock'),
      };
    }, locationName);
  }
}

module.exports = { StockPositionPage };
