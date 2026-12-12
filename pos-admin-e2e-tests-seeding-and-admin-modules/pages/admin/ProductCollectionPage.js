// pages/admin/ProductCollectionPage.js
// Module: Inventory → Product Collection (rule-based product groups)
//
// ─────────────────────────────────────────────────────────────────────────────
// STRUCTURE (see docs/product-collection-rules.md for the full mapping)
//   List:   /admin/product-collection        (columns incl. Items, Pending Products, Last Sync)
//   Create: /admin/product-collection-create  Save POST → /admin/product-collections-store
//   Edit:   /admin/product-collections/{id}/edit   (reloads the saved rule exactly)
//
//   Form:  Name*, Logical Connector Type* (And | Or — ONE, collection-wide), Available Online
//          toggle, then one-or-more single-condition "tiers" (Add New Filter Rule Tier).
//   Filter types → value controls:
//     • Name          → operator "Select Condition Operator" (Contains|Equal) + text
//     • Price/aggregates → operator (Less Than|Greater Than|Equal) + numeric
//     • Brand/Category/Department/Type/Tag → live multi-select ("Select Brands", etc.), no operator
//     • Is Available In Pos/Ecommerce → "Select Is Available" (Yes|No), no operator
//
//   Evaluation = SNAPSHOT at save (issues-report.md #33). A product only matches if it
//   has an (approved) variant. Members are viewable by clicking the "Items" count on a
//   list row → "Selected Products" modal.
// ─────────────────────────────────────────────────────────────────────────────

// filter type → its value multiselect placeholder (for the "picker" filters)
const VALUE_MS = {
  Brand: 'Select Brands',
  Category: 'Select Categories',
  Department: 'Select Departments',
  Type: 'Select Types',
  Tag: 'Select Tags',
};
const BOOL_TYPES = ['Is Available In Pos', 'Is Available In Ecommerce'];
const TEXT_TYPES = ['Name'];
const NUMERIC_TYPES = ['Price', 'Sale Amount', 'Sale Unit Sold', 'Order Amount'];

class ProductCollectionPage {
  constructor(page) {
    this.page = page;
    this.nameField = page.locator('[name="name"]').first();
    this.createButton = page.locator('button:has-text("Create Collection")').first();
    this.addTierButton = page.locator('button:has-text("Add New Filter Rule Tier")').first();
    this.validationErrors = page.locator('.invalid-feedback, .text-danger, [class*="error-msg"], span.text-red-500');
  }

