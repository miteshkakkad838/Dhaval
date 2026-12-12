// @ts-check
// src/pages/SublocationPage.js
//
// ONE page object for all four sublocation screens.
//
// Floor, Aisle, Shelf and Bin are identical in shape — parent dropdown, Name,
// Code, Status, Description — so they get one class parameterised by level.
// That is not just deduplication: the spec claims "product assignment logic is
// identical at every level", and a single class is what lets one spec assert
// that claim across four levels instead of four near-identical specs drifting
// apart.
//
// Floor is the exception in exactly two ways: it has no parent, and it owns the
// Manage Deep Level control. Both are guarded rather than silently ignored.

const { expect } = require('@playwright/test');
const { BasePage, openMultiselect } = require('./BasePage');
const { route, column } = require('../config/selectors');
const { PARENT_OF, STATUS, ENV, assertLevel } = require('../config/testData');

/** @typedef {import('../config/testData').Level} Level */
/** @typedef {import('../utils/dataFactory').SublocationData} SublocationData */

const LIST_ROUTE = {
  floor: 'route.floors',
  aisle: 'route.aisles',
  shelf: 'route.shelves',
  bin: 'route.bins',
};

const CREATE_ROUTE = {
  floor: 'route.floorCreate',
  aisle: 'route.aisleCreate',
  shelf: 'route.shelfCreate',
  bin: 'route.binCreate',
};

const EDIT_ROUTE = {
  floor: 'route.floorEdit',
  aisle: 'route.aisleEdit',
  shelf: 'route.shelfEdit',
  bin: 'route.binEdit',
};

class SublocationPage extends BasePage {
  /**
   * @param {import('@playwright/test').Page} page
   * @param {Level} level
   */
  constructor(page, level) {
    super(page);
    // Runtime check standing in for the TypeScript union: a typo'd level would
    // otherwise produce an "unknown selector key" error one layer down.
    this.level = assertLevel(level);
  }

  /**
   * Key into this level's block of the selector map.
   * @param {string} suffix
   */
  key(suffix) {
    return `sub.${this.level}.${suffix}`;
  }

  get parentLevel() {
    return PARENT_OF[this.level];
  }

  // ── navigation ──────────────────────────────────────────────────────────

  async gotoList() {
    await this.goto(route(LIST_ROUTE[this.level]));
  }

  async gotoCreate() {
    await this.goto(route(CREATE_ROUTE[this.level]));
  }

  /**
   * DL-010: hit a create screen directly, even one the Deep Level should
   * forbid. Returns the HTTP status so the test can assert 403/404 rather than
   * a rendered form.
   * @param {Record<string, string|number>} [params]
   * @returns {Promise<number>}
   */
  async gotoCreateDirect(params = {}) {
    if ('parentId' in params && !route(CREATE_ROUTE[this.level]).includes(':parentId')) {
      // Classified as a scaffold gap, not a product defect: the case cannot be
      // expressed against this app until someone confirms how (or whether) a
      // parent can be forced through a URL.
      throw new Error(
        `SELECTOR_NOT_CONFIGURED: route "${CREATE_ROUTE[this.level]}" takes no parent — ` +
          `the parent is picked inside the form, so a direct URL cannot target a ` +
          `disallowed parent. This case needs redesign (or the API depth alone).`,
      );
    }
    const response = await this.page.goto(route(CREATE_ROUTE[this.level], params), {
      waitUntil: 'domcontentloaded',
    });
    return response ? response.status() : 0;
  }

  /** @param {string|number} id */
  async gotoEditDirect(id) {
    const response = await this.page.goto(route(EDIT_ROUTE[this.level], { id }), {
      waitUntil: 'domcontentloaded',
    });
    return response ? response.status() : 0;
  }

  async openCreateForm() {
    await this.gotoList();
    await this.click(this.key('addNew'));
  }

  // ── form ────────────────────────────────────────────────────────────────

  /**
   * @param {SublocationData} data
   * @param {{ parentName?: string, location?: string, assign?: boolean, deepLevel?: import('../config/testData').DeepLevel, status?: string, skipSave?: boolean }} [options]
   */
  async fillForm(data, options = {}) {
    // A Floor has no parent but does have a required Location — it is what
    // "Floors are created per Location" means on screen.
    if (this.level === 'floor') {
      await this.pickFromDropdown(this.key('parentSelect'), this.key('parentOption'), options.location || ENV.locationA);
    }
    if (options.parentName !== undefined) await this.selectParent(options.parentName);
    await this.fill(this.key('name'), data.name);
    await this.fill(this.key('code'), data.code);
    if (options.deepLevel) await this.setDeepLevel(options.deepLevel);
    if (options.status) await this.setStatus(options.status);
    if (data.description) await this.fill(this.key('description'), data.description);
    if (options.assign !== false) await this.ensureAssignment();
  }

