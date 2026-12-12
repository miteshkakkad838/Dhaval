// @ts-check
// tests/stock-take/05-deep-level.spec.js
// M5-DeepLevel — DL-001…DL-016. The visibility matrix and its enforcement.
//
// The highest-value module in the suite. Every claim the feature makes about
// Deep Level is asserted here, and the enforcement cases (DL-010…DL-012) are
// checked at three depths: menu, route, API. A UI that merely hides a control
// while the endpoint still accepts the write is the defect this feature shape
// invites, and it is invisible to any test that only clicks.

const { test, expect, meta } = require('../../src/fixtures/app');
const {
  DEEP_LEVEL_MATRIX,
  LEVELS,
  STATUS,
  CATALOGUE,
  data: catalogue,
  dataList,
} = require('../../src/config/testData');
const { validUpcFile } = require('../../src/utils/excel');
const { isRejected } = require('../../src/utils/api');
const { createFloor, buildChain, nonOwningLevels } = require('../../src/utils/hierarchy');

const M = 'M5-DeepLevel';

/** Parent of the level being attempted, taken from an already-built chain. */
function parentFor(chain, level) {
  const parents = { aisle: 'floor', shelf: 'aisle', bin: 'shelf' };
  return /** @type {any} */ (chain)[parents[level]];
}

/**
 * Assert that `level` cannot be created under `chain`, at all three depths.
 * The parent record may not exist for deeper levels — in that case only the UI
 * check applies, which is itself the assertion (the level is unreachable).
 */
async function expectLevelBlocked(app, chain, level) {
  const page = app.sub(level);
  const parent = parentFor(chain, level);

  // 1. UI — the parent is not offered on that screen.
  await page.gotoCreate();
  const options = await page.parentOptions();
  if (parent) {
    expect(options, `${level} must not offer ${parent.name} (Deep Level ${chain.deepLevel})`)
      .not.toContain(parent.name);
  }

  if (!parent) return; // no legal parent exists, so there is nothing to POST

  // 2. Route — a direct URL must not render a usable form. Only meaningful if
  // the create route can carry a parent; this app's cannot (the parent is
  // picked in the form), and the generic create page legitimately renders a
  // form for every *other* parent. Asserting on it would report a false
  // critical defect, so this depth is skipped here and left to DL-010, which
  // fails classifiably until the question of URL-forced parents is answered.
  if (page.createRouteTakesParent()) {
    const status = await page.gotoCreateDirect({ parentId: parent.code });
    if (status >= 200 && status < 300) {
      await expect(
        page.loc(`sub.${level}.save`),
        `direct URL to the ${level} create screen rendered a submittable form`,
      ).toHaveCount(0);
    }
  }

  // 3. API — the write is refused and nothing is created.
  const data = app.data.sublocation(level);
  const endpointKey = { aisle: 'api.aisles', shelf: 'api.shelves', bin: 'api.bins' }[level];
  const result = await app.api.post(endpointKey, {
    name: data.name,
    code: data.code,
    parent: parent.name,
    status: STATUS.active,
  });
  expect(
    isRejected(result),
    `POST ${endpointKey} for a Deep Level ${chain.deepLevel} floor returned ${result.status}; expected 4xx`,
  ).toBe(true);
  await page.expectNotListed(data.name);
}

test('DL-001 — Deep Level = Floor: no child levels at all', meta({
  module: M, caseId: 'DL-001', severity: 'critical', priority: 'P1', tags: ['@smoke'],
}), async ({ app }) => {
  const chain = await buildChain(app, 'floor');

  for (const level of DEEP_LEVEL_MATRIX.floor.blocked) {
    await expectLevelBlocked(app, chain, level);
  }
  // The floor itself owns assignment instead.
  await app.floors.openEdit(chain.floor.name);
  await app.floors.expectOwnsAssignment();
});

