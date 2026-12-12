// tests/admin/products-pending-approval.spec.js
// Module: Inventory → Products Pending Approval (/admin/draft-products)
// Investigation + findings: docs/pending-approval-performance.md ; issues-report.md Session 5 (#41–#50).
// The ad-hoc investigation harness (navigation paths, API matrix, soak, concurrency, fault injection)
// is summarised in that doc; this spec keeps the repeatable, low-load subset.
//
// Client report: "sometimes takes more than 4 minutes to load, even when there are no products in the list".
//
// Read-only by design: nothing here approves, deletes or edits a draft product.
// Load budgets are deliberately generous (QA measures ~1–4.5s end to end) and can be tightened
// per environment with PPA_UI_BUDGET_MS / PPA_API_BUDGET_MS.
//
// Tests marked test.fail() document a CONFIRMED defect; they flip to "unexpected pass" once fixed.

const { test, expect } = require('@playwright/test');
const { PendingApprovalPage, LIST_API } = require('../../pages/admin/PendingApprovalPage');

const UI_BUDGET_MS = Number(process.env.PPA_UI_BUDGET_MS || 10000);
const API_BUDGET_MS = Number(process.env.PPA_API_BUDGET_MS || 3000);
const NO_MATCH = `zz-ppa-nomatch-${Date.now()}`;

test.describe.configure({ timeout: 360000 });

test.beforeEach(async ({ page }) => {
  // Same as the other admin specs: the auto-opening notifications modal (issue #1) blocks clicks.
  await page.route('**/admin/fetch-notifications', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [], unread_count: 0 }) }));
  await page.route('**/admin/fetch-read-notifications', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ data: [] }) }));
});

/** Direct API call through page.request, which shares the logged-in browser context's cookies. */
async function listApi(page, query) {
  const start = Date.now();
  const res = await page.request.get(`${LIST_API}?${query}`, { headers: { accept: 'application/json', 'x-requested-with': 'XMLHttpRequest' }, maxRedirects: 0 });
  return { ms: Date.now() - start, res };
}

const BASE_QUERY = 'per_page=10&page=1&sort_direction=desc';
const totalOf = async (page, query) => (await (await listApi(page, query)).res.json()).total_records;

test.describe('Products Pending Approval → load time', () => {
  test('PPA-01 | Direct URL: table settles within the UI budget', async ({ page }) => {
    const ppa = new PendingApprovalPage(page);
    const { ms, response } = await ppa.open();
    expect(response.status(), 'list API status').toBe(200);
    expect(['rows', 'empty']).toContain(await ppa.state());
    expect(ms, `settled in ${ms}ms`).toBeLessThan(UI_BUDGET_MS);
  });

  test('PPA-02 | Inventory menu → Products Pending Approval settles within the UI budget', async ({ page }) => {
    const ppa = new PendingApprovalPage(page);
    const { ms, response } = await ppa.openViaMenu();
    expect(response.status()).toBe(200);
    expect(ms, `settled in ${ms}ms`).toBeLessThan(UI_BUDGET_MS);
  });

  test('PPA-03 | Empty result (no-match search) shows the empty state within the UI budget', async ({ page }) => {
    const ppa = new PendingApprovalPage(page);
    await ppa.open();
    const { ms, response } = await ppa.searchFor(NO_MATCH);
    expect(response.status()).toBe(200);
    expect((await response.json()).total_records).toBe(0);
    await expect(ppa.emptyText).toHaveText('No records to show');
    expect(ms, `settled in ${ms}ms (includes the 1s search debounce)`).toBeLessThan(UI_BUDGET_MS);
  });

  test('PPA-04 | List API: 10 sequential calls, empty and non-empty, all within the API budget', async ({ page }) => {
    const timings = [];
    for (let i = 0; i < 5; i += 1) {
      for (const query of [BASE_QUERY, `${BASE_QUERY}&search_text=${NO_MATCH}`]) {
        const { ms, res } = await listApi(page, query);
        expect(res.status(), query).toBe(200);
        timings.push(ms);
      }
    }
    const worst = Math.max(...timings);
    test.info().annotations.push({ type: 'timings', description: timings.join(', ') });
    expect(worst, `slowest call ${worst}ms of [${timings.join(', ')}]`).toBeLessThan(API_BUDGET_MS);
  });
});

