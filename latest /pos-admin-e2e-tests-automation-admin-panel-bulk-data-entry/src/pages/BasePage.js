// @ts-check
// src/pages/BasePage.js
//
// Locator resolution and the handful of interactions every screen shares.
//
// Selector strings live in src/config/selectors.js and carry an optional engine
// prefix so the config file can express the preferred locator kind directly:
//
//   testid=floor-name              -> getByTestId('floor-name')
//   role=button|Save               -> getByRole('button', { name: 'Save' })
//   label=Name                     -> getByLabel('Name')
//   placeholder=Search…            -> getByPlaceholder('Search…')
//   text=No records found          -> getByText('No records found')
//   anything else                  -> locator(<css>)
//
// A `{param}` inside a value is substituted before resolution, so one selector
// can serve a parameterised row or option.

const { expect } = require('@playwright/test');
const { sel } = require('../config/selectors');

/**
 * @param {import('@playwright/test').Page | import('@playwright/test').Locator} scope
 * @param {string} spec
 * @returns {import('@playwright/test').Locator}
 */
function resolve(scope, spec) {
  const separator = spec.indexOf('=');
  const engine = separator === -1 ? '' : spec.slice(0, separator);
  const value = separator === -1 ? '' : spec.slice(separator + 1);

  switch (engine) {
    case 'testid':
      return scope.getByTestId(value);
    case 'role': {
      const [role, name] = value.split('|');
      return scope.getByRole(/** @type {any} */ (role || 'button'), name ? { name } : undefined);
    }
    case 'label':
      return scope.getByLabel(value);
    case 'placeholder':
      return scope.getByPlaceholder(value);
    case 'text':
      return scope.getByText(value);
    default:
      return scope.locator(spec);
  }
}

/**
 * @param {string} spec
 * @param {Record<string, string>} params
 */
function applyParams(spec, params) {
  return Object.entries(params).reduce(
    (acc, [key, value]) => acc.split(`{${key}}`).join(value),
    spec,
  );
}

class BasePage {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    this.page = page;
  }

  /**
   * The only way a locator is ever built in this project.
   * @param {string} key
   * @param {{ scope?: import('@playwright/test').Page | import('@playwright/test').Locator, params?: Record<string, string> }} [options]
   */
  loc(key, options = {}) {
    const spec = applyParams(sel(key), options.params || {});
    return resolve(options.scope || this.page, spec);
  }

  /** @param {string} path */
  async goto(path) {
    await this.page.goto(path, { waitUntil: 'domcontentloaded' });
  }

  /** @param {string} key */
  async click(key, options = {}) {
    await this.loc(key, options).click();
  }

  /**
   * @param {string} key
   * @param {string} value
   */
  async fill(key, value, options = {}) {
    await this.loc(key, options).fill(value);
  }

  /** @param {string} key */
  async textOf(key, options = {}) {
    return (await this.loc(key, options).innerText()).trim();
  }

  /**
   * Pick a value from a searchable dropdown (the app uses vue-multiselect
   * widgets, which need open → type → click rather than selectOption).
   * @param {string} controlKey
   * @param {string} optionKey
   * @param {string} value
   */
  async pickFromDropdown(controlKey, optionKey, value) {
    const control = this.loc(controlKey);
    await openMultiselect(control);
    const search = control.locator('input').first();
    if (await search.count()) await search.fill(value);
    await this.loc(optionKey, { params: { value } })
      .filter({ hasText: value })
      .first()
      .click();
  }

  /**
   * Every visible option in a dropdown — the dependency/scoping assertions.
   * @param {string} controlKey
   * @param {string} optionKey
   * @returns {Promise<string[]>}
   */
  async dropdownOptions(controlKey, optionKey) {
    await openMultiselect(this.loc(controlKey));
    const options = this.loc(optionKey);
    await expect(options.first()).toBeVisible();
    const texts = await options.allInnerTexts();
    await this.page.keyboard.press('Escape');
    // vue-multiselect renders its empty-state messages as option rows too.
    const EMPTY_STATE = /^(No elements found|List is empty)/i;
    return texts.map((t) => t.trim()).filter((t) => t && !EMPTY_STATE.test(t));
  }

  async confirmDialog() {
    await expect(this.loc('app.confirmDialog')).toBeVisible();
    await this.click('app.confirmYes');
  }

  async dismissDialog() {
    await this.click('app.confirmCancel');
  }

  successToast() {
    return this.loc('app.toastSuccess');
  }

  errorToast() {
    return this.loc('app.toastError');
  }

  fieldErrors() {
    return this.loc('app.fieldError');
  }

  /**
   * Switch the active location (FLR-016, DI-007).
   * @param {string} locationName
   */
  async switchLocation(locationName) {
    // Verified 2026-09-15: no list page has a location switcher. Location is a
    // field on each Floor record, and child levels inherit it through their
    // parent. A case written as "switch location, then look" has nothing to
    // switch — fail fast and classifiably instead of burning a 15s click timeout.
    throw new Error(
      `SELECTOR_NOT_CONFIGURED: no global location switcher exists (wanted "${locationName}"). ` +
        `Location is set per Floor via its form; this case needs redesign to create ` +
        `its records under the other location instead of switching to it.`,
    );
  }

  /**
   * Poll rather than sleep — there is no waitForTimeout anywhere in this suite.
   * @param {() => Promise<void>} assertion
   * @param {number} [timeout]
   */
  async expectEventually(assertion, timeout = 15000) {
    await expect(async () => {
      await assertion();
    }).toPass({ timeout });
  }
}

/**
 * Open a vue-multiselect. The outer .multiselect div is not reliably clickable
 * — the clickable region is .multiselect__tags — so target that when present
 * and fall back to the wrapper for a plain select.
 * @param {import('@playwright/test').Locator} control
 */
async function openMultiselect(control) {
  const tags = control.locator('.multiselect__tags');
  const target = (await tags.count()) ? tags.first() : control;
  await target.scrollIntoViewIfNeeded().catch(() => {});
  await target.click();
}

module.exports = { BasePage, resolve, applyParams, openMultiselect };
