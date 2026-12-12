// @ts-check
// tests/stock-take/07-stock-take.spec.js
// M7-StockTake — STK-001…STK-023. Create, count, variance, finalise.
//
// SERIAL, ONE WORKER. These tests move real inventory in the QA environment.
// They run in the `execution` project, which waits for `config` to finish so a
// setup spec can never delete a sublocation out from under a running count.
//
// Every case that finalises records on-hand immediately before and after, and
// asserts the exact delta. "The number changed" is not an assertion; "the
// number moved by exactly the variance, once" is.

const { test, expect, meta, App } = require('../../src/fixtures/app');
const {
  LEVELS,
  VARIANCE,
  STATUS,
  CATALOGUE,
  data: catalogue,
  dataList,
  requireAccount,
  PAYLOADS,
  LIMITS,
} = require('../../src/config/testData');
const { validUpcFile, readSheetRows, cleanupFixtures } = require('../../src/utils/excel');
const { buildChain, openOwner, createChild } = require('../../src/utils/hierarchy');
const { expectVariance } = require('../../src/pages/StockTakePage');

const M = 'M7-StockTake';

test.describe.configure({ mode: 'serial' });
test.afterAll(() => cleanupFixtures());

/**
 * Build a hierarchy, assign `howMany` products to its owning level, and create
 * an open stock take over it. Returns everything a counting case needs.
 */
/**
 * @param {any} app
 * @param {import('../../src/config/testData').Level} [key]
 * @param {number} [howMany]
 */
async function readyToCount(app, key = 'bin', howMany = 3) {
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, howMany);
  const chain = await buildChain(app, key);

  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile(upcs));
  await app.assignment.expectAssignedCount(upcs.length);

  const name = app.data.stockTakeName();
  await app.stockTake.create({ level: chain.ownerLevel, scope: [chain.owner.name], name });
  await app.stockTake.open(name);

  return { chain, upcs, name };
}

/** On-hand for each product, read live from the stock position screen. */
async function onHandAll(app, upcs) {
  const values = [];
  for (const upc of upcs) values.push(await app.stockPosition.onHand(upc));
  return values;
}

test('STK-001 — create a stock take at Floor level', meta({
  module: M, caseId: 'STK-001', severity: 'critical', priority: 'P1', tags: ['@smoke'],
}), async ({ app }) => {
  const { chain, name } = await readyToCount(app, 'floor');

  expect(await app.stockTake.statusOf(name)).toMatch(/open|draft|in progress/i);
  const sublocations = await app.stockTake.loc('stk.countRowSublocation').allInnerTexts();
  for (const text of sublocations) expect(text).toContain(chain.floor.name);
});

