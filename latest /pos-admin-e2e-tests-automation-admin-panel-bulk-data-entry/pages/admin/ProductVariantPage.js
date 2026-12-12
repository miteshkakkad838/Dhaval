// pages/admin/ProductVariantPage.js
// Module: Inventory → Master Products → (row kebab) → Manage Variants → Add New Product Variant
//
// ─────────────────────────────────────────────────────────────────────────────
// SCREEN STRUCTURE REFERENCE (documented from live exploration, 2026-06-30)
// ─────────────────────────────────────────────────────────────────────────────
// Entry point:
//   Master Products list → row's 3-dot (kebab) menu → "Manage Variants"
//     → variant LIST at  /admin/product-variants/{masterProductId}
//   That list page has an "Add New Product Variant" (+) link
//     → variant CREATE form at /admin/product-variants/{masterProductId}/create
//
// The CREATE form is a SINGLE-variant, tabbed form (NOT a Color/Size/Style matrix
// builder — see issues-report.md #16). Tabs:
//   Basic Information | Variant Selection | Dimensions | Prices |
//   Configure Loyalty Points | Box Details | Configuration | Media
//
//   • Basic Information: upc (required, "UPC *"), code, description, ean,
//     custom_sku, manufacturer_sku, verification_qr_code, original created at
//     (datepicker), related products + tags (multiselects). NOTE: the variant
//     "Name" is auto-derived and hidden (not user-editable).
//   • Variant Selection: the variant's attributes — for the "Color & Size & Style"
//     template these are FOUR required single-select dropdowns with internal-ID
//     names: Color_26 *, Size_27 *, Style_4 *, and a separate Style * (see #20).
//     Option pools are GLOBAL/unscoped (e.g. watch sizes shown for apparel — #19).
//     A "Generate" button auto-fills the UPC (it does NOT generate combinations).
//     A "+" button sits next to each attribute (add-value; behaviour unconfirmed — #23).
//   • Prices: retail_price, franchise_price_1..3, wholesale_price,
//     company_or_tender_price, branch_price, staff_price, original_capital_price,
//     capital_price, minimum_price, purchase_cost, online_price (all default "0").
//     There is NO stock/quantity field on this form (#22).
//   • Media: file inputs (thumbnail / images / videos) — per this single variant.
//
// Submit → POST /admin/product-variants/{id}/store → 302 → redirect to the variant
//   LIST + toast "Product added successfully."  (On validation failure it 302s back
//   to /create with field errors; missing attribute → "The attribute is required." #21)
//
// APPROVAL WORKFLOW (confirmed with the product owner — this is why a freshly
// created variant does NOT immediately show in Manage Variants):
//   1. A new variant first lands in "Products Pending Approval" → /admin/draft-products
//   2. Tick the variant's row checkbox → an "Approve (N)" button appears → click it
//   3. An alertify confirm ("Are you sure you want to approve selected products?")
//      → click "Yes" (.ajs-ok) → toast "Product approved successfully."
//   4. The variant now appears in Manage Variants (/admin/product-variants/{id}).
//   Edit: a Manage Variants row has an "Edit" link → /admin/product-variants/{variantId}/edit/{id};
//   the edit form's submit reads "Update" and persists directly (no re-approval).
//
// REMAINING CONCERN (see issues-report.md):
//   #18 duplicate Color+Size+Style combinations are accepted at creation with no warning.
// ─────────────────────────────────────────────────────────────────────────────

// Attribute picker placeholders, as the live form renders them (2026-09-25).
//
// THESE CHANGED. The form previously exposed four pickers with legacy per-record
// placeholders — `Color_26`, `Size_27`, `Style_4` and a separate `Style` — because
// the "Color & Size & Style" template carried four attribute records. Since the
// Colors/Sizes/Styles attributes were attached centrally (ids 70/71/72), every
// template renders pickers named after the attribute itself, and the template's
// own set decides which appear:
//
//   Color                -> Colors
//   Size                 -> Sizes
//   Style                -> Styles
//   Color & Size         -> Colors, Sizes
//   Color & Style        -> Colors, Styles
//   Size & Style         -> Styles, Sizes
//   Color & Size & Style -> Colors, Styles, Sizes      (three now, not four)
//
// Verified by rendering the create form for one master product per template.
// `style4` is kept only so older callers fail loudly rather than silently
// selecting the wrong picker.
const ATTR = {
  color: 'Colors',
  size:  'Sizes',
  style: 'Styles',
};

/** Which pickers a template renders, by template name. */
const TEMPLATE_ATTRS = {
  'Color': ['Colors'],
  'Size': ['Sizes'],
  'Style': ['Styles'],
  'Color & Size': ['Colors', 'Sizes'],
  'Color & Style': ['Colors', 'Styles'],
  'Size & Style': ['Styles', 'Sizes'],
  'Color & Size & Style': ['Colors', 'Styles', 'Sizes'],
};