  /**
   * The owning level cannot be saved without at least one product assignment —
   * one Brand, Category or Department, or an uploaded product list. Verified
   * against the app 2026-09-15: Brand-only, Category-only and Department-only
   * each save; none at all is rejected. The spec never says assignment is
   * mandatory at creation, so this is logged as OQ-15, not as a defect.
   *
   * Keyed off what the form actually renders rather than a computed Deep Level:
   * the filters appear only on the owning level, so if they are not visible,
   * this record is not the owner and needs nothing.
   *
   * Pass `assign: false` to leave the filters empty — the case that proves the
   * rule itself.
   */
  async ensureAssignment() {
    const categories = this.loc('assign.categorySelect');
    // The owning-level section renders only after the parent's details load.
    // Waiting on network quiet rather than a fixed window: a short fixed wait
    // flaked under parallel load (AIS-001 saved with no assignment and was
    // rejected), and a long one would stall every non-owning record.
    await this.page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
    if (!(await categories.isVisible())) return;
    if (await categories.locator('.multiselect__tag').count()) return;

    await openMultiselect(categories);
    await categories.locator('.multiselect__option').first().click();
    await this.page.keyboard.press('Escape');
  }

  async save() {
    await this.click(this.key('save'));
  }

  /**
   * Fill and save in one step. Returns the data so a test can assert on it.
   * @param {SublocationData} data
   * @param {{ parentName?: string, location?: string, assign?: boolean, deepLevel?: import('../config/testData').DeepLevel, status?: string, skipSave?: boolean }} [options]
   */
  async create(data, options = {}) {
    await this.openCreateForm();
    await this.fillForm(data, options);
    if (!options.skipSave) await this.save();
    return data;
  }

  saveButton() {
    return this.loc(this.key('save'));
  }

  // ── fields ──────────────────────────────────────────────────────────────

  /** @param {string} parentName */
  async selectParent(parentName) {
    if (!this.parentLevel) {
      throw new Error(`A ${this.level} has no parent — selectParent() is not valid here.`);
    }
    await this.pickFromDropdown(this.key('parentSelect'), this.key('parentOption'), parentName);
  }

  /**
   * AIS-003, SHF-003, BIN-003: what the dropdown is allowed to offer.
   * @returns {Promise<string[]>}
   */
  async parentOptions() {
    if (!this.parentLevel) {
      throw new Error(`A ${this.level} has no parent — parentOptions() is not valid here.`);
    }
    // Options read "AT-FLR-… (Brandelier Flagship Store – Mumbai)": the record's
    // name plus its own parent in brackets. Strip that trailing group so callers
    // compare names, not labels. Only the LAST bracketed group goes, so a name
    // that itself contains brackets mid-string survives intact.
    const labels = await this.dropdownOptions(this.key('parentSelect'), this.key('parentOption'));
    return labels.map((label) => label.replace(/\s*\([^()]*\)\s*$/, '').trim());
  }

  /** @param {string} [status] */
  async setStatus(status = STATUS.active) {
    // Status is a checkbox labelled "Active", not a dropdown.
    const control = this.loc(this.key('status')).first();
    const shouldBeActive = status === STATUS.active;
    if ((await control.isChecked()) !== shouldBeActive) await control.click();
  }

  /**
   * Floor only — this is the control the whole feature hangs on.
   * @param {import('../config/testData').DeepLevel} deepLevel
   */
  async setDeepLevel(deepLevel) {
    if (this.level !== 'floor') {
      throw new Error(`Manage Deep Level exists on the Floor screen only, not on ${this.level}.`);
    }
    const control = this.loc('sub.floor.deepLevel');
    // vue-multiselect deselects an option when you click the one already
    // chosen. The form defaults to "Floor", so re-clicking it would CLEAR the
    // Deep Level — so only click when the value actually needs to change.
    const current = (await control.locator('.multiselect__single').innerText().catch(() => '')).trim();
    if (current === deepLevel) return;
    await openMultiselect(control);
    await control
      .locator('.multiselect__option')
      .filter({ hasText: new RegExp(`^\\s*${deepLevel}\\s*$`) })
      .first()
      .click();
  }

  async readDeepLevel() {
    return this.textOf('sub.floor.deepLevel');
  }

  // ── list ────────────────────────────────────────────────────────────────