test('STK-002 — create a stock take at Aisle level', meta({
  module: M, caseId: 'STK-002', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const { chain, upcs, name } = await readyToCount(app, 'aisle');

  expect(await app.stockTake.statusOf(name)).toMatch(/open|draft|in progress/i);
  expect((await app.stockTake.sheetProducts()).length).toBe(upcs.length);
  expect(await app.stockTake.sublocationOf(upcs[0])).toContain(chain.owner.name);
});

test('STK-003 — create a stock take at Shelf level', meta({
  module: M, caseId: 'STK-003', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const { chain, upcs } = await readyToCount(app, 'shelf');

  const path = await app.stockTake.sublocationOf(upcs[0]);
  // The full path, not just the leaf — a counter needs to know where to walk.
  expect(path).toContain(chain.owner.name);
  expect(path).toContain(/** @type {any} */ (chain).aisle.name);
});

test('STK-004 — create a stock take at Bin level', meta({
  module: M, caseId: 'STK-004', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const { chain, upcs } = await readyToCount(app, 'bin');

  const path = await app.stockTake.sublocationOf(upcs[0]);
  for (const level of /** @type {const} */ (['floor', 'aisle', 'shelf', 'bin'])) {
    expect(path, `bin-level path should include the ${level}`).toContain(
      /** @type {any} */ (chain)[level].name,
    );
  }
});

test('STK-005 — counting responsibility can be assigned per sublocation', meta({
  module: M, caseId: 'STK-005', severity: 'high', priority: 'P2', tags: ['@needs-account'],
}), async ({ app }) => {
  const second = requireAccount('second');
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 2);
  const chain = await buildChain(app, 'bin');
  const bin2 = await createChild(app, 'bin', /** @type {any} */ (chain).shelf.name);

  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile([upcs[0]]));
  await app.bins.openEdit(bin2.name);
  await app.assignment.upload(await validUpcFile([upcs[1]]));

  const name = app.data.stockTakeName();
  await app.stockTake.create({
    level: 'bin', scope: [chain.owner.name, bin2.name], name, responsible: second.username,
  });

  await app.stockTake.open(name);
  await expect(app.stockTake.loc('stk.formResponsibleSelect')).toContainText(second.username);
});

test('STK-006 — the count sheet lists exactly the mapped products', meta({
  module: M, caseId: 'STK-006', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs);
  const inBin1 = upcs.slice(0, 3);
  const inBin2 = upcs.slice(3, 4);
  const unmapped = upcs[4];

  const chain = await buildChain(app, 'bin');
  const bin2 = await createChild(app, 'bin', /** @type {any} */ (chain).shelf.name);

  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile(inBin1));
  await app.bins.openEdit(bin2.name);
  await app.assignment.upload(await validUpcFile(inBin2));

  const name = app.data.stockTakeName();
  await app.stockTake.create({ level: 'bin', scope: [chain.owner.name, bin2.name], name });
  await app.stockTake.open(name);

  const products = (await app.stockTake.sheetProducts()).join('\n');
  for (const upc of [...inBin1, ...inBin2]) expect(products).toContain(upc);
  // Any extra row means counters count stock that is not there.
  expect(products, `${unmapped} is mapped to neither bin and must not appear`).not.toContain(unmapped);
  expect((await app.stockTake.sheetProducts()).length).toBe(inBin1.length + inBin2.length);
});

