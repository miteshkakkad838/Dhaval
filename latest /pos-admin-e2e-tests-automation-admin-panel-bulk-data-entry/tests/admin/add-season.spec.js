// tests/admin/add-season.spec.js
// Module: Inventory → Seasons → Add New Season
// URL: https://posqa.artisanscloud.com.my/admin/seasons/create
//
// ─── Read this before running ────────────────────────────────────────────────
// Seasons have NO DELETE — the row action is Edit only — so every passing
// create-test leaves a permanent row and the suite CANNOT clean up after
// itself. Each such test therefore mints a unique `QA Season …` name, and
// TC-SEA-012 renames one afterwards to show that Edit is the only remedy.
//
// This run creates 3 seasons: TC-SEA-001, -002 and -012.
//
// The create form also persists a draft to localStorage under the key
// `season`, exactly as the Templates form does, so `openCreateForm()` clears
// it — without that, a "field is required" test can pass while the field
// silently holds the previous attempt's value.
//
// Expected messages are the server's own wording, captured from the live form.

const { test, expect } = require('@playwright/test');
const { SeasonPage } = require('../../pages/admin/SeasonPage');

// ─── Test Data ──────────────────────────────────────────────────────────────

// Seeded and expected to exist; used for the duplicate checks.
const SEEDED_NAME = 'Spring/Summer 2025';
const SEEDED_CODE = 'SS25';

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 100)}`;
const uniqueName = (p) => `QA Season ${p} ${stamp()}`;
const uniqueCode = (p) => `Q${p}${String(Date.now()).slice(-5)}`.toUpperCase();

// ─── Hooks ───────────────────────────────────────────────────────────────────

test.beforeEach(async ({ page }) => {
  await page.route('**/admin/fetch-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) })
  );
  await page.route('**/admin/fetch-read-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) })
  );
});

// ─── Test Suite ───────────────────────────────────────────────────────────────

test.describe('Seasons → Add New Season', () => {

  // ── TC-SEA-001 ─────────────────────────────────────────────────
  test('TC-SEA-001 | Should create a season with a name and code', async ({ page }) => {
    const season = new SeasonPage(page);
    const name = uniqueName('Full');
    const code = uniqueCode('F');

    await season.openCreateForm();
    await season.fillSeason({ name, code });
    await season.submit();
    await season.expectCreated();

    const row = await season.readRow(name);
    expect(row, 'the new season should be in the list').toBeTruthy();
    expect(row.Name).toBe(name);
    expect(row.Code).toBe(code);
  });

  // ── TC-SEA-002 ─────────────────────────────────────────────────
  // Code carries no asterisk on the form, so it should be optional.
  test('TC-SEA-002 | Should create a season with no Code, leaving it blank', async ({ page }) => {
    const season = new SeasonPage(page);
    const name = uniqueName('NoCode');

    await season.openCreateForm();
    expect(await season.codeField.inputValue(), 'form should open empty').toBe('');
    await season.fillName(name);
    await season.submit();
    await season.expectCreated();

    const row = await season.readRow(name);
    expect(row).toBeTruthy();
    expect(row.Code, 'Code should be saved blank, not auto-generated').toBe('');
  });

  // ── TC-SEA-003 ─────────────────────────────────────────────────
  test('TC-SEA-003 | Submitting without a Name should be rejected', async ({ page }) => {
    const season = new SeasonPage(page);
    await season.openCreateForm();

    await season.fillCode(uniqueCode('N'));
    await season.submitAndSettle();

    await expect(page).toHaveURL(/\/admin\/seasons\/create/);
    expect(await page.locator('form :invalid').count(),
      'the browser should be blocking submit on the empty Name').toBeGreaterThan(0);
  });

  // ── TC-SEA-004 ─────────────────────────────────────────────────
  test('TC-SEA-004 | A duplicate Name should be rejected', async ({ page }) => {
    const season = new SeasonPage(page);
    await season.openCreateForm();

    await season.fillSeason({ name: SEEDED_NAME, code: uniqueCode('D') });
    await season.submitAndSettle();

    await expect(season.validationMessages
      .filter({ hasText: /name has already been taken/i }).first()).toBeVisible({ timeout: 30000 });
    await expect(page).toHaveURL(/\/admin\/seasons\/create/);
  });

  // ── TC-SEA-005 ─────────────────────────────────────────────────
  test('TC-SEA-005 | A duplicate Code should be rejected', async ({ page }) => {
    const season = new SeasonPage(page);
    await season.openCreateForm();

    await season.fillSeason({ name: uniqueName('DupCode'), code: SEEDED_CODE });
    await season.submitAndSettle();

    await expect(season.validationMessages
      .filter({ hasText: /code has already been taken/i }).first()).toBeVisible({ timeout: 30000 });
    await expect(page).toHaveURL(/\/admin\/seasons\/create/);
  });

  // ── TC-SEA-006 ─────────────────────────────────────────────────
  test('TC-SEA-006 | Clear Form should reset the entered values', async ({ page }) => {
    const season = new SeasonPage(page);
    await season.openCreateForm();

    await season.fillSeason({ name: uniqueName('Clear'), code: uniqueCode('C') });
    await season.clearForm();

    await expect(season.nameField).toHaveValue('');
    await expect(season.codeField).toHaveValue('');
  });

  // ── TC-SEA-007 ─────────────────────────────────────────────────
  test('TC-SEA-007 | Cancel should discard the form and return to the Seasons list', async ({ page }) => {
    const season = new SeasonPage(page);
    const name = uniqueName('Cancelled');
    await season.openCreateForm();

    await season.fillSeason({ name, code: uniqueCode('X') });
    await season.cancel();

    await expect(page).toHaveURL(/\/admin\/seasons(\?.*)?$/);
    await season.searchList(name);
    await expect(page.locator('tbody tr', { hasText: name })).toHaveCount(0);
  });

  // ── TC-SEA-008 ── KNOWN DEFECT ─────────────────────────────────
  // The create form persists a draft to localStorage under the key `season`
  // and restores it, so an abandoned entry reappears on the next visit — the
  // same defect as the Templates form (issues-report.md #58).
  // Marked expected-to-fail so it reports when the draft is cleared properly.
  test('TC-SEA-008 | An abandoned create form should not reappear on the next visit', async ({ page }) => {
    test.fail();
    const season = new SeasonPage(page);
    const leaked = `LEAK-${stamp()}`;

    await season.openCreateForm();
    await season.fillCode(leaked);

    // walk away without submitting, then come back through the list
    await season.gotoList();
    await page.waitForTimeout(1200);
    await page.goto('/admin/seasons/create', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(2000);

    await expect(season.codeField, 'a fresh create form should be empty').toHaveValue('');
  });

  // ── TC-SEA-009 ─────────────────────────────────────────────────
  test('TC-SEA-009 | Every season row should expose Edit', async ({ page }) => {
    const season = new SeasonPage(page);
    const row = await season.readRow(SEEDED_NAME);
    expect(row, `expected the seeded "${SEEDED_NAME}" season to exist`).toBeTruthy();
    expect(row._editUrl, 'Edit link').toMatch(/\/seasons\/\d+\/edit/);
  });

  // ── TC-SEA-010 ── DOCUMENTS A LIMITATION ───────────────────────
  // There is no Delete anywhere on the Seasons list. This is asserted so the
  // suite notices if one is ever added — at which point the seeding scripts
  // and this file should start cleaning up after themselves.
  test('TC-SEA-010 | The list offers no Delete, so seasons are permanent', async ({ page }) => {
    const season = new SeasonPage(page);
    await season.gotoList();
    await page.waitForTimeout(2500);

    const row = page.locator('tbody tr').first();
    await expect(row.locator('a[href*="/edit"]')).toHaveCount(1);
    await expect(row.locator('button.action-pill--delete, button:has-text("Delete")'),
      'no Delete control is expected on a season row').toHaveCount(0);
  });

  // ── TC-SEA-011 ─────────────────────────────────────────────────
  test('TC-SEA-011 | The seeded retail seasons should all be present', async ({ page }) => {
    const season = new SeasonPage(page);
    const all = await season.allSeasons();
    const names = new Set(all.map((s) => s.name));

    // a representative slice of the 80, one from each family
    for (const expected of [
      'Spring/Summer 2025', 'Autumn/Winter 2025', 'Resort 2025', 'Pre-Fall 2025',
      'Cruise 2025', 'Holiday 2025', 'Ramadan 2025', 'Chinese New Year 2026',
      'Black Friday 2025', 'Monsoon 2026', 'Core Basics', 'Capsule Drop 1',
      'Designer Collaboration',
    ]) {
      expect(names.has(expected), `season "${expected}" should exist`).toBe(true);
    }

    // and codes should be unique across the whole list
    const codes = all.map((s) => s.code).filter(Boolean);
    expect(new Set(codes).size, 'season codes should be unique').toBe(codes.length);
  });

  // ── TC-SEA-012 ─────────────────────────────────────────────────
  // With no delete, Edit is the only way to correct a mistake — so it had
  // better work.
  test('TC-SEA-012 | An existing season should be editable', async ({ page }) => {
    const season = new SeasonPage(page);
    const name = uniqueName('Edit');
    const code = uniqueCode('E');

    await season.openCreateForm();
    await season.fillSeason({ name, code });
    await season.submit();
    await season.expectCreated();

    const renamed = `${name} Renamed`;
    const renamedOk = await season.renameByName(name, { name: renamed, code });
    expect(renamedOk, 'the season should be renameable').toBe(true);

    const row = await season.readRow(renamed);
    expect(row).toBeTruthy();
    expect(row.Name).toBe(renamed);
    expect(row.Code).toBe(code);
  });

});
