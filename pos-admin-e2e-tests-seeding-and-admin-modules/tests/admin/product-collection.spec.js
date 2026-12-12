// tests/admin/product-collection.spec.js
// Module: Inventory → Product Collection (rule-based product groups)
// Mapping + evaluation model: docs/product-collection-rules.md ; issues #24–#34.
//
// Fixture: 4 seeded products (each with ONE approved variant) sharing a unique NAME
// token so the noisy live catalog can be isolated with a "Name Contains <TOKEN>" clause:
//   Alpha Watch   — Adidas, Footwear,           Regular,       price 100
//   Beta  Bag     — Gucci,  Bags & Accessories,  Regular,       price 1000
//   Gamma Sneaker — Adidas, Footwear,           Special Order, price 500
//   Delta Watch   — Gucci,  Bags & Accessories,  Regular,       price 500.01
// (Collections only include products that have an approved variant — see docs.)
//
// Membership is read from the "Selected Products" modal (click the Items count).
// Every test asserts EXACT membership (count + presence + ABSENCE), never mere presence.

const { test, expect } = require('@playwright/test');
const { ProductCollectionPage } = require('../../pages/admin/ProductCollectionPage');

const TOKEN = 'ZZPC1784876255857';
const runId = Date.now();
const createdCollections = [];

test.describe.configure({ timeout: 120000 });

// Assert a members[] (array of row texts) matches an exact expectation.
function assertMembers(members, { count, include = [], exclude = [] }) {
  if (count !== undefined) expect(members.length, `member count`).toBe(count);
  for (const s of include) expect(members.some(m => m.includes(s)), `expected member "${s}"`).toBe(true);
  for (const s of exclude) expect(members.some(m => m.includes(s)), `should NOT include "${s}"`).toBe(false);
}

async function buildAndRead(pc, name, config) {
  createdCollections.push(name);
  await pc.createCollection({ name, ...config });
  expect(await pc.wasSaved(), 'collection should save').toBe(true);
  return pc.getMembers(name);
}

test.beforeEach(async ({ page }) => {
  await page.route('**/admin/fetch-notifications', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) }));
  await page.route('**/admin/fetch-read-notifications', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) }));
});

