// @ts-check
// tests/stock-take/04-bin.spec.js
// M4-Bin — BIN-001…BIN-011. Bin CRUD and its dependency on Shelf.

const { test, expect, meta } = require('../../src/fixtures/app');
const { STATUS, statusIs, ENV, CATALOGUE, dataList } = require('../../src/config/testData');
const { isRejected } = require('../../src/utils/api');
const { validUpcFile } = require('../../src/utils/excel');
const { createChild, buildChain } = require('../../src/utils/hierarchy');

const M = 'M4-Bin';

test('BIN-001 — create a Bin under a Bin-deep hierarchy', meta({
  module: M, caseId: 'BIN-001', severity: 'critical', priority: 'P1', tags: ['@smoke'],
}), async ({ app }) => {
  const chain = await buildChain(app, 'bin');

  await app.bins.expectListed(chain.owner.name);
  expect(await app.bins.cellText(chain.owner.name, 'rowParent')).toContain(
    /** @type {any} */ (chain).shelf.name,
  );
  expect(await app.bins.cellText(chain.owner.name, 'rowStatus')).toMatch(statusIs(STATUS.active));
});

test('BIN-002 — Shelf is mandatory on a Bin', meta({
  module: M, caseId: 'BIN-002', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const data = app.data.sublocation('bin');

  await app.bins.openCreateForm();
  await app.bins.fill('sub.bin.name', data.name);
  await app.bins.fill('sub.bin.code', data.code);
  await app.bins.save();

  await expect(app.bins.fieldErrors().first()).toBeVisible();
  await app.bins.expectNotListed(data.name);
});

test('BIN-003 — the Shelf dropdown offers only shelves under Bin-deep floors', meta({
  module: M, caseId: 'BIN-003', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const shelfDeep = await buildChain(app, 'shelf');
  const binDeep = await buildChain(app, 'bin');

  await app.bins.gotoCreate();
  const options = await app.bins.parentOptions();

  expect(options).toContain(/** @type {any} */ (binDeep).shelf.name);
  // The Shelf-deep shelf owns product assignment itself, so it can never have
  // bins beneath it.
  expect(options).not.toContain(shelfDeep.owner.name);
});

test('BIN-004 — the Shelf dropdown excludes Inactive shelves', meta({
  module: M, caseId: 'BIN-004', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const chain = await buildChain(app, 'bin');
  const aisleName = /** @type {any} */ (chain).aisle.name;
  const activeShelf = /** @type {any} */ (chain).shelf;
  const inactiveShelf = await createChild(app, 'shelf', aisleName);
  await app.shelves.setStatusOf(inactiveShelf.name, STATUS.inactive);

  await app.bins.gotoCreate();
  const options = await app.bins.parentOptions();

  expect(options).toContain(activeShelf.name);
  expect(options).not.toContain(inactiveShelf.name);
});

test('BIN-005 — the Shelf dropdown is scoped to the active Location', meta({
  module: M, caseId: 'BIN-005', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  const chainA = await buildChain(app, 'bin');
  const shelfInA = /** @type {any} */ (chainA).shelf;

  await app.floors.switchLocation(ENV.locationB);
  const chainB = await buildChain(app, 'bin');
  const shelfInB = /** @type {any} */ (chainB).shelf;

  await app.bins.gotoCreate();
  const options = await app.bins.parentOptions();
  expect(options).toContain(shelfInB.name);
  expect(options).not.toContain(shelfInA.name);
});

test('BIN-006 — duplicate Bin Code under the same Shelf is rejected', meta({
  module: M, caseId: 'BIN-006', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const chain = await buildChain(app, 'bin');
  const shelfName = /** @type {any} */ (chain).shelf.name;
  const duplicate = app.data.sublocation('bin', { code: chain.owner.code });

  await app.bins.create(duplicate, { parentName: shelfName });

  await expect(app.bins.errorToast().or(app.bins.fieldErrors().first())).toBeVisible();
  await app.bins.expectNotListed(duplicate.name);
});

test('BIN-007 — reassigning a Bin to another Shelf keeps its products and stock', meta({
  module: M, caseId: 'BIN-007', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 3);
  const chain = await buildChain(app, 'bin');
  const aisleName = /** @type {any} */ (chain).aisle.name;
  const bin = chain.owner;
  const otherShelf = await createChild(app, 'shelf', aisleName);

  await app.bins.openEdit(bin.name);
  await app.assignment.upload(await validUpcFile(upcs));
  await app.assignment.expectAssignedCount(3);
  const onHandBefore = await app.stockPosition.onHand(upcs[0]);

  await app.bins.openEdit(bin.name);
  await app.bins.selectParent(otherShelf.name);
  await app.bins.save();

  expect(await app.bins.cellText(bin.name, 'rowParent')).toContain(otherShelf.name);
  await app.bins.openEdit(bin.name);
  await app.assignment.expectAssignedCount(3);
  for (const upc of upcs) await app.assignment.expectAssigned(upc);
  expect(await app.stockPosition.onHand(upcs[0]), 'moving a container must not move stock').toBe(onHandBefore);
});

test('BIN-008 — deleting a Bin releases its products without moving stock', meta({
  module: M, caseId: 'BIN-008', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 2);
  const chain = await buildChain(app, 'bin');
  const bin = chain.owner;

  await app.bins.openEdit(bin.name);
  await app.assignment.upload(await validUpcFile(upcs));
  await app.assignment.expectAssignedCount(2);

  const before = [];
  for (const upc of upcs) before.push(await app.stockPosition.onHand(upc));

  await app.bins.delete(bin.name);
  await app.bins.expectNotListed(bin.name);

  // The products are released, not deleted, and the stock did not move.
  for (let i = 0; i < upcs.length; i += 1) {
    expect(await app.stockPosition.onHand(upcs[i]), `on-hand for ${upcs[i]} must be unchanged`).toBe(before[i]);
  }
  const otherBin = await createChild(app, 'bin', /** @type {any} */ (chain).shelf.name);
  await app.bins.openEdit(otherBin.name);
  await app.assignment.upload(await validUpcFile([upcs[0]]));
  await app.assignment.expectAssigned(upcs[0]);
});

test('BIN-009 — an Inactive Bin is excluded from new stock take scope', meta({
  module: M, caseId: 'BIN-009', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const chain = await buildChain(app, 'bin');
  const shelfName = /** @type {any} */ (chain).shelf.name;
  const activeBin = chain.owner;
  const inactiveBin = await createChild(app, 'bin', shelfName);

  await app.bins.setStatusOf(inactiveBin.name, STATUS.inactive);

  await app.stockTake.gotoCreate();
  const scope = await app.stockTake.scopeOptions();
  expect(scope).toContain(activeBin.name);
  expect(scope).not.toContain(inactiveBin.name);
});

test('BIN-010 — the Bin screen is unusable for a Shelf-deep Floor', meta({
  module: M, caseId: 'BIN-010', severity: 'high', priority: 'P2', tags: ['@needs-endpoints'],
}), async ({ app }) => {
  const chain = await buildChain(app, 'shelf');
  const shelf = chain.owner;
  const data = app.data.sublocation('bin');

  await app.bins.gotoCreate();
  expect(await app.bins.parentOptions()).not.toContain(shelf.name);

  const status = await app.bins.gotoCreateDirect({ parentId: shelf.code });
  if (status >= 200 && status < 300) {
    await expect(app.bins.loc('sub.bin.save')).toHaveCount(0);
  }

  const result = await app.api.post('api.bins', {
    name: data.name, code: data.code, shelf: shelf.name, status: STATUS.active,
  });
  expect(isRejected(result), `expected 4xx, got ${result.status}`).toBe(true);
  await app.bins.expectNotListed(data.name);
});

test('BIN-011 — the Bin owns product assignment in a Bin-deep floor', meta({
  module: M, caseId: 'BIN-011', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const chain = await buildChain(app, 'bin');

  await app.bins.openEdit(chain.owner.name);
  await app.bins.expectOwnsAssignment();
  // All four assignment methods, not just the panel shell.
  await expect(app.assignment.loc('assign.fileInput')).toBeAttached();
  await expect(app.assignment.loc('assign.brandSelect')).toBeVisible();
  await expect(app.assignment.loc('assign.categorySelect')).toBeVisible();
  await expect(app.assignment.loc('assign.departmentSelect')).toBeVisible();

  // And no ancestor exposes it.
  await app.shelves.openEdit(/** @type {any} */ (chain).shelf.name);
  await app.shelves.expectDoesNotOwnAssignment();
  await app.aisles.openEdit(/** @type {any} */ (chain).aisle.name);
  await app.aisles.expectDoesNotOwnAssignment();
  await app.floors.openEdit(chain.floor.name);
  await app.floors.expectDoesNotOwnAssignment();
});
