// tests/admin/add-category.spec.js
// Module: Inventory → Categories (a hierarchy, any depth)
// URLs:   /admin/categories            the tree
//         /admin/categories/create     top-level category
//         /admin/categories/create/<parentId>   subcategory of that parent
//
// ─── Read this before running ────────────────────────────────────────────────
//
// The screen is a TREE, not a grid — no thead/tbody, no pager. Anything needing
// the whole set reads `GET /admin/fetch-categories`, which returns it nested in
// one request; `CategoryPage.allCategories()` flattens that.
//
// A CATEGORY NAME MUST BE UNIQUE ACROSS THE WHOLE TREE, not per parent, so every
// name here is timestamped. That constraint is itself covered by TC-CAT-014.
//
// Delete is offered on some nodes only, so this suite cleans up what it can and
// names everything `QA Cat …` so anything left behind is obvious.
//
// Expected messages are the server's own wording, captured from the live form.

const { test, expect } = require('@playwright/test');
const { CategoryPage } = require('../../pages/admin/CategoryPage');

// ─── Test Data ──────────────────────────────────────────────────────────────

// Seeded and expected to exist, used for the duplicate check.
const PRE_EXISTING = "Men's Apparel";

const stamp = () => `${Date.now()}${Math.floor(Math.random() * 100)}`;
const createdHere = [];
const uniqueName = (p) => { const n = `QA Cat ${p} ${stamp()}`; return n; };

