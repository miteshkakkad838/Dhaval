// tests/admin/add-template.spec.js
// Module: Inventory → Templates → Add New Template
// URL: https://posqa.artisanscloud.com.my/admin/templates/create
//
// ─── Read this before running ────────────────────────────────────────────────
// Delete works, and is confirmed through an ALERTIFYJS dialog
// (`.alertify .ajs-dialog`, YES = `button.ajs-ok`). It sets no `role="dialog"`
// and does not render into `#headlessui-portal-root`, so the usual dialog
// selectors miss it and Delete can look inert when it is not.
//
// Every template this suite creates is named `QA …` with a unique stamp, and
// `test.afterAll` removes them, so repeated runs leave nothing behind. Should a
// run be interrupted, delete any leftover `QA ` rows by hand — the six variant
// templates (Color, Size, Style, Color & Size, Color & Style, Size & Style) and
// the seeded `Color & Size & Style` must be left alone.
//
// Expected messages are the server's own wording, captured from the live form.

const { test, expect } = require('@playwright/test');
const { TemplatePage } = require('../../pages/admin/TemplatePage');

// ─── Test Data ──────────────────────────────────────────────────────────────

const MODULE_A = 'Master Product';
const MODULE_B = 'Product';

// Seeded by hand and expected to exist; used for duplicate checks.
const SEEDED_NAME = 'Color & Size & Style';
const SEEDED_CODE = 'color-size-style';

