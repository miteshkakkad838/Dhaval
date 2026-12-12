// @ts-check
// src/fixtures/app.js
//
// Fixtures and the `meta()` helper.
//
// ANNOTATIONS ARE THE ONE CONVENTION THAT DOES NOT BEND. Every test declares
// module, caseId, severity and a @P1/@P2/@P3 tag through `meta()`. The combined
// issue reporter reads those annotations; a test without them is invisible to
// the combined count, which is exactly the kind of silent gap this suite exists
// to prevent.
//
// `meta()` therefore validates as well as decorates: a caseId that does not
// match its module's prefix throws at declaration time, before the run starts,
// rather than quietly landing in the wrong row of the report. In JavaScript
// that check carries more weight than it did in TypeScript — it is the only
// thing standing between a typo and a mis-grouped defect report.

const base = require('@playwright/test');
const { SublocationPage } = require('../pages/SublocationPage');
const { ProductAssignmentPage } = require('../pages/ProductAssignmentPage');
const { StockTakePage } = require('../pages/StockTakePage');
const { LoginPage, StockPositionPage } = require('../pages/LoginPage');
const { ApiClient } = require('../utils/api');
const { DataFactory } = require('../utils/dataFactory');
const { assertLevel } = require('../config/testData');

const MODULES = [
  'M1-Floor',
  'M2-Aisle',
  'M3-Shelf',
  'M4-Bin',
  'M5-DeepLevel',
  'M6-Products',
  'M7-StockTake',
  'M8-Negative',
  'M9-Integrity',
];

/** The reporter groups by module; these prefixes are the contract. */
const MODULE_PREFIX = {
  'M1-Floor': 'FLR',
  'M2-Aisle': 'AIS',
  'M3-Shelf': 'SHF',
  'M4-Bin': 'BIN',
  'M5-DeepLevel': 'DL',
  'M6-Products': 'PA',
  'M7-StockTake': 'STK',
  'M8-Negative': 'NEG',
  'M9-Integrity': 'DI',
};

const SEVERITIES = ['critical', 'high', 'medium', 'low'];
const PRIORITIES = ['P1', 'P2', 'P3'];

/**
 * Attach the annotations the reporter reads, plus the priority tag.
 *
 *   test('FLR-001 — create a floor', meta({
 *     module: 'M1-Floor', caseId: 'FLR-001', severity: 'critical',
 *     priority: 'P1', tags: ['@smoke'],
 *   }), async ({ app }) => { … });
 *
 * @param {{ module: string, caseId: string, severity: string, priority: string, tags?: string[], oq?: string, assumes?: string }} m
 * @returns {{ tag: string[], annotation: { type: string, description: string }[] }}
 */
function meta(m) {
  const expectedPrefix = MODULE_PREFIX[m.module];
  if (!expectedPrefix) {
    throw new Error(`meta(): unknown module "${m.module}". Use one of: ${MODULES.join(', ')}`);
  }
  if (!new RegExp(`^${expectedPrefix}-\\d{3}$`).test(m.caseId)) {
    throw new Error(
      `meta(): caseId "${m.caseId}" does not match module ${m.module} ` +
        `(expected ${expectedPrefix}-nnn). The reporter groups by this — fix the caseId.`,
    );
  }
  if (!SEVERITIES.includes(m.severity)) {
    throw new Error(
      `meta(): ${m.caseId} has severity "${m.severity}". Use one of: ${SEVERITIES.join(', ')}.`,
    );
  }
  if (!PRIORITIES.includes(m.priority)) {
    throw new Error(
      `meta(): ${m.caseId} has priority "${m.priority}". Use one of: ${PRIORITIES.join(', ')}.`,
    );
  }
  if (m.oq && !m.assumes) {
    throw new Error(
      `meta(): ${m.caseId} is marked ${m.oq} but records no assumption. ` +
        `Set "assumes" so the Product review knows what the test currently expects.`,
    );
  }

  const annotation = [
    { type: 'module', description: m.module },
    { type: 'caseId', description: m.caseId },
    { type: 'severity', description: m.severity },
    { type: 'priority', description: m.priority },
  ];
  if (m.oq) {
    annotation.push({ type: 'openQuestion', description: m.oq });
    annotation.push({ type: 'assumes', description: m.assumes || '' });
  }

  return { tag: [`@${m.priority}`, ...(m.tags || [])], annotation };
}

/** Everything a spec needs, built once per test. */
class App {
  /** @param {import('@playwright/test').Page} page */
  constructor(page) {
    this.page = page;
    /** @type {Map<string, InstanceType<typeof SublocationPage>>} */
    this.subPages = new Map();
    this.assignment = new ProductAssignmentPage(page);
    this.stockTake = new StockTakePage(page);
    this.login = new LoginPage(page);
    this.stockPosition = new StockPositionPage(page);
    // page.request shares the browser context's cookies, so API calls run as
    // the same session the UI is using — which is the point of DL-011.
    this.api = new ApiClient(page.request);
    this.data = new DataFactory();
  }

  /**
   * The one sublocation page object, per level.
   * @param {import('../config/testData').Level} level
   */
  sub(level) {
    const key = assertLevel(level);
    let existing = this.subPages.get(key);
    if (!existing) {
      existing = new SublocationPage(this.page, key);
      this.subPages.set(key, existing);
    }
    return existing;
  }

  get floors() {
    return this.sub('floor');
  }
  get aisles() {
    return this.sub('aisle');
  }
  get shelves() {
    return this.sub('shelf');
  }
  get bins() {
    return this.sub('bin');
  }
}

/**
 * @typedef {{ app: App }} AppFixtures
 * @typedef {import('@playwright/test').PlaywrightTestArgs & import('@playwright/test').PlaywrightTestOptions & AppFixtures} TestArgs
 * @typedef {import('@playwright/test').PlaywrightWorkerArgs & import('@playwright/test').PlaywrightWorkerOptions} WorkerArgs
 */

/**
 * The `app` fixture. The casts are the JavaScript cost of `extend()`'s generic
 * signature — they buy specs a fully typed `app` in the editor.
 * @type {import('@playwright/test').TestType<TestArgs, WorkerArgs>}
 */
/**
 * The admin panel polls for notifications on a timer, which re-renders the Vue
 * tree often enough that Playwright's "element is stable" check never passes —
 * clicks then time out on controls that are perfectly visible. The repo's
 * existing stock-transfer suite stubs the same two endpoints for the same
 * reason. Stubbing them is not weakening a test: no case here asserts anything
 * about notifications.
 * @param {import('@playwright/test').Page} page
 */
async function silenceNotificationPolling(page) {
  const empty = { status: 200, contentType: 'application/json', body: '{"data":[],"unread_count":0}' };
  for (const url of ['**/admin/fetch-notifications', '**/admin/fetch-read-notifications']) {
    await page.route(url, (r) => r.fulfill(empty));
  }
}

const test = /** @type {any} */ (
  base.test.extend(
    /** @type {any} */ ({
      app: async ({ page }, use) => {
        await silenceNotificationPolling(page);
        await use(new App(page));
      },
    }),
  )
);

module.exports = {
  test,
  silenceNotificationPolling,
  expect: base.expect,
  meta,
  App,
  MODULES,
  MODULE_PREFIX,
  SEVERITIES,
  PRIORITIES,
};
