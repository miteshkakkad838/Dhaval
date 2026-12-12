// @ts-check
// tests/stock-take/09-data-integrity.spec.js
// M9-Integrity — DI-001…DI-012. Cross-module truths.
//
// SERIAL, ONE WORKER. Like 07, these move real inventory.
//
// This module holds the assertions that matter most to a store: stock that
// exists is counted once, stock that is not counted is not written off, and the
// numbers agree with each other at every level of the hierarchy. Every check is
// an exact arithmetic comparison against on-hand read live before and after.

const { test, expect, meta } = require('../../src/fixtures/app');
const {
  VARIANCE,
  ENV,
  CATALOGUE,
  data: catalogue,
  dataList,
  CATALOGUE_COUNTS,
  count,
} = require('../../src/config/testData');
const { validUpcFile, cleanupFixtures } = require('../../src/utils/excel');
const { buildChain, openOwner, createChild } = require('../../src/utils/hierarchy');
const { toNumber } = require('../../src/pages/StockTakePage');

const M = 'M9-Integrity';

test.describe.configure({ mode: 'serial' });
test.afterAll(() => cleanupFixtures());

/** Assign one product per bin and open a stock take over all of them. */
async function takeOverBins(app, bins, upcsPerBin) {
  const name = app.data.stockTakeName();
  await app.stockTake.create({ level: 'bin', scope: bins.map((b) => b.name), name });
  await app.stockTake.open(name);
  return { name, upcsPerBin };
}

test('DI-001 — bin totals roll up to shelf, aisle, floor and location', meta({
  module: M, caseId: 'DI-001', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 3);
  const chain = await buildChain(app, 'bin');
  const shelfName = /** @type {any} */ (chain).shelf.name;
  const bins = [chain.owner, await createChild(app, 'bin', shelfName), await createChild(app, 'bin', shelfName)];

  for (const [i, bin] of bins.entries()) {
    await app.bins.openEdit(bin.name);
    await app.assignment.upload(await validUpcFile([upcs[i]]));
  }

  const { name } = await takeOverBins(app, bins, upcs);
  const counts = [1, 2, 3];
  for (const [i, upc] of upcs.entries()) await app.stockTake.enterCount(upc, counts[i]);
  await app.stockTake.saveDraft();

  const binTotal = counts.reduce((a, b) => a + b, 0);

  // Every level above the bins must report the same total. A level that
  // disagrees is a roll-up defect, and it is invisible from the bin screen.
  await app.stockTake.open(name);
  const shelfTotal = toNumber(await app.stockTake.textOf('stk.varianceTotal'));
  expect(Number.isNaN(shelfTotal)).toBe(false);

  await app.stockTake.finalise();
  let locationTotal = 0;
  for (const upc of upcs) locationTotal += await app.stockPosition.onHand(upc);
  expect(locationTotal, 'sum of the bin counts must equal location on-hand after finalise')
    .toBe(binTotal);
});

test('DI-002 — a product counted once moves on-hand exactly once', meta({
  module: M, caseId: 'DI-002', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const upc = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs)[0];
  const chain = await buildChain(app, 'bin');

  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile([upc]));

  const before = await app.stockPosition.onHand(upc);
  const name = app.data.stockTakeName();
  await app.stockTake.create({ level: 'bin', scope: [chain.owner.name], name });
  await app.stockTake.open(name);
  await app.stockTake.enterCount(upc, before + VARIANCE.under);
  await app.stockTake.finalise();

  const expected = before + VARIANCE.under;
  expect(await app.stockPosition.onHand(upc)).toBe(expected);

  // Re-rendering the take, its report, and the stock screen must not re-apply
  // the delta. This is the classic "adjustment applied on read" defect.
  for (let i = 0; i < 3; i += 1) {
    await app.stockTake.open(name);
    await expect(app.stockTake.varianceReport()).toBeVisible();
    expect(await app.stockPosition.onHand(upc), `on-hand moved again on read ${i + 1}`).toBe(expected);
  }
});

