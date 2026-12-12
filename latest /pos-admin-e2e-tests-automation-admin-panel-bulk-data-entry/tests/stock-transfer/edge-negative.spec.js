// tests/stock-transfer/edge-negative.spec.js
// SPEC 9: edge & negative cases — hunts for validation gaps / data-integrity bugs.
//   • Over-transfer (more than available) → does it create NEGATIVE stock? (live screenshot showed To:-145)
//   • qty = 0 / blank → must be blocked
//   • same From and To location → must be blocked
// Each is independent; outcomes are asserted or documented.

const { test, expect } = require('@playwright/test');
const { StockTransferPage } = require('../../pages/StockTransferPage');
const { StockPositionPage } = require('../../pages/StockPositionPage');
const { seedTransferProduct } = require('./helpers/seed');

test.describe.configure({ timeout: 1200000 });
test.use({ trace: 'on', screenshot: 'only-on-failure' });

const A = 'Bengaluru', B = 'Delhi';
const blockNotifs = async (page) => {
  await page.route('**/admin/fetch-notifications', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) }));
  await page.route('**/admin/fetch-read-notifications', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) }));
};

let PRODUCT, UPC;
test.beforeAll(async ({ browser }) => {
  test.setTimeout(600000);
  const ctx = await browser.newContext({ storageState: 'playwright/.auth/user.json', baseURL: 'https://posqa.artisanscloud.com.my' });
  const page = await ctx.newPage(); page.setDefaultTimeout(20000); await blockNotifs(page);
  PRODUCT = 'STXE ' + Date.now();
  const refs = await seedTransferProduct(page, { name: PRODUCT, storeA: A, qtyA: 100, storeB: B, qtyB: 50 });
  UPC = refs.upc; console.log('SEED', PRODUCT, 'UPC', UPC, JSON.stringify(refs));
  await ctx.close();
});

test('EDGE-QTY-ZERO | Transfer Stock = 0 must be blocked', async ({ page }) => {
  page.setDefaultTimeout(20000); await blockNotifs(page);
  const st = new StockTransferPage(page);
  const ref = 'EZ' + Date.now();
  const res = await st.createOrder({ kind: 'transfer', from: { type: 'Store', name: A }, to: { type: 'Store', name: B }, product: PRODUCT, qty: 0, reference: ref }).catch(e => ({ errors: ['threw: ' + e.message] }));
  console.log('qty=0 save result:', JSON.stringify(res));
  expect(res.errors.length, 'qty=0 must produce a validation error / be blocked').toBeGreaterThan(0);
});

test('EDGE-SAME-LOCATION | From == To must be blocked', async ({ page }) => {
  page.setDefaultTimeout(20000); await blockNotifs(page);
  const st = new StockTransferPage(page);
  const ref = 'ES' + Date.now();
  // Try to build a transfer with From=To=Bengaluru. Either the To picker excludes the From
  // (blocked in UI → createOrder throws), or it saves with an error.
  let outcome;
  try {
    const res = await st.createOrder({ kind: 'transfer', from: { type: 'Store', name: A }, to: { type: 'Store', name: A }, product: PRODUCT, qty: 5, reference: ref });
    outcome = res.errors.length > 0 ? { blocked: true, via: 'save-error', errors: res.errors } : { blocked: false, saved: true };
  } catch (e) {
    outcome = { blocked: true, via: 'ui-prevented', detail: e.message.substring(0, 80) };
  }
  console.log('same-location outcome:', JSON.stringify(outcome));
  expect(outcome.blocked, 'From==To must be blocked (UI-prevented or save-error)').toBe(true);
});

test('EDGE-OVER-TRANSFER | Transferring more than available (negative stock?)', async ({ page }) => {
  page.setDefaultTimeout(20000); await blockNotifs(page);
  const st = new StockTransferPage(page), stock = new StockPositionPage(page);
  const ref = 'EO' + Date.now();
  // A has 100. Attempt to transfer 150.
  const res = await st.createOrder({ kind: 'transfer', from: { type: 'Store', name: A }, to: { type: 'Store', name: B }, product: PRODUCT, qty: 150, reference: ref }).catch(e => ({ errors: ['threw: ' + e.message] }));
  console.log('over-transfer (150 of 100) save result:', JSON.stringify(res));
  if (res.errors && res.errors.length > 0) {
    console.log('OVER-TRANSFER BLOCKED (good) — errors:', JSON.stringify(res.errors));
  } else {
    // Saved — the Registered Products form CAPS the qty at available (150→100), so no
    // negative stock is produced. The defect condition is negative Available or Reserved>Current.
    const a = await stock.getStock(UPC, A);
    console.log('OVER-TRANSFER SAVED (capped) — A now:', JSON.stringify(a));
    expect(a.available, 'Available must not go negative (over-transfer must be capped)').toBeGreaterThanOrEqual(0);
    expect(a.reserved, 'Reserved must not exceed Current (no phantom over-commit)').toBeLessThanOrEqual(a.current);
  }
});