/** Create a category through the real form and return {name, id}. */
async function makeCategory(page, label, { parentId = null, threshold, ecommerce } = {}) {
  const cat = new CategoryPage(page);
  const name = uniqueName(label);
  await cat.openCreateForm(parentId);
  await cat.fill({ name, threshold, ecommerce });
  await cat.submit();
  await cat.expectCreated();
  const row = await cat.findByName(name);
  expect(row, `the "${name}" category should have been created`).toBeTruthy();
  createdHere.push({ id: row.id, name });
  return { name, id: row.id, row };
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

test.describe('Inventory → Categories', () => {
  // Each case creates records and re-reads the tree on a slow QA box.
  test.describe.configure({ timeout: 150000 });

  // ── TC-CAT-001 ─────────────────────────────────────────────────
  test('TC-CAT-001 | Should create a top-level category', async ({ page }) => {
    const cat = new CategoryPage(page);
    const { name, id } = await makeCategory(page, 'top');

    const row = await cat.findByName(name);
    expect(row.level, 'a category created from /create should be at the root').toBe(1);
    expect(row.parentId, 'a root category has no parent').toBeFalsy();
    expect(await cat.pathOf(id)).toEqual([name]);
  });

  // ── TC-CAT-002 ─────────────────────────────────────────────────
  test('TC-CAT-002 | Should create a subcategory under a category', async ({ page }) => {
    const cat = new CategoryPage(page);
    const parent = await makeCategory(page, 'parent');
    const child = await makeCategory(page, 'child', { parentId: parent.id });

    const row = await cat.findByName(child.name);
    expect(row.parentId, 'the child should point at its parent').toBe(Number(parent.id));
    expect(row.level).toBe(2);
    expect(await cat.pathOf(child.id)).toEqual([parent.name, child.name]);
  });

  // ── TC-CAT-003 ─────────────────────────────────────────────────
  // The shape the business asked for: category → subcategory → subcategory.
  test('TC-CAT-003 | Should nest three levels deep', async ({ page }) => {
    const cat = new CategoryPage(page);
    const l1 = await makeCategory(page, 'l1');
    const l2 = await makeCategory(page, 'l2', { parentId: l1.id });
    const l3 = await makeCategory(page, 'l3', { parentId: l2.id });

    expect(await cat.pathOf(l3.id)).toEqual([l1.name, l2.name, l3.name]);
    expect((await cat.findByName(l3.name)).level).toBe(3);
    expect(await cat.depthUnder(l1.id), 'the branch should be three deep').toBe(3);
  });

  // ── TC-CAT-004 ─────────────────────────────────────────────────
  // "any subcategory can again have a new subcategory" — so depth is not capped
  // at three. This records that a fourth level is genuinely accepted.
  test('TC-CAT-004 | Nesting should not be capped at three levels', async ({ page }) => {
    const cat = new CategoryPage(page);
    const l1 = await makeCategory(page, 'd1');
    const l2 = await makeCategory(page, 'd2', { parentId: l1.id });
    const l3 = await makeCategory(page, 'd3', { parentId: l2.id });
    const l4 = await makeCategory(page, 'd4', { parentId: l3.id });

    expect((await cat.findByName(l4.name)).level).toBe(4);
    expect(await cat.depthUnder(l1.id)).toBe(4);
  });

  // ── TC-CAT-005 ─────────────────────────────────────────────────
  test('TC-CAT-005 | A category should be able to hold several subcategories', async ({ page }) => {
    const cat = new CategoryPage(page);
    const parent = await makeCategory(page, 'multi');
    const a = await makeCategory(page, 'kidA', { parentId: parent.id });
    const b = await makeCategory(page, 'kidB', { parentId: parent.id });
    const c = await makeCategory(page, 'kidC', { parentId: parent.id });

    const kids = await cat.childrenOf(Number(parent.id));
    expect(kids.map((k) => k.name).sort()).toEqual([a.name, b.name, c.name].sort());
  });

  // ── TC-CAT-006 ─────────────────────────────────────────────────
  test('TC-CAT-006 | Submitting without a Name should be rejected', async ({ page }) => {
    const cat = new CategoryPage(page);
    await cat.openCreateForm();

    await cat.submitAndSettle();

    await expect(page).toHaveURL(/\/admin\/categories\/create/);
    expect(await page.locator('form :invalid').count(),
      'the browser should be blocking submit on the empty Name').toBeGreaterThan(0);
  });

  // ── TC-CAT-007 ─────────────────────────────────────────────────
  test('TC-CAT-007 | A whitespace-only Name should be rejected', async ({ page }) => {
    const cat = new CategoryPage(page);
    await cat.openCreateForm();

    await cat.fillName('   ');
    await cat.submitAndSettle();

    await expect(cat.validationMessages
      .filter({ hasText: /name field is required/i }).first()).toBeVisible({ timeout: 30000 });
  });

  // ── TC-CAT-008 ─────────────────────────────────────────────────
  test('TC-CAT-008 | A duplicate Name should be rejected', async ({ page }) => {
    const cat = new CategoryPage(page);
    await cat.openCreateForm();

    await cat.fillName(PRE_EXISTING);
    await cat.submitAndSettle();

    await expect(cat.validationMessages
      .filter({ hasText: /name has already been taken/i }).first()).toBeVisible({ timeout: 30000 });
  });

  // ── TC-CAT-009 ─────────────────────────────────────────────────
  test('TC-CAT-009 | A Name longer than 255 characters should be rejected', async ({ page }) => {
    const cat = new CategoryPage(page);
    await cat.openCreateForm();

    await cat.fillName('Z'.repeat(300));
    await cat.submitAndSettle();

    await expect(cat.validationMessages
      .filter({ hasText: /not be greater than 255 characters/i }).first()).toBeVisible({ timeout: 30000 });
  });

  // ── TC-CAT-010 ─────────────────────────────────────────────────
  // The field is pre-filled with 60, which is easy to mistake for "optional".
  test('TC-CAT-010 | Stock Age Threshold should default to 60 and be required', async ({ page }) => {
    const cat = new CategoryPage(page);
    await cat.openCreateForm();

    expect(await cat.threshold(), 'the threshold arrives pre-filled').toBe('60');

    await cat.fillName(uniqueName('nothr'));
    await cat.fillThreshold('');
    await cat.submitAndSettle();

    await expect(cat.validationMessages
      .filter({ hasText: /stock age threshold is required/i }).first()).toBeVisible({ timeout: 30000 });
  });

  // ── TC-CAT-011 ─────────────────────────────────────────────────
  test('TC-CAT-011 | Stock Age Threshold should refuse values below 1', async ({ page }) => {
    const cat = new CategoryPage(page);

    for (const bad of ['0', '-5']) {
      await cat.openCreateForm();
      await cat.fill({ name: uniqueName(`thr${bad}`), threshold: bad });
      await cat.submitAndSettle();
      await expect(cat.validationMessages.filter({ hasText: /at least 1/i }).first(),
        `threshold "${bad}" should be refused`).toBeVisible({ timeout: 30000 });
    }
  });

  // ── TC-CAT-012 ─────────────────────────────────────────────────
  test('TC-CAT-012 | Stock Age Threshold should refuse non-integers', async ({ page }) => {
    const cat = new CategoryPage(page);

    for (const bad of ['abc', '2.5']) {
      await cat.openCreateForm();
      await cat.fill({ name: uniqueName(`thrx`), threshold: bad });
      await cat.submitAndSettle();
      await expect(cat.validationMessages.filter({ hasText: /must be an integer/i }).first(),
        `threshold "${bad}" should be refused`).toBeVisible({ timeout: 30000 });
    }
  });

  // ── TC-CAT-013 ─────────────────────────────────────────────────
  test('TC-CAT-013 | Status should default ON and E-commerce OFF', async ({ page }) => {
    const cat = new CategoryPage(page);
    await cat.openCreateForm();

    expect(await cat.statusToggle.isChecked(), 'Status defaults on').toBe(true);
    expect(await cat.ecommerceToggle.isChecked(), 'E-commerce availability defaults off').toBe(false);
  });

  // ── TC-CAT-014 ── DESIGN LIMITATION (issue #70) ────────────────
  // Names are unique across the WHOLE tree, not within a parent, so a real
  // taxonomy cannot hold "Mens → Shirts" and "Womens → Shirts". Expected-to-fail
  // so it reports if uniqueness is ever scoped to the parent.
  test('TC-CAT-014 | The same subcategory name should be allowed under different parents', async ({ page }) => {
    test.fail();
    const cat = new CategoryPage(page);
    const p1 = await makeCategory(page, 'scopeA');
    const p2 = await makeCategory(page, 'scopeB');
    const shared = uniqueName('shared');

    await cat.openCreateForm(p1.id);
    await cat.fill({ name: shared });
    await cat.submitAndSettle();
    expect(await cat.findByName(shared), 'the first one should be created').toBeTruthy();

    await cat.openCreateForm(p2.id);
    await cat.fill({ name: shared });
    await cat.submitAndSettle();

    await expect(page, 'the same name under a different parent should be allowed')
      .toHaveURL(/\/admin\/categories(\?.*)?$/);
  });

  // ── TC-CAT-015 ── KNOWN DEFECT (issue #71) ─────────────────────
  // /create and /create/<parentId> render an identical screen: the heading reads
  // "Add Category" either way and the parent is never named, so there is nothing
  // on the form to tell you whether you are creating a root or a child.
  test('TC-CAT-015 | The subcategory form should say which parent it belongs to', async ({ page }) => {
    test.fail();
    const cat = new CategoryPage(page);
    const parent = await makeCategory(page, 'named');

    await cat.openCreateForm(parent.id);
    const text = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' '));
    expect(text, `the form should name its parent "${parent.name}"`).toContain(parent.name);
  });

  // ── TC-CAT-016 ─────────────────────────────────────────────────
  test('TC-CAT-016 | The tree should show how many subcategories a node has', async ({ page }) => {
    const cat = new CategoryPage(page);
    const parent = await makeCategory(page, 'counted');
    await makeCategory(page, 'c1', { parentId: parent.id });
    await makeCategory(page, 'c2', { parentId: parent.id });

    await cat.gotoTree();
    const label = await cat.subcategoryLabel(parent.name);
    expect(label, 'the node should report its subcategory count').toMatch(/2\s+subcategor/i);
  });

  // ── TC-CAT-017 ─────────────────────────────────────────────────
  test('TC-CAT-017 | Each node should offer a link to add a subcategory beneath it', async ({ page }) => {
    const cat = new CategoryPage(page);
    const parent = await makeCategory(page, 'addlink');

    await cat.gotoTree();
    const url = await cat.addChildUrlFor(parent.name);
    expect(url, 'the node should link to its own create-child form')
      .toBe(`/admin/categories/create/${parent.id}`);
  });

  // ── TC-CAT-018 ─────────────────────────────────────────────────
  test('TC-CAT-018 | An existing category should be editable', async ({ page }) => {
    const cat = new CategoryPage(page);
    const { name, id } = await makeCategory(page, 'edit', { ecommerce: false });

    const renamed = `${name} renamed`;
    await cat.gotoEdit(id);
    await cat.fillName(renamed);
    await cat.setEcommerce(true);
    await cat.updateButton.click();
    await page.waitForURL(/\/admin\/categories(\?.*)?$/, { timeout: 40000 });

    const row = await cat.findByName(renamed);
    expect(row, 'the renamed category should be in the tree').toBeTruthy();
    expect(row.id).toBe(Number(id));
    createdHere.push({ id: row.id, name: renamed });

    await cat.gotoEdit(id);
    expect(await cat.ecommerceToggle.isChecked(), 'the edited flag should have stuck').toBe(true);
  });

  // ── TC-CAT-019 ─────────────────────────────────────────────────
  // Editing must not detach a child from its parent.
  test('TC-CAT-019 | Editing a subcategory should keep its parent', async ({ page }) => {
    const cat = new CategoryPage(page);
    const parent = await makeCategory(page, 'keepparent');
    const child = await makeCategory(page, 'keepchild', { parentId: parent.id });

    const renamed = `${child.name} v2`;
    await cat.gotoEdit(child.id);
    await cat.fillName(renamed);
    await cat.updateButton.click();
    await page.waitForURL(/\/admin\/categories(\?.*)?$/, { timeout: 40000 });

    const row = await cat.findByName(renamed);
    expect(row, 'the renamed child should still exist').toBeTruthy();
    expect(row.parentId, 'it should still hang off the same parent').toBe(Number(parent.id));
    createdHere.push({ id: row.id, name: renamed });
  });

  // ── TC-CAT-020 ── KNOWN DEFECT (issue #72) ─────────────────────
  // The form stashes a draft under the localStorage key `category` and restores
  // it — the fifth module with this defect after Templates (`template`), Seasons
  // (`season`), Departments (`department`) and Unit of Measures (`unitOfMeasure`).
  // The key appears only once something is typed, which is why a pristine form
  // looks clean. Note this navigates WITHOUT the page object's helper, because
  // `openCreateForm()` deliberately clears the key.
  test('TC-CAT-020 | An abandoned create form should not reappear on the next visit', async ({ page }) => {
    test.fail();
    const cat = new CategoryPage(page);

    await page.goto('/admin/categories/create', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => { try { localStorage.removeItem('category'); } catch {} });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
    await cat.fillName(`QA Cat leak ${stamp()}`);

    await cat.gotoTree();
    await page.waitForTimeout(1200);
    await page.goto('/admin/categories/create', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1800);

    await expect(cat.nameField, 'a fresh create form should be empty').toHaveValue('');
    expect(await page.evaluate(() => {
      try { return localStorage.getItem('category'); } catch { return null; }
    }), 'no draft should be stashed for categories').toBeNull();
  });

  // ── TC-CAT-023 ── KNOWN DEFECT (issue #72) ─────────────────────
  // Worse than a plain leak: the SUBCATEGORY form reads the same key, so a
  // half-typed root category reappears when adding a child elsewhere.
  test('TC-CAT-023 | A draft from the root form should not leak into a subcategory form', async ({ page }) => {
    test.fail();
    const cat = new CategoryPage(page);
    const parent = await makeCategory(page, 'leakparent');
    const marker = `QA Cat crossleak ${stamp()}`;

    await page.goto('/admin/categories/create', { waitUntil: 'domcontentloaded' });
    await page.evaluate(() => { try { localStorage.removeItem('category'); } catch {} });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);
    await cat.fillName(marker);

    await page.goto(`/admin/categories/create/${parent.id}`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1800);

    await expect(cat.nameField,
      'the subcategory form should not inherit the root form draft').not.toHaveValue(marker);
  });

  // ── TC-CAT-021 ─────────────────────────────────────────────────
  test('TC-CAT-021 | Reset Form should clear the form without saving', async ({ page }) => {
    const cat = new CategoryPage(page);
    await cat.openCreateForm();

    const name = `QA Cat reset ${stamp()}`;
    await cat.fill({ name, threshold: 99 });
    await cat.resetFormButton.click();
    await page.waitForTimeout(1200);

    await expect(cat.nameField).toHaveValue('');
    await expect(page).toHaveURL(/\/admin\/categories\/create/);
    expect(await cat.findByName(name), 'nothing should have been saved').toBeNull();
  });

  // ── TC-CAT-022 ─────────────────────────────────────────────────
  // The seeded taxonomy: mixed depth, and every planned level present.
  test('TC-CAT-022 | The seeded taxonomy should be present with mixed depth', async ({ page }) => {
    const cat = new CategoryPage(page);
    const all = await cat.allCategories();

    expect(all.length, 'the tree should hold the seeded taxonomy').toBeGreaterThan(1500);

    const byLevel = {};
    for (const c of all) byLevel[c.level] = (byLevel[c.level] || 0) + 1;
    expect(byLevel[1], 'there should be many root categories').toBeGreaterThan(50);
    expect(byLevel[2], 'and a large second level').toBeGreaterThan(300);
    expect(byLevel[3], 'and a larger third level').toBeGreaterThan(1000);

    // names are unique tree-wide, which the app enforces
    const lower = all.map((c) => c.name.toLowerCase());
    expect(new Set(lower).size, 'category names should be unique').toBe(lower.length);

    // the three shapes the business asked for all exist
    const roots = all.filter((c) => !c.parentId);
    const depth = (id) => {
      const kids = all.filter((x) => x.parentId === id);
      return kids.length ? 1 + Math.max(...kids.map((k) => depth(k.id))) : 1;
    };
    const depths = roots.map((r) => depth(r.id));
    expect(depths.filter((d) => d === 1).length, 'some roots stand alone').toBeGreaterThan(0);
    expect(depths.filter((d) => d === 2).length, 'some roots are two levels').toBeGreaterThan(0);
    expect(depths.filter((d) => d >= 3).length, 'some roots are three levels').toBeGreaterThan(0);

    // a known seeded path
    const known = all.find((c) => c.name === 'Womens Dresses Cotton');
    expect(known, 'a seeded level-3 category should exist').toBeTruthy();
    expect(await cat.pathOf(known.id)).toEqual(['Womens', 'Womens Dresses', 'Womens Dresses Cotton']);
  });
});

// ─── Teardown ────────────────────────────────────────────────────────────────
// Delete is offered on some nodes only, so this removes what it can — children
// first, since a parent with children may refuse — and leaves the rest named
// `QA Cat …` so anything remaining is obviously test residue.
test.afterAll(async ({ browser }) => {
  test.setTimeout(240000);
  const context = await browser.newContext({ storageState: 'playwright/.auth/user.json' });
  const page = await context.newPage();
  try {
    for (const r of ['**/admin/fetch-notifications', '**/admin/fetch-read-notifications']) {
      await page.route(r, (route) =>
        route.fulfill({ status: 200, contentType: 'application/json', body: '{"data":[],"unread_count":0}' }));
    }
    const cat = new CategoryPage(page);
    for (const { id } of [...createdHere].reverse()) {
      await cat.deleteById(id).catch(() => {});
    }
  } catch {
    // best effort — teardown must never fail the run
  } finally {
    await context.close().catch(() => {});
  }
});
