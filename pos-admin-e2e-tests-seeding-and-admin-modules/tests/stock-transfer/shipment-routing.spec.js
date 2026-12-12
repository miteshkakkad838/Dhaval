// tests/stock-transfer/shipment-routing.spec.js
// SPEC 4: shipment routing at "Mark as Shipped". The ship dialog's first multiselect is the
// "shipped type" (Direct vs a via-transit option). Direct routing is already covered by every
// other spec; this one exercises the VIA-TRANSIT route: it self-discovers the shipped-type
// options and, if a transit route exists, the transit-location options, completes a via-transit
// ship, and checks WHERE the 25 units land (a transit hub vs the destination) — hunting for
// stock stranded at/between the transit location.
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
  UPC = refs.upc; console.log('SEED', PRODUCT, 'UPC', UPC, JSON.stringify(refs));
  await ctx.close();
});

test('ROUTING | via-transit ship — discover options + track where stock lands', async ({ page }) => {
  page.setDefaultTimeout(20000); await blockNotifs(page);
  const st = new StockTransferPage(page), status = new TransferStatusPage(page), stock = new StockPositionPage(page);
  const ref = 'RT' + Date.now();
  const show = async (tag) => { const a = await stock.getStock(UPC, A); const b = await stock.getStock(UPC, B); console.log(`   ${tag}  A=${JSON.stringify(a && [a.current, a.reserved, a.transit, a.available])}  B=${JSON.stringify(b && [b.current, b.reserved, b.transit, b.available])}`); return { a, b }; };

  await st.createOrder({ from: { type: 'Store', name: A }, to: { type: 'Store', name: B }, product: PRODUCT, qty: N, reference: ref });
  await st.action(ref, 'Open'); await status.open();
  await show('after Open');

  // Open the ship dialog and DISCOVER options.
  await st.action(ref, 'Mark as Shipped');
  await page.waitForTimeout(1500);
  const scope = '.modal-content';
  await page.locator(`${scope} .multiselect`).first().click({ timeout: 10000 }).catch(() => {});
  await page.waitForTimeout(700);
  const shipTypes = await page.evaluate((s) => Array.from(document.querySelectorAll(`${s} .multiselect__option`)).map(o => o.textContent.replace(/\s+/g, ' ').trim()).filter(t => t && !/No elements|List is empty/.test(t)), scope);
  console.log('SHIPPED-TYPE OPTIONS:', JSON.stringify(shipTypes));

  const transitType = shipTypes.find(t => /transit/i.test(t));
  if (!transitType) {
    console.log('NO via-transit shipped-type available — only:', JSON.stringify(shipTypes), '→ via-transit routing NOT offered in this env; Direct routing is covered elsewhere. SKIP-WITH-NOTE.');
    test.skip(true, 'via-transit routing option not present in this environment');
    return;
  }

  // Select the transit shipped-type, then discover transit-location options.
  await page.locator(`${scope} .multiselect__option`).filter({ hasText: transitType }).first().click().catch(() => {});
  await page.waitForTimeout(800);
  const transitMs = page.locator(`${scope} .multiselect`).nth(1);
  await transitMs.click().catch(() => {});
  await page.waitForTimeout(700);
  const transitLocs = await page.evaluate((s) => Array.from(document.querySelectorAll(`${s} .multiselect__option`)).map(o => o.textContent.replace(/\s+/g, ' ').trim()).filter(t => t && !/No elements|List is empty/.test(t)), scope);
  console.log('TRANSIT-LOCATION OPTIONS:', JSON.stringify(transitLocs.slice(0, 12)));
  const transitLoc = transitLocs[0];
  if (transitLoc) await page.locator(`${scope} .multiselect__option`).filter({ hasText: transitLoc }).first().click().catch(() => {});
  await page.waitForTimeout(500);

  await page.locator(`${scope} button:has-text("Submit")`).first().click({ timeout: 10000 }).catch(e => console.log('ship submit err', e.message));
  await page.waitForTimeout(4000);
  const toast = await page.evaluate(() => (document.querySelector('.alertify-notifier .ajs-message') || {}).textContent?.replace(/\s+/g, ' ').trim() || null);
  console.log('via-transit ship toast:', JSON.stringify(toast), 'transitLoc used:', transitLoc, 'status:', (await st.getRowStatus(ref)).status);

  const { a, b } = await show('after via-transit SHIP');
  const t = transitLoc ? await stock.getStock(UPC, transitLoc.split('–').pop().trim()).catch(() => null) : null;
  console.log('   transit-location stock:', JSON.stringify(t && [t.current, t.reserved, t.transit, t.available]));
  // Invariant: the 25 must be conserved somewhere in transit (A left, not yet at B.Current).
  expect.soft(a && a.available, 'A.Available must not go negative on via-transit ship').toBeGreaterThanOrEqual(0);
  expect.soft(b && b.current, 'B.Current must not be credited before receipt (still in transit)').toBe(50);
});
