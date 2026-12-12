// @ts-check
// tests/stock-take/06-products.spec.js
// M6-Products — PA-001…PA-022. Excel/UPC upload and the three filters.
//
// The spec claims "product assignment logic is identical at every level", so
// PA-001, PA-008 and PA-019 are parameterised over all four owning levels
// rather than written once against a bin. If the claim is false, those three
// fail on the level where it breaks and name it.

const { test, expect, meta } = require('../../src/fixtures/app');
const {
  LEVELS,
  LIMITS,
  CATALOGUE,
  CATALOGUE_COUNTS,
  data: catalogue,
  dataList,
  count,
} = require('../../src/config/testData');
const {
  validUpcFile,
  mixedUpcFile,
  duplicateUpcFile,
  emptyUpcFile,
  perfUpcFile,
  wrongTypeFile,
  corruptXlsxFile,
  cleanupFixtures,
} = require('../../src/utils/excel');
const { buildChain, openOwner, createChild } = require('../../src/utils/hierarchy');

const M = 'M6-Products';

test.afterAll(() => cleanupFixtures());

/**
 * Build a chain of the given Deep Level and open its owning record.
 * @param {any} app
 * @param {import('../../src/config/testData').Level} [key]
 */
async function ownerWithPanel(app, key = 'bin') {
  const chain = await buildChain(app, key);
  await openOwner(app, chain);
  await app.assignment.expectVisible();
  return chain;
}

test('PA-001 — upload a valid UPC file, at every owning level', meta({
  module: M, caseId: 'PA-001', severity: 'critical', priority: 'P1', tags: ['@smoke'],
}), async ({ app }) => {
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs);

  // One case, four levels — the spec's "identical at every level" claim is only
  // meaningful if the same assertion holds on all of them, and the failure
  // message names the level that broke it.
  for (const key of LEVELS) {
    await ownerWithPanel(app, key);

    await app.assignment.upload(await validUpcFile(upcs));

    const assigned = await app.assignment.rowCount();
    expect(assigned, `${assigned} products assigned at ${key} level, expected ${upcs.length}`)
      .toBe(upcs.length);
    for (const upc of upcs) {
      await expect(app.assignment.row(upc).first(), `${upc} missing at ${key} level`).toBeVisible();
    }
  }
});

test('PA-002 — unknown UPCs are reported back, valid ones still assigned', meta({
  module: M, caseId: 'PA-002', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const valid = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 3);
  const unknown = [...CATALOGUE.unknownUpcs];
  await ownerWithPanel(app);

  await app.assignment.upload(await mixedUpcFile(valid, unknown));

  await app.assignment.expectAssignedCount(3);
  // Silently swallowing unmatched rows is the defect: a store manager must be
  // told what did not land, or they will count against a sheet that is short.
  const summary = await app.assignment.uploadSummary().innerText();
  for (const upc of unknown) {
    expect(summary + (await app.assignment.rejectedRows().innerText()),
      `unmatched UPC ${upc} must be reported`).toContain(upc);
  }
});

test('PA-003 — duplicate UPC rows assign the product exactly once', meta({
  module: M, caseId: 'PA-003', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs);
  await ownerWithPanel(app);

  await app.assignment.upload(await duplicateUpcFile(upcs[0], 3, upcs[1]));

  await app.assignment.expectAssignedCount(2);
  expect(await app.assignment.row(upcs[0]).count(), 'no duplicate rows').toBe(1);
});

