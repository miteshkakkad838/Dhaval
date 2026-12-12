// tests/stock-transfer/helpers/seed.js
// Seeds an isolated transfer product to an EXACT baseline: a fresh Master Product with one
// approved variant (0 stock everywhere), then GRN qtyA into store A and qtyB into store B.
// A fresh product guarantees exact numbers (no ambient stock). Returns { id, upc, grnA, grnB }.

const { MasterProductPage } = require('../../../pages/admin/MasterProductPage');
const { ProductVariantPage } = require('../../../pages/admin/ProductVariantPage');
const { GRNPage } = require('../../../pages/GRNPage');

async function dismiss(page) {
  const d = page.locator('[role="dialog"]');
  if (await d.isVisible({ timeout: 500 }).catch(() => false)) {
    const c = page.locator('[role="dialog"] button:has-text("Close")');
    if (await c.count() > 0) { await c.first().click({ timeout: 4000 }).catch(() => {}); await d.waitFor({ state: 'hidden', timeout: 4000 }).catch(() => {}); }
  }
}

async function seedTransferProduct(page, { name, storeA, qtyA, storeB, qtyB }) {
  // 1) Master Product
  await page.goto('/admin/master-products/create', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500); await dismiss(page);
  const mp = new MasterProductPage(page);
  await mp.fillProductName(name);
  await mp.clickGenerate();
  await mp.selectBrand('ZARA');
  await mp.selectVariantTemplate('Color & Size & Style');
  await mp.selectCategory('Footwear');
  await mp.submit();
  await mp.expectCreated();

  // 2) derive id
  await page.goto('/admin/master-products', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(2500); await dismiss(page);
  const href = await page.locator('tbody tr', { hasText: name }).first()
    .locator('a[href*="/master-products/"][href*="/edit"]').first().getAttribute('href');
  const id = (String(href).match(/master-products\/(\d+)\/edit/) || [])[1];
  if (!id) throw new Error(`seed: could not derive master product id for "${name}"`);

  // 3) one approved variant
  const pv = new ProductVariantPage(page);
  const upc = await pv.createVariant(id, { color: 'Black', size: 'One Size', style4: 'Faux Fur Comfort', style: 'Classic' }, 100);
  await pv.approveByUpc(upc);

  // 4) GRN exact baseline into each store
  const grn = new GRNPage(page);
  const rA = await grn.createGRN(storeA, name, qtyA);
  const rB = await grn.createGRN(storeB, name, qtyB);

  return { id, upc, grnA: rA.ref, grnB: rB.ref, grnAok: rA.success, grnBok: rB.success };
}

module.exports = { seedTransferProduct };
