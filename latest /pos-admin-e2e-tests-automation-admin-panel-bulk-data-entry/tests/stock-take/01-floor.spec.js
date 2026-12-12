// @ts-check
// tests/stock-take/01-floor.spec.js
// M1-Floor — FLR-001…FLR-016. Floor CRUD, validation, status, deletion rules.

const { test, expect, meta } = require('../../src/fixtures/app');
const { STATUS, statusIs, LIMITS, ENV, CATALOGUE, dataList } = require('../../src/config/testData');
const { validUpcFile } = require('../../src/utils/excel');
const { createFloor, createChild } = require('../../src/utils/hierarchy');

const M = 'M1-Floor';

test('FLR-001 — create a Floor with Deep Level = Floor', meta({
  module: M, caseId: 'FLR-001', severity: 'critical', priority: 'P1', tags: ['@smoke'],
}), async ({ app }) => {
  const data = app.data.sublocation('floor');

  await app.floors.create(data, { deepLevel: 'Floor', status: STATUS.active });

  await expect(app.floors.successToast()).toBeVisible();
  await app.floors.expectListed(data.name);
  expect(await app.floors.cellText(data.name, 'rowCode')).toBe(data.code);
  expect(await app.floors.cellText(data.name, 'rowStatus')).toMatch(statusIs(STATUS.active));
  expect(await app.floors.cellText(data.name, 'rowDeepLevel')).toContain('Floor');
});

