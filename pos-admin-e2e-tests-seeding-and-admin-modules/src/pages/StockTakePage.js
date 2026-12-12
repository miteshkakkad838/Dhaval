// @ts-check
// src/pages/StockTakePage.js
//
// Stock take creation, counting, variance and finalising (M7, M9).
//
// Two deliberate design points:
//
//  - `counted()` returns a string, not a number. STK-010 turns on blank and
//    zero being different things, and coercing here would collapse "" into 0
//    inside the page object — hiding the exact defect the case exists to find.
//  - `finalise()` does not assert success. Whether a finalised take can be
//    reopened (OQ-7) and what happens to blank lines (OQ-8) are open questions;
//    the page object performs the action, the test owns the expectation.

const { expect } = require('@playwright/test');
const { BasePage } = require('./BasePage');
const { route } = require('../config/selectors');

class StockTakePage extends BasePage {
  // ── navigation ──────────────────────────────────────────────────────────

  async gotoList() {
    await this.goto(route('route.stockTakes'));
  }

  async gotoCreate() {
    await this.goto(route('route.stockTakeCreate'));
  }

  /** @param {string} name */
  async open(name) {
    await this.gotoList();
    await this.fill('stk.searchInput', name);
    await this.page.keyboard.press('Enter');
    await this.loc('stk.listRow').filter({ hasText: name }).first().click();
  }

  /** @param {string} name */
  listRow(name) {
    return this.loc('stk.listRow').filter({ hasText: name });
  }

  /** @param {string} name */
  async statusOf(name) {
    const row = this.listRow(name).first();
    return (await this.loc('stk.listStatus', { scope: row }).innerText()).trim();
  }

  // ── creation ────────────────────────────────────────────────────────────

  /**
   * @param {{ name: string, level: import('../config/testData').Level, scope: string[], location?: string, responsible?: string }} setup
   */
  async create(setup) {
    await this.gotoCreate();
    await this.fill('stk.formName', setup.name);
    if (setup.location) {
      await this.pickFromDropdown('stk.formLocation', 'stk.formScopeOption', setup.location);
    }
    await this.pickFromDropdown('stk.formLevelSelect', 'stk.formScopeOption', levelLabel(setup.level));
    for (const scope of setup.scope) {
      await this.pickFromDropdown('stk.formScopeSelect', 'stk.formScopeOption', scope);
    }
    if (setup.responsible) {
      await this.pickFromDropdown('stk.formResponsibleSelect', 'stk.formScopeOption', setup.responsible);
    }
    await this.click('stk.formSave');
    return setup.name;
  }

  /** DL-016: which levels the execution screen actually exposes. */
  async availableLevels() {
    return this.dropdownOptions('stk.formLevelSelect', 'stk.formScopeOption');
  }

  async scopeOptions() {
    return this.dropdownOptions('stk.formScopeSelect', 'stk.formScopeOption');
  }

  // ── count sheet ─────────────────────────────────────────────────────────

  sheet() {
    return this.loc('stk.countSheet');
  }

  rows() {
    return this.loc('stk.countRow');
  }

  /** @param {string} product */
  row(product) {
    return this.rows().filter({ hasText: product });
  }

  /**
   * STK-006: exactly the mapped products and nothing else.
   * @returns {Promise<string[]>}
   */
  async sheetProducts() {
    const cells = this.loc('stk.countRowProduct');
    return (await cells.allInnerTexts()).map((t) => t.trim()).filter(Boolean);
  }

  /** @param {string} product */
  async sublocationOf(product) {
    const row = this.row(product).first();
    return (await this.loc('stk.countRowSublocation', { scope: row }).innerText()).trim();
  }

  /** @param {string} product */
  async onHand(product) {
    const row = this.row(product).first();
    const text = await this.loc('stk.countRowOnHand', { scope: row }).innerText();
    return toNumber(text);
  }

  /**
   * @param {string} product
   * @param {string|number} quantity
   */
  async enterCount(product, quantity) {
    const row = this.row(product).first();
    await this.loc('stk.countRowInput', { scope: row }).fill(String(quantity));
  }

  /**
   * Explicitly leaves the line blank — not zero. STK-010.
   * @param {string} product
   */
  async leaveBlank(product) {
    const row = this.row(product).first();
    await this.loc('stk.countRowInput', { scope: row }).fill('');
  }

  /**
   * Raw string, so "" and "0" stay distinguishable.
   * @param {string} product
   */
  async counted(product) {
    const row = this.row(product).first();
    return (await this.loc('stk.countRowInput', { scope: row }).inputValue()).trim();
  }

  /** @param {string} product */
  async variance(product) {
    const row = this.row(product).first();
    const text = await this.loc('stk.countRowVariance', { scope: row }).innerText();
    return toNumber(text);
  }

  /**
   * The displayed variance as text — for a blank line that must show no figure.
   * @param {string} product
   */
  async varianceText(product) {
    const row = this.row(product).first();
    return (await this.loc('stk.countRowVariance', { scope: row }).innerText()).trim();
  }

  /** @param {string} product */
  async lineStatus(product) {
    const row = this.row(product).first();
    return (await this.loc('stk.countRowStatus', { scope: row }).innerText()).trim();
  }

  // ── lifecycle ───────────────────────────────────────────────────────────

  async saveDraft() {
    await this.click('stk.saveDraft');
  }

  async finalise() {
    await this.click('stk.finalise');
    const dialog = this.loc('app.confirmDialog');
    if (await dialog.count()) await this.confirmDialog();
  }

  async cancelTake() {
    await this.click('stk.cancelTake');
    const dialog = this.loc('app.confirmDialog');
    if (await dialog.count()) await this.confirmDialog();
  }

  /** OQ-7: may legitimately not exist. The test decides what that means. */
  reopenControl() {
    return this.loc('stk.reopen');
  }

  /** OQ-11: shown when another user holds the count. */
  lockBanner() {
    return this.loc('stk.lockedBanner');
  }

  /** OQ-4: where products with no sublocation surface, if they do. */
  unassignedBucket() {
    return this.loc('stk.unassignedBucket');
  }

  /** @returns {Promise<string|null>} */
  async export() {
    const [download] = await Promise.all([
      this.page.waitForEvent('download'),
      this.click('stk.export'),
    ]);
    return download.path();
  }

  varianceReport() {
    return this.loc('stk.varianceReport');
  }

  async varianceTotal() {
    return toNumber(await this.textOf('stk.varianceTotal'));
  }
}

/** @param {string} level */
function levelLabel(level) {
  return level.charAt(0).toUpperCase() + level.slice(1);
}

/**
 * Tolerates thousands separators and a leading +, keeps the sign, and reads
 * accounting-style "(3)" as -3.
 * @param {string} text
 */
function toNumber(text) {
  const cleaned = String(text).replace(/[,\s]/g, '').replace(/[()]/g, '');
  const match = cleaned.match(/-?\+?\d+(\.\d+)?/);
  if (!match) return Number.NaN;
  const value = Number(match[0].replace('+', ''));
  return String(text).includes('(') && value > 0 ? -value : value;
}

/**
 * Asserts the arithmetic, not just "a number appeared". STK-007…STK-009.
 * @param {StockTakePage} page
 * @param {string} product
 * @param {number} expected
 */
async function expectVariance(page, product, expected) {
  await expect
    .poll(async () => page.variance(product), {
      message: `variance for ${product} should be exactly ${expected}`,
    })
    .toBe(expected);
}

module.exports = { StockTakePage, toNumber, expectVariance };
