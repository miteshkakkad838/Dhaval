// tests/stock-transfer/cancellation.spec.js
// SPEC 6: Cancel a Transfer Order at Draft and at Open — the sender's Reserved/Transit must
// FULLY release and stock must return to the EXACT pre-transfer baseline. This is the most
// direct probe for the target bug: "inventory not updated from Reserved" (a stuck Reserved
// or un-restored Current/Available after cancel).
//
// Approach: seed A=100/B=50 once; each test reads A BEFORE, creates (± Open), cancels, reads
// A AFTER, and soft-asserts AFTER == baseline [100,0,0,100] (nothing stuck in Reserved/Transit).

const { test, expect } = require('@playwright/test');
const { StockTransferPage } = require('../../pages/StockTransferPage');
const { TransferStatusPage } = require('../../pages/TransferStatusPage');
const { StockPositionPage } = require('../../pages/StockPositionPage');
const { checkStockPosition } = require('./helpers/stockAssert');
const { seedTransferProduct } = require('./helpers/seed');

test.describe.configure({ timeout: 1200000 });
test.use({ trace: 'on', screenshot: 'only-on-failure' });

const A = 'Bengaluru', B = 'Delhi', N = 25;
const BASE_A = { current: 100, reserved: 0, transit: 0, available: 100 };
const DRAFT_A = { current: 100, reserved: 25, transit: 0, available: 75 };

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
  UPC = refs.upc;
  console.log('SEED', PRODUCT, 'UPC', UPC, JSON.stringify(refs));
  await ctx.close();
});

test('CANCEL-DRAFT | Reserved must release fully on cancel at Draft', async ({ page }) => {
  page.setDefaultTimeout(20000); await blockNotifs(page);
  const st = new StockTransferPage(page), status = new TransferStatusPage(page), stock = new StockPositionPage(page);
  const ref = 'CXD' + Date.now();

  await test.step('create Draft → reserves 25', async () => {
    const res = await st.createOrder({ kind: 'transfer', from: { type: 'Store', name: A }, to: { type: 'Store', name: B }, product: PRODUCT, qty: N, reference: ref });
    expect(res.errors).toEqual([]);
    await checkStockPosition(stock, UPC, A, DRAFT_A, 'CancelDraft — A at Draft');
  });
  await test.step('cancel at Draft → stock must fully restore', async () => {
    await st.action(ref, 'Cancel'); await status.cancel();
    console.log('status after cancel:', JSON.stringify(await st.getRowStatus(ref)));
    await checkStockPosition(stock, UPC, A, BASE_A, 'CancelDraft — A after Cancel (expect Reserved 0, restored)');
  });
});

test('CANCEL-OPEN | Reserved/Current must restore on cancel at Open', async ({ page }) => {
  page.setDefaultTimeout(20000); await blockNotifs(page);
  const st = new StockTransferPage(page), status = new TransferStatusPage(page), stock = new StockPositionPage(page);
  const ref = 'CXO' + Date.now();

  await test.step('create Draft + Open', async () => {
    const res = await st.createOrder({ kind: 'transfer', from: { type: 'Store', name: A }, to: { type: 'Store', name: B }, product: PRODUCT, qty: N, reference: ref });
    expect(res.errors).toEqual([]);
    await st.action(ref, 'Open'); await status.open();
    console.log('status:', JSON.stringify(await st.getRowStatus(ref)));
  });
  await test.step('cancel at Open → stock must fully restore to baseline', async () => {
    const menu = await st.openRowActions(ref);
    console.log('Open-state kebab:', JSON.stringify(menu));
    if (!menu.some(m => /cancel/i.test(m))) { console.log('NOTE: Cancel not offered at Open — documenting'); }
    await st.action(ref, 'Cancel'); await status.cancel();
    console.log('status after cancel:', JSON.stringify(await st.getRowStatus(ref)));
    await checkStockPosition(stock, UPC, A, BASE_A, 'CancelOpen — A after Cancel (expect fully restored)');
  });
});
