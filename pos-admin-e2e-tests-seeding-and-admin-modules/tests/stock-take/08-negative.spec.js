// @ts-check
// tests/stock-take/08-negative.spec.js
// M8-Negative — NEG-001…NEG-016. Validation, boundaries, injection, permissions.
//
// The recurring assertion in this file is "a 4xx, never a 5xx". Bad input
// should be refused, not crash the server, and a 500 is a defect even when the
// input was absurd.

const { test, expect, meta, App } = require('../../src/fixtures/app');
const {
  PAYLOADS,
  LIMITS,
  STATUS,
  ENV,
  XSS_MARKER,
  longText,
  requireAccount,
} = require('../../src/config/testData');
const { isRejected, isServerError } = require('../../src/utils/api');
const { oversizeFile, traversalNamedFile, cleanupFixtures } = require('../../src/utils/excel');
const { createFloor, buildChain, openOwner } = require('../../src/utils/hierarchy');

const M = 'M8-Negative';

test.afterAll(() => cleanupFixtures());

/** Collect every response status seen during a test, for the "never a 500" checks. */
function watchStatuses(app) {
  const statuses = [];
  app.page.on('response', (r) => statuses.push(r.status()));
  return statuses;
}

test('NEG-001 — a script payload is stored as text, never executed', meta({
  module: M, caseId: 'NEG-001', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  let dialogFired = false;
  app.page.on('dialog', async (d) => {
    dialogFired = true;
    await d.dismiss();
  });

  const name = app.data.payloadName(PAYLOADS.xss);
  await app.floors.create(app.data.sublocation('floor', { name }), { deepLevel: 'Floor' });

  // Every surface the payload reaches: list, form, and a count-sheet path.
  await app.floors.expectListed(name);
  await app.floors.openEdit(name);
  await expect(app.floors.loc('sub.floor.name')).toHaveValue(name);

  // The DOM must contain escaped text, not an injected element.
  const injected = await app.page.locator('script:has-text("' + XSS_MARKER + '")').count();
  expect(injected, 'the payload was parsed as markup, not stored as text').toBe(0);
  expect(dialogFired, 'a stored script payload must never execute').toBe(false);
});

test('NEG-002 — a SQL-style payload is stored as a literal', meta({
  module: M, caseId: 'NEG-002', severity: 'critical', priority: 'P1',
}), async ({ app }) => {
  const survivor = await createFloor(app, 'Floor');
  const attack = app.data.sublocation('floor', { code: PAYLOADS.sqli.slice(0, LIMITS.code) });

  await app.floors.create(attack, { deepLevel: 'Floor' });

  // Either a clean validation rejection or a literal store — both are fine.
  // What is not fine is the other floor disappearing or the list breaking.
  await app.floors.expectListed(survivor.name);
  await app.floors.gotoList();
  await expect(app.floors.loc('sub.floor.row').first()).toBeVisible();
});

test('NEG-003 — unicode, emoji and RTL text round-trip intact', meta({
  module: M, caseId: 'NEG-003', severity: 'low', priority: 'P3',
}), async ({ app }) => {
  const chain = await buildChain(app, 'bin');
  const names = [
    `${PAYLOADS.unicodeCjk}-${app.data.runToken}`,
    `${PAYLOADS.unicodeRtl}-${app.data.runToken}`,
    `${PAYLOADS.emoji}-${app.data.runToken}`,
  ];

  for (const name of names) {
    await app.bins.create(app.data.sublocation('bin', { name }), {
      parentName: /** @type {any} */ (chain).shelf.name,
    });
    await app.bins.expectListed(name);
    await app.bins.openEdit(name);
    // No mojibake, no "??", no truncation mid-character.
    await expect(app.bins.loc('sub.bin.name')).toHaveValue(name);
  }
});

test('NEG-004 — whitespace-only input is rejected', meta({
  module: M, caseId: 'NEG-004', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  await app.floors.openCreateForm();
  await app.floors.fill('sub.floor.name', PAYLOADS.whitespaceOnly);
  await app.floors.fill('sub.floor.code', PAYLOADS.whitespaceOnly);
  await app.floors.setDeepLevel('Floor');
  await app.floors.save();

  // An invisible record is worse than no record.
  await expect(app.floors.fieldErrors().first()).toBeVisible();
  await app.floors.gotoList();
  await expect(app.floors.loc('sub.floor.row').filter({ hasText: /^\s*$/ })).toHaveCount(0);
});

test('NEG-005 — a 10,000-character Description never produces a 500', meta({
  module: M, caseId: 'NEG-005', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const statuses = watchStatuses(app);
  const data = app.data.sublocation('floor', { description: longText(LIMITS.oversizeText) });

  await app.floors.create(data, { deepLevel: 'Floor' });

  expect(statuses.filter(isFiveHundred), 'oversized input must give a 4xx, never a 5xx').toEqual([]);
  const stored = await app.floors.row(data.name).count();
  if (stored) {
    // If it saved, it must not have silently truncated and reported success.
    await app.floors.openEdit(data.name);
    const value = await app.floors.loc('sub.floor.description').inputValue();
    expect(value.length, 'a silent truncation presented as success is a defect')
      .toBe(LIMITS.oversizeText);
  } else {
    await expect(app.floors.fieldErrors().first().or(app.floors.errorToast())).toBeVisible();
  }
});

function isFiveHundred(status) {
  return status >= 500;
}

test('NEG-006 — double-clicking Save creates exactly one record', meta({
  module: M, caseId: 'NEG-006', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const data = app.data.sublocation('floor');

  await app.floors.openCreateForm();
  await app.floors.fillForm(data, { deepLevel: 'Floor' });
  await app.floors.saveButton().dblclick();

  await app.floors.gotoList();
  await app.floors.search(data.name);
  // Two records would also break Code uniqueness, so this is two defects in one.
  await expect(app.floors.row(data.name)).toHaveCount(1);
});

test('NEG-007 — browser Back after save does not resubmit', meta({
  module: M, caseId: 'NEG-007', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  const data = app.data.sublocation('floor');
  await app.floors.create(data, { deepLevel: 'Floor' });

  await app.page.goBack();
  const saveVisible = await app.floors.saveButton().isVisible().catch(() => false);
  if (saveVisible) await app.floors.save();

  await app.floors.gotoList();
  await app.floors.search(data.name);
  await expect(app.floors.row(data.name)).toHaveCount(1);
});

test('NEG-008 — a session timeout mid-form leaves no partial record', meta({
  module: M, caseId: 'NEG-008', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const data = app.data.sublocation('floor');

  await app.floors.openCreateForm();
  await app.floors.fillForm(data, { deepLevel: 'Floor' });
  await app.page.context().clearCookies(); // simulate expiry mid-form
  await app.floors.save();

  await expect(app.page).toHaveURL(/login|signin|auth/i);

  await app.login.loginAndVerify(ENV.username, ENV.password);
  await app.floors.expectNotListed(data.name);
});

test('NEG-009 — another location\'s record is not reachable by direct URL', meta({
  module: M, caseId: 'NEG-009', severity: 'critical', priority: 'P1', tags: ['@needs-endpoints'],
}), async ({ app }) => {
  await app.floors.switchLocation(ENV.locationB);
  const foreign = await createFloor(app, 'Aisle');
  await app.floors.switchLocation(ENV.locationA);

  const status = await app.floors.gotoEditDirect(foreign.code);

  if (status >= 200 && status < 300) {
    // Rendering it read-only is acceptable; offering a Save is not.
    await expect(
      app.floors.saveButton(),
      "another location's record must not be editable from this context",
    ).toHaveCount(0);
  } else {
    expect([403, 404, 302]).toContain(status);
  }

  const api = await app.api.patch('api.floors', { id: foreign.code, name: 'AT-TAMPERED' });
  expect(isRejected(api), `cross-location PATCH returned ${api.status}; expected 4xx`).toBe(true);
});

test('NEG-010 — a user without Account setup permission cannot reach Sublocations', meta({
  module: M, caseId: 'NEG-010', severity: 'critical', priority: 'P1',
  tags: ['@needs-account', '@needs-endpoints'],
}), async ({ browser }) => {
  const account = requireAccount('noperm');
  const context = await browser.newContext();
  const page = await context.newPage();
  const app = new App(page);

  await app.login.loginAndVerify(account.username, account.password);

  // Menu hidden…
  await expect(app.floors.loc('nav.sublocations')).toHaveCount(0);

  // …URL refused…
  const status = await app.floors.gotoCreateDirect();
  if (status >= 200 && status < 300) {
    await expect(app.floors.loc('app.permissionDenied')).toBeVisible();
    await expect(app.floors.saveButton()).toHaveCount(0);
  } else {
    expect([403, 404, 302]).toContain(status);
  }

  // …and the API refuses too, which is the check that actually matters.
  const data = app.data.sublocation('floor');
  const result = await app.api.post('api.floors', {
    name: data.name, code: data.code, deepLevel: 'Floor', status: STATUS.active,
  });
  expect(result.status, `unauthorised POST returned ${result.status}; expected 403`).toBe(403);

  await context.close();
});

test('NEG-011 — unauthenticated API access is refused', meta({
  module: M, caseId: 'NEG-011', severity: 'high', priority: 'P1', tags: ['@needs-endpoints'],
}), async ({ browser }) => {
  // A clean context: no storage state, no cookies, no session.
  const context = await browser.newContext({ storageState: undefined });
  const page = await context.newPage();
  const app = new App(page);

  const read = await app.api.get('api.floors');
  expect([401, 403, 302]).toContain(read.status);
  expect(read.text, 'an unauthenticated read must not leak data').not.toMatch(/"data"\s*:\s*\[/);

  const data = app.data.sublocation('floor');
  const write = await app.api.post('api.floors', { name: data.name, code: data.code });
  expect([401, 403, 302]).toContain(write.status);

  await context.close();
});

test('NEG-012 — an aborted save leaves no half-written record', meta({
  module: M, caseId: 'NEG-012', severity: 'high', priority: 'P1',
}), async ({ app }) => {
  const data = app.data.sublocation('floor');

  await app.floors.openCreateForm();
  await app.floors.fillForm(data, { deepLevel: 'Floor' });

  // Kill the write mid-flight.
  await app.page.route('**/*', (routeCall) => {
    const request = routeCall.request();
    if (request.method() === 'POST') return routeCall.abort('failed');
    return routeCall.continue();
  });
  await app.floors.save();
  await app.page.unroute('**/*');

  await expect(app.floors.errorToast().or(app.floors.saveButton())).toBeVisible();
  // A record that exists despite the failed request means the write is not atomic.
  await app.floors.expectNotListed(data.name);
});

test.fixme('NEG-013 — the Code charset rule is enforced consistently', meta({
  module: M, caseId: 'NEG-013', severity: 'medium', priority: 'P3',
  oq: 'OQ-14', assumes: 'Code accepts A-Z, 0-9, dash and underscore only, and the API applies the same rule as the UI',
}), async ({ app }) => {
  // ASSUMES (OQ-14): a restricted charset. Whatever the real rule is, the UI
  // and the API must apply the SAME one — a value the form refuses but the
  // endpoint accepts is the defect worth finding here.
  const rejected = [
    PAYLOADS.codeWithSpace,
    PAYLOADS.codeWithSlash,
    PAYLOADS.codeWithUnicode,
    PAYLOADS.codeLeadingDash,
  ];

  for (const code of rejected) {
    const data = app.data.sublocation('floor', { code });
    await app.floors.create(data, { deepLevel: 'Floor' });
    await expect(app.floors.fieldErrors().first().or(app.floors.errorToast())).toBeVisible();
    await app.floors.expectNotListed(data.name);

    const api = await app.api.post('api.floors', {
      name: data.name, code, deepLevel: 'Floor', status: STATUS.active,
    });
    expect(isRejected(api), `the API accepted code "${code}" that the UI refused`).toBe(true);
  }
});

test('NEG-014 — an absurd counted quantity is handled without a 500', meta({
  module: M, caseId: 'NEG-014', severity: 'medium', priority: 'P2',
}), async ({ app }) => {
  const statuses = watchStatuses(app);
  const { CATALOGUE, dataList } = require('../../src/config/testData');
  const { validUpcFile } = require('../../src/utils/excel');
  const upc = dataList('CATALOGUE.validUpcs', CATALOGUE.validUpcs)[0];

  const chain = await buildChain(app, 'bin');
  await openOwner(app, chain);
  await app.assignment.upload(await validUpcFile([upc]));

  const name = app.data.stockTakeName();
  await app.stockTake.create({ level: 'bin', scope: [chain.owner.name], name });
  await app.stockTake.open(name);

  for (const value of [PAYLOADS.hugeNumber, PAYLOADS.scientificNumber]) {
    await app.stockTake.enterCount(upc, value);
    await app.stockTake.saveDraft();

    const stored = await app.stockTake.counted(upc);
    // Either refused, or stored and displayed faithfully — never overflowed to
    // a negative or a truncated number.
    if (stored) expect(Number(stored)).toBeGreaterThanOrEqual(0);
  }
  expect(statuses.filter(isFiveHundred), 'an absurd quantity must not 500').toEqual([]);
});

test('NEG-015 — oversized and traversal-named uploads are refused', meta({
  module: M, caseId: 'NEG-015', severity: 'high', priority: 'P2',
}), async ({ app }) => {
  const statuses = watchStatuses(app);
  const chain = await buildChain(app, 'bin');
  await openOwner(app, chain);

  await app.assignment.upload(oversizeFile(LIMITS.oversizeFileMb + 1));
  await expect(app.assignment.uploadError()).toBeVisible();

  const traversal = await traversalNamedFile(['0000000000001']);
  await app.assignment.upload(traversal);
  const body = await app.page.content();
  expect(body, 'a traversal path must never be reflected back').not.toContain('../../etc/passwd');
  expect(statuses.filter(isFiveHundred)).toEqual([]);
});

test('NEG-016 — a concurrent edit does not silently revert the other session', meta({
  module: M, caseId: 'NEG-016', severity: 'medium', priority: 'P2', tags: ['@needs-account'],
}), async ({ app, browser }) => {
  const second = requireAccount('second');
  const floor = await createFloor(app, 'Aisle');
  const renamed = `${floor.name}-BY-A`;

  const context = await browser.newContext();
  const page = await context.newPage();
  const otherApp = new App(page);
  await otherApp.login.loginAndVerify(second.username, second.password);
  await otherApp.floors.openEdit(floor.name); // B holds a stale copy

  await app.floors.openEdit(floor.name);
  await app.floors.fill('sub.floor.name', renamed);
  await app.floors.save();

  await otherApp.floors.fill('sub.floor.description', 'AT edited by B');
  await otherApp.floors.save();

  // Either a stale-data warning, or a last-write-wins that only overwrites the
  // field B actually changed. B must not silently undo A's rename.
  const warned = await otherApp.floors.errorToast().isVisible().catch(() => false);
  if (!warned) {
    await app.floors.expectListed(renamed);
    expect(await app.floors.cellText(renamed, 'rowCode')).toBe(floor.code);
  }

  await context.close();
});
