// @ts-check
// tests/stock-take/00-harness.spec.js
//
// Harness self-check — proof that the scaffold works, without touching the app.
//
// Not a feature test: it needs no browser, no credentials and no server, so it
// runs in its own `harness` project with no dependency on `setup`. Its job is
// to prove four things before P2 writes 139 specs against them:
//
//   1. The sel() guard fails fast and legibly on an unfilled selector — and on
//      an unknown key, which in JavaScript is a typo the compiler no longer
//      catches for us.
//   2. meta() enforces the annotation convention the reporter depends on.
//   3. The Deep Level matrix is internally consistent — exactly one owning
//      level per floor, and usable + blocked covering every child level.
//   4. The data factory and Excel builder do what the specs will assume.
//
// It also prints the P3 worklist. Run:  npm run st:harness

const { test, expect } = require('@playwright/test');
const {
  sel,
  route,
  endpoint,
  isConfigured,
  pendingSelectors,
  pendingRoutes,
  pendingEndpoints,
  selectorCount,
  SELECTOR_ERROR,
} = require('../../src/config/selectors');
const {
  DEEP_LEVEL_MATRIX,
  LEVELS,
  PARENT_OF,
  assertLevel,
  data,
  count,
  pendingCatalogue,
  DATA_ERROR,
  CATALOGUE,
} = require('../../src/config/testData');
const { meta, MODULE_PREFIX, MODULES } = require('../../src/fixtures/app');
const { factory, isAutomationRecord } = require('../../src/utils/dataFactory');
const {
  validUpcFile,
  duplicateUpcFile,
  readSheetRows,
  cleanupFixtures,
} = require('../../src/utils/excel');
const { toNumber } = require('../../src/pages/StockTakePage');

test.afterAll(() => cleanupFixtures());

test('harness: sel() fails fast on an unconfigured selector', () => {
  // Taken from the live pending list rather than hard-coded: as P3 fills keys
  // in, this test keeps testing the guard instead of going stale and red.
  const pending = pendingSelectors();
  expect(pending.length, 'P3 is complete — retire this assertion').toBeGreaterThan(0);
  const key = pending[0];

  expect(() => sel(key)).toThrow(new RegExp(SELECTOR_ERROR));
  // The message must name the key and the fix, or it is no better than a timeout.
  expect(() => sel(key)).toThrow(new RegExp(key.replace(/\./g, '\\.')));
  expect(() => sel(key)).toThrow(/src\/config\/selectors\.js/);
  expect(isConfigured(key)).toBe(false);

  // And a key that P3 has filled in resolves instead of throwing.
  expect(isConfigured('login.username')).toBe(true);
  expect(sel('login.username')).toBe('[name="username"]');
});

test('harness: sel() rejects an unknown key rather than returning undefined', () => {
  // Without a compiler, this typo is the most likely selector mistake, and it
  // must not surface as "cannot read properties of undefined" further down.
  expect(() => sel('sub.floor.nmae')).toThrow(/unknown selector key/);
  expect(() => sel('sub.floor.nmae')).toThrow(/Did you mean/);
});

test('harness: route() and endpoint() carry the same guard', () => {
  const pendingRoute = pendingRoutes()[0];
  if (pendingRoute) expect(() => route(pendingRoute)).toThrow(new RegExp(SELECTOR_ERROR));

  const pendingEndpoint = pendingEndpoints()[0];
  if (pendingEndpoint) expect(() => endpoint(pendingEndpoint)).toThrow(new RegExp(SELECTOR_ERROR));

  expect(() => route('route.nope')).toThrow(/unknown route key/);
  // A configured route resolves, and :params are substituted.
  expect(route('route.floors')).toBe('/admin/floors');
  expect(route('route.floorEdit', { id: 42 })).toBe('/admin/floors/42/edit');
});

test('harness: data() fails fast on an unconfigured catalogue value', () => {
  expect(() => data('CATALOGUE.brandA', CATALOGUE.brandA)).toThrow(new RegExp(DATA_ERROR));
  expect(() => count('brandAProducts', -1)).toThrow(new RegExp(DATA_ERROR));
  expect(count('filled', 7)).toBe(7);
});

test('harness: assertLevel() rejects a bad level', () => {
  expect(assertLevel('bin')).toBe('bin');
  expect(() => assertLevel('shelfs')).toThrow(/Unknown sublocation level/);
});

