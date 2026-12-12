// tests/stock-transfer/reserved-transit-release.spec.js
// SPEC 3: Isolate every TO transition where Reserved/Transit must move or zero out, capturing
// Reserved/Transit BEFORE→AFTER as paired values so a stuck bucket surfaces immediately.
// Target bug: "inventory not updated from Reserved" (Reserved fails to release / move).
//
//   Draft→Open:   A.Reserved 25→0  AND  B.Transit 0→25   (same transition)
//   Open→Shipped: A.Current 100→75 with NO lingering Reserved/Transit at A
//   Received/Closed: all Reserved AND Transit == 0 at both; B.Current += N at Close

const { test, expect } = require('@playwright/test');
const { StockTransferPage } = require('../../pages/StockTransferPage');
const { TransferStatusPage } = require('../../pages/TransferStatusPage');
const { StockPositionPage } = require('../../pages/StockPositionPage');
const { seedTransferProduct } = require('./helpers/seed');

test.describe.configure({ timeout: 1200000 });
test.use({ trace: 'on', screenshot: 'only-on-failure' });

const A = 'Bengaluru', B = 'Delhi', N = 25;
const blockNotifs = async (page) => {
  await page.route('**/admin/fetch-notifications', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) }));
  await page.route('**/admin/fetch-read-notifications', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) }));
};

let PRODUCT, UPC;
test.beforeAll(async ({ browser }) => {
  test.setTimeout(600000);
  const ctx = await browser.newContext({ storageState: 'playwright/.auth/user.json', baseURL: 'https://posqa.artisanscloud.com.my' });
  const page = await ctx.newPage(); page.setDefaultTimeout(20000); await blockNotifs(page);
  PRODUCT = 'STXR ' + Date.now();
  const refs = await seedTransferProduct(page, { name: PRODUCT, storeA: A, qtyA: 100, storeB: B, qtyB: 50 });
  UPC = refs.upc;
  console.log('SEED', PRODUCT, 'UPC', UPC, JSON.stringify(refs));
  await ctx.close();
});

test('RESERVED-TRANSIT | Reserved/Transit before→after across the TO lifecycle', async ({ page }) => {
  page.setDefaultTimeout(20000); await blockNotifs(page);
  const st = new StockTransferPage(page), status = new TransferStatusPage(page), stock = new StockPositionPage(page);
  const ref = 'RTR' + Date.now();
  const rt = async (loc) => {
    for (let i = 0; i < 3; i++) { const s = await stock.getStock(UPC, loc); if (s) return s; await page.waitForTimeout(1500); }
    return { reserved: null, transit: null, current: null, available: null };
  };
  const line = (tag, b, a) => console.log(`   ${tag}: Reserved ${b.reserved}>${a.reserved}  Transit ${b.transit}>${a.transit}  Current ${b.current}>${a.current}  Available ${b.available}>${a.available}`);

  // create draft
  const res = await st.createOrder({ kind: 'transfer', from: { type: 'Store', name: A }, to: { type: 'Store', name: B }, product: PRODUCT, qty: N, reference: ref });
  expect(res.errors).toEqual([]);

  await test.step('Draft→Open : A.Reserved 25→0 and B.Transit 0→25', async () => {
    const aBefore = await rt(A), bBefore = await rt(B);
    await st.action(ref, 'Open'); await status.open();
    const aAfter = await rt(A), bAfter = await rt(B);
    line('A(Bengaluru) Draft→Open', aBefore, aAfter);
    line('B(Delhi)    Draft→Open', bBefore, bAfter);
    expect.soft(aBefore.reserved, 'A.Reserved should be 25 at Draft').toBe(25);
    expect.soft(aAfter.reserved, 'A.Reserved MUST release to 0 at Open').toBe(0);
    expect.soft(bAfter.transit, 'B.Transit MUST become 25 at Open').toBe(25);
  });

  await test.step('Open→Shipped : no lingering Reserved/Transit at A', async () => {
    const aBefore = await rt(A);
    await st.action(ref, 'Mark as Shipped'); await status.markAsShipped('direct');
    const aAfter = await rt(A);
    line('A(Bengaluru) Open→Shipped', aBefore, aAfter);
    expect.soft(aAfter.reserved, 'A.Reserved must stay 0 at Shipped').toBe(0);
    expect.soft(aAfter.transit, 'A.Transit must be 0 at Shipped').toBe(0);
  });

  await test.step('Received', async () => { await st.action(ref, 'Mark as Received'); await status.markAsReceived(true); });

  await test.step('Closed : all Reserved AND Transit = 0 at both; B.Current += 25', async () => {
    await st.action(ref, 'Add Delivery Note'); await status.closeTransfer();
    const a = await rt(A), b = await rt(B);
    console.log(`   Closed A:`, JSON.stringify(a), ' B:', JSON.stringify(b));
    expect.soft(a.reserved, 'A.Reserved 0 at Close').toBe(0);
    expect.soft(a.transit, 'A.Transit 0 at Close').toBe(0);
    expect.soft(b.reserved, 'B.Reserved 0 at Close').toBe(0);
    expect.soft(b.transit, 'B.Transit MUST release to 0 at Close').toBe(0);
    expect.soft(b.current, 'B.Current MUST be 75 (50 + 25) at Close').toBe(75);
  });
});
