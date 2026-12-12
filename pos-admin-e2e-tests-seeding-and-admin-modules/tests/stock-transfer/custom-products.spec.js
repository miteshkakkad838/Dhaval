// tests/stock-transfer/custom-products.spec.js
// SPEC (entry-method): the CUSTOM Products tab is pure free text ("Enter Product Name" +
// "Enter Quantity") with NO product search, NO inventory link and NO available-stock cap —
// unlike Registered Products which caps qty at available. This hunts the live "To: -145"
// negative-stock anomaly and characterises how a custom line interacts with the ledger.
//
//   CASE A (match): custom Product Name = an EXISTING product's exact name, Qty 245 (A has
//     only 100). If the backend links + doesn't cap → A can go negative (100-245 = -145).
//   CASE B (ghost): custom Product Name = a never-seen name. Does it create a phantom stock
//     row / negative anywhere, or is it an inert line item?
// Continue-and-collect (soft) + heavy logging — documents the ACTUAL behaviour.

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
  PRODUCT = 'STXC ' + Date.now();
  const refs = await seedTransferProduct(page, { name: PRODUCT, storeA: A, qtyA: 100, storeB: B, qtyB: 50 });
  UPC = refs.upc; console.log('SEED', PRODUCT, 'UPC', UPC, JSON.stringify(refs));
  await ctx.close();
});

test('CUSTOM-MATCH | custom line named as an existing product, Qty 245 (> available 100) → negative stock?', async ({ page }) => {
  page.setDefaultTimeout(20000); await blockNotifs(page);
  const st = new StockTransferPage(page), stock = new StockPositionPage(page);
  const ref = 'CU' + Date.now();

  const res = await st.createCustomOrder({ from: { type: 'Store', name: A }, to: { type: 'Store', name: B }, product: PRODUCT, qty: 245, reference: ref });
  console.log('CUSTOM save result:', JSON.stringify(res));
  expect.soft(res, 'custom order should at least save or report a validation error').toBeTruthy();

  // If it saved, walk the lifecycle and watch A's stock for negative.
  if (res && res.errors && res.errors.length === 0 && /stock-transfers(\?|$)/.test(res.url || '')) {
    const show = async (tag) => { const a = await stock.getStock(UPC, A); const b = await stock.getStock(UPC, B); console.log(`   ${tag}  A=${JSON.stringify(a && [a.current, a.reserved, a.transit, a.available])}  B=${JSON.stringify(b && [b.current, b.reserved, b.transit, b.available])}`); return { a, b }; };
    await show('after custom SAVE (Draft)');
    await st.action(ref, 'Open').catch(e => console.log('open action err', e.message));
    const { TransferStatusPage } = require('../../pages/TransferStatusPage');
    const status = new TransferStatusPage(page);
    await status.open().catch(() => {});
    const { a } = await show('after custom OPEN');
    await st.action(ref, 'Mark as Shipped').catch(e => console.log('ship action err', e.message));
    await status.markAsShipped('direct').catch(() => {});
    const { a: a2 } = await show('after custom SHIP');
    // Defect condition: negative Current/Available at the sender for the referenced product.
    const worst = [a, a2].filter(Boolean);
    for (const s of worst) {
      expect.soft(s.current, 'sender Current must not go negative via Custom over-transfer').toBeGreaterThanOrEqual(0);
      expect.soft(s.available, 'sender Available must not go negative via Custom over-transfer').toBeGreaterThanOrEqual(0);
    }
  } else {
    console.log('CUSTOM order did NOT save cleanly (blocked or errored) — errors:', JSON.stringify(res && res.errors));
  }
});

test('CUSTOM-GHOST | custom line with a never-seen product name, Qty 40 → phantom stock?', async ({ page }) => {
  page.setDefaultTimeout(20000); await blockNotifs(page);
  const st = new StockTransferPage(page), stock = new StockPositionPage(page);
  const ghost = 'GHOSTLINE ' + Date.now();
  const ref = 'CG' + Date.now();
  const res = await st.createCustomOrder({ from: { type: 'Store', name: A }, to: { type: 'Store', name: B }, product: ghost, qty: 40, reference: ref });
  console.log('GHOST save result:', JSON.stringify(res), 'name=', ghost);
  // A ghost name has no inventory — does the app block it, or save an inert/phantom line?
  const gA = await stock.getStock(ghost, A).catch(() => null);
  const gB = await stock.getStock(ghost, B).catch(() => null);
  console.log('GHOST stock rows: A=', JSON.stringify(gA && [gA.current, gA.reserved, gA.transit, gA.available]), ' B=', JSON.stringify(gB && [gB.current, gB.reserved, gB.transit, gB.available]), '(null = not in stock positions = inert line item)');
  // Purely observational — no hard assertion; documents whether custom lines are inert or ledger-affecting.
  expect.soft(res, 'ghost custom order should save or report a validation error').toBeTruthy();
});