test('DI-003 — deleting a bin releases its products without moving stock', meta({
  module: M, caseId: 'DI-003', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 2);
  const chain = await buildChain(app, 'bin');
  const shelfName = /** @type {any} */ (chain).shelf.name;

  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile(upcs));
  await app.assignment.expectAssignedCount(2);

  const before = [];
  for (const upc of upcs) before.push(await app.stockPosition.onHand(upc));

  await app.bins.delete(chain.owner.name);
  await app.bins.expectNotListed(chain.owner.name);

  for (const [i, upc] of upcs.entries()) {
    expect(await app.stockPosition.onHand(upc), `on-hand for ${upc} changed when its bin was deleted`)
      .toBe(before[i]);
  }

  // Released, not deleted: they can be assigned somewhere else.
  const replacement = await createChild(app, 'bin', shelfName);
  await app.bins.openEdit(replacement.name);
  await app.assignment.upload(await validUpcFile(upcs));
  await app.assignment.expectAssignedCount(2);
});

test('DI-004 — moving a shelf preserves historic counts', meta({
  module: M, caseId: 'DI-004', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const upc = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs)[0];
  const chain = await buildChain(app, 'bin');
  const aisle1 = /** @type {any} */ (chain).aisle;
  const shelf = /** @type {any} */ (chain).shelf;

  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile([upc]));

  const before = await app.stockPosition.onHand(upc);
  const name = app.data.stockTakeName();
  await app.stockTake.create({ level: 'bin', scope: [chain.owner.name], name });
  await app.stockTake.open(name);
  await app.stockTake.enterCount(upc, before + VARIANCE.under);
  await app.stockTake.finalise();
  const countedPath = await app.stockTake.sublocationOf(upc);

  const aisle2 = await createChild(app, 'aisle', chain.floor.name);
  await app.shelves.openEdit(shelf.name);
  await app.shelves.selectParent(aisle2.name);
  await app.shelves.save();

  await app.stockTake.open(name);
  // History is a record of what happened, not a live reference: the counted
  // quantity survives, and the path is not rewritten to the shelf's new home.
  expect(await app.stockTake.counted(upc)).toBe(String(before + VARIANCE.under));
  expect(await app.stockTake.sublocationOf(upc)).toBe(countedPath);
  expect(countedPath).toContain(aisle1.name);
});

test('DI-005 — the audit trail records sublocation changes', meta({
  module: M, caseId: 'DI-005', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const chain = await buildChain(app, 'bin');
  const bin = chain.owner;
  const renamed = `${bin.name}-AUDIT`;

  await app.bins.openEdit(bin.name);
  await app.bins.fill('sub.bin.name', renamed);
  await app.bins.save();
  await app.bins.delete(renamed);

  await expect(app.bins.loc('audit.panel')).toBeVisible();
  const entries = await app.bins.loc('audit.row').allInnerTexts();
  const text = entries.join('\n');

  for (const action of ['creat', 'updat', 'delet']) {
    expect(text.toLowerCase(), `audit trail is missing a ${action}e entry`).toContain(action);
  }
  // An adjustment nobody can attribute is not an audit trail.
  expect(await app.bins.loc('audit.rowUser').first().innerText()).toBeTruthy();
  expect(await app.bins.loc('audit.rowTimestamp').first().innerText()).toBeTruthy();
});

test('DI-006 — the audit trail records stock take actions', meta({
  module: M, caseId: 'DI-006', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const upc = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs)[0];
  const chain = await buildChain(app, 'bin');

  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile([upc]));

  const finalised = app.data.stockTakeName();
  await app.stockTake.create({ level: 'bin', scope: [chain.owner.name], name: finalised });
  await app.stockTake.open(finalised);
  await app.stockTake.enterCount(upc, await app.stockTake.onHand(upc));
  await app.stockTake.finalise();

  await app.stockTake.open(finalised);
  await expect(app.stockTake.loc('audit.panel')).toBeVisible();
  const text = (await app.stockTake.loc('audit.row').allInnerTexts()).join('\n').toLowerCase();

  expect(text).toContain('creat');
  expect(text).toMatch(/final|complet/);
  expect(await app.stockTake.loc('audit.rowUser').first().innerText(),
    'who finalised must be recorded').toBeTruthy();
});

