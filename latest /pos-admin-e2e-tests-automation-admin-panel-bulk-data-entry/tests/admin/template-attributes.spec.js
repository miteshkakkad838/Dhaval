// tests/admin/template-attributes.spec.js
// Module: Inventory → Templates → (row) Attributes
// URL: https://posqa.artisanscloud.com.my/admin/templates/<id>/attributes
//
// ─── Read this before running ────────────────────────────────────────────────
// Attaching is one attribute per submit — the "Select Attribute" picker is
// SINGLE-select, so a template with two attributes needs two round trips.
//
// The suite creates one scratch template per run (named `QA Attr …`) and
// deletes it in afterAll, so nothing is left behind. It also asserts, without
// modifying them, that the six seeded variant templates carry the attributes
// their names imply.
//
// Detach confirmations are AlertifyJS (`.alertify .ajs-dialog`, YES =
// `button.ajs-ok`) — no `role="dialog"`, not in `#headlessui-portal-root`.

const { test, expect } = require('@playwright/test');
const { TemplatePage } = require('../../pages/admin/TemplatePage');
const { TemplateAttributePage } = require('../../pages/admin/TemplateAttributePage');

// ─── Test Data ──────────────────────────────────────────────────────────────

const COLORS = 'Colors';
const SIZES = 'Sizes';
const STYLES = 'Styles';

