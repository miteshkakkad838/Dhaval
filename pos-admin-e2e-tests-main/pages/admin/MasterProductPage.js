// pages/admin/MasterProductPage.js
// Module: Inventory → Master Products → Add New
// URL: https://posqa.artisanscloud.com.my/admin/master-products/create
//
// The create form is tabbed: Basic Information | Details | Configuration |
// Custom Attributes | Media. All sections are rendered at once, so fields are
// fillable without forcing a tab switch, but goToTab() is provided per the API.

class MasterProductPage {
  constructor(page) {
    this.page = page;

    // ─── Tabs ───
    this.tabs = {
      'Basic Information': page.getByRole('button', { name: 'Basic Information', exact: true }),
      'Details':           page.getByRole('button', { name: 'Details', exact: true }),
      'Configuration':     page.getByRole('button', { name: 'Configuration', exact: true }),
      'Custom Attributes': page.getByRole('button', { name: 'Custom Attributes', exact: true }),
      'Media':             page.getByRole('button', { name: 'Media', exact: true }),
    };

    // ─── Basic Information ───
    this.productNameField    = page.locator('[name="name"]').first();
    this.articleNumberField  = page.locator('[name="article_number"]').first();
    this.generateButton      = page.getByRole('button', { name: 'Generate', exact: true });
    this.brandDropdown       = page.locator('.multiselect:has(input[placeholder="Select Brand"])');
    this.variantTemplateDropdown = page.locator('.multiselect:has(input[placeholder="Select Variant Template"])');
    this.selectCategoryButton = page.getByRole('button', { name: 'Select Category', exact: true });
    this.descriptionEditor   = page.locator('.ck-editor__editable').first();

    // ─── Details ───
    this.productTypeDropdown = page.locator('.multiselect:has(input[placeholder="Select Product Type"])');
    this.codeField           = page.locator('[name="code"]').first();
    this.createdAtInput      = page.locator('.dp__input').first();
    this.vendorDropdown      = page.locator('.multiselect:has(input[placeholder="Select Vendor"])');
    this.departmentDropdown  = page.locator('.multiselect:has(input[placeholder="Select Department"])');
    this.uomDropdown         = page.locator('.multiselect:has(input[placeholder="Select Unit Of Measure"])');
    this.taxCategoriesDropdown = page.locator('.multiselect:has(input[placeholder="Select Tax Categories"])');
    this.inclusiveTaxDropdown  = page.locator('.multiselect:has(input[placeholder="Select Inclusive Tax Categories"])');

    // ─── Configuration toggles (anchored by their label text) ───
    this.nonInventoryToggle          = page.locator('.form-check.form-switch', { hasText: 'Non-Inventory' }).locator('input.form-check-input');
    this.batchProductToggle          = page.locator('.form-check.form-switch', { hasText: 'Batch Product' }).locator('input.form-check-input');
    this.nonSellingToggle            = page.locator('.form-check.form-switch', { hasText: 'Non-Selling' }).locator('input.form-check-input');
    this.allowSalesInBaseUOMToggle   = page.locator('.form-check.form-switch', { hasText: 'Allow Sales in Base UOM' }).locator('input.form-check-input');
    this.allowUnitSaleFromBoxToggle  = page.locator('.form-check.form-switch', { hasText: 'Allow Unit Sale From Box' }).locator('input.form-check-input');
    this.sellItemViaDerivativeToggle = page.locator('.form-check.form-switch', { hasText: 'Sell Item Via Derivative' }).locator('input.form-check-input');

    // ─── Buttons / feedback ───
    this.submitButton     = page.locator('button[type="submit"]').last();
    this.validationErrors = page.locator('.invalid-feedback, .text-danger, [class*="error-msg"], span.text-red-500');
    this.errorToast       = page.locator('.alertify-notifier .ajs-error, .alertify-notifier .ajs-danger, .alertify-notifier .ajs-warning').first();
  }

  // ─── Internal helpers ───────────────────────────────────────────────────────

  /** Close the Notifications modal if it is blocking the page (no-op for other modals) */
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

  /**
   * Standard VueMultiselect interaction: open, type to filter, then select the
   * highlighted option with Enter. Using the keyboard (instead of clicking the
   * option) avoids the sticky top-bar intercepting pointer events on options
   * that render near the top of the page.
   */
  async _selectFromDropdown(dropdown, value) {
    await this._dismissModal();
    await dropdown.click();
    const input = dropdown.locator('.multiselect__input');
    await input.fill(value);
    await this.page.waitForTimeout(400); // let the option list filter
    await input.press('Enter');
    await this.page.waitForTimeout(150);
  }

  // ─── Navigation ──────────────────────────────────────────────────────────────

  async goToTab(tabName) {
    await this._dismissModal();
    const tab = this.tabs[tabName] || this.page.getByRole('button', { name: tabName, exact: true });
    await tab.click();
    await this.page.waitForTimeout(300);
  }

