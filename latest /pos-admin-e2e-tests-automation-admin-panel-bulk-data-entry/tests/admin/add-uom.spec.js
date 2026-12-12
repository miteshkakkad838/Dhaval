// tests/admin/add-uom.spec.js
// Module: Inventory → Unit of Measures (UOM), and each UOM's Derivatives
// URLs:   https://posqa.artisanscloud.com.my/admin/unit-of-measures/create
//         https://posqa.artisanscloud.com.my/admin/unit-of-measures/<id>/derivatives
//
// ─── Read this before running ────────────────────────────────────────────────
//
// A UOM CANNOT BE DELETED — only ARCHIVED, and archiving is one way: no
// archived view, no restore route, and the name stays reserved afterwards
// (issue #66). So this suite:
//   * never archives a record it did not create;
//   * names everything it creates `QA UOM <case> <timestamp>`, so the names it
//     does burn are unique and worthless;
//   * archives its own leftovers in afterAll, because archive is the only
//     removal the module offers.
// Derivatives are different — they delete properly, confirmation and all.
//
// The create form leaks a draft to localStorage under `unitOfMeasure`
// (issue #65), so `openCreateForm()` clears it. Without that a test submits the
// previous case's Name.
//
// The Type picker TOGGLES: it arrives with "Ratio" chosen and clicking "Ratio"
// again CLEARS it. `selectType()` only clicks when the value must change; the
// one test that wants an empty Type uses `clearType()` deliberately.
//
// Expected messages are the server's own wording, captured from the live form.

const { test, expect } = require('@playwright/test');
const { UnitOfMeasurePage } = require('../../pages/admin/UnitOfMeasurePage');

// ─── Test Data ──────────────────────────────────────────────────────────────

