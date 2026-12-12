const { test, expect } = require('@playwright/test');
const { StockTransferPage } = require('../../pages/StockTransferPage');
const { TransferStatusPage } = require('../../pages/TransferStatusPage');
const { StockPositionPage } = require('../../pages/StockPositionPage');
const { seedTransferProduct } = require('./helpers/seed');

test.describe.configure({ timeout: 900000 });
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
  PRODUCT = 'STXPV ' + Date.now();
  const refs = await seedTransferProduct(page, { name: PRODUCT, storeA: A, qtyA: 100, storeB: B, qtyB: 50 });
  UPC = refs.upc; console.log('SEED', PRODUCT, 'UPC', UPC);
  await ctx.close();
});

test('partial-verify: does Partial Receive fire a request + move stock?', async ({ page }) => {
  page.setDefaultTimeout(20000); await blockNotifs(page);
  const st = new StockTransferPage(page), status = new TransferStatusPage(page), stock = new StockPositionPage(page);
  const ref = 'PV' + Date.now();
  await st.createOrder({ kind: 'transfer', from: { type: 'Store', name: A }, to: { type: 'Store', name: B }, product: PRODUCT, qty: 25, reference: ref });
  await st.action(ref, 'Open'); await status.open();
  await st.action(ref, 'Mark as Shipped'); await status.markAsShipped('direct');
  await st.action(ref, 'Mark as Received'); await status.markAsReceived(true);
  console.log('status before delivery note:', (await st.getRowStatus(ref)).status);

  // Go to delivery note page
  await st.action(ref, 'Add Delivery Note');
  await page.waitForTimeout(2000);
  // Inspect the received-qty inputs and buttons on the delivery-note page
  const dn = await page.evaluate(() => ({
    url: location.href.replace('https://posqa.artisanscloud.com.my', ''),
    numInputs: Array.from(document.querySelectorAll('tbody input[type="number"], input[type="number"]')).map(i => ({ val: i.value, cls: (i.className || '').substring(0, 20) })),
    buttons: Array.from(document.querySelectorAll('button')).map(b => b.textContent.replace(/\s+/g, ' ').trim()).filter(t => /partial|close|receive|submit|save/i.test(t)),
  }));
  console.log('DELIVERY NOTE page:', JSON.stringify(dn));

  // capture network + fill received=15 + click Partial Receive
  const reqs = []; page.on('request', r => { if (r.method() !== 'GET' && /transfer|deliver|receiv|partial/i.test(r.url())) reqs.push(`${r.method()} ${r.url().replace('https://posqa.artisanscloud.com.my','')}`); });
  const resps = []; page.on('response', r => { if (r.request().method() !== 'GET' && /transfer|deliver|receiv|partial/i.test(r.url())) resps.push(`${r.status()} ${r.url().replace('https://posqa.artisanscloud.com.my','')}`); });
  const errs = []; page.on('console', m => { if (m.type() === 'error') errs.push(m.text().substring(0, 100)); }); page.on('pageerror', e => errs.push('PAGEERR: ' + e.message.substring(0, 100)));

  await page.locator('tbody input[type="number"]').first().fill('15').catch(e => console.log('fill err', e.message));
  await page.waitForTimeout(400);
  await page.locator('button:has-text("Partial Receive")').first().click({ timeout: 10000 }).catch(e => console.log('partial btn err', e.message));
  await page.waitForTimeout(2000);
  const ok = page.locator('.ajs-ok, .alertify button:has-text("Yes")').first();
  if (await ok.count() > 0 && await ok.isVisible().catch(() => false)) { console.log('alertify confirm appeared → clicking Yes'); await ok.click().catch(() => {}); await page.waitForTimeout(3000); }
  await page.waitForTimeout(2000);

  console.log('REQUESTS:', JSON.stringify(reqs));
  console.log('RESPONSES:', JSON.stringify(resps));
  console.log('ERRORS:', JSON.stringify(errs.slice(0, 6)));
  console.log('status after partial:', (await st.getRowStatus(ref)).status);
  const b = await stock.getStock(UPC, B);
  console.log('B after partial receive 15:', JSON.stringify(b && [b.current, b.reserved, b.transit, b.available]), '(expect current 65 if 15 applied)');

  // FOLLOW-UP: is the transfer finalize-able after the partial receive, and does closing
  // credit the received units — or are they permanently stranded in Transit?
  const acts = await st.openRowActions(ref).catch(() => []);
  console.log('row actions after partial:', JSON.stringify(acts), 'status:', (await st.getRowStatus(ref)).status);
  const finalize = acts.find(a => /delivery note|close|receive/i.test(a));
  if (finalize) {
    console.log('attempting finalize via:', finalize);
    await st.action(ref, finalize).catch(e => console.log('finalize action err', e.message));
    await page.waitForTimeout(2000);
    // On the delivery-note page again: click Close (full) to finalize.
    await page.locator('button:has-text("Close")').filter({ hasNotText: 'Back' }).last().click({ timeout: 8000 }).catch(e => console.log('close err', e.message));
    await page.waitForTimeout(1800);
    const ok2 = page.locator('.ajs-ok, .alertify button:has-text("Yes")').first();
    if (await ok2.count() > 0 && await ok2.isVisible().catch(() => false)) { await ok2.click().catch(() => {}); await page.waitForTimeout(3000); }
    await page.waitForTimeout(2500);
    console.log('status after finalize attempt:', (await st.getRowStatus(ref)).status);
    const b2 = await stock.getStock(UPC, B);
    console.log('B after finalize attempt:', JSON.stringify(b2 && [b2.current, b2.reserved, b2.transit, b2.available]));
  } else {
    console.log('NO finalize/close action available — transfer stuck at Received with 25 in transit, 0 credited.');
  }
});