  async submit() {
    await this._dismissModal();
    await this.submitButton.click();
  }

  // ─── Basic Information ─────────────────────────────────────────────────────────

  async fillProductName(name)   { await this.productNameField.fill(name); }
  async fillArticleNumber(value) { await this.articleNumberField.fill(value); }
  async clickGenerate()         { await this._dismissModal(); await this.generateButton.click(); }
  async selectBrand(value)           { await this._selectFromDropdown(this.brandDropdown, value); }
  async selectVariantTemplate(value) { await this._selectFromDropdown(this.variantTemplateDropdown, value); }

  /** Category is chosen through a modal (Select Category → pick → Submit) */
  async selectCategory(name) {
    await this._dismissModal();
    await this.selectCategoryButton.click();

    const modal = this.page.locator('.modal-content', { hasText: 'Select Category' });
    await modal.waitFor({ state: 'visible', timeout: 10000 });

    const ms = modal.locator('.multiselect').first();
    await ms.click();
    await ms.locator('.multiselect__input').fill(name);
    await this.page.locator('.multiselect__option span').filter({ hasText: name }).first().click();

    await modal.getByRole('button', { name: 'Submit' }).click();
    await modal.waitFor({ state: 'hidden', timeout: 10000 });
  }

  /** Description is a CKEditor rich-text editor (contenteditable) */
  async fillDescription(text) {
    await this._dismissModal();
    await this.descriptionEditor.click();
    await this.page.keyboard.type(text);
  }

  // ─── Details ───────────────────────────────────────────────────────────────────

  async selectProductType(value) { await this._selectFromDropdown(this.productTypeDropdown, value); }
  async fillCode(code)           { await this.codeField.fill(code); }
  async selectVendor(value)      { await this._selectFromDropdown(this.vendorDropdown, value); }
  async selectDepartment(value)  { await this._selectFromDropdown(this.departmentDropdown, value); }
  async selectUOM(value)         { await this._selectFromDropdown(this.uomDropdown, value); }
  async selectTaxCategories(value) { await this._selectFromDropdown(this.taxCategoriesDropdown, value); }
  async selectInclusiveTaxCategories(value) { await this._selectFromDropdown(this.inclusiveTaxDropdown, value); }

  /** Original Created At — @vuepic/vue-datepicker. Best-effort: picks "today". */
  async setCreatedDate() {
    await this._dismissModal();
    await this.createdAtInput.click({ timeout: 5000 }).catch(() => {});
    await this.page.locator('.dp__today').first().click({ timeout: 3000 }).catch(() => {});
    const selectBtn = this.page.locator('.dp__action_select, button:has-text("Select")').first();
    if (await selectBtn.isVisible({ timeout: 1000 }).catch(() => false)) {
      await selectBtn.click().catch(() => {});
    }
    await this.page.keyboard.press('Escape').catch(() => {});
  }

  // ─── Configuration toggles ───────────────────────────────────────────────────

  async toggleNonInventory()          { await this._dismissModal(); await this.nonInventoryToggle.click(); }
  async toggleBatchProduct()          { await this._dismissModal(); await this.batchProductToggle.click(); }
  async toggleNonSelling()            { await this._dismissModal(); await this.nonSellingToggle.click(); }
  async toggleAllowSalesInBaseUOM()   { await this._dismissModal(); await this.allowSalesInBaseUOMToggle.click(); }
  async toggleAllowUnitSaleFromBox()  { await this._dismissModal(); await this.allowUnitSaleFromBoxToggle.click(); }
  async toggleSellItemViaDerivative() { await this._dismissModal(); await this.sellItemViaDerivativeToggle.click(); }

  // ─── Verification / list helpers ───────────────────────────────────────────────

  /** A real save returns 302 → redirects to the list (/admin/master-products). */
  async expectCreated(timeout = 15000) {
    await this.page.waitForURL(/\/admin\/master-products(\?.*)?$/, { timeout });
  }

  async _ensureOnList() {
    if (!/\/admin\/master-products(\?.*)?$/.test(this.page.url())) {
      await this.page.goto('/admin/master-products');
      await this.page.waitForLoadState('domcontentloaded');
      await this.page.waitForTimeout(2000);
    }
    await this._dismissModal();
  }

  /** Open the edit page of a created product by matching its unique name/code in the list */
  async gotoEditByTerm(term) {
    await this._ensureOnList();
    const row = this.page.locator('tbody tr', { hasText: term }).first();
    await row.locator('a:has-text("Edit"), a[href*="/edit"], button:has-text("Edit")').first().click();
    await this.page.waitForLoadState('domcontentloaded');
    await this.page.waitForTimeout(2000);
    await this._dismissModal();
  }

  /** Returns the matching list row locator (for value assertions) */
  async findInList(term) {
    await this._ensureOnList();
    return this.page.locator('tbody tr', { hasText: term }).first();
  }
}

module.exports = { MasterProductPage };