test('DL-002 — Deep Level = Aisle: Aisle usable, Shelf and Bin not', meta({
  module: M, caseId: 'DL-002', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const chain = await buildChain(app, 'aisle');

  await app.aisles.expectListed(chain.owner.name);
  for (const level of DEEP_LEVEL_MATRIX.aisle.blocked) {
    await expectLevelBlocked(app, chain, level);
  }
});

test('DL-003 — Deep Level = Shelf: Aisle and Shelf usable, Bin not', meta({
  module: M, caseId: 'DL-003', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const chain = await buildChain(app, 'shelf');

  await app.aisles.expectListed(/** @type {any} */ (chain).aisle.name);
  await app.shelves.expectListed(chain.owner.name);
  for (const level of DEEP_LEVEL_MATRIX.shelf.blocked) {
    await expectLevelBlocked(app, chain, level);
  }
});

test('DL-004 — Deep Level = Bin: all three child levels usable', meta({
  module: M, caseId: 'DL-004', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const chain = await buildChain(app, 'bin');

  await app.aisles.expectListed(/** @type {any} */ (chain).aisle.name);
  await app.shelves.expectListed(/** @type {any} */ (chain).shelf.name);
  await app.bins.expectListed(chain.owner.name);
  expect(DEEP_LEVEL_MATRIX.bin.blocked).toEqual([]);
});

for (const key of LEVELS) {
  const spec = DEEP_LEVEL_MATRIX[key];
  const caseId = { floor: 'DL-005', aisle: 'DL-006', shelf: 'DL-007', bin: 'DL-008' }[key];

  test(`${caseId} — product assignment lives on the ${spec.owner} when Deep Level = ${spec.deepLevel}`, meta({
    module: M, caseId, severity: 'critical', priority: 'P1',
  }), async ({ app }) => {
    const chain = await buildChain(app, key);

    await app.sub(chain.ownerLevel).openEdit(chain.owner.name);
    await app.sub(chain.ownerLevel).expectOwnsAssignment();
    await expect(app.assignment.loc('assign.fileInput')).toBeAttached();
    await expect(app.assignment.loc('assign.brandSelect')).toBeVisible();
    await expect(app.assignment.loc('assign.categorySelect')).toBeVisible();
    await expect(app.assignment.loc('assign.departmentSelect')).toBeVisible();

    for (const { level, data } of nonOwningLevels(chain)) {
      await app.sub(level).openEdit(data.name);
      await app.sub(level).expectDoesNotOwnAssignment();
    }
  });
}

test('DL-009 — exactly one level owns assignment, across the whole matrix', meta({
  module: M, caseId: 'DL-009', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  // The load-bearing assertion of the feature, checked in one pass over all
  // four hierarchies: zero owning levels is as broken as two.
  for (const key of LEVELS) {
    const chain = await buildChain(app, key);
    const owners = [];

    for (const level of chain.spec.chain) {
      const data = /** @type {any} */ (chain)[level];
      await app.sub(level).openEdit(data.name);
      if (await app.sub(level).assignmentPanel().count()) owners.push(level);
    }

    expect(owners, `Deep Level ${chain.deepLevel}: exactly one level must own assignment`)
      .toEqual([chain.spec.owner]);
  }
});

test('DL-010 — a direct URL to a disallowed child screen is rejected', meta({
  module: M, caseId: 'DL-010', severity: 'critical', priority: 'P1', tags: ['@needs-endpoints'],
}), async ({ app }) => {
  const chain = await buildChain(app, 'shelf');
  const shelf = chain.owner;

  const status = await app.bins.gotoCreateDirect({ parentId: shelf.code });

  // A rendered, submittable form is a defect even if the submit would later
  // fail — the rule must not be a hidden menu item.
  if (status >= 200 && status < 300) {
    await expect(
      app.bins.loc('sub.bin.save'),
      'bin create form rendered for a Shelf-deep floor',
    ).toHaveCount(0);
    await expect(app.bins.loc('app.permissionDenied')).toBeVisible();
  } else {
    expect([403, 404, 302, 301]).toContain(status);
  }
});

test('DL-011 — a direct API POST for a disallowed child level is rejected', meta({
  module: M, caseId: 'DL-011', severity: 'critical', priority: 'P1', tags: ['@needs-endpoints'],
}), async ({ app }) => {
  const chain = await buildChain(app, 'aisle');
  const aisle = chain.owner;
  const data = app.data.sublocation('shelf');

  const result = await app.api.post('api.shelves', {
    name: data.name, code: data.code, aisle: aisle.name, status: STATUS.active,
  });

  // A 2xx here is the single most damaging defect this module can find: it
  // means the hierarchy rule lives only in the front end.
  expect(isRejected(result), `POST api.shelves returned ${result.status}; expected 4xx`).toBe(true);
  // And the follow-up read proves nothing was written regardless of the status.
  await app.shelves.expectNotListed(data.name);
});

test('DL-012 — a direct API product assignment at a non-owning level is rejected', meta({
  module: M, caseId: 'DL-012', severity: 'critical', priority: 'P1', tags: ['@needs-endpoints'],
}), async ({ app }) => {
  const chain = await buildChain(app, 'bin');
  const shelf = /** @type {any} */ (chain).shelf;

  const result = await app.api.post('api.assignProducts', {
    sublocation: shelf.name,
    level: 'shelf',
    brands: [catalogue('CATALOGUE.brandA', CATALOGUE.brandA)],
  });

  expect(isRejected(result), `assignment at shelf level returned ${result.status}; expected 4xx`).toBe(true);

  await app.shelves.openEdit(shelf.name);
  await app.shelves.expectDoesNotOwnAssignment();
  await app.bins.openEdit(chain.owner.name);
  await app.assignment.expectAssignedCount(0);
});

test.fixme('DL-013 — deepening the Deep Level on a floor that has children', meta({
  module: M, caseId: 'DL-013', severity: 'critical', priority: 'P1',
  oq: 'OQ-2', assumes: 'Deepening (Aisle → Bin) is allowed, and products already assigned at the old owning level are migrated or flagged, never silently stranded',
}), async ({ app }) => {
  // ASSUMES (OQ-2): deepening is permitted. The part that must hold either way
  // is the fate of the existing aisle-level assignments — a product left at a
  // level that no longer owns assignment is invisible to every future count.
  const upcs = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs).slice(0, 2);

  const chain = await buildChain(app, 'aisle');
  await app.aisles.openEdit(chain.owner.name);
  await app.assignment.upload(await validUpcFile(upcs));
  await app.assignment.expectAssignedCount(2);

  await app.floors.openEdit(chain.floor.name);
  await app.floors.setDeepLevel('Bin');
  await app.floors.save();

  await expect(app.floors.successToast()).toBeVisible();
  expect(await app.floors.cellText(chain.floor.name, 'rowDeepLevel')).toContain('Bin');

  // Shelf becomes reachable, and the aisle keeps its identity.
  await app.shelves.gotoCreate();
  expect(await app.shelves.parentOptions()).toContain(chain.owner.name);
  await app.aisles.expectListed(chain.owner.name);

  // The aisle no longer owns assignment, so the app must say where the two
  // products went rather than dropping them.
  await app.aisles.openEdit(chain.owner.name);
  await app.aisles.expectDoesNotOwnAssignment();
});

test.fixme('DL-014 — shallowing the Deep Level on a floor that has descendants is blocked', meta({
  module: M, caseId: 'DL-014', severity: 'critical', priority: 'P1',
  oq: 'OQ-2', assumes: 'Bin → Floor is BLOCKED while descendants exist, with a message naming them',
}), async ({ app }) => {
  // ASSUMES (OQ-2): blocked. If it is allowed, the descendants and their
  // assignments must be visibly handled — vanished bins are a critical defect.
  const chain = await buildChain(app, 'bin');

  await app.floors.openEdit(chain.floor.name);
  await app.floors.setDeepLevel('Floor');
  await app.floors.save();

  await expect(app.floors.errorToast()).toBeVisible();
  expect(await app.floors.cellText(chain.floor.name, 'rowDeepLevel')).toContain('Bin');
  await app.aisles.expectListed(/** @type {any} */ (chain).aisle.name);
  await app.shelves.expectListed(/** @type {any} */ (chain).shelf.name);
  await app.bins.expectListed(chain.owner.name);
});

test('DL-015 — Deep Level survives an unrelated edit', meta({
  module: M, caseId: 'DL-015', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  const floors = [];
  for (const key of LEVELS) {
    const spec = DEEP_LEVEL_MATRIX[key];
    floors.push({ spec, data: await createFloor(app, spec.deepLevel) });
  }

  for (const { spec, data } of floors) {
    await app.floors.openEdit(data.name);
    await app.floors.fill('sub.floor.description', app.data.description('unrelated edit'));
    await app.floors.save();

    // An unrelated edit must never reset the field to a default.
    expect(await app.floors.cellText(data.name, 'rowDeepLevel')).toContain(spec.deepLevel);
    await app.floors.openEdit(data.name);
    expect(await app.floors.readDeepLevel()).toContain(spec.deepLevel);
  }
});

test('DL-016 — stock take execution shows only the relevant levels', meta({
  module: M, caseId: 'DL-016', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  // Asserted through the scope picker rather than the level picker: the level
  // list may legitimately be global (all four levels always offered), but the
  // records offered for a level must still respect each floor's Deep Level.
  for (const key of LEVELS) {
    const chain = await buildChain(app, key);

    for (const level of chain.spec.chain) {
      const record = /** @type {any} */ (chain)[level];
      await app.stockTake.gotoCreate();
      const levels = (await app.stockTake.availableLevels()).map((l) => l.toLowerCase());
      expect(levels, `Deep Level ${chain.deepLevel} should expose ${level}`).toContain(level);

      await app.stockTake.pickFromDropdown('stk.formLevelSelect', 'stk.formScopeOption', level);
      const scope = await app.stockTake.scopeOptions();
      expect(scope, `${record.name} should be countable at ${level} level`).toContain(record.name);
    }

    for (const blocked of chain.spec.blocked) {
      await app.stockTake.gotoCreate();
      const levels = (await app.stockTake.availableLevels()).map((l) => l.toLowerCase());
      if (!levels.includes(blocked)) continue; // level not offered at all — also correct

      await app.stockTake.pickFromDropdown('stk.formLevelSelect', 'stk.formScopeOption', blocked);
      const scope = await app.stockTake.scopeOptions();
      for (const level of chain.spec.chain) {
        const record = /** @type {any} */ (chain)[level];
        expect(scope, `a Deep Level ${chain.deepLevel} floor must expose nothing at ${blocked} level`)
          .not.toContain(record.name);
      }
    }
  }
});