  /** @param {string} name */
  row(name) {
    return this.loc(this.key('row')).filter({ hasText: name });
  }

  /** @param {string} term */
  async search(term) {
    await this.fill(this.key('searchInput'), term);
    await this.page.keyboard.press('Enter');
  }

  /** @param {string} name */
  async findInList(name) {
    await this.gotoList();
    await this.search(name);
    return this.row(name);
  }

  /** @param {string} name */
  async expectListed(name) {
    const row = await this.findInList(name);
    await expect(row.first()).toBeVisible();
  }

  /** @param {string} name */
  async expectNotListed(name) {
    const row = await this.findInList(name);
    await expect(row).toHaveCount(0);
  }

  /**
   * Read one cell of a row, resolving the column by its heading text.
   *
   * The list tables give their cells no class, id or data attribute, so the
   * only thing that distinguishes them is position. Rather than hard-code an
   * nth-child chain — which the brief forbids, and which breaks the first time
   * a column is added — this reads the <th> row and finds the index by heading.
   * A reordered column moves the lookup with it; a removed column fails loudly.
   *
   * @param {string} name
   * @param {'rowCode'|'rowStatus'|'rowDeepLevel'|'rowParent'} cell
   */
  async cellText(name, cell) {
    const CELL_TO_COLUMN = /** @type {const} */ ({
      rowCode: 'code',
      rowStatus: 'status',
      rowParent: 'parent',
      rowDeepLevel: 'deepLevel',
    });
    const heading = column(this.level, CELL_TO_COLUMN[cell]);

    const headings = (await this.loc(this.key('tableHeader')).allInnerTexts()).map((t) => t.trim());
    const index = headings.findIndex((h) => h.toLowerCase() === heading.toLowerCase());
    if (index === -1) {
      throw new Error(
        `Column "${heading}" is not on the ${this.level} list.\n` +
          `  Columns present: ${headings.join(' | ')}`,
      );
    }

    const row = this.row(name).first();
    return (await row.locator('td').nth(index).innerText()).trim();
  }

  /** @param {string} name */
  async openEdit(name) {
    const rows = await this.findInList(name);
    await this.loc(this.key('rowEdit'), { scope: rows.first() }).click();
    // The edit form loads its record asynchronously. Anything that inspects it
    // straight away — DL-009 counting assignment controls, for one — would race
    // an empty form. Wait until the record's own name is actually in the field.
    await expect(this.loc(this.key('name'))).toHaveValue(/\S/);
    // The owning-level assignment section loads after the record itself.
    await this.page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  }

  /**
   * Whether this level's create URL can carry a parent at all. The app's
   * create routes are plain `/admin/<level>/create` — the parent is chosen in
   * the form, never passed in the URL — so the "direct URL to a disallowed
   * child screen" depth of the Deep Level checks has no URL to aim at.
   */
  createRouteTakesParent() {
    return route(CREATE_ROUTE[this.level]).includes(':parentId');
  }

  /**
   * Delete and confirm. Returns without asserting the outcome: whether a
   * delete is blocked or cascades is OQ-5, so the assertion belongs to the
   * test, not to the page object.
   * @param {string} name
   */
  async delete(name) {
    const rows = await this.findInList(name);
    await this.loc(this.key('rowDelete'), { scope: rows.first() }).click();
    await this.confirmDialog();
  }

  /**
   * @param {string} name
   * @param {string} status
   */
  async setStatusOf(name, status) {
    await this.openEdit(name);
    await this.setStatus(status);
    await this.save();
  }

  // ── product assignment ownership ────────────────────────────────────────

  /**
   * The assignment panel's presence IS the Deep Level assertion (DL-005…009).
   * Deliberately a locator, not a boolean, so tests use web-first assertions
   * (`toBeVisible` / `toHaveCount(0)`) instead of racing a truthiness check.
   */
  assignmentPanel() {
    return this.loc('assign.panel');
  }

  async expectOwnsAssignment() {
    await expect(this.assignmentPanel()).toBeVisible();
  }

  async expectDoesNotOwnAssignment() {
    await expect(this.assignmentPanel()).toHaveCount(0);
  }

  emptyState() {
    return this.loc(this.key('emptyState'));
  }
}

/**
 * Convenience for the many tests that walk every level.
 * @param {import('@playwright/test').Page} page
 */
function sublocationPages(page) {
  return {
    floor: new SublocationPage(page, 'floor'),
    aisle: new SublocationPage(page, 'aisle'),
    shelf: new SublocationPage(page, 'shelf'),
    bin: new SublocationPage(page, 'bin'),
  };
}

module.exports = { SublocationPage, sublocationPages };