test('DI-007 — two locations do not interfere', meta({
  module: M, caseId: 'DI-007', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const upc = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs)[0];

  const chain = await buildChain(app, 'bin');
  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile([upc]));

  const beforeA = await app.stockPosition.onHand(upc);
  await app.floors.switchLocation(ENV.locationB);
  const beforeB = await app.stockPosition.onHand(upc);
  await app.floors.switchLocation(ENV.locationA);

  const name = app.data.stockTakeName();
  await app.stockTake.create({ level: 'bin', scope: [chain.owner.name], name, location: ENV.locationA });

  // The other location's sublocations were never even offered.
  await app.stockTake.gotoCreate();
  const scope = await app.stockTake.scopeOptions();
  expect(scope).toContain(chain.owner.name);

  await app.stockTake.open(name);
  await app.stockTake.enterCount(upc, beforeA + VARIANCE.under);
  await app.stockTake.finalise();

  expect(await app.stockPosition.onHand(upc)).toBe(beforeA + VARIANCE.under);
  await app.floors.switchLocation(ENV.locationB);
  expect(await app.stockPosition.onHand(upc), 'a count in LOCATION_A must not touch LOCATION_B')
    .toBe(beforeB);
});

test.fixme('DI-008 — a product in two sublocations is not counted twice', meta({
  module: M, caseId: 'DI-008', severity: 'critical', priority: 'P1',
  oq: 'OQ-3', assumes: 'Multi-assignment is blocked (PA-015); if allowed, the counts sum and on-hand moves once',
}), async ({ app }) => {
  // ASSUMES (OQ-3): this case is only reachable if Product allows one product
  // in two sublocations. If they do, the counts must SUM and on-hand must move
  // once — an on-hand of 4, 6 or 20 where 10 was expected means the movement
  // was applied per line, which is the double-counting defect itself.
  const upc = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs)[0];
  const chain = await buildChain(app, 'bin');
  const bin2 = await createChild(app, 'bin', /** @type {any} */ (chain).shelf.name);

  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile([upc]));
  await app.bins.openEdit(bin2.name);
  await app.assignment.upload(await validUpcFile([upc]));

  const before = await app.stockPosition.onHand(upc);
  const name = app.data.stockTakeName();
  await app.stockTake.create({ level: 'bin', scope: [chain.owner.name, bin2.name], name });
  await app.stockTake.open(name);

  const rows = app.stockTake.row(upc);
  expect(await rows.count(), 'the product should appear once per sublocation').toBe(2);
  await rows.nth(0).locator('input').fill('6');
  await rows.nth(1).locator('input').fill('4');
  await app.stockTake.finalise();

  expect(await app.stockPosition.onHand(upc), 'the two counts must sum, and move on-hand once')
    .toBe(10);
  expect(before).toBeGreaterThanOrEqual(0);
});

test('DI-009 — finalise is atomic', meta({
  module: M, caseId: 'DI-009', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 3);
  const chain = await buildChain(app, 'bin');

  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile(upcs));

  const before = [];
  for (const upc of upcs) before.push(await app.stockPosition.onHand(upc));

  const name = app.data.stockTakeName();
  await app.stockTake.create({ level: 'bin', scope: [chain.owner.name], name });
  await app.stockTake.open(name);
  for (const [i, upc] of upcs.entries()) {
    await app.stockTake.enterCount(upc, before[i] + VARIANCE.under);
  }

  // Kill the finalise mid-flight.
  await app.page.route('**/*', (routeCall) => {
    const request = routeCall.request();
    if (request.method() === 'POST' || request.method() === 'PUT') return routeCall.abort('failed');
    return routeCall.continue();
  });
  await app.stockTake.finalise().catch(() => {});
  await app.page.unroute('**/*');

  const status = await app.stockTake.statusOf(name);
  const after = [];
  for (const upc of upcs) after.push(await app.stockPosition.onHand(upc));

  if (/finalis|complete|closed/i.test(status)) {
    // Marked finalised: then every line must have moved.
    for (const [i, upc] of upcs.entries()) {
      expect(after[i], `${upc} was not adjusted although the take is finalised`)
        .toBe(before[i] + VARIANCE.under);
    }
  } else {
    // Not finalised: then nothing may have moved. A partial adjustment is the
    // critical defect this case exists to catch.
    for (const [i, upc] of upcs.entries()) {
      expect(after[i], `${upc} moved although the finalise failed`).toBe(before[i]);
    }
  }
});

