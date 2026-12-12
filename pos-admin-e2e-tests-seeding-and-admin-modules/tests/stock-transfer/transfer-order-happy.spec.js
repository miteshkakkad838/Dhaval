// tests/stock-transfer/transfer-order-happy.spec.js
// SPEC 1 (GATE): full Transfer Order lifecycle, Store→Store, direct ship, full-qty receive.
// CONTINUE-AND-COLLECT: soft-asserts all four buckets at BOTH locations against the exact
// table at EVERY status (fresh read each time) and walks the whole lifecycle so a stuck
// bucket anywhere is captured in one pass. Reads use the seeded variant UPC (reliable).
//
// Baseline A(sender)=100, B(receiver)=50, N=25.  A=Bengaluru, B=Delhi.
//   Draft:    A[100,25,0,75]  B[50,0,0,50]
//   Open:     A[100,0,0,75]   B[50,0,25,50]
//   Shipped:  A[75,0,0,75]    B[50,0,25,50]
//   Received: A[75,0,0,75]    B[50,0,25,50]
//   Closed:   A[75,0,0,75]    B[75,0,0,75]

const { test, expect } = require('@playwright/test');
const { StockTransferPage } = require('../../pages/StockTransferPage');
const { TransferStatusPage } = require('../../pages/TransferStatusPage');
const { StockPositionPage } = require('../../pages/StockPositionPage');
const { checkStockPosition } = require('./helpers/stockAssert');
const { seedTransferProduct } = require('./helpers/seed');

test.describe.configure({ timeout: 1200000 }); // 20 min
test.use({ trace: 'on', screenshot: 'only-on-failure' });

const A = 'Bengaluru';
const B = 'Delhi';
const N = 25;

const EXP = {
  Baseline: { A: { current: 100, reserved: 0,  transit: 0,  available: 100 }, B: { current: 50, reserved: 0, transit: 0,  available: 50 } },
  Draft:    { A: { current: 100, reserved: 25, transit: 0,  available: 75 },  B: { current: 50, reserved: 0, transit: 0,  available: 50 } },
  Open:     { A: { current: 100, reserved: 0,  transit: 0,  available: 75 },  B: { current: 50, reserved: 0, transit: 25, available: 50 } },
  Shipped:  { A: { current: 75,  reserved: 0,  transit: 0,  available: 75 },  B: { current: 50, reserved: 0, transit: 25, available: 50 } },
  Received: { A: { current: 75,  reserved: 0,  transit: 0,  available: 75 },  B: { current: 50, reserved: 0, transit: 25, available: 50 } },
  Closed:   { A: { current: 75,  reserved: 0,  transit: 0,  available: 75 },  B: { current: 75, reserved: 0, transit: 0,  available: 75 } },
};

const blockNotifs = async (page) => {
  await page.route('**/admin/fetch-notifications', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) }));
  await page.route('**/admin/fetch-read-notifications', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) }));
};

let PRODUCT, UPC, seedRefs;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(600000);
  const ctx = await browser.newContext({ storageState: 'playwright/.auth/user.json', baseURL: 'https://posqa.artisanscloud.com.my' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(20000);
  await blockNotifs(page);
  PRODUCT = 'STXO ' + Date.now();
  seedRefs = await seedTransferProduct(page, { name: PRODUCT, storeA: A, qtyA: 100, storeB: B, qtyB: 50 });
  UPC = seedRefs.upc;
  console.log('SEED product:', PRODUCT, 'UPC:', UPC, 'refs:', JSON.stringify(seedRefs));
  await ctx.close();
});

test('TO-HAPPY | Store→Store, direct ship, full lifecycle (continue-and-collect)', async ({ page }) => {
  page.setDefaultTimeout(20000);
  await blockNotifs(page);
  const st = new StockTransferPage(page);
  const status = new TransferStatusPage(page);
  const stock = new StockPositionPage(page);
  const ref = 'TOH' + Date.now();
  const sink = [];
  const checkState = async (name) => {
    console.log(`\n--- TO ${name} ---`);
    await checkStockPosition(stock, UPC, A, EXP[name].A, `TO ${name} A`, sink);
    await checkStockPosition(stock, UPC, B, EXP[name].B, `TO ${name} B`, sink);
  };

  await test.step('Baseline', async () => { await checkState('Baseline'); });

  await test.step('Draft', async () => {
    const res = await st.createOrder({ kind: 'transfer', from: { type: 'Store', name: A }, to: { type: 'Store', name: B }, product: PRODUCT, qty: N, reference: ref });
    expect(res.errors, `draft save errors: ${JSON.stringify(res.errors)}`).toEqual([]);
    console.log('created:', JSON.stringify(await st.getRowStatus(ref)));
    await checkState('Draft');
  });
  await test.step('Open', async () => { await st.action(ref, 'Open'); await status.open(); await checkState('Open'); });
  await test.step('Shipped', async () => { await st.action(ref, 'Mark as Shipped'); await status.markAsShipped('direct'); await checkState('Shipped'); });
  await test.step('Received', async () => { await st.action(ref, 'Mark as Received'); await status.markAsReceived(true); await checkState('Received'); });
  await test.step('Closed', async () => { await st.action(ref, 'Add Delivery Note'); await status.closeTransfer(); await checkState('Closed'); });

  // Summary matrix
  console.log('\n===== TO LIFECYCLE SUMMARY (✓/✗ per state/location) =====');
  for (const r of sink) console.log(`${r.ok ? '✓' : '✗'} ${r.label}: [${(r.actual || []).join(',')}] vs [${r.expected.join(',')}]${r.ok ? '' : '  ('+ (r.bad||[]).join('+') +')'}`);
  const fails = sink.filter(r => !r.ok);
  console.log(`\nTO transfer ${ref} — ${fails.length} bucket mismatch(es) across the lifecycle.`);
});