// Names this worker created, so cleanup never touches another worker's fixtures.
const createdHere = new Set();

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 100)}`;
const uniqueName = (p) => { const n = `QA ${p} ${stamp()}`; createdHere.add(n); return n; };
const uniqueCode = (p) => `qa-${p}-${stamp()}`.toLowerCase();

// ─── Hooks ───────────────────────────────────────────────────────────────────

test.beforeEach(async ({ page }) => {
  await page.route('**/admin/fetch-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) })
  );
  await page.route('**/admin/fetch-read-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) })
  );
});

/** Submit and wait for a real outcome rather than reading mid-request. */
async function submitAndSettle(tpl, page) {
  await tpl.submit();
  await Promise.race([
    page.waitForURL(/\/admin\/templates(\?.*)?$/, { timeout: 15000 }).then(() => 'created'),
    tpl.validationMessages.first().waitFor({ state: 'visible', timeout: 8000 }).then(() => 'rejected'),
  ]).catch(() => 'blocked-natively');
  await page.waitForTimeout(400);
}

// ─── Test Suite ───────────────────────────────────────────────────────────────

test.describe('Templates → Add New Template', () => {

  // ── TC-TPL-001 ─────────────────────────────────────────────────
  test('TC-TPL-001 | Should create a template with required fields only', async ({ page }) => {
    const tpl = new TemplatePage(page);
    const name = uniqueName('Req');
    const code = uniqueCode('req');

    await tpl.openCreateForm();
    await tpl.fillName(name);
    await tpl.fillCode(code);
    await tpl.submit();

    await tpl.expectCreated();

    const row = await tpl.readRow(name);
    expect(row, 'the new template should be in the list').toBeTruthy();
    expect(row.Name).toBe(name);
    expect(row.Code).toBe(code);
  });

  // ── TC-TPL-002 ─────────────────────────────────────────────────
  test('TC-TPL-002 | Should create a variant template with description and module', async ({ page }) => {
    const tpl = new TemplatePage(page);
    const name = uniqueName('Full');
    const code = uniqueCode('full');
    const description = 'Created by the automated template suite';

    await tpl.openCreateForm();
    // fillTemplate picks modules BEFORE Is Variant on purpose — see the page object
    await tpl.fillTemplate({ name, code, description, isVariant: true, modules: [MODULE_A] });
    await tpl.submit();

    await tpl.expectCreated();

    const row = await tpl.readRow(name);
    expect(row).toBeTruthy();
    expect(row.Description).toBe(description);
    expect(row.Modules).toContain(MODULE_A);

    // and it persisted as a variant template
    await page.goto(row._editUrl);
    await page.waitForLoadState('networkidle').catch(() => {});
    await expect(tpl.isVariantToggle).toBeChecked();
  });

  // ── TC-TPL-003 ─────────────────────────────────────────────────
  test('TC-TPL-003 | Should accept multiple modules on a non-variant template', async ({ page }) => {
    const tpl = new TemplatePage(page);
    const name = uniqueName('Multi');
    const code = uniqueCode('multi');

    await tpl.openCreateForm();
    await tpl.fillName(name);
    await tpl.fillCode(code);
    await tpl.selectModules([MODULE_A, MODULE_B]);
    expect(await tpl.selectedModules()).toEqual(expect.arrayContaining([MODULE_A, MODULE_B]));
    await tpl.submit();

    await tpl.expectCreated();

    const row = await tpl.readRow(name);
    expect(row).toBeTruthy();
    expect(row.Modules).toContain(MODULE_A);
    expect(row.Modules).toContain(MODULE_B);
  });

  // ── TC-TPL-004 ─────────────────────────────────────────────────
  test('TC-TPL-004 | Submitting without a Name should be rejected', async ({ page }) => {
    const tpl = new TemplatePage(page);
    await tpl.openCreateForm();

    await tpl.fillCode(uniqueCode('noname'));
    await submitAndSettle(tpl, page);

    await expect(page).toHaveURL(/\/admin\/templates\/create/);
    expect(await page.locator('form :invalid').count(),
      'the browser should be blocking submit on the empty Name').toBeGreaterThan(0);
  });

  // ── TC-TPL-005 ─────────────────────────────────────────────────
  // Code is marked required. This only holds on a genuinely fresh form — the
  // create page keeps its previous values, so `openCreateForm()` hard-reloads.
  test('TC-TPL-005 | Submitting without a Code should be rejected', async ({ page }) => {
    const tpl = new TemplatePage(page);
    await tpl.openCreateForm();

    expect(await tpl.codeField.inputValue(), 'form should open empty').toBe('');
    await tpl.fillName(uniqueName('NoCode'));
    await submitAndSettle(tpl, page);

    await expect(page).toHaveURL(/\/admin\/templates\/create/);
    expect(await page.locator('form :invalid').count(),
      'the browser should be blocking submit on the empty Code').toBeGreaterThan(0);
  });

  // ── TC-TPL-006 ─────────────────────────────────────────────────
  test('TC-TPL-006 | A duplicate Name should be rejected', async ({ page }) => {
    const tpl = new TemplatePage(page);
    await tpl.openCreateForm();

    await tpl.fillName(SEEDED_NAME);
    await tpl.fillCode(uniqueCode('dupname'));
    await submitAndSettle(tpl, page);

    await expect(tpl.validationMessages
      .filter({ hasText: /name has already been taken/i }).first()).toBeVisible({ timeout: 30000 });
    await expect(page).toHaveURL(/\/admin\/templates\/create/);
  });

  // ── TC-TPL-007 ─────────────────────────────────────────────────
  test('TC-TPL-007 | A duplicate Code should be rejected', async ({ page }) => {
    const tpl = new TemplatePage(page);
    await tpl.openCreateForm();

    await tpl.fillName(uniqueName('DupCode'));
    await tpl.fillCode(SEEDED_CODE);
    await submitAndSettle(tpl, page);

    await expect(tpl.validationMessages
      .filter({ hasText: /code has already been taken/i }).first()).toBeVisible({ timeout: 30000 });
    await expect(page).toHaveURL(/\/admin\/templates\/create/);
  });

  // ── TC-TPL-008 ─────────────────────────────────────────────────
  test('TC-TPL-008 | Is Variant? should default to OFF and Modules should be enabled', async ({ page }) => {
    const tpl = new TemplatePage(page);
    await tpl.openCreateForm();

    await expect(tpl.isVariantToggle).not.toBeChecked();
    expect(await tpl.modulesDisabled(), 'Modules should be selectable while Is Variant is OFF').toBe(false);
  });

  // ── TC-TPL-009 ─────────────────────────────────────────────────
  // Documents the real rule so a change in it fails loudly: switching Is
  // Variant ON disables the Modules picker, and switching it back OFF re-enables
  // it. A selection made beforehand survives the round trip.
  test('TC-TPL-009 | Is Variant? should disable the Modules picker, and re-enable it when switched off', async ({ page }) => {
    const tpl = new TemplatePage(page);
    await tpl.openCreateForm();

    await tpl.selectModules([MODULE_A]);
    expect(await tpl.selectedModules()).toContain(MODULE_A);

    await tpl.setIsVariant(true);
    expect(await tpl.modulesDisabled(), 'Modules should lock while Is Variant is ON').toBe(true);
    expect(await tpl.selectedModules(), 'the existing selection should survive').toContain(MODULE_A);

    await tpl.setIsVariant(false);
    expect(await tpl.modulesDisabled(), 'Modules should unlock again').toBe(false);
  });

  // ── TC-TPL-010 ─────────────────────────────────────────────────
  test('TC-TPL-010 | Clear Form should reset the entered values', async ({ page }) => {
    const tpl = new TemplatePage(page);
    await tpl.openCreateForm();

    await tpl.fillName(uniqueName('Clear'));
    await tpl.fillCode(uniqueCode('clear'));
    await tpl.fillDescription('to be cleared');
    await tpl.clearForm();

    await expect(tpl.nameField).toHaveValue('');
    await expect(tpl.codeField).toHaveValue('');
    await expect(tpl.descriptionField).toHaveValue('');
  });

  // ── TC-TPL-011 ─────────────────────────────────────────────────
  test('TC-TPL-011 | Cancel should discard the form and return to the Templates list', async ({ page }) => {
    const tpl = new TemplatePage(page);
    const name = uniqueName('Cancelled');
    await tpl.openCreateForm();

    await tpl.fillName(name);
    await tpl.fillCode(uniqueCode('cancelled'));
    await tpl.cancel();

    await expect(page).toHaveURL(/\/admin\/templates(\?.*)?$/);
    await tpl.searchList(name);
    await expect(page.locator('tbody tr', { hasText: name })).toHaveCount(0);
  });

  // ── TC-TPL-012 ─────────────────────────────────────────────────
  test('TC-TPL-012 | An existing template should be editable', async ({ page }) => {
    const tpl = new TemplatePage(page);
    const name = uniqueName('Edit');
    const code = uniqueCode('edit');

    await tpl.openCreateForm();
    await tpl.fillName(name);
    await tpl.fillCode(code);
    await tpl.submit();
    await tpl.expectCreated();

    const renamed = `${name} Renamed`;
    await tpl.gotoEditByName(name);
    await tpl.fillName(renamed);
    await tpl.fillDescription('edited by the suite');
    await page.locator('button:has-text("Update"), button[type="submit"]').last().click();
    await page.waitForURL(/\/admin\/templates(\?.*)?$/, { timeout: 20000 });

    const row = await tpl.readRow(renamed);
    expect(row).toBeTruthy();
    expect(row.Name).toBe(renamed);
    expect(row.Description).toBe('edited by the suite');
  });

  // ── TC-TPL-013 ─────────────────────────────────────────────────
  test('TC-TPL-013 | Every template row should expose Attributes, Edit and Delete', async ({ page }) => {
    const tpl = new TemplatePage(page);
    const row = await tpl.readRow(SEEDED_NAME);
    expect(row, `expected the seeded "${SEEDED_NAME}" template to exist`).toBeTruthy();

    expect(row._attributesUrl, 'Attributes link').toMatch(/\/templates\/\d+\/attributes/);
    expect(row._editUrl, 'Edit link').toMatch(/\/templates\/\d+\/edit/);
    await expect(page.locator('tbody tr', { hasText: SEEDED_NAME }).first()
      .locator('button:has-text("Delete"), a:has-text("Delete")')).toHaveCount(1);
  });

  // ── TC-TPL-014 ─────────────────────────────────────────────────
  test('TC-TPL-014 | Delete should ask for confirmation and remove the template on YES', async ({ page }) => {
    const tpl = new TemplatePage(page);
    const name = uniqueName('Deletable');

    await tpl.openCreateForm();
    await tpl.fillName(name);
    await tpl.fillCode(uniqueCode('deletable'));
    await tpl.submit();
    await tpl.expectCreated();

    // The confirmation must actually be shown before anything is removed
    await tpl.clickDelete(name);
    await expect(tpl.confirmDialog).toBeVisible();
    await expect(tpl.confirmDialog).toContainText(/are you sure you want to delete/i);
    await expect(tpl.confirmYesButton).toBeVisible();
    await expect(tpl.confirmNoButton).toBeVisible();

    await tpl.confirmYesButton.click();
    await page.waitForTimeout(2500);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await tpl.searchList(name);
    await expect(page.locator('tbody tr', { hasText: name })).toHaveCount(0);
  });

  // ── TC-TPL-015 ─────────────────────────────────────────────────
  test('TC-TPL-015 | Answering NO to the delete confirmation should keep the template', async ({ page }) => {
    const tpl = new TemplatePage(page);
    const name = uniqueName('Kept');

    await tpl.openCreateForm();
    await tpl.fillName(name);
    await tpl.fillCode(uniqueCode('kept'));
    await tpl.submit();
    await tpl.expectCreated();

    const survived = !(await tpl.deleteByName(name, { confirm: false }));
    expect(survived, 'answering NO must not delete the template').toBe(true);

    // and it is genuinely still usable, not just still listed
    const row = await tpl.readRow(name);
    expect(row).toBeTruthy();
    expect(row.Name).toBe(name);
  });

});

// Remove everything this suite created, so repeated runs leave no residue.
// Only rows named `QA …` are touched; the six variant templates and the seeded
// `Color & Size & Style` are never matched by that prefix.
test.afterAll(async ({ browser }) => {
  // Each delete is a search + confirm + reload round trip, so a few of them
  // comfortably exceed the default 30s hook budget.
  test.setTimeout(180000);
  // Must carry the saved auth, or this context is logged out and silently
  // cleans up nothing.
  const context = await browser.newContext({ storageState: 'playwright/.auth/user.json' });
  const page = await context.newPage();
  try {
    for (const r of ['**/admin/fetch-notifications', '**/admin/fetch-read-notifications']) {
      await page.route(r, (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: '{"data":[],"unread_count":0}' }));
    }
    const tpl = new TemplatePage(page);
    await tpl.gotoList();
    await page.waitForTimeout(2000);
    // Only names minted in THIS worker process. Deleting every 'QA ' row would
    // remove fixtures another parallel worker is still using mid-test.
    const listed = await page.evaluate(() => [...document.querySelectorAll('tbody tr')]
      .map((r) => (r.querySelector('td')?.innerText || '').trim()));
    const leftovers = listed.filter((n) => [...createdHere].some((c) => n.startsWith(c)));
    for (const name of leftovers) {
      await tpl.deleteByName(name).catch(() => {});
    }
  } catch {
    // Cleanup is best-effort; a failure here must not fail the run
  } finally {
    // Never let teardown fail the run — the browser may already be closing.
    await context.close().catch(() => {});
  }
});
