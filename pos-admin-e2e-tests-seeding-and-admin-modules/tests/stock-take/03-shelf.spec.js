// @ts-check
// tests/stock-take/03-shelf.spec.js
// M3-Shelf — SHF-001…SHF-011. Shelf CRUD and its dependency on Aisle.

const { test, expect, meta } = require('../../src/fixtures/app');
const { STATUS, ENV, LIMITS } = require('../../src/config/testData');
const { isRejected } = require('../../src/utils/api');
const { createFloor, createChild, buildChain } = require('../../src/utils/hierarchy');

const M = 'M3-Shelf';

test('SHF-001 — create a Shelf under a Shelf-deep hierarchy', meta({
  module: M, caseId: 'SHF-001', severity: 'critical', priority: 'P1', tags: ['@smoke'],
}), async ({ app }) => {
  const chain = await buildChain(app, 'shelf');

  await app.shelves.expectListed(chain.owner.name);
  expect(await app.shelves.cellText(chain.owner.name, 'rowParent')).toContain(
    /** @type {any} */ (chain).aisle.name,
  );
  expect(await app.shelves.cellText(chain.owner.name, 'rowCode')).toBe(chain.owner.code);
});

test('SHF-002 — Aisle is mandatory on a Shelf', meta({
  module: M, caseId: 'SHF-002', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const data = app.data.sublocation('shelf');

  await app.shelves.openCreateForm();
  await app.shelves.fill('sub.shelf.name', data.name);
  await app.shelves.fill('sub.shelf.code', data.code);
  await app.shelves.save();

  await expect(app.shelves.fieldErrors().first()).toBeVisible();
  await app.shelves.expectNotListed(data.name);
});

test('SHF-003 — the Aisle dropdown offers only aisles from Shelf-deep or Bin-deep floors', meta({
  module: M, caseId: 'SHF-003', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const aisleDeepFloor = await createFloor(app, 'Aisle');
  const shallowAisle = await createChild(app, 'aisle', aisleDeepFloor.name);

  const shelfDeepFloor = await createFloor(app, 'Shelf');
  const legalAisle = await createChild(app, 'aisle', shelfDeepFloor.name);

  await app.shelves.gotoCreate();
  const options = await app.shelves.parentOptions();

  expect(options).toContain(legalAisle.name);
  // Its floor's Deep Level stops at Aisle — that aisle owns product assignment
  // itself and can never hold shelves.
  expect(options).not.toContain(shallowAisle.name);
});

test('SHF-004 — the Aisle dropdown excludes Inactive aisles', meta({
  module: M, caseId: 'SHF-004', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const floor = await createFloor(app, 'Shelf');
  const active = await createChild(app, 'aisle', floor.name);
  const inactive = await createChild(app, 'aisle', floor.name);
  await app.aisles.setStatusOf(inactive.name, STATUS.inactive);

  await app.shelves.gotoCreate();
  const options = await app.shelves.parentOptions();

  expect(options).toContain(active.name);
  expect(options).not.toContain(inactive.name);
});

test('SHF-005 — the Aisle dropdown is scoped to the active Location', meta({
  module: M, caseId: 'SHF-005', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const floorA = await createFloor(app, 'Shelf');
  const aisleInA = await createChild(app, 'aisle', floorA.name);

  await app.floors.switchLocation(ENV.locationB);
  const floorB = await createFloor(app, 'Shelf');
  const aisleInB = await createChild(app, 'aisle', floorB.name);

  await app.shelves.gotoCreate();
  const options = await app.shelves.parentOptions();
  expect(options).toContain(aisleInB.name);
  expect(options).not.toContain(aisleInA.name);
});

test('SHF-006 — duplicate Shelf Code under the same Aisle is rejected', meta({
  module: M, caseId: 'SHF-006', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const chain = await buildChain(app, 'shelf');
  const aisleName = /** @type {any} */ (chain).aisle.name;
  const duplicate = app.data.sublocation('shelf', { code: chain.owner.code });

  await app.shelves.create(duplicate, { parentName: aisleName });

  await expect(app.shelves.errorToast().or(app.shelves.fieldErrors().first())).toBeVisible();
  await app.shelves.expectNotListed(duplicate.name);
});

test('SHF-007 — special characters and accents are stored verbatim', meta({
  module: M, caseId: 'SHF-007', severity: 'low', priority: 'P3',
}), async ({ app }) => {
  const chain = await buildChain(app, 'shelf');
  const aisleName = /** @type {any} */ (chain).aisle.name;
  const fancy = `AT-Shélf & Co. (A-1) #2 / 50% ${app.data.runToken}`;

  await app.shelves.create(app.data.sublocation('shelf', { name: fancy }), { parentName: aisleName });

  await app.shelves.expectListed(fancy);
  await app.shelves.openEdit(fancy);
  // Re-reading the form catches double-encoding, which a list view can hide.
  await expect(app.shelves.loc('sub.shelf.name')).toHaveValue(fancy);
  expect(fancy.length).toBeLessThanOrEqual(LIMITS.name);
});

test('SHF-008 — moving a Shelf to another Aisle takes its bins and preserves history', meta({
  module: M, caseId: 'SHF-008', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const chain = await buildChain(app, 'bin');
  const aisle1 = /** @type {any} */ (chain).aisle;
  const shelf = /** @type {any} */ (chain).shelf;
  const bin1 = /** @type {any} */ (chain).bin;
  const bin2 = await createChild(app, 'bin', shelf.name);
  const aisle2 = await createChild(app, 'aisle', chain.floor.name);

  await app.shelves.openEdit(shelf.name);
  await app.shelves.selectParent(aisle2.name);
  await app.shelves.save();

  expect(await app.shelves.cellText(shelf.name, 'rowParent')).toContain(aisle2.name);
  expect(await app.shelves.cellText(shelf.name, 'rowParent')).not.toContain(aisle1.name);
  // Both bins moved with the shelf rather than being stranded.
  for (const bin of [bin1, bin2]) {
    await app.bins.expectListed(bin.name);
    expect(await app.bins.cellText(bin.name, 'rowParent')).toContain(shelf.name);
  }
});

test.fixme('SHF-009 — deleting a Shelf that has Bins is blocked', meta({
  module: M, caseId: 'SHF-009', severity: 'critical', priority: 'P1',
  oq: 'OQ-5', assumes: 'Deleting a parent is BLOCKED while children exist, with a message naming the dependency',
}), async ({ app }) => {
  // ASSUMES (OQ-5): block, not cascade.
  const chain = await buildChain(app, 'bin');
  const shelf = /** @type {any} */ (chain).shelf;
  const bin1 = /** @type {any} */ (chain).bin;
  const bin2 = await createChild(app, 'bin', shelf.name);

  await app.shelves.delete(shelf.name);

  await expect(app.shelves.errorToast()).toBeVisible();
  await app.shelves.expectListed(shelf.name);
  await app.bins.expectListed(bin1.name);
  await app.bins.expectListed(bin2.name);
});

test('SHF-010 — an Inactive Shelf is excluded from the Bin dropdown', meta({
  module: M, caseId: 'SHF-010', severity: 'high', priority: 'P2',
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

test('SHF-011 — the Shelf screen is unusable for an Aisle-deep Floor', meta({
  module: M, caseId: 'SHF-011', severity: 'high', priority: 'P2', tags: ['@needs-endpoints'],
}), async ({ app }) => {
  const chain = await buildChain(app, 'aisle');
  const aisle = chain.owner;
  const data = app.data.sublocation('shelf');

  await app.shelves.gotoCreate();
  expect(await app.shelves.parentOptions()).not.toContain(aisle.name);

  const status = await app.shelves.gotoCreateDirect({ parentId: aisle.code });
  if (status >= 200 && status < 300) {
    await expect(app.shelves.loc('sub.shelf.save')).toHaveCount(0);
  }

  const result = await app.api.post('api.shelves', {
    name: data.name, code: data.code, aisle: aisle.name, status: STATUS.active,
  });
  expect(isRejected(result), `expected 4xx, got ${result.status}`).toBe(true);
  await app.shelves.expectNotListed(data.name);
});