test.describe('Products Pending Approval → failure feedback', () => {
  test('PPA-05 | A failed list request tells the user, instead of showing "No records to show"', async ({ page }) => {
    test.fail(true, 'KNOWN issue #41: JTable swallows every non-cancel error and renders the empty state.');
    await page.route(`**${LIST_API}**`, (route) => route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"Server Error"}' }));
    const ppa = new PendingApprovalPage(page);
    await page.goto('/admin/draft-products', { waitUntil: 'domcontentloaded' });
    await ppa.waitForSettled(60000);
    await expect(ppa.emptyText, 'a server error must not be presented as an empty list').toBeHidden();
  });

  test('PPA-06 | Expired session while on the page sends the user to login, not to an empty list', async ({ page, context }) => {
    test.fail(true, 'KNOWN issue #42: after the session expires the search shows "No records to show".');
    const ppa = new PendingApprovalPage(page);
    await ppa.open();
    const cookies = await context.cookies();
    await context.clearCookies();
    await context.addCookies(cookies.filter((c) => !/_session$/.test(c.name)));
    await ppa.search.fill('Batch');
    await expect(page).toHaveURL(/\/admin(\/login)?$/, { timeout: 15000 });
  });

  test('PPA-07 | A slow list request gives feedback or times out instead of an endless skeleton', async ({ page }) => {
    test.fail(true, 'KNOWN issue #43: no client timeout, no message, no retry — the skeleton stays indefinitely.');
    await page.route(`**${LIST_API}**`, async (route) => { await new Promise((r) => setTimeout(r, 45000)); await route.continue().catch(() => {}); });
    const ppa = new PendingApprovalPage(page);
    await page.goto('/admin/draft-products', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(30000); // a user has waited 30s
    await expect(ppa.skeletonRows.first(), 'after 30s the user should see a message, not placeholder rows').toBeHidden();
  });
});

test.describe('Products Pending Approval → API validation & correctness', () => {
  for (const [id, label, query] of [
    ['PPA-08', 'per_page=-1', 'per_page=-1&page=1&sort_direction=desc'],
    ['PPA-09', 'unknown sort_by column', `${BASE_QUERY}&sort_by=not_a_column`],
    ['PPA-10', 'a one-value date_range', `${BASE_QUERY}&date_range[]=2026-09-01`],
  ]) {
    test(`${id} | ${label} is rejected with 422, not a 500`, async ({ page }) => {
      test.fail(true, `KNOWN issue #44: ${label} returns HTTP 500.`);
      const { res } = await listApi(page, query);
      expect(res.status()).toBe(422);
    });
  }

  test('PPA-11 | Searching for "%" does not match every product', async ({ page }) => {
    test.fail(true, 'KNOWN issue #45: LIKE wildcards are not escaped; "%" and "_" match everything.');
    const all = await totalOf(page, BASE_QUERY);
    test.skip(all === 0, 'needs at least one pending product to be meaningful');
    expect(await totalOf(page, `${BASE_QUERY}&search_text=%25`)).toBe(0);
  });

  test('PPA-12 | Empty result footer reads 0 entries, not "Showing 1–0 of 0"', async ({ page }) => {
    test.fail(true, 'KNOWN issue #46: footer shows "Showing 1–0 of 0 entries".');
    const ppa = new PendingApprovalPage(page);
    await ppa.open();
    await ppa.searchFor(NO_MATCH);
    await expect(ppa.footer).not.toContainText('1–0');
  });

  test('PPA-13 | Opening the Filters panel does not re-query the list', async ({ page }) => {
    test.fail(true, 'KNOWN issue #47: opening Filters fires a second fetch-draft-products (product_sync_type_id=1).');
    const ppa = new PendingApprovalPage(page);
    await ppa.open();
    const calls = [];
    page.on('request', (r) => { if (r.url().includes(LIST_API)) calls.push(r.url()); });
    await ppa.filtersButton.click();
    await page.locator('.filter-card').first().waitFor();
    await page.waitForTimeout(3000);
    expect(calls, calls.join('\n')).toHaveLength(0);
  });

  test('PPA-14 | Employee filter returns the products that employee created', async ({ page }) => {
    test.fail(true, 'KNOWN issue #48: the picker sends the employee id, the list compares it with the creator admin id.');
    const list = await (await listApi(page, `${BASE_QUERY}&per_page=100`)).res.json();
    const row = list.data.find((r) => (r.created_by || '').trim());
    test.skip(!row, 'needs a pending product with a creator');
    const lookup = await page.request.get(`/admin/get-filtered-employees?search_text=${encodeURIComponent(row.created_by.trim())}`, { headers: { accept: 'application/json' } });
    const match = ((await lookup.json()).employees || []).filter((e) => e.name.trim() === row.created_by.trim());
    test.skip(match.length !== 1, `creator "${row.created_by.trim()}" does not map to exactly one employee`);
    expect(await totalOf(page, `${BASE_QUERY}&employee_id=${match[0].id}`)).toBeGreaterThan(0);
  });

  test('PPA-15 | Product Collection filter with a collection that does not exist returns nothing', async ({ page }) => {
    test.fail(true, 'KNOWN issue #49: product_collection_ids is ignored by the list API.');
    test.skip((await totalOf(page, BASE_QUERY)) === 0, 'needs at least one pending product to be meaningful');
    expect(await totalOf(page, `${BASE_QUERY}&product_collection_ids[]=99999999`)).toBe(0);
  });

  test('PPA-16 | Sync Status options are mutually exclusive (Sync vs Not Sync With Ecommerce)', async ({ page }) => {
    test.fail(true, 'KNOWN issue #49: product_sync_type_id is ignored by the list API.');
    const all = await totalOf(page, BASE_QUERY);
    test.skip(all === 0, 'needs at least one pending product to be meaningful');
    const synced = await totalOf(page, `${BASE_QUERY}&product_sync_type_id=2`);
    const notSynced = await totalOf(page, `${BASE_QUERY}&product_sync_type_id=5`);
    expect(synced + notSynced, `synced=${synced} notSynced=${notSynced} all=${all}`).toBeLessThanOrEqual(all);
  });
});