/** Attribute record ids, as sent in `product_variant_values`. */
const ATTR_ID = { Colors: 70, Sizes: 71, Styles: 72 };

class ProductVariantPage {
  constructor(page) {
    this.page = page;

    // Tabs (rendered as <button>)
    this.tab = (name) => page.getByRole('button', { name, exact: true });

    // Basic Information
    this.upcField  = page.locator('[name="upc"]').first();
    this.codeField = page.locator('[name="code"]').first();

    // Variant Selection
    this.generateButton = page.getByRole('button', { name: 'Generate', exact: true });

    // Prices
    this.retailPriceField = page.locator('[name="retail_price"]').first();

    // Media (per-variant file inputs)
    this.mediaFileInputs = page.locator('input[type="file"]');

    // Buttons / feedback — the main form submit reads "Submit" on create and "Update" on edit
    this.submitButton = page.locator('button[type="submit"]').last();
    this.validationErrors = page.locator('.invalid-feedback, .text-danger, [class*="error-msg"], span.text-red-500');
    this.successToast = page.locator('.alertify-notifier .ajs-success, .alertify-notifier .ajs-message');
  }

  static get ATTR() { return ATTR; }

  // ─── Navigation ───────────────────────────────────────────────────────────────
  static createUrl(masterProductId) { return `/admin/product-variants/${masterProductId}/create`; }
  static listUrl(masterProductId)   { return `/admin/product-variants/${masterProductId}`; }

  async gotoCreate(masterProductId) {
    await this.page.goto(ProductVariantPage.createUrl(masterProductId));
    await this.page.waitForLoadState('domcontentloaded');
    await this.page.waitForTimeout(2500);
    await this._dismissModal();
  }

  async gotoList(masterProductId) {
    await this.page.goto(ProductVariantPage.listUrl(masterProductId));
    await this.page.waitForLoadState('domcontentloaded');
    await this.page.waitForTimeout(2200);
    await this._dismissModal();
  }

  async goToTab(name) {
    await this._dismissModal();
    await this.tab(name).click();
    await this.page.waitForTimeout(300);
  }

  // ─── Internal helpers ───────────────────────────────────────────────────────
  async _dismissModal() {
    const dialog = this.page.locator('[role="dialog"]');
    if (await dialog.isVisible({ timeout: 500 }).catch(() => false)) {
      const closeBtn = this.page.locator('[role="dialog"] button:has-text("Close")');
      if (await closeBtn.count() > 0) {
        await closeBtn.first().click({ timeout: 3000 }).catch(() => {});
        await dialog.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
      }
    }
  }

  // ─── Variant Selection (single-select attributes) ─────────────────────────────
  /** Select one value for an attribute identified by its placeholder (e.g. "Color_26"). */
  async selectAttribute(placeholder, value) {
    await this._dismissModal();
    const ms = this.page.locator(`.multiselect:has(input[placeholder="${placeholder}"])`).first();
    await ms.click();
    await ms.locator('.multiselect__input').fill(value);
    await this.page.waitForTimeout(300);
    await this.page.locator('.multiselect__option').filter({ hasText: value }).first().click();
    await this.page.waitForTimeout(150);
  }

  async selectColor(v) { await this.selectAttribute(ATTR.color, v); }
  async selectSize(v)  { await this.selectAttribute(ATTR.size, v); }
  async selectStyle(v) { await this.selectAttribute(ATTR.style, v); }

  /** Removed: the form no longer has a fourth `Style_4` picker. */
  async selectStyle4() {
    throw new Error('selectStyle4() is gone — the form renders one "Styles" picker; use selectStyle()');
  }

  /**
   * Select whichever attributes are actually on the form. Pass only the ones the
   * template owns; anything whose picker is absent is skipped rather than
   * timing out, so one call works for all seven templates.
   */
  async selectAllAttributes({ color, size, style } = {}) {
    const present = await this.renderedAttributes();
    if (color !== undefined && present.includes(ATTR.color)) await this.selectColor(color);
    if (size !== undefined && present.includes(ATTR.size)) await this.selectSize(size);
    if (style !== undefined && present.includes(ATTR.style)) await this.selectStyle(style);
    return present;
  }

  /**
   * The attribute pickers this form is showing — which is how you tell what the
   * master product's template owns. The page's `attributes` prop lists all three
   * regardless of template, so it cannot answer this.
   */
  async renderedAttributes() {
    return this.page.evaluate(() => {
      const skip = /Product Name\/UPC|Select Tags/i;
      return [...document.querySelectorAll('.multiselect')]
        .map((m) => (m.querySelector('input') || {}).placeholder || '')
        .filter((p) => p && !skip.test(p));
    });
  }