test.describe('Product Collection → rule builder', () => {

  // ── PCOL-01 (also verifies the seed fixture is present) ─────────
  test('PCOL-01 | Name Contains <token> returns exactly the 4 seed products', async ({ page }) => {
    const pc = new ProductCollectionPage(page);
    const members = await buildAndRead(pc, `PCOL_NameContains_${runId}`, {
      connector: 'And', rules: [{ type: 'Name', operator: 'Contains', value: TOKEN }],
    });
    assertMembers(members, { count: 4, include: ['Alpha Watch', 'Beta Bag', 'Gamma Sneaker', 'Delta Watch'] });
  });

  // ── PCOL-02 : Equal should match the exact product (expected-fail: issue #35) ─
  test('PCOL-02 | Name Equal returns only the exact product (differs from Contains)', async ({ page }) => {
    test.fail(true, 'KNOWN issue #35: Name Equal against the exact master name returns 0 (Name appears to match the variant-derived name, not the product name).');
    const pc = new ProductCollectionPage(page);
    const members = await buildAndRead(pc, `PCOL_NameEqual_${runId}`, {
      connector: 'And', rules: [{ type: 'Name', operator: 'Equal', value: `${TOKEN} Alpha Watch` }],
    });
    assertMembers(members, { count: 1, include: ['Alpha Watch'], exclude: ['Beta Bag', 'Gamma Sneaker', 'Delta Watch'] });
  });

  // ── PCOL-03 : Contains "Watch" is a real substring match ────────
  test('PCOL-03 | Name Contains "Watch" AND token → only the two "Watch" products', async ({ page }) => {
    const pc = new ProductCollectionPage(page);
    const members = await buildAndRead(pc, `PCOL_NameWatch_${runId}`, {
      connector: 'And', rules: [
        { type: 'Name', operator: 'Contains', value: TOKEN },
        { type: 'Name', operator: 'Contains', value: 'Watch' },
      ],
    });
    assertMembers(members, { count: 2, include: ['Alpha Watch', 'Delta Watch'], exclude: ['Beta Bag', 'Gamma Sneaker'] });
  });

  // ── PCOL-04 : Brand ─────────────────────────────────────────────
  test('PCOL-04 | Brand=Adidas AND token → the two Adidas products', async ({ page }) => {
    const pc = new ProductCollectionPage(page);
    const members = await buildAndRead(pc, `PCOL_Brand_${runId}`, {
      connector: 'And', rules: [
        { type: 'Name', operator: 'Contains', value: TOKEN },
        { type: 'Brand', values: ['Adidas'] },
      ],
    });
    assertMembers(members, { count: 2, include: ['Alpha Watch', 'Gamma Sneaker'], exclude: ['Beta Bag', 'Delta Watch'] });
  });

  // ── PCOL-05 : Category ──────────────────────────────────────────
  test('PCOL-05 | Category=Bags & Accessories AND token → the two bag/accessory products', async ({ page }) => {
    const pc = new ProductCollectionPage(page);
    const members = await buildAndRead(pc, `PCOL_Category_${runId}`, {
      connector: 'And', rules: [
        { type: 'Name', operator: 'Contains', value: TOKEN },
        { type: 'Category', values: ['Bags & Accessories'] },
      ],
    });
    assertMembers(members, { count: 2, include: ['Beta Bag', 'Delta Watch'], exclude: ['Alpha Watch', 'Gamma Sneaker'] });
  });

  // ── PCOL-06 : Type ──────────────────────────────────────────────
  test('PCOL-06 | Type=Special Order AND token → only Gamma', async ({ page }) => {
    const pc = new ProductCollectionPage(page);
    const members = await buildAndRead(pc, `PCOL_Type_${runId}`, {
      connector: 'And', rules: [
        { type: 'Name', operator: 'Contains', value: TOKEN },
        { type: 'Type', values: ['Special Order'] },
      ],
    });
    assertMembers(members, { count: 1, include: ['Gamma Sneaker'], exclude: ['Alpha Watch', 'Beta Bag', 'Delta Watch'] });
  });

  // ── PCOL-07 : Price boundary (Greater Than 500 → 500 excluded, 500.01 included) ─
  test('PCOL-07 | Price Greater Than 500 AND token → excludes 500, includes 500.01/1000', async ({ page }) => {
    const pc = new ProductCollectionPage(page);
    const members = await buildAndRead(pc, `PCOL_PriceGT500_${runId}`, {
      connector: 'And', rules: [
        { type: 'Name', operator: 'Contains', value: TOKEN },
        { type: 'Price', operator: 'Greater Than', value: '500' },
      ],
    });
    assertMembers(members, { count: 2, include: ['Beta Bag', 'Delta Watch'], exclude: ['Gamma Sneaker', 'Alpha Watch'] });
  });

  // ── PCOL-08 : Price Equal 500 → only the exact-500 product ──────
  test('PCOL-08 | Price Equal 500 AND token → only Gamma (500)', async ({ page }) => {
    const pc = new ProductCollectionPage(page);
    const members = await buildAndRead(pc, `PCOL_PriceEq500_${runId}`, {
      connector: 'And', rules: [
        { type: 'Name', operator: 'Contains', value: TOKEN },
        { type: 'Price', operator: 'Equal', value: '500' },
      ],
    });
    assertMembers(members, { count: 1, include: ['Gamma Sneaker'], exclude: ['Alpha Watch', 'Beta Bag', 'Delta Watch'] });
  });

  // ── PCOL-09 : Price Less Than 500 → only the 100 product ────────
  test('PCOL-09 | Price Less Than 500 AND token → only Alpha (100)', async ({ page }) => {
    const pc = new ProductCollectionPage(page);
    const members = await buildAndRead(pc, `PCOL_PriceLT500_${runId}`, {
      connector: 'And', rules: [
        { type: 'Name', operator: 'Contains', value: TOKEN },
        { type: 'Price', operator: 'Less Than', value: '500' },
      ],
    });
    assertMembers(members, { count: 1, include: ['Alpha Watch'], exclude: ['Beta Bag', 'Gamma Sneaker', 'Delta Watch'] });
  });

  // ── PCOL-10 : OR is the union ───────────────────────────────────
  test('PCOL-10 | OR of two Name-contains → union of the two products', async ({ page }) => {
    const pc = new ProductCollectionPage(page);
    const members = await buildAndRead(pc, `PCOL_Or_${runId}`, {
      connector: 'Or', rules: [
        { type: 'Name', operator: 'Contains', value: `${TOKEN} Alpha` },
        { type: 'Name', operator: 'Contains', value: `${TOKEN} Delta` },
      ],
    });
    assertMembers(members, { count: 2, include: ['Alpha Watch', 'Delta Watch'], exclude: ['Beta Bag', 'Gamma Sneaker'] });
  });

  // ── PCOL-11 : AND is the intersection ───────────────────────────
  test('PCOL-11 | AND of Brand=Gucci & Category=Bags → intersection', async ({ page }) => {
    const pc = new ProductCollectionPage(page);
    const members = await buildAndRead(pc, `PCOL_And_${runId}`, {
      connector: 'And', rules: [
        { type: 'Name', operator: 'Contains', value: TOKEN },
        { type: 'Brand', values: ['Gucci'] },
        { type: 'Category', values: ['Bags & Accessories'] },
      ],
    });
    assertMembers(members, { count: 2, include: ['Beta Bag', 'Delta Watch'], exclude: ['Alpha Watch', 'Gamma Sneaker'] });
  });

  // ── PCOL-12 : contradictory conditions → empty, handled gracefully ─
  test('PCOL-12 | Contradiction (Price >1000 AND <100) → empty collection, no error', async ({ page }) => {
    const pc = new ProductCollectionPage(page);
    const members = await buildAndRead(pc, `PCOL_Contra_${runId}`, {
      connector: 'And', rules: [
        { type: 'Name', operator: 'Contains', value: TOKEN },
        { type: 'Price', operator: 'Greater Than', value: '1000' },
        { type: 'Price', operator: 'Less Than', value: '100' },
      ],
    });
    assertMembers(members, { count: 0 });
  });

  // ── PCOL-13 : reopen reloads the saved rule exactly ─────────────
  test('PCOL-13 | Saved rule reloads exactly on reopen', async ({ page }) => {
    const pc = new ProductCollectionPage(page);
    const name = `PCOL_Reopen_${runId}`;
    createdCollections.push(name);
    await pc.createCollection({ name, connector: 'And', rules: [
      { type: 'Name', operator: 'Contains', value: TOKEN },
      { type: 'Brand', values: ['Adidas'] },
    ] });
    expect(await pc.wasSaved()).toBe(true);

    const s = await pc.openEdit(name);
    expect(s.nameVal).toBe(name);
    const phSel = s.ms.map(m => `${m.ph}=${m.selected.join(',')}`);
    expect(phSel).toContain('Select Logical Connector Type=And');
    expect(phSel).toContain('Select Condition Operator=Contains');
    expect(phSel).toContain('Select Brands=Adidas');
    expect(s.values).toContain(TOKEN);
  });

  // ── PCOL-14 : no name → validation error, not saved ─────────────
  test('PCOL-14 | Saving with no collection name is blocked', async ({ page }) => {
    const pc = new ProductCollectionPage(page);
    await pc.createCollection({ name: '', connector: 'And', rules: [{ type: 'Name', operator: 'Contains', value: TOKEN }] });
    expect(await pc.wasSaved(3000)).toBe(false);
    await expect(pc.validationErrors.first()).toBeVisible();
  });

  // ── PCOL-15 : filter type chosen but value blank → blocked ──────
  test('PCOL-15 | Saving with a blank filter value is blocked', async ({ page }) => {
    const pc = new ProductCollectionPage(page);
    await pc.createCollection({ name: `PCOL_BlankVal_${runId}`, connector: 'And', rules: [{ type: 'Name', operator: 'Contains', value: '' }] });
    const saved = await pc.wasSaved(3000);
    if (saved) createdCollections.push(`PCOL_BlankVal_${runId}`);
    expect(saved, 'blank filter value should not save').toBe(false);
  });

});

// Best-effort cleanup so runs do not pile up collections.
// Needs a generous timeout: each delete is a full navigate + kebab + confirm (~8s).
test.afterAll(async ({ browser }) => {
  test.setTimeout(420000);
  const context = await browser.newContext({ storageState: 'playwright/.auth/user.json', baseURL: 'https://posqa.artisanscloud.com.my' });
  const page = await context.newPage();
  await page.route('**/admin/fetch-notifications', route => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) }));
  const pc = new ProductCollectionPage(page);
  for (const name of [...new Set(createdCollections)]) {
    await pc.deleteCollection(name).catch(() => {});
  }
  await context.close();
});