test('PA-004 — a wrong file type is rejected', meta({
  module: M, caseId: 'PA-004', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  await ownerWithPanel(app);

  for (const ext of /** @type {const} */ (['txt', 'pdf'])) {
    await app.assignment.upload(wrongTypeFile(ext));
    await expect(app.assignment.uploadError()).toBeVisible();
  }
  await app.assignment.expectAssignedCount(0);
});

test('PA-005 — an empty file is rejected without a crash', meta({
  module: M, caseId: 'PA-005', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  const statuses = [];
  app.page.on('response', (r) => statuses.push(r.status()));
  await ownerWithPanel(app);

  await app.assignment.upload(await emptyUpcFile());

  await expect(app.assignment.uploadError().or(app.assignment.emptyState())).toBeVisible();
  await app.assignment.expectAssignedCount(0);
  expect(statuses.filter((s) => s >= 500), 'an empty file must not 500').toEqual([]);
});

test('PA-006 — a 5,000-row file completes within budget with the right count', meta({
  module: M, caseId: 'PA-006', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  test.setTimeout(LIMITS.perfUploadBudgetMs + 120000);
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs);
  await ownerWithPanel(app);

  const file = await perfUpcFile(upcs, LIMITS.perfUploadRows);
  const started = Date.now();
  await app.assignment.upload(file);
  await app.assignment.expectAssignedCount(upcs.length);
  const elapsed = Date.now() - started;

  expect(elapsed, `upload took ${elapsed}ms, budget ${LIMITS.perfUploadBudgetMs}ms`)
    .toBeLessThanOrEqual(LIMITS.perfUploadBudgetMs);
});

test('PA-007 — a corrupt xlsx does not produce a 500', meta({
  module: M, caseId: 'PA-007', severity: 'low', priority: 'P3',
}), async ({ app }) => {
  const statuses = [];
  app.page.on('response', (r) => statuses.push(r.status()));
  await ownerWithPanel(app);

  await app.assignment.upload(corruptXlsxFile());

  await expect(app.assignment.uploadError()).toBeVisible();
  expect(statuses.filter((s) => s >= 500), 'a corrupt file must give a 4xx, not a 500').toEqual([]);
});

test('PA-008 — assign by a single Brand, at every owning level', meta({
  module: M, caseId: 'PA-008', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const brand = catalogue('CATALOGUE.brandA', CATALOGUE.brandA);
  const expected = count('CATALOGUE_COUNTS.brandAProducts', CATALOGUE_COUNTS.brandAProducts);

  for (const key of LEVELS) {
    await ownerWithPanel(app, key);

    await app.assignment.applyFilters({ brands: [brand] });

    const actual = await app.assignment.rowCount();
    expect(actual, `brand "${brand}" assigned ${actual} products at ${key} level, expected ${expected}`)
      .toBe(expected);
  }
});

test('PA-009 — multiple Brands assign their union', meta({
  module: M, caseId: 'PA-009', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const brandA = catalogue('CATALOGUE.brandA', CATALOGUE.brandA);
  const brandB = catalogue('CATALOGUE.brandB', CATALOGUE.brandB);
  const expected =
    count('brandAProducts', CATALOGUE_COUNTS.brandAProducts) +
    count('brandBProducts', CATALOGUE_COUNTS.brandBProducts);
  await ownerWithPanel(app);

  await app.assignment.applyFilters({ brands: [brandA, brandB] });

  // The brands are chosen disjoint in testData, so the union is a clean sum and
  // each product must appear exactly once.
  await app.assignment.expectAssignedCount(expected);
  const names = await app.assignment.assignedNames();
  expect(new Set(names).size, 'no product listed twice').toBe(names.length);
});

test('PA-010 — assign by Category', meta({
  module: M, caseId: 'PA-010', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const category = catalogue('CATALOGUE.category', CATALOGUE.category);
  const expected = count('categoryProducts', CATALOGUE_COUNTS.categoryProducts);
  await ownerWithPanel(app);

  await app.assignment.applyFilters({ categories: [category] });

  await app.assignment.expectAssignedCount(expected);
});

test('PA-011 — assign by Department', meta({
  module: M, caseId: 'PA-011', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const department = catalogue('CATALOGUE.department', CATALOGUE.department);
  const expected = count('departmentProducts', CATALOGUE_COUNTS.departmentProducts);
  await ownerWithPanel(app);

  await app.assignment.applyFilters({ departments: [department] });

  await app.assignment.expectAssignedCount(expected);
});

test.fixme('PA-012 — Brand + Category is an intersection', meta({
  module: M, caseId: 'PA-012', severity: 'critical', priority: 'P1',
  oq: 'OQ-1', assumes: 'Brand + Category means AND (intersection), not OR (union)',
}), async ({ app }) => {
  // ASSUMES (OQ-1): AND. The three catalogue products below are what make this
  // decidable — under OR, brandOnly and categoryOnly would both be assigned.
  // If Product says OR, swap the two `expectNotAssigned` calls for
  // `expectAssigned` and the case still earns its place.
  const brand = catalogue('CATALOGUE.brandA', CATALOGUE.brandA);
  const category = catalogue('CATALOGUE.category', CATALOGUE.category);
  const both = catalogue('CATALOGUE.brandAndCategoryProduct', CATALOGUE.brandAndCategoryProduct);
  const brandOnly = catalogue('CATALOGUE.brandOnlyProduct', CATALOGUE.brandOnlyProduct);
  const categoryOnly = catalogue('CATALOGUE.categoryOnlyProduct', CATALOGUE.categoryOnlyProduct);
  await ownerWithPanel(app);

  await app.assignment.applyFilters({ brands: [brand], categories: [category] });

  await app.assignment.expectAssigned(both);
  await app.assignment.expectNotAssigned(brandOnly);
  await app.assignment.expectNotAssigned(categoryOnly);
});

test.fixme('PA-013 — Brand + Category + Department is consistent with PA-012', meta({
  module: M, caseId: 'PA-013', severity: 'high', priority: 'P2',
  oq: 'OQ-1', assumes: 'The three-way combination is an AND, matching PA-012',
}), async ({ app }) => {
  // ASSUMES (OQ-1): AND across filter types. Mixed semantics — OR within a
  // type, AND between types — is the most common real implementation and the
  // least visible in the UI, so Product must state it explicitly.
  const brand = catalogue('CATALOGUE.brandA', CATALOGUE.brandA);
  const category = catalogue('CATALOGUE.category', CATALOGUE.category);
  const department = catalogue('CATALOGUE.department', CATALOGUE.department);
  const both = catalogue('CATALOGUE.brandAndCategoryProduct', CATALOGUE.brandAndCategoryProduct);
  await ownerWithPanel(app);

  await app.assignment.applyFilters({
    brands: [brand], categories: [category], departments: [department],
  });

  const names = await app.assignment.assignedNames();
  const brandOnlyCount = count('brandAProducts', CATALOGUE_COUNTS.brandAProducts);
  expect(names.length, 'an intersection can never exceed its narrowest filter')
    .toBeLessThanOrEqual(brandOnlyCount);
  await app.assignment.expectAssigned(both);
});

test('PA-014 — upload and filter combine without duplicates', meta({
  module: M, caseId: 'PA-014', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const brand = catalogue('CATALOGUE.brandA', CATALOGUE.brandA);
  const brandProduct = catalogue('CATALOGUE.brandOnlyProduct', CATALOGUE.brandOnlyProduct);
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 2);
  await ownerWithPanel(app);

  await app.assignment.applyFilters({ brands: [brand] });
  const afterFilter = await app.assignment.rowCount();

  await app.assignment.upload(await validUpcFile(upcs));

  // Upload must add to the filter result, not silently replace it.
  await app.assignment.expectAssigned(brandProduct);
  for (const upc of upcs) await app.assignment.expectAssigned(upc);
  const names = await app.assignment.assignedNames();
  expect(new Set(names).size, 'a product in both sources is listed once').toBe(names.length);
  expect(names.length).toBeGreaterThanOrEqual(afterFilter);
});

test.fixme('PA-015 — a product already assigned elsewhere cannot silently sit in two places', meta({
  module: M, caseId: 'PA-015', severity: 'critical', priority: 'P1',
  oq: 'OQ-3', assumes: 'A product belongs to one sublocation per location; a second assignment is rejected or offered as an explicit move',
}), async ({ app }) => {
  // ASSUMES (OQ-3): exclusive. This is the direct cause of double counting, so
  // if Product allows multi-assignment, DI-008 becomes the load-bearing case
  // and must prove the finalise still moves stock only once.
  const upc = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs)[0];
  const chain = await buildChain(app, 'bin');
  const binB = await createChild(app, 'bin', /** @type {any} */ (chain).shelf.name);

  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile([upc]));
  await app.assignment.expectAssigned(upc);

  await app.bins.openEdit(binB.name);
  await app.assignment.upload(await validUpcFile([upc]));

  await expect(app.assignment.uploadError().or(app.assignment.uploadSummary())).toBeVisible();
  await app.assignment.expectNotAssigned(upc);
  await app.bins.openEdit(chain.owner.name);
  await app.assignment.expectAssigned(upc);
});

test('PA-016 — removing a product clears it from the sheet without moving stock', meta({
  module: M, caseId: 'PA-016', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 3);
  await ownerWithPanel(app);
  await app.assignment.upload(await validUpcFile(upcs));
  await app.assignment.expectAssignedCount(3);
  const before = await app.stockPosition.onHand(upcs[0]);

  await app.assignment.removeProduct(upcs[0]);

  await app.assignment.expectAssignedCount(2);
  await app.assignment.expectNotAssigned(upcs[0]);
  expect(await app.stockPosition.onHand(upcs[0]), 'unassigning must not move stock').toBe(before);
});

test('PA-017 — a filter that matches nothing says so and changes nothing', meta({
  module: M, caseId: 'PA-017', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 2);
  const emptyBrand = catalogue('CATALOGUE.emptyBrand', CATALOGUE.emptyBrand);
  await ownerWithPanel(app);
  await app.assignment.upload(await validUpcFile(upcs));
  await app.assignment.expectAssignedCount(2);

  await app.assignment.applyFilters({ brands: [emptyBrand] });

  await expect(app.assignment.emptyState().or(app.assignment.uploadSummary())).toBeVisible();
  // A filter that matches nothing must not wipe what is already assigned.
  await app.assignment.expectAssignedCount(2);
});

test.fixme('PA-018 — inactive products are excluded from filter results', meta({
  module: M, caseId: 'PA-018', severity: 'high', priority: 'P2',
  oq: 'OQ-13', assumes: 'Inactive products are excluded from Brand/Category/Department results',
}), async ({ app }) => {
  // ASSUMES (OQ-13): excluded. Counting discontinued SKUs wastes counter time
  // and manufactures variance against stock nobody stocks any more.
  const brand = catalogue('CATALOGUE.brandA', CATALOGUE.brandA);
  const inactive = catalogue('CATALOGUE.inactiveProduct', CATALOGUE.inactiveProduct);
  await ownerWithPanel(app);

  await app.assignment.applyFilters({ brands: [brand] });

  await app.assignment.expectNotAssigned(inactive);
});

test('PA-019 — re-applying the same filter is idempotent', meta({
  module: M, caseId: 'PA-019', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const brand = catalogue('CATALOGUE.brandA', CATALOGUE.brandA);

  for (const key of LEVELS) {
    await ownerWithPanel(app, key);

    await app.assignment.applyFilters({ brands: [brand] });
    const first = await app.assignment.rowCount();

    await app.assignment.applyFilters({ brands: [brand] });
    const second = await app.assignment.rowCount();

    expect(second, `re-applying the brand filter at ${key} level changed the count`).toBe(first);
    const names = await app.assignment.assignedNames();
    expect(new Set(names).size, `duplicate rows appeared at ${key} level`).toBe(names.length);
  }
});

test.fixme('PA-020 — a product created after the filter was applied does not auto-join', meta({
  module: M, caseId: 'PA-020', severity: 'high', priority: 'P2',
  oq: 'OQ-10', assumes: 'Filters are a snapshot taken at apply time, not a live rule',
}), async ({ app }) => {
  // ASSUMES (OQ-10): snapshot. Whichever way it works, the assignment list and
  // the count sheet must agree — a product on one and not the other is the
  // real defect here.
  const brand = catalogue('CATALOGUE.brandA', CATALOGUE.brandA);
  const expected = count('brandAProducts', CATALOGUE_COUNTS.brandAProducts);
  await ownerWithPanel(app);

  await app.assignment.applyFilters({ brands: [brand] });
  await app.assignment.expectAssignedCount(expected);

  // P3: seed a new active product in brandA here, via the master-product screen
  // the existing admin suite already drives.
  await app.page.reload();
  await app.assignment.expectAssignedCount(expected);
});

test('PA-021 — the headline count matches the assigned rows', meta({
  module: M, caseId: 'PA-021', severity: 'low', priority: 'P3',
}), async ({ app }) => {
  const brand = catalogue('CATALOGUE.brandA', CATALOGUE.brandA);
  const someProduct = catalogue('CATALOGUE.brandOnlyProduct', CATALOGUE.brandOnlyProduct);
  await ownerWithPanel(app);

  await app.assignment.applyFilters({ brands: [brand] });

  const names = await app.assignment.assignedNames();
  expect(await app.assignment.reportedCount(), 'headline count must match the rows across all pages')
    .toBe(names.length);

  await app.assignment.searchAssigned(someProduct);
  await app.assignment.expectAssigned(someProduct);
});

test('PA-022 — assignments survive an edit of their sublocation', meta({
  module: M, caseId: 'PA-022', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 3);
  const chain = await ownerWithPanel(app);
  await app.assignment.upload(await validUpcFile(upcs));
  await app.assignment.expectAssignedCount(3);

  const renamed = `${chain.owner.name}-EDITED`;
  await app.bins.openEdit(chain.owner.name);
  await app.bins.fill('sub.bin.name', renamed);
  await app.bins.fill('sub.bin.description', app.data.description('renamed'));
  await app.bins.save();

  await app.bins.openEdit(renamed);
  // Renaming a container must not touch its contents.
  await app.assignment.expectAssignedCount(3);
  for (const upc of upcs) await app.assignment.expectAssigned(upc);
});
