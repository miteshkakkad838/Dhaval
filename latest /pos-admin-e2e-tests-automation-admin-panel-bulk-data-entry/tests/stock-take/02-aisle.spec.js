// @ts-check
// tests/stock-take/02-aisle.spec.js
// M2-Aisle — AIS-001…AIS-012. Aisle CRUD and its dependency on Floor.

const { test, expect, meta } = require('../../src/fixtures/app');
const { STATUS, ENV } = require('../../src/config/testData');
const { isRejected } = require('../../src/utils/api');
const { createFloor, createChild } = require('../../src/utils/hierarchy');

const M = 'M2-Aisle';

test('AIS-001 — create an Aisle under an Aisle-deep Floor', meta({
  module: M, caseId: 'AIS-001', severity: 'critical', priority: 'P1', tags: ['@smoke'],
}), async ({ app }) => {
  const floor = await createFloor(app, 'Aisle');
  const data = app.data.sublocation('aisle');

  await app.aisles.create(data, { parentName: floor.name, status: STATUS.active });

  await expect(app.aisles.successToast()).toBeVisible();
  await app.aisles.expectListed(data.name);
  expect(await app.aisles.cellText(data.name, 'rowParent')).toContain(floor.name);
  expect(await app.aisles.cellText(data.name, 'rowCode')).toBe(data.code);
});