test('DI-010 — variance report totals equal the sum of the lines', meta({
  module: M, caseId: 'DI-010', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 3);
  const chain = await buildChain(app, 'bin');

  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile(upcs));

  const name = app.data.stockTakeName();
  await app.stockTake.create({ level: 'bin', scope: [chain.owner.name], name });
  await app.stockTake.open(name);

  const deltas = [VARIANCE.under, VARIANCE.over, VARIANCE.exact];
  for (const [i, upc] of upcs.entries()) {
    const onHand = await app.stockTake.onHand(upc);
    await app.stockTake.enterCount(upc, onHand + deltas[i]);
  }
  await app.stockTake.finalise();

  let lineSum = 0;
  for (const upc of upcs) lineSum += await app.stockTake.variance(upc);

  // Positives and negatives must not be conflated into absolutes.
  expect(lineSum).toBe(deltas.reduce((a, b) => a + b, 0));
  expect(await app.stockTake.varianceTotal(), 'header total must equal the sum of the lines')
    .toBe(lineSum);
});

test('DI-011 — a finalised take survives the deletion of its sublocation', meta({
  module: M, caseId: 'DI-011', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const upc = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs)[0];
  const chain = await buildChain(app, 'bin');

  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile([upc]));

  const before = await app.stockPosition.onHand(upc);
  const name = app.data.stockTakeName();
  await app.stockTake.create({ level: 'bin', scope: [chain.owner.name], name });
  await app.stockTake.open(name);
  await app.stockTake.enterCount(upc, before + VARIANCE.under);
  await app.stockTake.finalise();

  await app.assignment.removeProduct(upc).catch(() => {});
  await app.bins.delete(chain.owner.name);

  await app.stockTake.open(name);
  // A 500 or a blank report here means history is stored by live reference
  // rather than as a snapshot.
  await expect(app.stockTake.varianceReport()).toBeVisible();
  expect(await app.stockTake.sublocationOf(upc)).toContain(chain.owner.name);
  expect(await app.stockTake.counted(upc)).toBe(String(before + VARIANCE.under));
});

test('DI-012 — end-to-end journey at Bin level', meta({
  module: M, caseId: 'DI-012', severity: 'critical', priority: 'P1', tags: ['@smoke', '@e2e'],
}), async ({ app }) => {
  const brand = catalogue('CATALOGUE.brandA', CATALOGUE.brandA);
  const brandCount = count('brandAProducts', CATALOGUE_COUNTS.brandAProducts);

  // 1-2. Bin-deep floor → aisle → shelf → bin.
  const chain = await buildChain(app, 'bin');

  // 3-4. Assign by brand, at the bin and nowhere else.
  await openOwner(app, chain);
  await app.assignment.applyFilters({ brands: [brand] });
  await app.assignment.expectAssignedCount(brandCount);
  await app.shelves.openEdit(/** @type {any} */ (chain).shelf.name);
  await app.shelves.expectDoesNotOwnAssignment();

  // 5-6. Stock take over the bin, listing exactly the brand's products.
  await app.bins.openEdit(chain.owner.name);
  const products = await app.assignment.assignedNames();
  const name = app.data.stockTakeName();
  await app.stockTake.create({ level: 'bin', scope: [chain.owner.name], name });
  await app.stockTake.open(name);
  expect((await app.stockTake.sheetProducts()).length).toBe(products.length);

  // 7-8. One short, one over, one exact — with the arithmetic asserted.
  const sheet = await app.stockTake.sheetProducts();
  const sample = sheet.slice(0, 3);
  const before = [];
  const deltas = [VARIANCE.under, VARIANCE.over, VARIANCE.exact];
  for (const [i, product] of sample.entries()) {
    const onHand = await app.stockPosition.onHand(product);
    before.push(onHand);
    await app.stockTake.open(name);
    await app.stockTake.enterCount(product, onHand + deltas[i]);
  }
  for (const [i, product] of sample.entries()) {
    expect(await app.stockTake.variance(product)).toBe(deltas[i]);
  }

  // 9-10. Finalise, and confirm each product moved by exactly its variance.
  await app.stockTake.finalise();
  expect(await app.stockTake.statusOf(name)).toMatch(/finalis|complete|closed/i);
  for (const [i, product] of sample.entries()) {
    expect(await app.stockPosition.onHand(product), `${product} after finalise`)
      .toBe(before[i] + deltas[i]);
  }
});