  // ─── helpers ────────────────────────────────────────────────────────────────
  async _dismissModal() {
    const d = this.page.locator('[role="dialog"]');
    if (await d.isVisible({ timeout: 500 }).catch(() => false)) {
      const c = this.page.locator('[role="dialog"] button:has-text("Close")');
      if (await c.count() > 0) { await c.first().click({ timeout: 3000 }).catch(() => {}); await d.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {}); }
    }
  }

  /** Pick a value in a VueMultiselect identified by placeholder (optionally the nth / last one). */
  async _pick(placeholder, value, which = 'last') {
    let ms = this.page.locator(`.multiselect:has(input[placeholder="${placeholder}"])`);
    if (which === 'last') ms = ms.last();
    else if (which === 'first') ms = ms.first();
    else ms = ms.nth(which);
    await ms.click();
    await ms.locator('.multiselect__input').fill(value);
    await this.page.waitForTimeout(350);
    await this.page.locator('.multiselect__option').filter({ hasText: value }).first().click();
    await this.page.waitForTimeout(200);
  }

  async gotoCreate() {
    await this.page.goto('/admin/product-collection-create', { waitUntil: 'domcontentloaded' });
    await this.page.waitForTimeout(2800);
    await this._dismissModal();
  }

  /**
   * Build & save a collection.
   *   config = { name, connector: 'And'|'Or', rules: [
   *     { type:'Name', operator:'Contains'|'Equal', value:'x' },
   *     { type:'Price', operator:'Greater Than', value:'500' },
   *     { type:'Brand', values:['Adidas','Gucci'] },
   *     { type:'Is Available In Pos', bool:'Yes' },
   *   ] }
   * Tiers are built sequentially so the tier being filled is always the LAST control.
   */
  async createCollection({ name, connector = 'And', rules = [] }) {
    await this.gotoCreate();
    if (name !== undefined) await this.nameField.fill(name);
    if (connector) await this._pick('Select Logical Connector Type', connector, 'first');

    for (let i = 0; i < rules.length; i++) {
      if (i > 0) { await this._dismissModal(); await this.addTierButton.click(); await this.page.waitForTimeout(700); }
      await this._applyRule(rules[i]);
    }

    await this._dismissModal();
    await this.createButton.click();
    await this.page.waitForTimeout(500);
  }

  /** Apply one rule to the LAST (most recently added) tier. */
  async _applyRule(rule) {
    await this._pick('Select Filter Type', rule.type, 'last');
    await this.page.waitForTimeout(600);

    if (TEXT_TYPES.includes(rule.type)) {
      await this._pick('Select Condition Operator', rule.operator, 'last');
      const input = this.page.locator('input[placeholder="Enter Product Name"]').last();
      await input.fill(String(rule.value));
    } else if (NUMERIC_TYPES.includes(rule.type)) {
      await this._pick('Select Condition Operator', rule.operator, 'last');
      const input = this.page.locator('input[type="number"]').last();
      await input.fill(String(rule.value));
    } else if (BOOL_TYPES.includes(rule.type)) {
      await this._pick('Select Is Available', rule.bool, 'last');
    } else if (VALUE_MS[rule.type]) {
      for (const v of (rule.values || [])) await this._pick(VALUE_MS[rule.type], v, 'last');
    } else {
      throw new Error(`Unsupported rule type: ${rule.type}`);
    }
  }

  /** True if the save redirected to the list (success). */
  async wasSaved(timeout = 8000) {
    return this.page.waitForURL(/\/admin\/product-collection(\?.*)?$/, { timeout }).then(() => true).catch(() => false);
  }

  // ─── list / membership ────────────────────────────────────────────────────────
  async gotoList() {
    await this.page.goto('/admin/product-collection', { waitUntil: 'domcontentloaded' });
    await this.page.waitForTimeout(2600);
    await this._dismissModal();
  }

  _row(name) { return this.page.locator('tbody tr', { hasText: name }).first(); }

  async getItemsCount(name) {
    await this.gotoList();
    const txt = await this._row(name).locator('td').nth(1).textContent().catch(() => null);
    return txt ? parseInt(txt.trim(), 10) : null;
  }

  /** Open the "Selected Products" modal for a collection and return member row texts. */
  async getMembers(name) {
    await this.gotoList();
    await this._row(name).locator('td').nth(1).click();
    await this.page.waitForTimeout(1500);
    const members = await this.page.evaluate(() => {
      const modal = document.querySelector('.modal-content');
      if (!modal) return null;
      return Array.from(modal.querySelectorAll('tbody tr'))
        .map(r => r.textContent.replace(/\s+/g, ' ').trim())
        .filter(t => t && !/No records/i.test(t));
    });
    return members || [];
  }

  async deleteCollection(name) {
    await this.gotoList();
    const row = this._row(name);
    if (await row.count() === 0) return;
    await row.locator('td:last-child a[href="javascript:;"], td:last-child button').last().click().catch(() => {});
    await this.page.waitForTimeout(500);
    await this.page.locator('a:has-text("Delete"), [role="menuitem"]:has-text("Delete"), button:has-text("Delete")').first().click().catch(() => {});
    await this.page.waitForTimeout(800);
    await this.page.locator('.ajs-ok, .alertify button:has-text("Yes"), .modal-content button:has-text("Delete")').first().click().catch(() => {});
    await this.page.waitForTimeout(1500);
  }

  /** Open a collection's edit page (via the row's Edit link) and return reloaded state. */
  async openEdit(name) {
    await this.gotoList();
    const href = await this._row(name).locator('a[href*="/edit"]').first().getAttribute('href');
    await this.page.goto(href, { waitUntil: 'domcontentloaded' });
    await this.page.waitForTimeout(2800);
    await this._dismissModal();
    return this.page.evaluate(() => {
      const nameVal = (document.querySelector('[name="name"]') || {}).value;
      const ms = Array.from(document.querySelectorAll('.multiselect')).map(m => ({
        ph: (m.querySelector('input') || {}).placeholder,
        selected: [
          ...(m.querySelector('.multiselect__single') ? [m.querySelector('.multiselect__single').textContent.trim()] : []),
          ...Array.from(m.querySelectorAll('.multiselect__tag')).map(t => t.textContent.replace(/\s+/g, ' ').trim()),
        ],
      })).filter(m => m.ph);
      const values = Array.from(document.querySelectorAll('input[type="number"], input[placeholder="Enter Product Name"]')).map(i => i.value).filter(v => v !== '');
      return { nameVal, ms, values };
    });
  }
}

module.exports = { ProductCollectionPage };