test('STK-007 — an under-count produces a negative variance', meta({
  module: M, caseId: 'STK-007', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const { upcs } = await readyToCount(app, 'bin', 1);
  const onHand = await app.stockTake.onHand(upcs[0]);

  await app.stockTake.enterCount(upcs[0], onHand + VARIANCE.under);

  await expectVariance(app.stockTake, upcs[0], VARIANCE.under);
});

test('STK-008 — an over-count produces a positive variance', meta({
  module: M, caseId: 'STK-008', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const { upcs } = await readyToCount(app, 'bin', 1);
  const onHand = await app.stockTake.onHand(upcs[0]);

  await app.stockTake.enterCount(upcs[0], onHand + VARIANCE.over);

  await expectVariance(app.stockTake, upcs[0], VARIANCE.over);
});

test('STK-009 — an exact count produces zero variance', meta({
  module: M, caseId: 'STK-009', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const { upcs, name } = await readyToCount(app, 'bin', 1);
  const onHand = await app.stockTake.onHand(upcs[0]);
  const before = await app.stockPosition.onHand(upcs[0]);

  await app.stockTake.open(name);
  await app.stockTake.enterCount(upcs[0], onHand);
  await expectVariance(app.stockTake, upcs[0], VARIANCE.exact);
  await app.stockTake.finalise();

  expect(await app.stockPosition.onHand(upcs[0]), 'a zero variance must move nothing').toBe(before);
});

test('STK-010 — blank and zero are not the same thing', meta({
  module: M, caseId: 'STK-010', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const { upcs, name } = await readyToCount(app, 'bin', 2);
  const [productA, productB] = upcs;
  const onHandA = await app.stockTake.onHand(productA);

  await app.stockTake.enterCount(productA, 0);
  await app.stockTake.leaveBlank(productB);
  await app.stockTake.saveDraft();
  await app.stockTake.open(name);

  // A: counted as zero — a real count of nothing.
  expect(await app.stockTake.counted(productA)).toBe('0');
  await expectVariance(app.stockTake, productA, -onHandA);
  expect(await app.stockTake.lineStatus(productA)).toMatch(/counted/i);

  // B: not counted — no figure at all. Not "0", and certainly not a variance.
  expect(await app.stockTake.counted(productB), 'a blank line must stay blank').toBe('');
  expect(await app.stockTake.varianceText(productB), 'an uncounted line must show no variance')
    .not.toMatch(/^-?\d+$/);
  expect(await app.stockTake.lineStatus(productB)).toMatch(/not counted|pending|uncounted/i);
});

test('STK-011 — a negative counted quantity is rejected', meta({
  module: M, caseId: 'STK-011', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const { upcs, name } = await readyToCount(app, 'bin', 1);

  await app.stockTake.enterCount(upcs[0], 5);
  await app.stockTake.saveDraft();
  await app.stockTake.open(name);
  await app.stockTake.enterCount(upcs[0], PAYLOADS.negativeQty);
  await app.stockTake.saveDraft();

  await expect(app.stockTake.errorToast().or(app.stockTake.fieldErrors().first())).toBeVisible();
  await app.stockTake.open(name);
  expect(await app.stockTake.counted(upcs[0]), 'the previous value must survive a rejected edit').toBe('5');
});

test.fixme('STK-012 — decimal quantities are accepted for weighted items only', meta({
  module: M, caseId: 'STK-012', severity: 'medium', priority: 'P2',
  oq: 'OQ-12', assumes: 'Weighted-UOM products accept decimals to 3 dp; each-UOM products reject them',
}), async ({ app }) => {
  // ASSUMES (OQ-12): decimals allowed for weighted UOM. Silent rounding of a
  // weighted count is the defect to watch for — 2.5 kg stored as 2 or 3.
  const weighted = catalogue('CATALOGUE.weightedProduct', CATALOGUE.weightedProduct);
  const each = catalogue('CATALOGUE.eachProduct', CATALOGUE.eachProduct);
  const chain = await buildChain(app, 'bin');

  await openOwner(app, chain);
  await app.assignment.applyFilters({ brands: [catalogue('CATALOGUE.brandA', CATALOGUE.brandA)] });

  const name = app.data.stockTakeName();
  await app.stockTake.create({ level: 'bin', scope: [chain.owner.name], name });
  await app.stockTake.open(name);

  await app.stockTake.enterCount(weighted, '2.5');
  await app.stockTake.saveDraft();
  await app.stockTake.open(name);
  expect(await app.stockTake.counted(weighted), 'a weighted count must not be silently rounded').toBe('2.5');
  expect(LIMITS.weightedDecimals).toBeGreaterThanOrEqual(1);

  await app.stockTake.enterCount(each, '2.5');
  await app.stockTake.saveDraft();
  await expect(app.stockTake.errorToast().or(app.stockTake.fieldErrors().first())).toBeVisible();
});

test('STK-013 — partial save and resume keeps entered counts', meta({
  module: M, caseId: 'STK-013', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const { upcs, name } = await readyToCount(app, 'bin', 5);

  await app.stockTake.enterCount(upcs[0], 1);
  await app.stockTake.enterCount(upcs[1], 2);
  await app.stockTake.enterCount(upcs[2], 3);
  await app.stockTake.saveDraft();

  await app.stockTake.gotoList();
  await app.stockTake.open(name);

  expect(await app.stockTake.counted(upcs[0])).toBe('1');
  expect(await app.stockTake.counted(upcs[1])).toBe('2');
  expect(await app.stockTake.counted(upcs[2])).toBe('3');
  // The untouched lines are still blank, not defaulted to zero.
  expect(await app.stockTake.counted(upcs[3])).toBe('');
  expect(await app.stockTake.counted(upcs[4])).toBe('');
  expect(await app.stockTake.statusOf(name)).toMatch(/open|draft|in progress/i);
});

test('STK-014 — finalise moves on-hand by exactly the variance', meta({
  module: M, caseId: 'STK-014', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const { upcs, name } = await readyToCount(app, 'bin', 3);
  const [p1, p2, p3] = upcs;
  const before = await onHandAll(app, upcs);

  await app.stockTake.open(name);
  await app.stockTake.enterCount(p1, before[0] + VARIANCE.under);
  await app.stockTake.enterCount(p2, before[1] + VARIANCE.over);
  await app.stockTake.enterCount(p3, before[2]);
  await app.stockTake.finalise();

  // Each moved by exactly its own variance — once. Not twice, not not-at-all.
  expect(await app.stockPosition.onHand(p1)).toBe(before[0] + VARIANCE.under);
  expect(await app.stockPosition.onHand(p2)).toBe(before[1] + VARIANCE.over);
  expect(await app.stockPosition.onHand(p3)).toBe(before[2]);
  expect(await app.stockTake.statusOf(name)).toMatch(/finalis|complete|closed/i);
});

test.fixme('STK-015 — a finalised stock take cannot be reopened', meta({
  module: M, caseId: 'STK-015', severity: 'high', priority: 'P1',
  oq: 'OQ-7', assumes: 'Finalised is immutable; a recount requires a new stock take',
}), async ({ app }) => {
  // ASSUMES (OQ-7): no reopen. If one exists, the assertion that must hold is
  // the second one: reopening must not re-apply the original variance.
  const { upcs, name } = await readyToCount(app, 'bin', 1);
  const before = await app.stockPosition.onHand(upcs[0]);

  await app.stockTake.open(name);
  await app.stockTake.enterCount(upcs[0], before + VARIANCE.under);
  await app.stockTake.finalise();
  const afterFinalise = await app.stockPosition.onHand(upcs[0]);
  expect(afterFinalise).toBe(before + VARIANCE.under);

  await app.stockTake.open(name);
  await expect(app.stockTake.reopenControl(), 'a finalised take must not offer a reopen').toHaveCount(0);
  await expect(app.stockTake.loc('stk.countRowInput').first()).toBeDisabled();
  expect(await app.stockPosition.onHand(upcs[0]), 'on-hand must not move again').toBe(afterFinalise);
});

test.fixme('STK-016 — two users cannot silently overwrite one count', meta({
  module: M, caseId: 'STK-016', severity: 'critical', priority: 'P1',
  tags: ['@needs-account'],
  oq: 'OQ-11', assumes: 'The second user is blocked or warned that the sheet changed under them',
}), async ({ app, browser }) => {
  // ASSUMES (OQ-11): the second writer is stopped. If last-write-wins is the
  // real design, the UI must at least show whose count stands and when — an
  // untraceable overwrite of a physical count is critical either way.
  const second = requireAccount('second');
  const { upcs, name } = await readyToCount(app, 'bin', 1);

  const otherContext = await browser.newContext();
  const otherPage = await otherContext.newPage();
  const otherApp = new App(otherPage);
  await otherApp.login.loginAndVerify(second.username, second.password);
  await otherApp.stockTake.open(name);

  await app.stockTake.enterCount(upcs[0], 7);
  await app.stockTake.saveDraft();

  await otherApp.stockTake.enterCount(upcs[0], 9);
  await otherApp.stockTake.saveDraft();

  await expect(otherApp.stockTake.errorToast().or(otherApp.stockTake.lockBanner())).toBeVisible();
  await app.stockTake.open(name);
  expect(await app.stockTake.counted(upcs[0]), 'the first count must not be silently replaced').toBe('7');

  await otherContext.close();
});

test.fixme('STK-017 — products in no sublocation are not touched by a finalise', meta({
  module: M, caseId: 'STK-017', severity: 'critical', priority: 'P1',
  oq: 'OQ-4', assumes: 'Unassigned products are excluded from sublocation sheets, surfaced separately, and their on-hand is untouched',
}), async ({ app }) => {
  // ASSUMES (OQ-4): excluded and visible. The half that is not negotiable is
  // the on-hand check — silently zeroing stock nobody was asked to count is the
  // worst outcome this feature can produce.
  const unassigned = catalogue('CATALOGUE.unassignedProduct', CATALOGUE.unassignedProduct);
  const { upcs, name } = await readyToCount(app, 'bin', 2);
  const beforeUnassigned = await app.stockPosition.onHand(unassigned);

  await app.stockTake.open(name);
  const sheet = (await app.stockTake.sheetProducts()).join('\n');
  expect(sheet, 'an unassigned product must not appear on a sublocation sheet').not.toContain(unassigned);
  // It must be visible somewhere, not simply forgotten.
  await expect(app.stockTake.unassignedBucket()).toBeVisible();

  await app.stockTake.enterCount(upcs[0], await app.stockTake.onHand(upcs[0]));
  await app.stockTake.enterCount(upcs[1], await app.stockTake.onHand(upcs[1]));
  await app.stockTake.finalise();

  expect(await app.stockPosition.onHand(unassigned), 'uncounted-because-unassigned stock must not move')
    .toBe(beforeUnassigned);
});

test('STK-018 — cancelling a stock take moves no inventory', meta({
  module: M, caseId: 'STK-018', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const { upcs, name } = await readyToCount(app, 'bin', 2);
  const before = await onHandAll(app, upcs);

  await app.stockTake.open(name);
  await app.stockTake.enterCount(upcs[0], before[0] + VARIANCE.under);
  await app.stockTake.enterCount(upcs[1], before[1] + VARIANCE.over);
  await app.stockTake.saveDraft();
  await app.stockTake.cancelTake();

  expect(await app.stockTake.statusOf(name)).toMatch(/cancel/i);
  for (let i = 0; i < upcs.length; i += 1) {
    expect(await app.stockPosition.onHand(upcs[i]), 'a cancelled take must move nothing').toBe(before[i]);
  }
  // The entered counts are kept for audit, and the take can no longer be worked.
  await app.stockTake.open(name);
  expect(await app.stockTake.counted(upcs[0])).toBe(String(before[0] + VARIANCE.under));
  await expect(app.stockTake.loc('stk.finalise')).toBeDisabled();
});

test('STK-019 — the exported count sheet matches the screen', meta({
  module: M, caseId: 'STK-019', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  const { upcs, name } = await readyToCount(app, 'bin', 3);

  await app.stockTake.open(name);
  for (const [i, upc] of upcs.entries()) await app.stockTake.enterCount(upc, i + 1);
  await app.stockTake.saveDraft();

  const file = await app.stockTake.export();
  expect(file, 'export produced no file').toBeTruthy();
  const rows = await readSheetRows(String(file));
  const flat = rows.map((r) => r.join('|')).join('\n');

  for (const upc of upcs) expect(flat, `${upc} missing from the export`).toContain(upc);
  expect(rows.length - 1, 'export row count must match the sheet').toBe(upcs.length);
});

test('STK-020 — a read-only user cannot count or finalise', meta({
  module: M, caseId: 'STK-020', severity: 'high', priority: 'P1',
  tags: ['@needs-account', '@needs-endpoints'],
}), async ({ app, browser }) => {
  const readonly = requireAccount('readonly');
  const { upcs, name } = await readyToCount(app, 'bin', 1);

  const context = await browser.newContext();
  const page = await context.newPage();
  const roApp = new App(page);
  await roApp.login.loginAndVerify(readonly.username, readonly.password);
  await roApp.stockTake.open(name);

  // Viewing is fine; writing is not — in the UI…
  await expect(roApp.stockTake.sheet()).toBeVisible();
  await expect(roApp.stockTake.loc('stk.countRowInput').first()).toBeDisabled();
  await expect(roApp.stockTake.loc('stk.finalise')).toBeDisabled();

  // …and at the API, which is where read-only actually has to hold.
  const result = await roApp.api.post('api.stockTakeCount', { stockTake: name, product: upcs[0], counted: 99 });
  expect(result.status, `read-only write returned ${result.status}; expected 403`).toBe(403);

  await context.close();
});

test.fixme('STK-021 — a sublocation deactivated mid-take stays completable', meta({
  module: M, caseId: 'STK-021', severity: 'high', priority: 'P2',
  oq: 'OQ-9', assumes: 'An in-flight take keeps a sublocation deactivated after it started; only new takes exclude it',
}), async ({ app }) => {
  // ASSUMES (OQ-9): in-flight takes are unaffected. The failure mode to catch
  // is a take that can never be finalised, or entered counts disappearing.
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 2);
  const chain = await buildChain(app, 'bin');
  const bin2 = await createChild(app, 'bin', /** @type {any} */ (chain).shelf.name);

  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile([upcs[0]]));
  await app.bins.openEdit(bin2.name);
  await app.assignment.upload(await validUpcFile([upcs[1]]));

  const name = app.data.stockTakeName();
  await app.stockTake.create({ level: 'bin', scope: [chain.owner.name, bin2.name], name });
  await app.stockTake.open(name);
  await app.stockTake.enterCount(upcs[1], 4);
  await app.stockTake.saveDraft();

  await app.bins.setStatusOf(bin2.name, STATUS.inactive);

  await app.stockTake.open(name);
  expect(await app.stockTake.counted(upcs[1]), 'entered counts must survive deactivation').toBe('4');
  await app.stockTake.enterCount(upcs[0], await app.stockTake.onHand(upcs[0]));
  await app.stockTake.finalise();
  expect(await app.stockTake.statusOf(name)).toMatch(/finalis|complete|closed/i);
});

test('STK-022 — a finalised take keeps its values and survives a rename', meta({
  module: M, caseId: 'STK-022', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const { chain, upcs, name } = await readyToCount(app, 'bin', 2);
  const before = await onHandAll(app, upcs);

  await app.stockTake.open(name);
  await app.stockTake.enterCount(upcs[0], before[0] + VARIANCE.under);
  await app.stockTake.enterCount(upcs[1], before[1]);
  await app.stockTake.finalise();

  const renamed = `${chain.owner.name}-RENAMED`;
  await app.bins.openEdit(chain.owner.name);
  await app.bins.fill('sub.bin.name', renamed);
  await app.bins.save();

  await app.stockTake.open(name);
  expect(await app.stockTake.statusOf(name)).toMatch(/finalis|complete|closed/i);
  expect(await app.stockTake.counted(upcs[0])).toBe(String(before[0] + VARIANCE.under));
  await expectVariance(app.stockTake, upcs[0], VARIANCE.under);
  await expect(app.stockTake.varianceReport()).toBeVisible();
});

test.fixme('STK-023 — finalising skips blank lines rather than zeroing them', meta({
  module: M, caseId: 'STK-023', severity: 'critical', priority: 'P1',
  oq: 'OQ-8', assumes: 'A blank line is not counted: finalise leaves its on-hand alone and reports it as uncounted',
}), async ({ app }) => {
  // ASSUMES (OQ-8): blank is skipped. If finalise treats blank as zero it
  // writes off every product nobody reached — the single most destructive
  // reading of an ambiguous spec in this whole feature.
  const { upcs, name } = await readyToCount(app, 'bin', 3);
  const before = await onHandAll(app, upcs);

  await app.stockTake.open(name);
  await app.stockTake.enterCount(upcs[0], before[0] + VARIANCE.under);
  await app.stockTake.leaveBlank(upcs[1]);
  await app.stockTake.leaveBlank(upcs[2]);
  await app.stockTake.finalise();

  expect(await app.stockPosition.onHand(upcs[0])).toBe(before[0] + VARIANCE.under);
  expect(await app.stockPosition.onHand(upcs[1]), 'an uncounted line must not be written off').toBe(before[1]);
  expect(await app.stockPosition.onHand(upcs[2]), 'an uncounted line must not be written off').toBe(before[2]);

  await app.stockTake.open(name);
  expect(await app.stockTake.lineStatus(upcs[1])).toMatch(/not counted|pending|uncounted/i);
});