test('harness: meta() enforces the annotation convention', () => {
  const details = meta({
    module: 'M1-Floor',
    caseId: 'FLR-001',
    severity: 'critical',
    priority: 'P1',
    tags: ['@smoke'],
  });

  expect(details.tag).toEqual(['@P1', '@smoke']);
  expect(details.annotation).toEqual(
    expect.arrayContaining([
      { type: 'module', description: 'M1-Floor' },
      { type: 'caseId', description: 'FLR-001' },
      { type: 'severity', description: 'critical' },
      { type: 'priority', description: 'P1' },
    ]),
  );

  // A caseId in the wrong module would land in the wrong row of the report.
  expect(() =>
    meta({ module: 'M1-Floor', caseId: 'AIS-001', severity: 'high', priority: 'P2' }),
  ).toThrow(/does not match module/);

  // Severity and priority are free strings in JS — so meta() checks them.
  expect(() =>
    meta({ module: 'M1-Floor', caseId: 'FLR-002', severity: 'blocker', priority: 'P1' }),
  ).toThrow(/severity "blocker"/);
  expect(() =>
    meta({ module: 'M1-Floor', caseId: 'FLR-002', severity: 'high', priority: 'P0' }),
  ).toThrow(/priority "P0"/);

  // An open question with no stated assumption defeats the point of fixme.
  expect(() =>
    meta({
      module: 'M6-Products',
      caseId: 'PA-012',
      severity: 'critical',
      priority: 'P1',
      oq: 'OQ-1',
    }),
  ).toThrow(/records no assumption/);

  const withOq = meta({
    module: 'M6-Products',
    caseId: 'PA-012',
    severity: 'critical',
    priority: 'P1',
    oq: 'OQ-1',
    assumes: 'Brand + Category is an AND (intersection)',
  });
  expect(withOq.annotation).toEqual(
    expect.arrayContaining([{ type: 'openQuestion', description: 'OQ-1' }]),
  );
});

test('harness: every module has a case-ID prefix the reporter can group by', () => {
  expect(Object.keys(MODULE_PREFIX).sort()).toEqual([...MODULES].sort());
  const prefixes = Object.values(MODULE_PREFIX);
  expect(new Set(prefixes).size).toBe(prefixes.length);
});

test('harness: the Deep Level matrix is internally consistent', () => {
  const childLevels = LEVELS.filter((l) => l !== 'floor');

  for (const level of LEVELS) {
    const spec = DEEP_LEVEL_MATRIX[level];

    // Exactly one level owns product assignment, and it is this one.
    expect(spec.owner).toBe(level);

    // usable + blocked together account for every child level, with no overlap.
    expect([...spec.usable, ...spec.blocked].sort()).toEqual([...childLevels].sort());
    expect(spec.usable.filter((l) => spec.blocked.includes(l))).toEqual([]);

    // The owning level is never one the same floor blocks.
    expect(spec.blocked).not.toContain(spec.owner);

    // The chain runs floor → … → owner, each link the parent of the next.
    expect(spec.chain[0]).toBe('floor');
    expect(spec.chain[spec.chain.length - 1]).toBe(spec.owner);
    for (let i = 1; i < spec.chain.length; i += 1) {
      expect(PARENT_OF[spec.chain[i]]).toBe(spec.chain[i - 1]);
    }
  }
});

test('harness: the data factory produces unique AT- prefixed names', () => {
  const names = Array.from({ length: 200 }, () => factory.name('bin'));
  expect(new Set(names).size).toBe(names.length);
  expect(names.every(isAutomationRecord)).toBe(true);

  const codes = Array.from({ length: 200 }, () => factory.code('floor'));
  expect(new Set(codes).size).toBe(codes.length);
  expect(codes.every((c) => c.length <= 20)).toBe(true);

  expect(factory.ofLength(100)).toHaveLength(100);
  expect(factory.sublocation('shelf').name).toMatch(/^AT-SHF-/);
});

test('harness: the ExcelJS builder writes readable UPC files', async () => {
  const upcs = ['0111111111111', '0222222222222', '0333333333333'];
  const file = await validUpcFile(upcs);
  const rows = await readSheetRows(file);

  expect(rows[0]).toEqual(['UPC', 'Quantity']);
  expect(rows).toHaveLength(upcs.length + 1);
  expect(rows.slice(1).map((r) => r[0])).toEqual(upcs);

  const dupFile = await duplicateUpcFile(upcs[0], 3, upcs[1]);
  const dupRows = await readSheetRows(dupFile);
  expect(dupRows).toHaveLength(5); // header + 3 duplicates + 1 other
});

test('harness: variance parsing keeps the sign', () => {
  expect(toNumber('-3')).toBe(-3);
  expect(toNumber('+3')).toBe(3);
  expect(toNumber('1,250')).toBe(1250);
  expect(toNumber('(3)')).toBe(-3); // accounting-style negative
  expect(toNumber('0')).toBe(0);
  expect(Number.isNaN(toNumber('—'))).toBe(true);
});

test('harness: report the P3 worklist', () => {
  const selectors = pendingSelectors();
  const routes = pendingRoutes();
  const endpoints = pendingEndpoints();
  const catalogue = pendingCatalogue();

  console.log(
    [
      '',
      '  P3 worklist:',
      `    selectors : ${selectors.length}/${selectorCount()} unfilled`,
      `    routes    : ${routes.length} unfilled`,
      `    endpoints : ${endpoints.length} unfilled`,
      `    catalogue : ${catalogue.length} unfilled  (${catalogue.join(', ')})`,
      '',
    ].join('\n'),
  );

  // Everything starts as a placeholder — that is the P1 contract, and this
  // assertion is what tells us when P3 is genuinely finished.
  expect(selectors.length).toBeGreaterThan(0);
  expect(selectorCount()).toBeGreaterThan(100);
});
