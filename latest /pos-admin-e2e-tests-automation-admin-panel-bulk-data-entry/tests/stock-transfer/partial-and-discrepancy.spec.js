// tests/stock-transfer/partial-and-discrepancy.spec.js
// SPEC 5: ship the full qty (25) but receive only part (15) via the delivery-note "Partial
// Receive". Captures what happens to the 10-unit shortfall (transit leftover? discrepancy
// state? close blocked?) and asserts the received units land in B.Current.
// No fixed table given for partial in this session → continue-and-collect + invariants,
// documenting the ACTUAL behaviour.

const { test, expect } = require('@playwright/test');
const { StockTransferPage } = require('../../pages/StockTransferPage');
const { TransferStatusPage } = require('../../pages/TransferStatusPage');
const { StockPositionPage } = require('../../pages/StockPositionPage');
const { seedTransferProduct } = require('./helpers/seed');

test.describe.configure({ timeout: 1200000 });
test.use({ trace: 'on', screenshot: 'only-on-failure' });

const A = 'Bengaluru', B = 'Delhi', SHIP = 25, RECV = 15;
const blockNotifs = async (page) => {
  await page.route('**/admin/fetch-notifications', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) }));
  await page.route('**/admin/fetch-read-notifications', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) }));
};

let PRODUCT, UPC;
test.beforeAll(async ({ browser }) => {
  test.setTimeout(600000);
  const ctx = await browser.newContext({ storageState: 'playwright/.auth/user.json', baseURL: 'https://posqa.artisanscloud.com.my' });
  const page = await ctx.newPage(); page.setDefaultTimeout(20000); await blockNotifs(page);
  PRODUCT = 'STXP ' + Date.now();
  const refs = await seedTransferProduct(page, { name: PRODUCT, storeA: A, qtyA: 100, storeB: B, qtyB: 50 });
  UPC = refs.upc; console.log('SEED', PRODUCT, 'UPC', UPC, JSON.stringify(refs));
  await ctx.close();
});

test('PARTIAL | ship 25, receive 15 — where do the 10 go?', async ({ page }) => {
  page.setDefaultTimeout(20000); await blockNotifs(page);
  const st = new StockTransferPage(page), status = new TransferStatusPage(page), stock = new StockPositionPage(page);
  const ref = 'PD' + Date.now();
  const show = async (tag) => { const a = await stock.getStock(UPC, A), b = await stock.getStock(UPC, B); console.log(`   ${tag}  A=${JSON.stringify(a && [a.current, a.reserved, a.transit, a.available])}  B=${JSON.stringify(b && [b.current, b.reserved, b.transit, b.available])}`); return { a, b }; };

  await test.step('create + open + ship (25)', async () => {
    const res = await st.createOrder({ kind: 'transfer', from: { type: 'Store', name: A }, to: { type: 'Store', name: B }, product: PRODUCT, qty: SHIP, reference: ref });
    expect(res.errors).toEqual([]);
    await st.action(ref, 'Open'); await status.open();
    await st.action(ref, 'Mark as Shipped'); await status.markAsShipped('direct');
    console.log('status after ship:', (await st.getRowStatus(ref)).status);
    await show('after Ship (expect B transit 25)');
  });

  await test.step('Received then Partial Receive 15 of 25', async () => {
    await st.action(ref, 'Mark as Received'); await status.markAsReceived(true);
    await st.action(ref, 'Add Delivery Note');
    const toast = await status.addDeliveryNote({ received: RECV });
    console.log('partial-receive toast:', JSON.stringify(toast), 'status:', (await st.getRowStatus(ref)).status);
    const { b } = await show('after Partial Receive 15 (B.Current should be 50+15=65; 10 leftover somewhere)');
    // Key invariant: the 15 received units must land in B.Current.
    expect.soft(b && b.current, 'B.Current should reflect the 15 received (50+15=65)').toBe(65);
    console.log('LEFTOVER 10 analysis: B.Transit=', b && b.transit, '(if 10 → still in transit; if 0 → dropped/absorbed)');
  });
});