// Seeded and expected to exist; used for the duplicate and derivative checks.
const SEEDED_UOM = 'Kilogram';
const SEEDED_DERIVATIVE = 'Gram';
const PRE_EXISTING = 'Pieces';

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 100)}`;
const createdHere = new Set();
const uniqueName = (p) => { const n = `QA UOM ${p} ${stamp()}`; createdHere.add(n); return n; };

/** Create a UOM through the real form and return its row. */
async function makeUom(page, label, { decimal = false } = {}) {
  const uom = new UnitOfMeasurePage(page);
  const name = uniqueName(label);
  await uom.openCreateForm();
  await uom.fillName(name);
  await uom.setAllowDecimal(decimal);
  await uom.submit();
  await uom.expectCreated();
  const row = await uom.readRow(name);
  expect(row, `the "${name}" UOM should have been created`).toBeTruthy();
  return { name, id: row._id, row };
}

// ─── Hooks ───────────────────────────────────────────────────────────────────

test.beforeEach(async ({ page }) => {
  await page.route('**/admin/fetch-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) })
  );
  await page.route('**/admin/fetch-read-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) })
  );
});

// ═════════════════════════════════════════════════════════════════════════════
//  Unit of Measure
// ═════════════════════════════════════════════════════════════════════════════

test.describe('Inventory → Unit of Measures', () => {
  // Each case is a create plus a paged read-back on a slow QA box, so the 30s
  // default is not enough.
  test.describe.configure({ timeout: 120000 });

  // ── TC-UOM-001 ─────────────────────────────────────────────────
  test('TC-UOM-001 | Should create a unit of measure', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const name = uniqueName('create');

    await uom.openCreateForm();
    await uom.fillName(name);
    await uom.submit();
    await uom.expectCreated();

    const row = await uom.readRow(name);
    expect(row, 'the new UOM should be in the list').toBeTruthy();
    expect(row.Name).toBe(name);
    expect(row.Action, 'a UOM row offers Derivatives, Edit and Archive').toMatch(/Derivatives/i);
  });

  // ── TC-UOM-002 ─────────────────────────────────────────────────
  // The Counter form's switch defaults ON; this checkbox defaults OFF. Worth
  // pinning down, because a wrong default silently changes what staff can sell.
  test('TC-UOM-002 | Allow Decimal Quantity should default to OFF', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    await uom.openCreateForm();

    expect(await uom.allowDecimal(), 'a fresh form should not allow decimals').toBe(false);
  });

  // ── TC-UOM-003 ─────────────────────────────────────────────────
  test('TC-UOM-003 | Allow Decimal Quantity should persist when switched on', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'decimal', { decimal: true });

    await uom.gotoEdit(id);
    expect(await uom.allowDecimal(), 'the flag should read back as set').toBe(true);
    await expect(uom.nameField).not.toHaveValue('');
  });

  // ── TC-UOM-004 ─────────────────────────────────────────────────
  test('TC-UOM-004 | Submitting without a Name should be rejected', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    await uom.openCreateForm();

    await uom.submitAndSettle();

    await expect(page).toHaveURL(/\/admin\/unit-of-measures\/create/);
    expect(await page.locator('form :invalid').count(),
      'the browser should be blocking submit on the empty Name').toBeGreaterThan(0);
  });

  // ── TC-UOM-005 ─────────────────────────────────────────────────
  test('TC-UOM-005 | A duplicate Name should be rejected', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    await uom.openCreateForm();

    await uom.fillName(PRE_EXISTING);
    await uom.submitAndSettle();

    await expect(uom.validationMessages
      .filter({ hasText: /name has already been taken/i }).first()).toBeVisible({ timeout: 30000 });
    await expect(page).toHaveURL(/\/admin\/unit-of-measures\/create/);
  });

  // ── TC-UOM-006 ─────────────────────────────────────────────────
  // Uniqueness is case-insensitive, so "pieces" must not slip past "Pieces".
  test('TC-UOM-006 | A Name differing only in case should be rejected', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    await uom.openCreateForm();

    await uom.fillName(PRE_EXISTING.toLowerCase());
    await uom.submitAndSettle();

    await expect(uom.validationMessages
      .filter({ hasText: /name has already been taken/i }).first()).toBeVisible({ timeout: 30000 });
  });

  // ── TC-UOM-007 ─────────────────────────────────────────────────
  test('TC-UOM-007 | A whitespace-only Name should be rejected', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    await uom.openCreateForm();

    await uom.fillName('   ');
    await uom.submitAndSettle();

    await expect(uom.validationMessages
      .filter({ hasText: /name field is required/i }).first()).toBeVisible({ timeout: 30000 });
    await expect(page).toHaveURL(/\/admin\/unit-of-measures\/create/);
  });

  // ── TC-UOM-008 ─────────────────────────────────────────────────
  test('TC-UOM-008 | A Name longer than 255 characters should be rejected', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    await uom.openCreateForm();

    await uom.fillName('Z'.repeat(300));
    await uom.submitAndSettle();

    await expect(uom.validationMessages
      .filter({ hasText: /not be greater than 255 characters/i }).first()).toBeVisible({ timeout: 30000 });
  });

  // ── TC-UOM-009 ─────────────────────────────────────────────────
  // The boundary itself: 255 is the longest the server accepts.
  test('TC-UOM-009 | A Name of exactly 255 characters should be accepted', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const tail = ` ${stamp()}`;
    const name = `QA UOM long${'x'.repeat(255 - 11 - tail.length)}${tail}`;
    expect(name).toHaveLength(255);
    createdHere.add(name);

    await uom.openCreateForm();
    await uom.fillName(name);
    await uom.submitAndSettle();

    await expect(page, 'exactly 255 characters is within the limit')
      .toHaveURL(/\/admin\/unit-of-measures(\?.*)?$/);
  });

  // ── TC-UOM-010 ─────────────────────────────────────────────────
  test('TC-UOM-010 | Clear Form should empty the form without saving', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    await uom.openCreateForm();

    await uom.fillName(`QA UOM cleared ${stamp()}`);
    await uom.setAllowDecimal(true);
    await uom.clearFormButton.click();
    await page.waitForTimeout(1000);

    await expect(uom.nameField).toHaveValue('');
    expect(await uom.allowDecimal(), 'Clear Form should reset the checkbox too').toBe(false);
    await expect(page).toHaveURL(/\/admin\/unit-of-measures\/create/);
  });

  // ── TC-UOM-011 ─────────────────────────────────────────────────
  test('TC-UOM-011 | Cancel should discard the form and return to the list', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const name = `QA UOM cancelled ${stamp()}`;
    await uom.openCreateForm();

    await uom.fillName(name);
    await uom.cancel();

    await expect(page).toHaveURL(/\/admin\/unit-of-measures(\?.*)?$/);
    await uom.searchList(name);
    await expect(page.locator('tbody tr', { hasText: name })).toHaveCount(0);
  });

  // ── TC-UOM-012 ── KNOWN DEFECT (issue #65) ─────────────────────
  // The create form stashes a draft under localStorage key `unitOfMeasure` and
  // restores it on the next visit, so an abandoned attempt reappears — the same
  // defect as Templates (`template`), Seasons (`season`) and Departments
  // (`department`). Tags is the one create form that gets this right.
  // Marked expected-to-fail so it reports the day the draft is cleared.
  test('TC-UOM-012 | An abandoned create form should not reappear on the next visit', async ({ page }) => {
    test.fail();
    const uom = new UnitOfMeasurePage(page);

    await page.goto('/admin/unit-of-measures/create', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => { try { localStorage.removeItem('unitOfMeasure'); } catch {} });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
    await uom.fillName(`QA UOM leak ${stamp()}`);

    await uom.gotoList();
    await page.waitForTimeout(1200);
    await page.goto('/admin/unit-of-measures/create', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1800);

    await expect(uom.nameField, 'a fresh create form should be empty').toHaveValue('');
    expect(await page.evaluate(() => {
      try { return localStorage.getItem('unitOfMeasure'); } catch { return null; }
    }), 'no draft should be stashed for unit of measures').toBeNull();
  });

  // ── TC-UOM-013 ─────────────────────────────────────────────────
  test('TC-UOM-013 | An existing UOM should be editable', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { name, id } = await makeUom(page, 'edit');

    const renamed = `${name} renamed`;
    createdHere.add(renamed);
    await uom.gotoEdit(id);
    await uom.fillName(renamed);
    await uom.setAllowDecimal(true);
    await page.locator('button[type="submit"]').last().click();
    await page.waitForURL(/\/admin\/unit-of-measures(\?.*)?$/, { timeout: 30000 });

    const row = await uom.readRow(renamed);
    expect(row, 'the renamed UOM should be in the list').toBeTruthy();
    await uom.gotoEdit(id);
    expect(await uom.allowDecimal(), 'the edited flag should have stuck').toBe(true);
  });

  // ── TC-UOM-014 ─────────────────────────────────────────────────
  test('TC-UOM-014 | Archive should ask for confirmation, and NO should keep the UOM', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { name } = await makeUom(page, 'keep');

    const row = await uom.findInList(name);
    await row.locator('button.action-pill--danger, button:has-text("Archive")').first().click();
    await expect(uom.confirmDialog).toBeVisible({ timeout: 15000 });
    await uom.confirmNoButton.click();
    await page.waitForTimeout(2000);

    expect(await uom.readRow(name), 'answering NO must not archive the UOM').toBeTruthy();
  });

  // ── TC-UOM-015 ─────────────────────────────────────────────────
  // Archiving is the only removal this module offers, and it is irreversible:
  // the row leaves the list, `/<id>/edit` becomes a 404, and there is no
  // archived view or restore anywhere (issue #66). This records that reality
  // rather than asserting a restore that does not exist.
  test('TC-UOM-015 | Archive should remove the UOM from the list for good', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { name, id } = await makeUom(page, 'archive');

    expect(await uom.archiveByName(name), 'the archived UOM should leave the list').toBe(true);

    const res = await page.goto(`/admin/unit-of-measures/${id}/edit`, { waitUntil: 'domcontentloaded' });
    expect(res.status(), 'an archived UOM is no longer reachable').toBe(404);
  });

  // ── TC-UOM-016 ── KNOWN DEFECT (issue #66) ─────────────────────
  // An archived UOM is unreachable, but its name stays reserved — so the name
  // can never be used again by anybody. Expected-to-fail: it should either be
  // released or the record should be restorable.
  test('TC-UOM-016 | A name freed by archiving should be reusable', async ({ page }) => {
    test.fail();
    const uom = new UnitOfMeasurePage(page);
    const { name } = await makeUom(page, 'reuse');
    expect(await uom.archiveByName(name)).toBe(true);

    await uom.openCreateForm();
    await uom.fillName(name);
    await uom.submitAndSettle();

    await expect(page, 'the name of an archived UOM should be available again')
      .toHaveURL(/\/admin\/unit-of-measures(\?.*)?$/);
  });

  // ── TC-UOM-017 ─────────────────────────────────────────────────
  test('TC-UOM-017 | Search should narrow the list to matching units', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    await uom.gotoList();
    await page.waitForTimeout(2000);

    await uom.searchList('gram');
    const names = await page.evaluate(() => {
      const heads = [...document.querySelectorAll('thead th')].map((h) => h.innerText.trim());
      const iName = heads.indexOf('Name');
      return [...document.querySelectorAll('tbody tr')]
        .filter((r) => !/No records to show/i.test(r.innerText))
        .map((r) => (r.querySelectorAll('td')[iName]?.innerText || '').trim());
    });
    expect(names.length, 'search should return something').toBeGreaterThan(0);
    expect(names.every((n) => /gram/i.test(n)), 'every row should match the term').toBe(true);
  });

  // ── TC-UOM-018 ─────────────────────────────────────────────────
  // The whole seeded vocabulary, read across every page — a single read stops
  // at the page-size cap and would pass for the wrong reason.
  test('TC-UOM-018 | The seeded unit vocabulary should all be present, with no duplicates', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);

    // Names and total from ONE traversal — the other worker is creating and
    // archiving units while this runs, so two separate reads would race.
    const { names, total } = await uom.allNamesWithTotal();
    expect(total, 'the footer should report a total').toBeGreaterThan(50);
    expect(names.length, 'paging should return the whole list, not one page').toBe(total);

    const lower = names.map((n) => n.toLowerCase());
    expect(new Set(lower).size, 'unit names should be unique').toBe(lower.length);

    const present = new Set(lower);
    for (const expected of [
      'kilogram', 'gram', 'litre', 'millilitre', 'metre', 'centimetre', 'yard',
      'dozen', 'box', 'carton', 'roll', 'bolt', 'cone', 'square metre', 'pair',
    ]) {
      expect(present.has(expected), `unit "${expected}" should exist`).toBe(true);
    }
  });
});

// ═════════════════════════════════════════════════════════════════════════════
//  Derivatives
// ═════════════════════════════════════════════════════════════════════════════

test.describe('Unit of Measures → Derivatives', () => {
  test.describe.configure({ timeout: 150000 });

  // ── TC-UOM-019 ─────────────────────────────────────────────────
  test('TC-UOM-019 | The derivatives screen should name its unit and start empty', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { name, id } = await makeUom(page, 'scope');

    await uom.gotoDerivatives(id);
    expect(await uom.derivativeScopeName()).toBe(name);
    expect(await uom.derivativeRows(), 'a new unit should carry no derivatives').toHaveLength(0);
    await expect(uom.addDerivativeButton).toBeVisible();
  });

  // ── TC-UOM-020 ─────────────────────────────────────────────────
  test('TC-UOM-020 | Should attach a Ratio derivative', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'ratio');

    expect(await uom.addDerivative(id, { name: 'Gram', type: 'Ratio', quantity: 1000 })).toBe(true);

    const rows = await uom.derivativeRows();
    expect(rows).toHaveLength(1);
    expect(rows[0].Name).toBe('Gram');
    expect(rows[0].Type).toBe('Ratio');
    expect(parseFloat(rows[0].Value)).toBe(1000);
  });

  // ── TC-UOM-021 ─────────────────────────────────────────────────
  test('TC-UOM-021 | Should attach a Flat derivative', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'flat');

    expect(await uom.addDerivative(id, { name: 'Pieces', type: 'Flat', quantity: 12 })).toBe(true);

    const rows = await uom.derivativeRows();
    expect(rows[0].Type, 'the chosen type should round-trip').toBe('Flat');
    expect(parseFloat(rows[0].Value)).toBe(12);
  });

  // ── TC-UOM-022 ─────────────────────────────────────────────────
  test('TC-UOM-022 | A unit should carry several derivatives', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'multi');

    await uom.addDerivative(id, { name: 'Centimetre', quantity: 100 });
    await uom.addDerivative(id, { name: 'Millimetre', quantity: 1000 });

    const names = await uom.derivativeNames(id);
    expect(names).toEqual(expect.arrayContaining(['Centimetre', 'Millimetre']));
    expect(names).toHaveLength(2);
  });

  // ── TC-UOM-023 ─────────────────────────────────────────────────
  test('TC-UOM-023 | Submitting an empty derivative should be rejected', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'demptyd');

    await uom.openDerivativeCreateForm(id);
    await uom.submitAndSettle(new RegExp(`/admin/unit-of-measures/${id}/derivatives(\\?.*)?$`));

    await expect(page).toHaveURL(/\/derivatives\/create/);
    expect(await page.locator('form :invalid').count(),
      'Name and Quantity are both required').toBeGreaterThan(0);
  });

  // ── TC-UOM-024 ─────────────────────────────────────────────────
  // On a decimal-enabled unit the floor is 0.01. It is 1 on a unit that forbids
  // decimals — see TC-UOM-038, which covers both.
  test('TC-UOM-024 | A Quantity below the 0.01 minimum should be rejected', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'dmin', { decimal: true });

    for (const bad of ['0', '-5']) {
      await uom.openDerivativeCreateForm(id);
      await uom.fillDerivative({ name: `Bad${bad}`, quantity: bad });
      await uom.submitAndSettle(new RegExp(`/admin/unit-of-measures/${id}/derivatives(\\?.*)?$`));

      // Either floor is a pass here — the point is that a sub-minimum value is
      // refused. Which floor applies depends on the parent's decimal flag, and
      // TC-UOM-038 is the test that pins that down.
      await expect(uom.validationMessages.filter({ hasText: /at least (0\.01|1)\b/i }).first(),
        `quantity "${bad}" should be refused`).toBeVisible({ timeout: 30000 });
    }
  });

  // ── TC-UOM-025 ─────────────────────────────────────────────────
  // The unit must allow decimals or a fractional Quantity is refused outright —
  // see TC-UOM-038.
  test('TC-UOM-025 | A Quantity of exactly 0.01 should be accepted', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'dboundary', { decimal: true });

    expect(await uom.addDerivative(id, { name: 'Hundredth', quantity: '0.01' })).toBe(true);
    expect(parseFloat((await uom.derivativeRows())[0].Value)).toBe(0.01);
  });

  // ── TC-UOM-026 ─────────────────────────────────────────────────
  test('TC-UOM-026 | A non-numeric Quantity should be rejected', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'dtext', { decimal: true });

    await uom.openDerivativeCreateForm(id);
    await uom.fillDerivative({ name: 'NotANumber', quantity: 'abc' });
    await uom.submitAndSettle(new RegExp(`/admin/unit-of-measures/${id}/derivatives(\\?.*)?$`));

    await expect(uom.validationMessages
      .filter({ hasText: /must be a number/i }).first()).toBeVisible({ timeout: 20000 });
  });

  // ── TC-UOM-027 ─────────────────────────────────────────────────
  test('TC-UOM-027 | A decimal Quantity should be accepted', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'ddecimal', { decimal: true });

    expect(await uom.addDerivative(id, { name: 'Litre', quantity: '3.79' })).toBe(true);
    expect(parseFloat((await uom.derivativeRows())[0].Value)).toBe(3.79);
  });

  // ── TC-UOM-028 ── KNOWN DEFECT (issue #67) ─────────────────────
  // The server refuses an 8-digit Quantity with "Ratio should not be more than
  // 9 digits." The real rule is SEVEN integer digits — 9999999.99 is accepted
  // and 99999999 is not — so the message misstates the limit it enforces.
  // Expected-to-fail on the message, not on the rule.
  test('TC-UOM-028 | The digit-limit message should match the limit enforced', async ({ page }) => {
    test.fail();
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'ddigits');

    await uom.openDerivativeCreateForm(id);
    await uom.fillDerivative({ name: 'EightDigits', quantity: '99999999' }); // 8 digits
    await uom.submitAndSettle(new RegExp(`/admin/unit-of-measures/${id}/derivatives(\\?.*)?$`));

    // Wait for the refusal to actually paint before reading it — reading the
    // messages while the POST is still in flight returns [] and makes this
    // assertion pass for the wrong reason.
    await expect(uom.validationMessages.first(),
      'the 8-digit value should be refused with some message').toBeVisible({ timeout: 30000 });
    const messages = await uom.errorMessages();
    expect(messages.join(' '),
      'an 8-digit value is refused by a message that says the limit is 9 digits')
      .not.toMatch(/more than 9 digits/i);
  });

  // ── TC-UOM-029 ─────────────────────────────────────────────────
  // The rule itself is sound even though its wording is not: seven integer
  // digits in, eight out.
  test('TC-UOM-029 | Quantity should accept 7 integer digits and refuse 8', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'dwidth', { decimal: true });

    expect(await uom.addDerivative(id, { name: 'SevenDigits', quantity: '9999999.99' }),
      '7 integer digits plus 2 decimals is within the limit').toBe(true);

    await uom.openDerivativeCreateForm(id);
    await uom.fillDerivative({ name: 'EightDigits', quantity: '99999999' });
    await uom.submitAndSettle(new RegExp(`/admin/unit-of-measures/${id}/derivatives(\\?.*)?$`));
    await expect(page, '8 integer digits should be refused').toHaveURL(/\/derivatives\/create/);
  });

  // ── TC-UOM-030 ─────────────────────────────────────────────────
  test('TC-UOM-030 | A duplicate derivative name on the same unit should be rejected', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'ddup');

    await uom.addDerivative(id, { name: 'Gram', quantity: 1000 });

    await uom.openDerivativeCreateForm(id);
    await uom.fillDerivative({ name: 'Gram', quantity: 500 });
    await uom.submitAndSettle(new RegExp(`/admin/unit-of-measures/${id}/derivatives(\\?.*)?$`));

    await expect(uom.validationMessages
      .filter({ hasText: /name has already been taken/i }).first()).toBeVisible({ timeout: 20000 });
  });

  // ── TC-UOM-031 ─────────────────────────────────────────────────
  // Uniqueness is scoped to the parent unit, so "Gram" may hang off both
  // Kilogram and Ounce. If this ever starts failing, the seed data breaks.
  test('TC-UOM-031 | The same derivative name should be allowed on a different unit', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const a = await makeUom(page, 'dscopeA');
    const b = await makeUom(page, 'dscopeB', { decimal: true });

    expect(await uom.addDerivative(a.id, { name: 'Gram', quantity: 1000 })).toBe(true);
    expect(await uom.addDerivative(b.id, { name: 'Gram', quantity: 28.35 }),
      'the same name on another unit must be allowed').toBe(true);

    expect(await uom.derivativeNames(b.id)).toContain('Gram');
  });

  // ── TC-UOM-032 ─────────────────────────────────────────────────
  // The picker arrives with Ratio chosen and clicking Ratio again CLEARS it —
  // the vue-multiselect toggle. Type is required, so the empty form is refused.
  test('TC-UOM-032 | Clearing the Type should be refused as a missing required field', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'dtype');

    await uom.openDerivativeCreateForm(id);
    expect(await uom.selectedType(), 'Type should arrive pre-set to Ratio').toBe('Ratio');

    await uom.fillDerivative({ name: 'NoType', type: null, quantity: 5 });
    await uom.clearType();
    expect(await uom.selectedType(), 'clicking the selected option should clear it').toBeNull();

    await uom.submitAndSettle(new RegExp(`/admin/unit-of-measures/${id}/derivatives(\\?.*)?$`));
    await expect(uom.validationMessages
      .filter({ hasText: /type is required/i }).first()).toBeVisible({ timeout: 20000 });
  });

  // ── TC-UOM-033 ─────────────────────────────────────────────────
  test('TC-UOM-033 | A derivative should be editable', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'dedit');
    await uom.addDerivative(id, { name: 'Gram', type: 'Ratio', quantity: 1000 });

    const [row] = await uom.derivativeRows();
    expect(row, 'the derivative just added should be listed').toBeTruthy();
    expect(row._editUrl, 'its row should carry an edit link').toBeTruthy();
    await page.goto(row._editUrl, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1800);
    await expect(uom.derivativeNameField).toHaveValue('Gram');

    await uom.derivativeNameField.fill('Milligram');
    await uom.fillQuantity(1000000);
    await page.locator('button[type="submit"]').last().click();
    await page.waitForTimeout(4000);

    const after = await uom.derivativeNames(id);
    expect(after, 'the edit should have replaced the old values').toContain('Milligram');
    expect(after).not.toContain('Gram');
  });

  // ── TC-UOM-034 ─────────────────────────────────────────────────
  test('TC-UOM-034 | The Status switch should toggle and survive a reload', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'dstatus');
    await uom.addDerivative(id, { name: 'Gram', quantity: 1000 });

    const rows = await uom.derivativeRows();
    expect(rows[0]._active, 'a new derivative should start active').toBe(true);

    await uom.toggleDerivativeStatus('Gram');
    await uom.gotoDerivatives(id);
    expect((await uom.derivativeRows())[0]._active,
      'the switched state should have been saved').toBe(false);
  });

  // ── TC-UOM-035 ─────────────────────────────────────────────────
  test('TC-UOM-035 | Answering NO to the delete confirmation should keep the derivative', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'dkeep');
    await uom.addDerivative(id, { name: 'Gram', quantity: 1000 });

    expect(await uom.deleteDerivative(id, 'Gram', { confirm: false }),
      'answering NO must not delete it').toBe(false);
    expect(await uom.derivativeNames(id)).toContain('Gram');
  });

  // ── TC-UOM-036 ─────────────────────────────────────────────────
  // Unlike a UOM, a derivative really does delete.
  test('TC-UOM-036 | Delete should remove the derivative on YES', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const { id } = await makeUom(page, 'ddelete');
    await uom.addDerivative(id, { name: 'Gram', quantity: 1000 });

    expect(await uom.deleteDerivative(id, 'Gram')).toBe(true);
    expect(await uom.derivativeNames(id)).toHaveLength(0);
  });

  // ── TC-UOM-038 ─────────────────────────────────────────────────
  // The parent's "Allow Decimal Quantity?" flag swaps the WHOLE numeric
  // ruleset on its derivatives — not just whether fractions are allowed:
  //
  //            decimals OFF              decimals ON
  //   minimum  "must be at least 1."     "must be at least 0.01."
  //   bad text "must be an integer."     "must be a number."
  //   0.25     refused                   accepted
  //
  // Nothing in the UI says so, and it is what made the first seeding pass
  // refuse Swatch -> 0.25 Square Foot. Sound behaviour, undocumented — so it
  // gets a test of its own rather than a comment.
  test('TC-UOM-038 | Allow Decimal Quantity should govern its derivatives too', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);
    const whole = await makeUom(page, 'dnodec', { decimal: false });
    const fractional = await makeUom(page, 'ddec', { decimal: true });
    const reject = async (id, name, qty) => {
      await uom.openDerivativeCreateForm(id);
      await uom.fillDerivative({ name, quantity: qty });
      await uom.submitAndSettle(new RegExp(`/admin/unit-of-measures/${id}/derivatives(\\?.*)?$`));
      return (await uom.errorMessages()).join(' ');
    };

    expect(await reject(whole.id, 'Quarter', '0.25'),
      'a unit that forbids decimals should refuse a fractional derivative').toMatch(/must be an integer/i);
    expect(await reject(whole.id, 'Zero', '0'),
      'and its floor is 1, not 0.01').toMatch(/at least 1\./i);

    expect(await reject(fractional.id, 'Zero', '0'),
      'a decimal-enabled unit floors at 0.01').toMatch(/at least 0\.01/i);
    expect(await uom.addDerivative(fractional.id, { name: 'Quarter', quantity: '0.25' }),
      'and accepts the fractional value the other refused').toBe(true);
    expect(parseFloat((await uom.derivativeRows())[0].Value)).toBe(0.25);
  });

  // ── TC-UOM-037 ─────────────────────────────────────────────────
  // The seeded relationships, read back off the real units.
  test('TC-UOM-037 | The seeded conversions should be attached to their units', async ({ page }) => {
    const uom = new UnitOfMeasurePage(page);

    const id = await uom.idByName(SEEDED_UOM);
    expect(id, `the seeded "${SEEDED_UOM}" unit should exist`).toBeTruthy();

    const rows = await (async () => { await uom.gotoDerivatives(id); return uom.derivativeRows(); })();
    const gram = rows.find((r) => r.Name === SEEDED_DERIVATIVE);
    expect(gram, `${SEEDED_UOM} should carry a ${SEEDED_DERIVATIVE} derivative`).toBeTruthy();
    expect(parseFloat(gram.Value), '1 Kilogram is 1000 Gram').toBe(1000);
  });
});

// ─── Teardown ────────────────────────────────────────────────────────────────
// Archive is the only removal a UOM offers, so the suite uses it on its own
// leftovers. Names are timestamped, so burning them costs nothing. Anything
// already archived by a test is skipped.
test.afterAll(async ({ browser }) => {
  test.setTimeout(240000);
  const context = await browser.newContext({ storageState: 'playwright/.auth/user.json' });
  const page = await context.newPage();
  try {
    for (const r of ['**/admin/fetch-notifications', '**/admin/fetch-read-notifications']) {
      await page.route(r, (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: '{"data":[],"unread_count":0}' }));
    }
    const uom = new UnitOfMeasurePage(page);
    for (const name of createdHere) {
      await uom.archiveByName(name).catch(() => {});
    }
  } catch {
    // best effort — teardown must never fail the run
  } finally {
    await context.close().catch(() => {});
  }
});
