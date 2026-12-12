// @ts-check
// src/pages/ProductAssignmentPage.js
//
// The product assignment panel — the same four methods (Excel/UPC upload,
// Brand, Category, Department) wherever it appears. One class serves all four
// owning levels, which is what makes the spec's "identical at every level"
// claim directly testable (M6).

const { expect } = require('@playwright/test');
const { BasePage } = require('./BasePage');

class ProductAssignmentPage extends BasePage {
  panel() {
    return this.loc('assign.panel');
  }

  async expectVisible() {
    await expect(this.panel()).toBeVisible();
  }

  // ── method 1: Excel / UPC upload ────────────────────────────────────────

  /** @param {string} filePath */
  async upload(filePath) {
    await this.loc('assign.fileInput').setInputFiles(filePath);
    const submit = this.loc('assign.uploadSubmit');
    if (await submit.count()) await submit.click();
  }

  uploadSummary() {
    return this.loc('assign.uploadResultSummary');
  }

  /** PA-002: the UPCs the import did not match must be reported back. */
  rejectedRows() {
    return this.loc('assign.uploadRejectedRows');
  }

  uploadError() {
    return this.loc('assign.uploadError');
  }

  // ── methods 2-4: brand / category / department ──────────────────────────

  /** @param {...string} brands */
  async selectBrands(...brands) {
    for (const brand of brands) {
      await this.pickFromDropdown('assign.brandSelect', 'assign.filterOption', brand);
    }
  }

  /** @param {...string} categories */
  async selectCategories(...categories) {
    for (const category of categories) {
      await this.pickFromDropdown('assign.categorySelect', 'assign.filterOption', category);
    }
  }

  /** @param {...string} departments */
  async selectDepartments(...departments) {
    for (const department of departments) {
      await this.pickFromDropdown('assign.departmentSelect', 'assign.filterOption', department);
    }
  }

  /**
   * PA-012 / PA-013: the combination cases go through here.
   * @param {{ brands?: string[], categories?: string[], departments?: string[] }} selection
   */
  async applyFilters(selection) {
    if (selection.brands && selection.brands.length) await this.selectBrands(...selection.brands);
    if (selection.categories && selection.categories.length) {
      await this.selectCategories(...selection.categories);
    }
    if (selection.departments && selection.departments.length) {
      await this.selectDepartments(...selection.departments);
    }
    await this.click('assign.applyFilters');
  }

  async clearFilters() {
    await this.click('assign.clearFilters');
  }

  // ── assigned products ───────────────────────────────────────────────────

  rows() {
    return this.loc('assign.assignedRow');
  }

  /** @param {string} productOrUpc */
  row(productOrUpc) {
    return this.rows().filter({ hasText: productOrUpc });
  }

  emptyState() {
    return this.loc('assign.assignedEmpty');
  }

  /** Headline count as the app reports it — PA-021 checks it against the rows. */
  async reportedCount() {
    const text = await this.textOf('assign.assignedCount');
    const match = text.match(/\d+/);
    return match ? Number(match[0]) : Number.NaN;
  }

  async rowCount() {
    return this.rows().count();
  }

  /**
   * Every assigned product name, across pages. PA-001, PA-008, PA-019.
   * @returns {Promise<string[]>}
   */
  async assignedNames() {
    const names = [];
    const seenPages = new Set();
    for (;;) {
      const texts = await this.rows().allInnerTexts();
      names.push(...texts.map((t) => t.trim()));
      const pagination = this.loc('assign.pagination');
      if (!(await pagination.count())) break;
      const nextButton = pagination.getByRole('button', { name: /next/i });
      if (!(await nextButton.count()) || !(await nextButton.isEnabled())) break;
      const marker = texts[0] || '';
      if (seenPages.has(marker)) break; // pagination that does not advance
      seenPages.add(marker);
      await nextButton.click();
    }
    return names;
  }

  /** @param {string} productOrUpc */
  async removeProduct(productOrUpc) {
    const row = this.row(productOrUpc).first();
    await this.loc('assign.assignedRowRemove', { scope: row }).click();
    const dialog = this.loc('app.confirmDialog');
    if (await dialog.count()) await this.confirmDialog();
  }

  /** @param {string} term */
  async searchAssigned(term) {
    await this.fill('assign.assignedSearch', term);
    await this.page.keyboard.press('Enter');
  }

  /**
   * PA-019: assignment must be idempotent. Polls, because an import can be
   * asynchronous — polling is not the same as sleeping.
   * @param {number} expected
   */
  async expectAssignedCount(expected) {
    await this.expectEventually(async () => {
      expect(await this.rowCount()).toBe(expected);
    });
  }

  /** @param {string} productOrUpc */
  async expectAssigned(productOrUpc) {
    await expect(this.row(productOrUpc).first()).toBeVisible();
  }

  /** @param {string} productOrUpc */
  async expectNotAssigned(productOrUpc) {
    await expect(this.row(productOrUpc)).toHaveCount(0);
  }
}

module.exports = { ProductAssignmentPage };