  /** Read an attribute's current selection state {single, tags[]} (to prove single-select). */
  async getAttributeState(placeholder) {
    return this.page.evaluate((ph) => {
      const ms = Array.from(document.querySelectorAll('.multiselect'))
        .find(m => (m.querySelector('input') || {}).placeholder === ph);
      if (!ms) return null;
      const single = ms.querySelector('.multiselect__single');
      const tags = Array.from(ms.querySelectorAll('.multiselect__tag')).map(t => t.textContent.replace(/\s+/g, ' ').trim());
      return { single: single ? single.textContent.replace(/\s+/g, ' ').trim() : null, tags };
    }, placeholder);
  }

  // ─── Actions ────────────────────────────────────────────────────────────────
  async clickGenerate() {
    await this._dismissModal();
    await this.generateButton.first().click();
    await this.page.waitForTimeout(800);
  }

  async getUpc() {
    await this.goToTab('Basic Information');
    return this.upcField.inputValue();
  }

  async setRetailPrice(value) {
    await this.goToTab('Prices');
    await this.retailPriceField.fill(String(value));
  }

  async submit() {
    await this._dismissModal();
    await this.submitButton.click();
  }

  /** A successful create redirects to the variant LIST (…/product-variants/{id}). */
  async expectCreated(masterProductId, timeout = 12000) {
    await this.page.waitForURL(new RegExp(`/admin/product-variants/${masterProductId}(\\?.*)?$`), { timeout });
  }

  // ─── Variant list helpers ──────────────────────────────────────────────────────
  /** Number of real data rows (excludes the "No records to show" empty-state row). */
  async listRealRowCount() {
    return this.page.evaluate(() =>
      Array.from(document.querySelectorAll('tbody tr')).filter(r => !/No records to show/i.test(r.textContent)).length);
  }

  /** Pagination text e.g. "Showing 1–0 of 0 entries". */
  async listPaginationText() {
    return this.page.evaluate(() => (document.body.innerText.match(/Showing[^\n]*/i) || [])[0] || null);
  }

  async listContains(term) {
    return this.page.evaluate((t) =>
      Array.from(document.querySelectorAll('tbody tr'))
        .filter(r => !/No records to show/i.test(r.textContent))
        .some(r => r.textContent.includes(t)), term);
  }

  // ─── High-level flows (create → approve → edit) ───────────────────────────────

  /**
   * Create one variant end-to-end and return its generated UPC.
   * Leaves the browser on the variant list after a successful 302.
   */
  async createVariant(masterProductId, combo, retailPrice) {
    await this.gotoCreate(masterProductId);
    await this.goToTab('Variant Selection');
    await this.selectAllAttributes(combo);
    await this.clickGenerate();
    const upc = await this.getUpc();
    if (retailPrice !== undefined) await this.setRetailPrice(retailPrice);
    await this.submit();
    await this.expectCreated(masterProductId);
    return upc;
  }

  async gotoPendingApproval() {
    await this.page.goto('/admin/draft-products');
    await this.page.waitForLoadState('domcontentloaded');
    await this.page.waitForTimeout(2200);
    await this._dismissModal();
  }

  /**
   * Approve a pending variant by its UPC: tick its row, click "Approve (N)",
   * confirm the alertify dialog ("Yes"), and wait for the success toast.
   */
  async approveByUpc(upc) {
    await this.gotoPendingApproval();
    const row = this.page.locator('tbody tr', { hasText: upc }).first();
    await row.locator('input[type="checkbox"]').first().check();
    await this.page.waitForTimeout(500);
    await this.page.locator('button:has-text("Approve")').first().click();
    await this.page.waitForTimeout(800);
    // alertify confirm → "Yes"
    await this.page.locator('.ajs-ok, .alertify button:has-text("Yes")').first().click();
    await this.page.locator('.alertify-notifier .ajs-message:has-text("approved")')
      .waitFor({ state: 'visible', timeout: 8000 }).catch(() => {});
    await this.page.waitForTimeout(800);
  }

  /** Resolve the edit URL of an (approved) variant by matching its UPC in the list. */
  async getEditUrlByUpc(masterProductId, upc) {
    await this.gotoList(masterProductId);
    const row = this.page.locator('tbody tr', { hasText: upc }).first();
    return row.locator('a[href*="/edit/"]').first().getAttribute('href');
  }

  /** Open an approved variant's edit page (matched by UPC). */
  async openEditByUpc(masterProductId, upc) {
    const href = await this.getEditUrlByUpc(masterProductId, upc);
    if (!href) throw new Error(`No edit link found for variant UPC "${upc}"`);
    await this.page.goto(href);
    await this.page.waitForLoadState('domcontentloaded');
    await this.page.waitForTimeout(2200);
    await this._dismissModal();
  }

  /** Read the current retail price (from the Prices tab). */
  async getRetailPrice() {
    await this.goToTab('Prices');
    return this.retailPriceField.inputValue();
  }
}

module.exports = { ProductVariantPage, TEMPLATE_ATTRS, ATTR_ID };
