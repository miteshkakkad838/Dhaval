// tests/admin/product-variant.spec.js
// Module: Inventory → Master Products → Manage Variants → Add New Product Variant
//
// IMPORTANT — this module does NOT implement a Color/Size/Style matrix builder.
// Variants are created one-at-a-time (single-select attributes; no cartesian table).
// A new variant first goes to "Products Pending Approval" (/admin/draft-products) and
// only appears in Manage Variants after it is approved (confirmed with product owner).
// See issues-report.md #16–#23. The tests below cover the REAL behaviour:
//   • passing tests for what works (create, approve→listed, unique UPC, validation,
//     single-select, per-variant edit + sibling isolation)
//   • test.fail() for the one remaining concern (#18 duplicate combos accepted at creation)
//   • annotated skip for the bulk price-apply feature the app lacks (#16)

const { test, expect } = require('@playwright/test');
const { MasterProductPage } = require('../../pages/admin/MasterProductPage');
const { ProductVariantPage } = require('../../pages/admin/ProductVariantPage');

const BASE = 'https://posqa.artisanscloud.com.my';

test.describe.configure({ timeout: 180000 });

// Shared variant-enabled master product (created once for the whole file).
let mpId = null;
let mpName = null;

const blockNotifications = async (page) => {
  await page.route('**/admin/fetch-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) }));
  await page.route('**/admin/fetch-read-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) }));
};
const dismiss = async (page) => {
  const d = page.locator('[role="dialog"]');
  if (await d.isVisible({ timeout: 800 }).catch(() => false)) {
    const c = page.locator('[role="dialog"] button:has-text("Close")');
    if (await c.count() > 0) { await c.first().click().catch(() => {}); await d.waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {}); }
  }
};

// ─── Shared setup: create one realistic ZARA blazer (Color & Size & Style) ──────
test.beforeAll(async ({ browser }) => {
  test.setTimeout(150000);
  const context = await browser.newContext({ storageState: 'playwright/.auth/user.json', baseURL: BASE });
  const page = await context.newPage();
  await blockNotifications(page);

  mpName = 'Zara Tailored Wool-Blend Blazer WB' + Date.now();
  await page.goto('/admin/master-products/create');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(2500);
  await dismiss(page);

  const mp = new MasterProductPage(page);
  await mp.fillProductName(mpName);
  await mp.clickGenerate();
  await mp.selectBrand('ZARA');
  await mp.selectVariantTemplate('Color & Size & Style');
  await mp.selectCategory('Women');     // Women's Apparel
  await mp.fillDescription('Tailored single-breasted wool-blend blazer with notch lapels and a structured shoulder.');
  await mp.goToTab('Details');
  await mp.selectVendor('Zara India Private Limited');
  await mp.selectDepartment('Women');   // Women's Apparel
  await mp.selectUOM('Pieces');
  await mp.selectTaxCategories('Apparel Tax');
  await mp.submit();
  await mp.expectCreated();

  // Derive the master product id from its list row's edit link
  await page.goto('/admin/master-products');
  await page.waitForLoadState('domcontentloaded');
  await page.waitForTimeout(2500);
  await dismiss(page);
  const href = await page.locator('tbody tr', { hasText: mpName }).first()
    .locator('a[href*="/master-products/"][href*="/edit"]').first().getAttribute('href');
  mpId = (String(href).match(/master-products\/(\d+)\/edit/) || [])[1];

  await context.close();
  if (!mpId) throw new Error('beforeAll: could not derive master product id (variant tests cannot run)');
});

test.beforeEach(async ({ page }) => {
  await blockNotifications(page);
});

const APPAREL_COMBO = { color: 'Black', size: 'One Size', style4: 'Faux Fur Comfort', style: 'Classic' };

test.describe('Product Variants → Add Variant', () => {

  // ── PV-001 ─────────────────────────────────────────────────
  test('PV-001 | Create a single variant (one Color/Size/Style combination)', async ({ page }) => {
    const pv = new ProductVariantPage(page);
    await pv.gotoCreate(mpId);
    await pv.goToTab('Variant Selection');
    await pv.selectAllAttributes(APPAREL_COMBO);
    await pv.clickGenerate();
    await pv.setRetailPrice(299);
    await pv.submit();

    // Success = 302 redirect to the variant list (failure stays on /create)
    await pv.expectCreated(mpId);
  });

  // ── PV-002 ─────────────────────────────────────────────────
  test('PV-002 | Each generated variant gets a unique UPC (no duplicates)', async ({ page }) => {
    const pv = new ProductVariantPage(page);
    const combos = [
      { color: 'Black', size: 'One Size', style4: 'Faux Fur Comfort', style: 'Classic' },
      { color: 'Beige', size: 'One Size', style4: 'Faux Fur Comfort', style: 'Edgy' },
      { color: 'Black', size: 'One Size', style4: 'GG Marmont',        style: 'Trendy' },
    ];
    const upcs = [];
    for (const c of combos) {
      await pv.gotoCreate(mpId);
      await pv.goToTab('Variant Selection');
      await pv.selectAllAttributes(c);
      await pv.clickGenerate();
      const upc = await pv.getUpc();
      expect(upc).toMatch(/.+/);              // generated, non-empty
      upcs.push(upc);
      await pv.setRetailPrice(199);
      await pv.submit();
      await pv.expectCreated(mpId);
    }
    expect(new Set(upcs).size).toBe(upcs.length); // all UPCs unique
  });

  // ── PV-003 ─────────────────────────────────────────────────
  test('PV-003 | Missing a required attribute blocks submit with a validation error', async ({ page }) => {
    const pv = new ProductVariantPage(page);
    await pv.gotoCreate(mpId);
    await pv.goToTab('Variant Selection');
    await pv.selectColor('Black');
    await pv.selectSize('One Size');
    await pv.selectStyle4('Faux Fur Comfort');
    // intentionally omit the 4th attribute (Style)
    await pv.clickGenerate();
    await pv.setRetailPrice(99);
    await pv.submit();
    await page.waitForTimeout(2000);

    await expect(pv.validationErrors.first()).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/product-variants/${mpId}/create`));
  });

  // ── PV-004 ─────────────────────────────────────────────────
  test('PV-004 | Attributes are single-select — no cartesian matrix (documents issue #16)', async ({ page }) => {
    const pv = new ProductVariantPage(page);
    await pv.gotoCreate(mpId);
    await pv.goToTab('Variant Selection');

    await pv.selectColor('Black');
    await pv.selectColor('Beige');   // attempt to add a second value to the same attribute

    const state = await pv.getAttributeState(ProductVariantPage.ATTR.color);
    expect(state).not.toBeNull();
    expect(state.tags.length).toBe(0);        // not a multi-select → no tags
    expect(state.single).toContain('Beige');  // second value replaced the first
  });

  // ── PV-005 ── (expected failure: known defect #18) ─────────
  test('PV-005 | Duplicate Color+Size+Style combination should be blocked', async ({ page }) => {
    test.fail(true, 'KNOWN BUG issues-report #18: duplicate variant combinations are accepted, not blocked.');
    const pv = new ProductVariantPage(page);

    // First create the combination
    await pv.gotoCreate(mpId);
    await pv.goToTab('Variant Selection');
    await pv.selectAllAttributes(APPAREL_COMBO);
    await pv.clickGenerate();
    await pv.setRetailPrice(299);
    await pv.submit();
    await pv.expectCreated(mpId);

    // Attempt the IDENTICAL combination again
    await pv.gotoCreate(mpId);
    await pv.goToTab('Variant Selection');
    await pv.selectAllAttributes(APPAREL_COMBO);
    await pv.clickGenerate();
    await pv.setRetailPrice(299);
    await pv.submit();
    await page.waitForTimeout(2500);

    // Correct behaviour would be to block it (stay on /create or show an error).
    const stayedOnCreate = /\/create/.test(page.url());
    const hasError = await pv.validationErrors.first().isVisible().catch(() => false);
    expect(stayedOnCreate || hasError).toBeTruthy();
  });

  // ── PV-006 ─────────────────────────────────────────────────
  test('PV-006 | A created variant appears in Manage Variants after approval', async ({ page }) => {
    const pv = new ProductVariantPage(page);
    const upc = await pv.createVariant(mpId,
      { color: 'Beige', size: 'One Size', style4: 'Faux Fur Comfort', style: 'Trendy' }, 259);

    // Before approval it sits in Products Pending Approval, not in Manage Variants…
    await pv.approveByUpc(upc);

    // …after approval it shows up in the Manage Variants list.
    await pv.gotoList(mpId);
    await page.waitForTimeout(1500);
    expect(await pv.listContains(upc)).toBeTruthy();
  });

  // ── PV-007 ─────────────────────────────────────────────────
  test('PV-007 | Variant-enabled product exposes "Manage Variants" in the list kebab', async ({ page }) => {
    const pv = new ProductVariantPage(page);
    await page.goto('/admin/master-products');
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(2500);
    await dismiss(page);

    const row = page.locator('tbody tr', { hasText: mpName }).first();
    await expect(row).toBeVisible();
    await row.locator('td:last-child a[href="javascript:;"], td:last-child button').last().click();
    await page.waitForTimeout(700);

    await expect(
      page.locator('a:has-text("Manage Variants"), [role="menuitem"]:has-text("Manage Variants")').first()
    ).toBeVisible();
  });

  // ── PV-008 ─────────────────────────────────────────────────
  test('PV-008 | Media tab provides a per-variant image upload on the create form', async ({ page }) => {
    const pv = new ProductVariantPage(page);
    await pv.gotoCreate(mpId);
    await pv.goToTab('Media');
    // The file input lives inside this single variant's form, so it is inherently
    // per-variant (not a global product image). Verifying the SAVED association is
    // blocked by issue #17 (variants don't list), so we assert the control exists.
    expect(await pv.mediaFileInputs.count()).toBeGreaterThan(0);
  });

  // ── PV-009 ─────────────────────────────────────────────────
  test('PV-009 | Editing one variant price saves independently of its sibling', async ({ page }) => {
    const pv = new ProductVariantPage(page);

    // Two distinct, approved variants with different prices
    const upcA = await pv.createVariant(mpId,
      { color: 'Black', size: 'One Size', style4: 'Faux Fur Comfort', style: 'Classic' }, 111);
    await pv.approveByUpc(upcA);
    const upcB = await pv.createVariant(mpId,
      { color: 'Beige', size: 'One Size', style4: 'GG Marmont', style: 'Edgy' }, 222);
    await pv.approveByUpc(upcB);

    // Edit ONLY variant A's price → Update
    await pv.openEditByUpc(mpId, upcA);
    await pv.setRetailPrice(150);
    await pv.submit();
    await pv.expectCreated(mpId);

    // A persists the new price…
    await pv.openEditByUpc(mpId, upcA);
    expect(parseFloat(await pv.getRetailPrice())).toBe(150);

    // …and the sibling B is untouched.
    await pv.openEditByUpc(mpId, upcB);
    expect(parseFloat(await pv.getRetailPrice())).toBe(222);
  });

  // ── PV-010 ── (feature absent: #16) ─────────────────────────
  test('PV-010 | Bulk-apply one price to all variants without overwriting manual edits', async () => {
    test.skip(true, 'Not supported: this module has no matrix/bulk variant operations (issues-report #16); there is no bulk-price control to test.');
  });

});
