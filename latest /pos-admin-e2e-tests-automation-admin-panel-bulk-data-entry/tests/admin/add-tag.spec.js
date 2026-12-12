// tests/admin/add-tag.spec.js
// Module: Inventory → Tags → Add New Tag
// URL: https://posqa.artisanscloud.com.my/admin/tags/create
//
// ─── Read this before running ────────────────────────────────────────────────
// Tags CAN be deleted (AlertifyJS confirmation), so this suite cleans up after
// itself: everything it creates is named `qa-tag-…` and removed in afterAll.
//
// The list holds ~1000 rows, so anything that needs the whole set must PAGE —
// the grid caps page size at 100 and a single read silently under-reports.
// `TagPage.allTagNames()` pages to the end; `totalFromFooter()` is the cheap
// way to get a count.
//
// Expected messages are the server's own wording, captured from the live form.

const { test, expect } = require('@playwright/test');
const { TagPage } = require('../../pages/admin/TagPage');

// ─── Test Data ──────────────────────────────────────────────────────────────

// Seeded and expected to exist; used for the duplicate check.
const SEEDED_TAG = 'cashmere';

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 100)}`;
const createdHere = new Set();
const uniqueName = (p) => { const n = `qa-tag-${p}-${stamp()}`; createdHere.add(n); return n; };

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

test.describe('Tags → Add New Tag', () => {
  test.describe.configure({ timeout: 120000 });

  // ── TC-TAG-001 ─────────────────────────────────────────────────
  test('TC-TAG-001 | Should create a tag', async ({ page }) => {
    const tag = new TagPage(page);
    const name = uniqueName('create');

    await tag.openCreateForm();
    await tag.fillName(name);
    await tag.submit();
    await tag.expectCreated();

    const row = await tag.readRow(name);
    expect(row, 'the new tag should be in the list').toBeTruthy();
    expect(row.Name).toBe(name);
  });

  // ── TC-TAG-002 ─────────────────────────────────────────────────
  test('TC-TAG-002 | Submitting without a Name should be rejected', async ({ page }) => {
    const tag = new TagPage(page);
    await tag.openCreateForm();

    await tag.submitAndSettle();

    await expect(page).toHaveURL(/\/admin\/tags\/create/);
    expect(await page.locator('form :invalid').count(),
      'the browser should be blocking submit on the empty Name').toBeGreaterThan(0);
  });

  // ── TC-TAG-003 ─────────────────────────────────────────────────
  test('TC-TAG-003 | A duplicate Name should be rejected', async ({ page }) => {
    const tag = new TagPage(page);
    await tag.openCreateForm();

    await tag.fillName(SEEDED_TAG);
    await tag.submitAndSettle();

    await expect(tag.validationMessages
      .filter({ hasText: /name has already been taken/i }).first()).toBeVisible({ timeout: 30000 });
    await expect(page).toHaveURL(/\/admin\/tags\/create/);
  });

  // ── TC-TAG-004 ─────────────────────────────────────────────────
  // Whitespace-only input should not sneak past a required check.
  test('TC-TAG-004 | A whitespace-only Name should not create a blank tag', async ({ page }) => {
    const tag = new TagPage(page);
    await tag.openCreateForm();

    await tag.fillName('   ');
    await tag.submitAndSettle();

    if (/\/admin\/tags(\?.*)?$/.test(page.url())) {
      // If the app accepted it, make sure it did not store an empty-named row
      const blank = await page.evaluate(() => {
        const heads = [...document.querySelectorAll('thead th')].map((h) => h.innerText.trim());
        const iName = heads.indexOf('Name');
        return [...document.querySelectorAll('tbody tr')]
          .some((r) => ((r.querySelectorAll('td')[iName]?.innerText) || '').trim() === '');
      });
      expect(blank, 'a tag with an empty name must not exist').toBe(false);
    } else {
      await expect(page).toHaveURL(/\/admin\/tags\/create/);
    }
  });

  // ── TC-TAG-005 ─────────────────────────────────────────────────
  test('TC-TAG-005 | Cancel should discard the form and return to the Tags list', async ({ page }) => {
    const tag = new TagPage(page);
    const name = uniqueName('cancelled');
    await tag.openCreateForm();

    await tag.fillName(name);
    await tag.cancel();

    await expect(page).toHaveURL(/\/admin\/tags(\?.*)?$/);
    await tag.searchList(name);
    await expect(page.locator('tbody tr', { hasText: name })).toHaveCount(0);
  });

  // ── TC-TAG-006 ─────────────────────────────────────────────────
  // Tags is the only create form of the four checked that does NOT stash a
  // draft in localStorage. Asserting it keeps that true.
  test('TC-TAG-006 | An abandoned create form should not reappear on the next visit', async ({ page }) => {
    const tag = new TagPage(page);
    await tag.openCreateForm();
    await tag.fillName(`qa-tag-leak-${stamp()}`);

    await tag.gotoList();
    await page.waitForTimeout(1200);
    await page.goto('/admin/tags/create', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1800);

    await expect(tag.nameField, 'a fresh create form should be empty').toHaveValue('');
    expect(await page.evaluate(() => {
      try { return localStorage.getItem('tag'); } catch { return null; }
    }), 'no draft should be stashed for tags').toBeNull();
  });

  // ── TC-TAG-007 ─────────────────────────────────────────────────
  test('TC-TAG-007 | An existing tag should be editable', async ({ page }) => {
    const tag = new TagPage(page);
    const name = uniqueName('edit');

    await tag.openCreateForm();
    await tag.fillName(name);
    await tag.submit();
    await tag.expectCreated();

    const renamed = `${name}-renamed`;
    createdHere.add(renamed);
    await tag.gotoEditByName(name);
    await tag.fillName(renamed);
    await page.locator('button:has-text("Update"), button[type="submit"]').last().click();
    await page.waitForURL(/\/admin\/tags(\?.*)?$/, { timeout: 30000 });

    const row = await tag.readRow(renamed);
    expect(row).toBeTruthy();
    expect(row.Name).toBe(renamed);
  });

  // ── TC-TAG-008 ─────────────────────────────────────────────────
  test('TC-TAG-008 | Delete should ask for confirmation and remove the tag on YES', async ({ page }) => {
    const tag = new TagPage(page);
    const name = uniqueName('deletable');

    await tag.openCreateForm();
    await tag.fillName(name);
    await tag.submit();
    await tag.expectCreated();

    const row = await tag.findInList(name);
    await row.locator('button.action-pill--danger, button.action-pill--delete').first().click();
    await expect(tag.confirmDialog).toBeVisible({ timeout: 15000 });
    await expect(tag.confirmDialog).toContainText(/are you sure you want to delete/i);
    await tag.confirmYesButton.click();
    await page.waitForTimeout(2500);

    await tag.gotoList();
    await tag.searchList(name);
    await expect(page.locator('tbody tr', { hasText: name })).toHaveCount(0);
  });

  // ── TC-TAG-009 ─────────────────────────────────────────────────
  test('TC-TAG-009 | Answering NO to the delete confirmation should keep the tag', async ({ page }) => {
    const tag = new TagPage(page);
    const name = uniqueName('kept');

    await tag.openCreateForm();
    await tag.fillName(name);
    await tag.submit();
    await tag.expectCreated();

    const removed = await tag.deleteByName(name, { confirm: false });
    expect(removed, 'answering NO must not delete the tag').toBe(false);

    const row = await tag.readRow(name);
    expect(row).toBeTruthy();
  });

  // ── TC-TAG-010 ─────────────────────────────────────────────────
  test('TC-TAG-010 | Search should narrow the list to matching tags', async ({ page }) => {
    const tag = new TagPage(page);
    await tag.gotoList();
    await page.waitForTimeout(2200);

    await tag.searchList('cashmere');
    const rows = await page.evaluate(() => {
      const heads = [...document.querySelectorAll('thead th')].map((h) => h.innerText.trim());
      const iName = heads.indexOf('Name');
      return [...document.querySelectorAll('tbody tr')]
        .filter((r) => !/No records to show/i.test(r.innerText))
        .map((r) => (r.querySelectorAll('td')[iName]?.innerText || '').trim());
    });
    expect(rows.length, 'search should return something').toBeGreaterThan(0);
    expect(rows.every((r) => /cashmere/i.test(r)), 'every row should match the term').toBe(true);
  });

  // ── TC-TAG-011 ─────────────────────────────────────────────────
  // The list is large, so this checks the whole set rather than page one —
  // reading a single page would under-report and pass for the wrong reason.
  test('TC-TAG-011 | The seeded tag vocabulary should all be present, with no duplicates', async ({ page }) => {
    const tag = new TagPage(page);

    const total = await tag.totalFromFooter();
    expect(total, 'the footer should report a total').toBeGreaterThan(900);

    const names = await tag.allTagNames();
    expect(names.length, 'paging should return the whole list, not one page').toBe(total);

    const lower = names.map((n) => n.toLowerCase());
    expect(new Set(lower).size, 'tag names should be unique').toBe(lower.length);

    const present = new Set(lower);
    for (const expected of [
      // NOTE: compared lower-cased. 'Cotton' pre-existed in QA with a capital,
      // and the server's uniqueness check is case-insensitive, so the seeded
      // lowercase 'cotton' was correctly refused as a duplicate.
      'cotton', 'cashmere', 'slim-fit', 'streetwear', 'organic', 'machine-wash',
      'womens-dress', 'mens-jacket', 'summer', 'best-seller',
    ]) {
      expect(present.has(expected), `tag "${expected}" should exist`).toBe(true);
    }
  });

});

// Remove everything this worker created — tags do support delete.
test.afterAll(async ({ browser }) => {
  test.setTimeout(180000);
  const context = await browser.newContext({ storageState: 'playwright/.auth/user.json' });
  const page = await context.newPage();
  try {
    for (const r of ['**/admin/fetch-notifications', '**/admin/fetch-read-notifications']) {
      await page.route(r, (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: '{"data":[],"unread_count":0}' }));
    }
    const tag = new TagPage(page);
    for (const name of createdHere) {
      await tag.deleteByName(name).catch(() => {});
    }
  } catch {
    // best effort — teardown must never fail the run
  } finally {
    await context.close().catch(() => {});
  }
});