test('AIS-002 — Floor is mandatory on an Aisle', meta({
  module: M, caseId: 'AIS-002', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const data = app.data.sublocation('aisle');

  await app.aisles.openCreateForm();
  await app.aisles.fill('sub.aisle.name', data.name);
  await app.aisles.fill('sub.aisle.code', data.code);
  await app.aisles.save();

  await expect(app.aisles.fieldErrors().first()).toBeVisible();
  await app.aisles.expectNotListed(data.name);
});

test('AIS-003 — the Floor dropdown offers only floors of Deep Level Aisle or deeper', meta({
  module: M, caseId: 'AIS-003', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const floorDeep = await createFloor(app, 'Floor');
  const aisleDeep = await createFloor(app, 'Aisle');
  const shelfDeep = await createFloor(app, 'Shelf');
  const binDeep = await createFloor(app, 'Bin');

  await app.aisles.gotoCreate();
  const options = await app.aisles.parentOptions();

  expect(options).toContain(aisleDeep.name);
  expect(options).toContain(shelfDeep.name);
  expect(options).toContain(binDeep.name);
  // A Floor-deep floor can never own an aisle. This is the whole point of M5,
  // asserted here at the point a user would actually hit it.
  expect(options).not.toContain(floorDeep.name);
});

test('AIS-004 — the Floor dropdown excludes Inactive floors', meta({
  module: M, caseId: 'AIS-004', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const active = await createFloor(app, 'Aisle');
  const inactive = await createFloor(app, 'Aisle');
  await app.floors.setStatusOf(inactive.name, STATUS.inactive);

  await app.aisles.gotoCreate();
  const options = await app.aisles.parentOptions();

  expect(options).toContain(active.name);
  expect(options).not.toContain(inactive.name);
});

test('AIS-005 — the Floor dropdown is scoped to the active Location', meta({
  module: M, caseId: 'AIS-005', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const inA = await createFloor(app, 'Aisle');

  await app.floors.switchLocation(ENV.locationB);
  const inB = await createFloor(app, 'Aisle');

  await app.aisles.gotoCreate();
  const optionsInB = await app.aisles.parentOptions();
  expect(optionsInB).toContain(inB.name);
  expect(optionsInB, 'no cross-location leakage').not.toContain(inA.name);

  await app.floors.switchLocation(ENV.locationA);
  await app.aisles.gotoCreate();
  const optionsInA = await app.aisles.parentOptions();
  expect(optionsInA).toContain(inA.name);
  expect(optionsInA).not.toContain(inB.name);
});

test('AIS-006 — duplicate Aisle Code under the same Floor is rejected', meta({
  module: M, caseId: 'AIS-006', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const floor = await createFloor(app, 'Aisle');
  const first = await createChild(app, 'aisle', floor.name);
  const second = app.data.sublocation('aisle', { code: first.code });

  await app.aisles.create(second, { parentName: floor.name });

  await expect(app.aisles.errorToast().or(app.aisles.fieldErrors().first())).toBeVisible();
  await app.aisles.expectNotListed(second.name);
});

test.fixme('AIS-007 — the same Aisle Code is accepted under a different Floor', meta({
  module: M, caseId: 'AIS-007', severity: 'medium', priority: 'P3',
  oq: 'OQ-6', assumes: 'Code is unique per Location per level, so two floors in one location cannot both hold code X',
}), async ({ app }) => {
  // ASSUMES (OQ-6): scope is location+level, which makes this a REJECTION.
  // This case is what actually pins the scope down: if the app accepts it, the
  // real scope is per-parent, and FLR-006 has to be re-read in that light.
  const floorA = await createFloor(app, 'Aisle');
  const floorB = await createFloor(app, 'Shelf');
  const first = await createChild(app, 'aisle', floorA.name);
  const second = app.data.sublocation('aisle', { code: first.code });

  await app.aisles.create(second, { parentName: floorB.name });

  await expect(app.aisles.errorToast().or(app.aisles.fieldErrors().first())).toBeVisible();
  await app.aisles.expectNotListed(second.name);
});

test('AIS-008 — reassigning an Aisle to another legal Floor takes its shelves with it', meta({
  module: M, caseId: 'AIS-008', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const floorA = await createFloor(app, 'Shelf');
  const floorB = await createFloor(app, 'Shelf');
  const aisle = await createChild(app, 'aisle', floorA.name);
  const shelf1 = await createChild(app, 'shelf', aisle.name);
  const shelf2 = await createChild(app, 'shelf', aisle.name);

  await app.aisles.openEdit(aisle.name);
  await app.aisles.selectParent(floorB.name);
  await app.aisles.save();

  expect(await app.aisles.cellText(aisle.name, 'rowParent')).toContain(floorB.name);
  // Both shelves moved with the aisle. A shelf still pointing at floorA — or
  // gone entirely — is orphaned data.
  for (const shelf of [shelf1, shelf2]) {
    await app.shelves.expectListed(shelf.name);
    expect(await app.shelves.cellText(shelf.name, 'rowParent')).toContain(aisle.name);
  }
});

test('AIS-009 — an Aisle cannot be reassigned to a shallower Floor', meta({
  module: M, caseId: 'AIS-009', severity: 'critical', priority: 'P1', tags: ['@needs-endpoints'],
}), async ({ app }) => {
  const aisleDeep = await createFloor(app, 'Aisle');
  const floorDeep = await createFloor(app, 'Floor');
  const aisle = await createChild(app, 'aisle', aisleDeep.name);

  // 1. The UI must not offer it.
  await app.aisles.openEdit(aisle.name);
  expect(await app.aisles.parentOptions()).not.toContain(floorDeep.name);

  // 2. And the server must refuse it even when asked directly.
  const result = await app.api.patch('api.aisles', { name: aisle.name, floor: floorDeep.name });
  expect(isRejected(result), `expected 4xx, got ${result.status}`).toBe(true);

  expect(await app.aisles.cellText(aisle.name, 'rowParent')).toContain(aisleDeep.name);
});

test('AIS-010 — an Inactive Aisle is excluded from the Shelf dropdown', meta({
  module: M, caseId: 'AIS-010', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const floor = await createFloor(app, 'Shelf');
  const active = await createChild(app, 'aisle', floor.name);
  const inactive = await createChild(app, 'aisle', floor.name);
  const shelfUnderInactive = await createChild(app, 'shelf', inactive.name);

  await app.aisles.setStatusOf(inactive.name, STATUS.inactive);

  await app.shelves.gotoCreate();
  const options = await app.shelves.parentOptions();
  expect(options).toContain(active.name);
  expect(options).not.toContain(inactive.name);

  // Existing shelves under the deactivated aisle are untouched.
  await app.shelves.expectListed(shelfUnderInactive.name);
});

test.fixme('AIS-011 — deleting an Aisle that has Shelves is blocked', meta({
  module: M, caseId: 'AIS-011', severity: 'critical', priority: 'P1',
  oq: 'OQ-5', assumes: 'Deleting a parent is BLOCKED while children exist, with a message naming the dependency',
}), async ({ app }) => {
  // ASSUMES (OQ-5): block, not cascade.
  const floor = await createFloor(app, 'Shelf');
  const aisle = await createChild(app, 'aisle', floor.name);
  const shelf1 = await createChild(app, 'shelf', aisle.name);
  const shelf2 = await createChild(app, 'shelf', aisle.name);

  await app.aisles.delete(aisle.name);

  await expect(app.aisles.errorToast()).toBeVisible();
  await app.aisles.expectListed(aisle.name);
  await app.shelves.expectListed(shelf1.name);
  await app.shelves.expectListed(shelf2.name);
});

test('AIS-012 — the Aisle screen is unusable for a Floor-deep Floor', meta({
  module: M, caseId: 'AIS-012', severity: 'high', priority: 'P2', tags: ['@needs-endpoints'],
}), async ({ app }) => {
  const floorDeep = await createFloor(app, 'Floor');
  const data = app.data.sublocation('aisle');

  // 1. UI: not selectable.
  await app.aisles.gotoCreate();
  expect(await app.aisles.parentOptions()).not.toContain(floorDeep.name);

  // 2. Route: a direct URL must not render a usable form.
  const status = await app.aisles.gotoCreateDirect({ parentId: floorDeep.code });
  if (status >= 200 && status < 300) {
    await expect(app.aisles.loc('sub.aisle.save')).toHaveCount(0);
  }

  // 3. API: the write itself is refused, and nothing is created.
  const result = await app.api.post('api.aisles', {
    name: data.name, code: data.code, floor: floorDeep.name, status: STATUS.active,
  });
  expect(isRejected(result), `expected 4xx, got ${result.status}`).toBe(true);
  await app.aisles.expectNotListed(data.name);
});