test('FLR-002 — every field persists, Deep Level = Bin', meta({
  module: M, caseId: 'FLR-002', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const data = app.data.sublocation('floor');

  await app.floors.create(data, { deepLevel: 'Bin', status: STATUS.active });
  await app.floors.openEdit(data.name);

  await expect(app.floors.loc('sub.floor.name')).toHaveValue(data.name);
  await expect(app.floors.loc('sub.floor.code')).toHaveValue(data.code);
  await expect(app.floors.loc('sub.floor.description')).toHaveValue(data.description);
  expect(await app.floors.readDeepLevel()).toContain('Bin');
});

test('FLR-003 — the list shows each floor its own Code, Status and Deep Level', meta({
  module: M, caseId: 'FLR-003', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  const floors = [];
  for (const deepLevel of /** @type {const} */ (['Floor', 'Aisle', 'Shelf', 'Bin'])) {
    floors.push({ deepLevel, data: await createFloor(app, deepLevel) });
  }

  for (const { deepLevel, data } of floors) {
    // A blank or defaulted Deep Level cell means the list is not reading the
    // field that drives the whole feature.
    expect(await app.floors.cellText(data.name, 'rowDeepLevel')).toContain(deepLevel);
    expect(await app.floors.cellText(data.name, 'rowCode')).toBe(data.code);
    expect(await app.floors.cellText(data.name, 'rowStatus')).toMatch(statusIs(STATUS.active));
  }
});

test('FLR-004 — mandatory fields are enforced', meta({
  module: M, caseId: 'FLR-004', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const data = app.data.sublocation('floor');

  await app.floors.openCreateForm();
  await app.floors.save();
  await expect(app.floors.fieldErrors().first()).toBeVisible();

  await app.floors.fill('sub.floor.name', data.name);
  await app.floors.save();
  await expect(app.floors.fieldErrors().first()).toBeVisible();

  await app.floors.fill('sub.floor.code', data.code);
  await app.floors.save(); // still no Deep Level
  await expect(app.floors.fieldErrors().first()).toBeVisible();

  // Nothing was created by any of the three rejected attempts.
  await app.floors.expectNotListed(data.name);
});

test('FLR-005 — duplicate Code in the same Location is rejected', meta({
  module: M, caseId: 'FLR-005', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const first = await createFloor(app, 'Floor');
  const second = app.data.sublocation('floor', { code: first.code });

  await app.floors.create(second, { deepLevel: 'Floor' });

  await expect(app.floors.errorToast().or(app.floors.fieldErrors().first())).toBeVisible();
  await app.floors.expectNotListed(second.name);
});

test.fixme('FLR-006 — the same Code is accepted in a different Location', meta({
  module: M, caseId: 'FLR-006', severity: 'high', priority: 'P2',
  oq: 'OQ-6', assumes: 'Code is unique per Location per level, so the same code is legal in LOCATION_B',
}), async ({ app }) => {
  // ASSUMES (OQ-6): uniqueness is scoped to the location. If Product says Code
  // is globally unique per tenant, invert this to expect a rejection.
  const first = await createFloor(app, 'Floor');

  await app.floors.switchLocation(ENV.locationB);
  const second = app.data.sublocation('floor', { code: first.code });
  await app.floors.create(second, { deepLevel: 'Floor' });

  await expect(app.floors.successToast()).toBeVisible();
  await app.floors.expectListed(second.name);
});

test('FLR-007 — a Name at the maximum length is accepted in full', meta({
  module: M, caseId: 'FLR-007', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  const maxName = app.data.ofLength(LIMITS.name);
  const data = app.data.sublocation('floor', { name: maxName });

  await app.floors.create(data, { deepLevel: 'Floor' });
  await app.floors.openEdit(maxName);

  // Stored in full — not silently truncated to fit a narrower column.
  await expect(app.floors.loc('sub.floor.name')).toHaveValue(maxName);
});

test('FLR-008 — a Name at maximum + 1 is rejected cleanly', meta({
  module: M, caseId: 'FLR-008', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  const overlong = app.data.ofLength(LIMITS.name + 1);
  const data = app.data.sublocation('floor', { name: overlong });

  const responses = [];
  app.page.on('response', (r) => responses.push(r.status()));

  await app.floors.create(data, { deepLevel: 'Floor' });

  const entered = await app.floors.loc('sub.floor.name').inputValue();
  if (entered.length === LIMITS.name) {
    // The input capped the entry — acceptable, and nothing overlong was stored.
    await app.floors.expectNotListed(overlong);
  } else {
    await expect(app.floors.fieldErrors().first().or(app.floors.errorToast())).toBeVisible();
    await app.floors.expectNotListed(overlong);
  }
  expect(responses.filter((s) => s >= 500), 'max+1 must never produce a 5xx').toEqual([]);
});

test('FLR-009 — leading and trailing whitespace is trimmed before validation', meta({
  module: M, caseId: 'FLR-009', severity: 'low', priority: 'P3',
}), async ({ app }) => {
  const base = app.data.sublocation('floor');
  const padded = { ...base, name: `  ${base.name}  `, code: `  ${base.code}  ` };

  await app.floors.create(padded, { deepLevel: 'Floor' });
  await app.floors.openEdit(base.name);

  await expect(app.floors.loc('sub.floor.name')).toHaveValue(base.name);
  await expect(app.floors.loc('sub.floor.code')).toHaveValue(base.code);

  // The trim must happen before the uniqueness check, not after storage.
  const collision = app.data.sublocation('floor', { code: base.code });
  await app.floors.create(collision, { deepLevel: 'Floor' });
  await expect(app.floors.errorToast().or(app.floors.fieldErrors().first())).toBeVisible();
});

test('FLR-010 — editing a Floor persists and leaves children pointing at it', meta({
  module: M, caseId: 'FLR-010', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const floor = await createFloor(app, 'Shelf');
  const aisle = await createChild(app, 'aisle', floor.name);
  const newName = `${floor.name}-EDITED`;
  const newDescription = app.data.description('edited');

  await app.floors.openEdit(floor.name);
  await app.floors.fill('sub.floor.name', newName);
  await app.floors.fill('sub.floor.description', newDescription);
  await app.floors.save();

  await app.floors.expectListed(newName);
  expect(await app.floors.cellText(newName, 'rowCode')).toBe(floor.code);
  expect(await app.floors.cellText(newName, 'rowDeepLevel')).toContain('Shelf');
  // The aisle followed the rename rather than being orphaned on the old name.
  expect(await app.aisles.cellText(aisle.name, 'rowParent')).toContain(newName);
});

test('FLR-011 — an Inactive Floor disappears from downstream pickers', meta({
  module: M, caseId: 'FLR-011', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const floor = await createFloor(app, 'Aisle');

  await app.floors.setStatusOf(floor.name, STATUS.inactive);

  await app.aisles.gotoCreate();
  expect(await app.aisles.parentOptions()).not.toContain(floor.name);

  await app.stockTake.gotoCreate();
  expect(await app.stockTake.scopeOptions()).not.toContain(floor.name);

  // Deactivation is not deletion — the floor is still on its own list.
  await app.floors.expectListed(floor.name);
  expect(await app.floors.cellText(floor.name, 'rowStatus')).toMatch(statusIs(STATUS.inactive));
});

test('FLR-012 — reactivating a Floor restores it everywhere', meta({
  module: M, caseId: 'FLR-012', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  const floor = await createFloor(app, 'Aisle');
  const aisle = await createChild(app, 'aisle', floor.name);

  await app.floors.setStatusOf(floor.name, STATUS.inactive);
  await app.floors.setStatusOf(floor.name, STATUS.active);

  await app.aisles.gotoCreate();
  expect(await app.aisles.parentOptions()).toContain(floor.name);
  // Its children survived the round trip.
  await app.aisles.expectListed(aisle.name);
});

test('FLR-013 — an empty Floor can be deleted', meta({
  module: M, caseId: 'FLR-013', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const floor = await createFloor(app, 'Aisle');

  await app.floors.delete(floor.name);

  await app.floors.expectNotListed(floor.name);
  await app.aisles.gotoCreate();
  expect(await app.aisles.parentOptions()).not.toContain(floor.name);
});

test.fixme('FLR-014 — deleting a Floor that has Aisles is blocked', meta({
  module: M, caseId: 'FLR-014', severity: 'critical', priority: 'P1',
  oq: 'OQ-5', assumes: 'Deleting a parent is BLOCKED while children exist, with a message naming the dependency',
}), async ({ app }) => {
  // ASSUMES (OQ-5): block, not cascade. If Product confirms a cascade, this
  // test inverts to assert the children are removed *and* that nothing is left
  // orphaned — a floor that vanishes leaving live aisles behind is critical
  // either way.
  const floor = await createFloor(app, 'Aisle');
  const aisleA = await createChild(app, 'aisle', floor.name);
  const aisleB = await createChild(app, 'aisle', floor.name);

  await app.floors.delete(floor.name);

  await expect(app.floors.errorToast()).toBeVisible();
  await app.floors.expectListed(floor.name);
  await app.aisles.expectListed(aisleA.name);
  await app.aisles.expectListed(aisleB.name);
});

test.fixme('FLR-015 — deleting a Floor that owns assigned products is blocked', meta({
  module: M, caseId: 'FLR-015', severity: 'critical', priority: 'P1',
  oq: 'OQ-5', assumes: 'Deletion is blocked while product assignments exist; if allowed, on-hand must not move',
}), async ({ app }) => {
  // ASSUMES (OQ-5): blocked. The non-negotiable half of this case is the
  // on-hand comparison: whatever the delete does to the container, it must not
  // move a single unit of stock.
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 2);

  const floor = await createFloor(app, 'Floor');
  await app.floors.openEdit(floor.name);
  await app.assignment.upload(await validUpcFile(upcs));
  await app.assignment.expectAssignedCount(2);

  const before = await app.stockPosition.onHand(upcs[0]);
  await app.floors.delete(floor.name);

  await expect(app.floors.errorToast()).toBeVisible();
  await app.floors.expectListed(floor.name);
  expect(await app.stockPosition.onHand(upcs[0]), 'deleting a container must never move stock').toBe(before);
});

test('FLR-016 — Floors are scoped to their Location', meta({
  module: M, caseId: 'FLR-016', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const floor = await createFloor(app, 'Aisle');

  await app.floors.switchLocation(ENV.locationB);
  await app.floors.expectNotListed(floor.name);

  // And it is not reachable by switching context either.
  await app.aisles.gotoCreate();
  expect(await app.aisles.parentOptions()).not.toContain(floor.name);
});
