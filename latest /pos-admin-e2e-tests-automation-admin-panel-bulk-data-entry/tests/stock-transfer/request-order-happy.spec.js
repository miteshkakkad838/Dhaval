// tests/stock-transfer/request-order-happy.spec.js
// SPEC 2 (GATE): full Request Order lifecycle incl. the extra Approve step (package type + qty).
// CONTINUE-AND-COLLECT: soft-asserts all four buckets at BOTH locations vs the exact RO table
// at every status. RO holds the sender's Reserved through Draft→Open→Approved, releasing at
// Shipped — so this is the other place a "Reserved not released" bug could hide.
//
// Baseline A=100 (From/origin, Bengaluru), B=50 (To/requester, Delhi), N=25.
//   Draft:    A[100,25,0,75]  B[50,0,0,50]
//   Open:     A[100,25,0,75]  B[50,0,0,50]
//   Approved: A[100,25,0,75]  B[50,0,0,50]
//   Shipped:  A[75,0,0,75]    B[50,0,25,50]
//   Received: A[75,0,0,75]    B[50,0,25,50]
//   Closed:   A[75,0,0,75]    B[75,0,0,75]

const { test, expect } = require('@playwright/test');
const { StockTransferPage } = require('../../pages/StockTransferPage');
const { TransferStatusPage } = require('../../pages/TransferStatusPage');
const { StockPositionPage } = require('../../pages/StockPositionPage');
const { checkStockPosition } = require('./helpers/stockAssert');
const { seedTransferProduct } = require('./helpers/seed');

test.describe.configure({ timeout: 1200000 });
test.use({ trace: 'on', screenshot: 'only-on-failure' });

const A = 'Bengaluru', B = 'Delhi', N = 25;
const EXP = {
  Baseline: { A: { current: 100, reserved: 0,  transit: 0,  available: 100 }, B: { current: 50, reserved: 0, transit: 0,  available: 50 } },
  Draft:    { A: { current: 100, reserved: 25, transit: 0,  available: 75 },  B: { current: 50, reserved: 0, transit: 0,  available: 50 } },
  Open:     { A: { current: 100, reserved: 25, transit: 0,  available: 75 },  B: { current: 50, reserved: 0, transit: 0,  available: 50 } },
  Approved: { A: { current: 100, reserved: 25, transit: 0,  available: 75 },  B: { current: 50, reserved: 0, transit: 0,  available: 50 } },
  Shipped:  { A: { current: 75,  reserved: 0,  transit: 0,  available: 75 },  B: { current: 50, reserved: 0, transit: 25, available: 50 } },
  Received: { A: { current: 75,  reserved: 0,  transit: 0,  available: 75 },  B: { current: 50, reserved: 0, transit: 25, available: 50 } },
  Closed:   { A: { current: 75,  reserved: 0,  transit: 0,  available: 75 },  B: { current: 75, reserved: 0, transit: 0,  available: 75 } },
};

const blockNotifs = async (page) => {
  await page.route('**/admin/fetch-notifications', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) }));
  await page.route('**/admin/fetch-read-notifications', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) }));
};

let PRODUCT, UPC;
test.beforeAll(async ({ browser }) => {
  test.setTimeout(600000);
  const ctx = await browser.newContext({ storageState: 'playwright/.auth/user.json', baseURL: 'https://posqa.artisanscloud.com.my' });
  const page = await ctx.newPage(); page.setDefaultTimeout(20000); await blockNotifs(page);
  PRODUCT = 'STXRO ' + Date.now();
  const refs = await seedTransferProduct(page, { name: PRODUCT, storeA: A, qtyA: 100, storeB: B, qtyB: 50 });
  UPC = refs.upc; console.log('SEED', PRODUCT, 'UPC', UPC, JSON.stringify(refs));
  await ctx.close();
});

test('RO-HAPPY | Request Order full lifecycle incl. Approve (continue-and-collect)', async ({ page }) => {
  page.setDefaultTimeout(20000); await blockNotifs(page);
  const st = new StockTransferPage(page), status = new TransferStatusPage(page), stock = new StockPositionPage(page);
  const ref = 'ROH' + Date.now();
  const sink = [];
  const checkState = async (name) => {
    console.log(`\n--- RO ${name} ---`);
    await checkStockPosition(stock, UPC, A, EXP[name].A, `RO ${name} A`, sink);
    await checkStockPosition(stock, UPC, B, EXP[name].B, `RO ${name} B`, sink);
  };

  await test.step('Baseline', async () => { await checkState('Baseline'); });
  await test.step('Draft', async () => {
    const res = await st.createOrder({ kind: 'request', from: { type: 'Store', name: A }, to: { type: 'Store', name: B }, product: PRODUCT, qty: N, reference: ref });
    expect(res.errors, `RO save errors: ${JSON.stringify(res.errors)}`).toEqual([]);
    console.log('created:', JSON.stringify(await st.getRowStatus(ref)));
    await checkState('Draft');
  });
  await test.step('Open', async () => { await st.action(ref, 'Open'); await status.open(); console.log('status:', (await st.getRowStatus(ref)).status); await checkState('Open'); });
  await test.step('Approved', async () => { await st.action(ref, 'Approve'); const t = await status.approve(null, N); console.log('approve toast:', t, 'status:', (await st.getRowStatus(ref)).status); await checkState('Approved'); });
  await test.step('Shipped', async () => { await st.action(ref, 'Mark as Shipped'); await status.markAsShipped('direct'); console.log('status:', (await st.getRowStatus(ref)).status); await checkState('Shipped'); });
  await test.step('Received', async () => { await st.action(ref, 'Mark as Received'); await status.markAsReceived(true); await checkState('Received'); });
  await test.step('Closed', async () => { await st.action(ref, 'Add Delivery Note'); await status.closeTransfer(); console.log('status:', (await st.getRowStatus(ref)).status); await checkState('Closed'); });

  console.log('\n===== RO LIFECYCLE SUMMARY =====');
  for (const r of sink) console.log(`${r.ok ? '✓' : '✗'} ${r.label}: [${(r.actual || []).join(',')}] vs [${r.expected.join(',')}]${r.ok ? '' : '  (' + (r.bad || []).join('+') + ')'}`);
  console.log(`\nRO transfer ${ref} — ${sink.filter(r => !r.ok).length} bucket mismatch(es).`);
});
