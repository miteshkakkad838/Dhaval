// tests/stock-transfer/overcommit.spec.js
// -145 HUNT (final probe): can TWO Transfer Order drafts over-commit the SAME stock?
// A has 100. A TO reserves at Draft (A→[100,qty,0,100-qty]). Draft 1 reserves 60 → available 40.
// Draft 2 then attempts 60 more. If the Registered form caps against the *current* available
// (40) it is safe; if it reads the *stale* full 100, both reserve → A.Reserved 120 >
// A.Current 100 and A.Available = -20 (negative stock — the live "-145" mechanism, scaled).
const { test, expect } = require('@playwright/test');
const { StockTransferPage } = require('../../pages/StockTransferPage');
const { StockPositionPage } = require('../../pages/StockPositionPage');
const { seedTransferProduct } = require('./helpers/seed');

test.describe.configure({ timeout: 900000 });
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
  PRODUCT = 'STXOC ' + Date.now();
  const refs = await seedTransferProduct(page, { name: PRODUCT, storeA: A, qtyA: 100, storeB: B, qtyB: 50 });
  UPC = refs.upc; console.log('SEED', PRODUCT, 'UPC', UPC, JSON.stringify(refs));
  await ctx.close();
});

test('OVERCOMMIT | two TO drafts (60 + 60) against 100 → does Available go negative?', async ({ page }) => {
  page.setDefaultTimeout(20000); await blockNotifs(page);
  const st = new StockTransferPage(page), stock = new StockPositionPage(page);
  const show = async (tag) => { const a = await stock.getStock(UPC, A); console.log(`   ${tag}  A=${JSON.stringify(a && [a.current, a.reserved, a.transit, a.available])}`); return a; };

  const r1 = await st.createOrder({ from: { type: 'Store', name: A }, to: { type: 'Store', name: B }, product: PRODUCT, qty: 60, reference: 'OC1' + Date.now() });
  console.log('draft1 (60) save:', JSON.stringify(r1));
  await show('after draft1 (expect A[100,60,0,40])');

  const r2 = await st.createOrder({ from: { type: 'Store', name: A }, to: { type: 'Store', name: B }, product: PRODUCT, qty: 60, reference: 'OC2' + Date.now() });
  console.log('draft2 (another 60) save:', JSON.stringify(r2));
  const a = await show('after draft2 (safe → A[100,100,0,0] capped; BUG → A[100,120,0,-20])');

  // What quantity did draft2 actually commit? Read it back is hard; infer from buckets.
  expect.soft(a && a.available, 'A.Available must not go negative from concurrent drafts').toBeGreaterThanOrEqual(0);
  expect.soft(a && a.reserved, 'A.Reserved must not exceed A.Current (no over-commit)').toBeLessThanOrEqual(a ? a.current : 100);
  if (a && (a.available < 0 || a.reserved > a.current)) {
    console.log('❗ OVER-COMMIT REPRODUCED — negative/over-reserved stock via multiple drafts:', JSON.stringify(a));
  } else {
    console.log('✔ over-commit prevented — second draft respected remaining available.');
  }
});