/** What each seeded template should carry, by name. */
const SEEDED_PLAN = {
  'Color': [COLORS],
  'Size': [SIZES],
  'Style': [STYLES],
  'Color & Size': [COLORS, SIZES],
  'Color & Style': [COLORS, STYLES],
  'Size & Style': [SIZES, STYLES],
  'Color & Size & Style': [COLORS, SIZES, STYLES],
};

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 100)}`;
const scratchNames = new Set();

// ─── Hooks ───────────────────────────────────────────────────────────────────

test.beforeEach(async ({ page }) => {
  await page.route('**/admin/fetch-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) })
  );
  await page.route('**/admin/fetch-read-notifications', route =>
    route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) })
  );
});

/** Create a throwaway template and return its id. */
async function makeScratchTemplate(page, label) {
  const tpl = new TemplatePage(page);
  const name = `QA Attr ${label} ${stamp()}`;
  scratchNames.add(name);
  await tpl.openCreateForm();
  await tpl.fillName(name);
  await tpl.fillCode(`qa-attr-${label}-${stamp()}`.toLowerCase());
  await tpl.submit();
  await tpl.expectCreated();
  const row = await tpl.readRow(name);
  expect(row, 'scratch template should have been created').toBeTruthy();
  return { id: row._id, name };
}

/** Resolve a seeded template's id by its exact name. */
async function templateIdByName(page, name) {
  const tpl = new TemplatePage(page);
  await tpl.searchList(name);
  return page.evaluate((wanted) => {
    const tr = [...document.querySelectorAll('tbody tr')]
      .find((r) => (r.querySelector('td')?.innerText || '').trim() === wanted);
    if (!tr) return null;
    const edit = tr.querySelector('a[href*="/edit"]');
    return edit ? (edit.getAttribute('href').match(/templates\/(\d+)\/edit/) || [])[1] : null;
  }, name);
}

// ─── Test Suite ───────────────────────────────────────────────────────────────

test.describe('Templates → Template Attributes', () => {
  // Attaching is one round trip per attribute — create template, open modal,
  // pick, submit, re-read — so a two-attribute test comfortably exceeds the
  // 30s default on this server.
  test.describe.configure({ timeout: 120000 });


  // ── TC-TAT-001 ─────────────────────────────────────────────────
  test('TC-TAT-001 | The attributes screen should name its template and list what is attached', async ({ page }) => {
    const attrs = new TemplateAttributePage(page);
    const id = await templateIdByName(page, 'Color & Size & Style');
    expect(id, 'the seeded Color & Size & Style template should exist').toBeTruthy();

    await attrs.goto(id);
    await expect(attrs.heading).toBeVisible();
    expect(await attrs.templateName()).toBe('Color & Size & Style');
    expect(await attrs.attachedNames()).toEqual(expect.arrayContaining([COLORS, SIZES, STYLES]));
  });

  // ── TC-TAT-002 ─────────────────────────────────────────────────
  test('TC-TAT-002 | Should attach a single attribute to a template', async ({ page }) => {
    const attrs = new TemplateAttributePage(page);
    const { id } = await makeScratchTemplate(page, 'Single');

    await attrs.goto(id);
    expect(await attrs.isEmpty(), 'a new template should start with no attributes').toBe(true);

    expect(await attrs.attach(id, COLORS)).toBe(true);
    expect(await attrs.attachedNames()).toEqual([COLORS]);
  });

  // ── TC-TAT-003 ─────────────────────────────────────────────────
  // The picker takes one value per submit, so two attributes = two round trips.
  test('TC-TAT-003 | Should attach several attributes, one submit at a time', async ({ page }) => {
    const attrs = new TemplateAttributePage(page);
    const { id } = await makeScratchTemplate(page, 'Multi');

    const results = await attrs.attachAll(id, [COLORS, SIZES]);
    expect(results).toEqual({ [COLORS]: true, [SIZES]: true });

    await attrs.goto(id);
    expect(await attrs.attachedNames()).toEqual(expect.arrayContaining([COLORS, SIZES]));
    expect(await attrs.attachedNames()).toHaveLength(2);
  });

  // ── TC-TAT-004 ─────────────────────────────────────────────────
  test('TC-TAT-004 | An attached attribute should no longer be offered in the picker', async ({ page }) => {
    const attrs = new TemplateAttributePage(page);
    const { id } = await makeScratchTemplate(page, 'Dedupe');

    await attrs.goto(id);
    await attrs.openAttachModal();
    const before = await attrs.availableAttributes();
    expect(before).toContain(COLORS);

    await attrs.selectAttribute(COLORS);
    await attrs.submitAttach();

    await attrs.goto(id);
    await attrs.openAttachModal();
    const after = await attrs.availableAttributes();
    expect(after, 'an already-attached attribute must not be offered again').not.toContain(COLORS);
    expect(after, 'the others should still be offered').toContain(SIZES);
  });

  // ── TC-TAT-005 ── KNOWN DEFECT ─────────────────────────────────
  // Submitting with nothing selected is correctly refused server-side (HTTP
  // 422) and attaches nothing, but the UI renders the toast as the literal
  // text "Error! undefined" — it never reads the message out of the response,
  // and no inline error appears against the required field either.
  // Marked expected-to-fail so it reports when the message is wired up.
  test('TC-TAT-005 | Submitting with no attribute selected should explain why', async ({ page }) => {
    test.fail();
    const attrs = new TemplateAttributePage(page);
    const { id } = await makeScratchTemplate(page, 'Empty');

    await attrs.goto(id);
    await attrs.openAttachModal();
    await attrs.submitAttach();

    // Nothing should be attached — that part is correct
    await expect(attrs.toast).toBeVisible({ timeout: 15000 });
    const text = (await attrs.toast.innerText()).replace(/\s+/g, ' ').trim();
    expect(text, `the error toast should say what is wrong, not "${text}"`)
      .not.toMatch(/undefined/i);
  });

  // ── TC-TAT-006 ─────────────────────────────────────────────────
  test('TC-TAT-006 | Nothing should be attached when the picker is left empty', async ({ page }) => {
    const attrs = new TemplateAttributePage(page);
    const { id } = await makeScratchTemplate(page, 'NoOp');

    await attrs.goto(id);
    await attrs.openAttachModal();
    await attrs.submitAttach();

    await attrs.goto(id);
    expect(await attrs.attachedNames(), 'an empty submit must not attach anything').toEqual([]);
  });

  // ── TC-TAT-007 ─────────────────────────────────────────────────
  test('TC-TAT-007 | Detach should remove an attribute after confirmation', async ({ page }) => {
    const attrs = new TemplateAttributePage(page);
    const { id } = await makeScratchTemplate(page, 'Detach');

    await attrs.attach(id, SIZES);
    expect(await attrs.attachedNames()).toEqual([SIZES]);

    expect(await attrs.detach(id, SIZES)).toBe(true);
    expect(await attrs.attachedNames()).toEqual([]);
  });

  // ── TC-TAT-008 ─────────────────────────────────────────────────
  test('TC-TAT-008 | Answering NO to the detach confirmation should keep the attribute', async ({ page }) => {
    const attrs = new TemplateAttributePage(page);
    const { id } = await makeScratchTemplate(page, 'KeepAttr');

    await attrs.attach(id, SIZES);
    const removed = await attrs.detach(id, SIZES, { confirm: false });
    expect(removed, 'answering NO must not detach').toBe(false);
    expect(await attrs.attachedNames()).toEqual([SIZES]);
  });

  // ── TC-TAT-009 ─────────────────────────────────────────────────
  test('TC-TAT-009 | Each attached row should expose Edit and Delete', async ({ page }) => {
    const attrs = new TemplateAttributePage(page);
    const id = await templateIdByName(page, 'Color & Size & Style');
    await attrs.goto(id);

    const row = page.locator('tbody tr').first();
    await expect(row.locator('a[href*="/attributes/"]')).toHaveCount(1);
    await expect(row.locator('button.action-pill--delete, button:has-text("Delete")')).toHaveCount(1);
  });

  // ── TC-TAT-010 ─────────────────────────────────────────────────
  test('TC-TAT-010 | Back to Templates should return to the Templates list', async ({ page }) => {
    const attrs = new TemplateAttributePage(page);
    const id = await templateIdByName(page, 'Color');
    await attrs.goto(id);

    await attrs.backButton.click();
    await expect(page).toHaveURL(/\/admin\/templates(\?.*)?$/, { timeout: 20000 });
  });

  // ── TC-TAT-011 ─────────────────────────────────────────────────
  // The regression test that matters for the seeded data: every variant
  // template must carry exactly the attributes its name implies.
  for (const [templateName, expected] of Object.entries(SEEDED_PLAN)) {
    test(`TC-TAT-011 | "${templateName}" should carry exactly [${expected.join(', ')}]`, async ({ page }) => {
      const attrs = new TemplateAttributePage(page);
      const id = await templateIdByName(page, templateName);
      expect(id, `template "${templateName}" should exist`).toBeTruthy();

      await attrs.goto(id);
      const attached = await attrs.attachedNames();
      expect(attached.slice().sort(), `attributes on "${templateName}"`).toEqual(expected.slice().sort());
    });
  }

});

// Remove the scratch templates this worker created. Deleting a template also
// removes its attribute attachments, so no separate detach pass is needed.
test.afterAll(async ({ browser }) => {
  test.setTimeout(180000);
  const context = await browser.newContext({ storageState: 'playwright/.auth/user.json' });
  const page = await context.newPage();
  try {
    for (const r of ['**/admin/fetch-notifications', '**/admin/fetch-read-notifications']) {
      await page.route(r, (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: '{"data":[],"unread_count":0}' }));
    }
    const tpl = new TemplatePage(page);
    for (const name of scratchNames) {
      await tpl.deleteByName(name).catch(() => {});
    }
  } catch {
    // best effort — teardown must never fail the run
  } finally {
    await context.close().catch(() => {});
  }
});
