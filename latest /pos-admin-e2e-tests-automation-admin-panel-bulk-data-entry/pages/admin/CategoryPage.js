// pages/admin/CategoryPage.js
// Module: Inventory → Categories
// URLs:   https://posqa.artisanscloud.com.my/admin/categories
//         https://posqa.artisanscloud.com.my/admin/categories/create           (top level)
//         https://posqa.artisanscloud.com.my/admin/categories/create/<parentId> (subcategory)
//         https://posqa.artisanscloud.com.my/admin/categories/<id>/edit
//
// Form shape (as rendered by QA):
//   Name*, Code, Stock Age Threshold* (defaults to 60), Description (rich text),
//   Status? (defaults ON), Available in E-commerce? (defaults OFF),
//   three image uploads. Submit reads "Create Category".
//
// ─── Read this before automating ─────────────────────────────────────────────
//
//  * THE LIST IS A TREE, NOT A GRID. There is no `thead`/`tbody` and no pager:
//    nodes nest, each showing "<n> subcategories". Anything that needs the whole
//    set should read `GET /admin/fetch-categories`, which returns the entire tree
//    NESTED in one request — far cheaper and more reliable than scraping.
//
//  * THE PARENT IS IN THE URL, NOT THE FORM. A subcategory is created by opening
//    `/categories/create/<parentId>`; the form itself has no parent picker and
//    never names the parent, so the two forms are indistinguishable on screen
//    (see issues-report.md — the create screen does not say what it is a child of).
//
//  * NESTING IS NOT CAPPED at three levels. A fourth level was created
//    successfully, which matches the intended design (any subcategory may have
//    its own subcategory).
//
//  * A NAME MUST BE UNIQUE ACROSS THE WHOLE TREE, not within its parent. The
//    same name was accepted under one parent and then refused under a different
//    parent AND at top level. So "Shirts" cannot exist under both Mens and
//    Womens — names have to be qualified.
//
//  * `stock_age_threshold` IS required and PRE-FILLED with 60. Clearing it gives
//    "This Stock Age Threshold is required."; it must be an integer of at least 1.
//    Do not mistake the pre-filled default for the field being optional.
//
//  * THE CREATE FORM DOES LEAK A DRAFT, under the localStorage key `category` —
//    the same defect as Templates, Seasons, Departments and Unit of Measures.
//    The key is written only ONCE SOMETHING IS TYPED, so checking a pristine form
//    shows nothing and makes the form look clean; that is how I first got this
//    wrong. The draft survives in-app navigation, a hard reload AND a new tab,
//    and the SUBCATEGORY form reads the same key, so a half-typed root category
//    reappears when you go to add a child somewhere else entirely.
//    `openCreateForm()` clears it. Without that, one test's abandoned input
//    becomes the next test's Name.
//
//  * Row controls are icon-only buttons identified by `title`:
//    "Replace / Merge Category" and "Delete category". Delete is offered only on
//    some nodes.

class CategoryPage {
  constructor(page) {
    this.page = page;

    // ─── Fields ───
    this.nameField = page.locator('[name="name"]');
    this.codeField = page.locator('[name="code"]');
    this.thresholdField = page.locator('[name="stock_age_threshold"]');
    this.descriptionEditor = page.locator('.ck-editor__editable').first();

    // Two switches, in DOM order: Status?, then Available in E-commerce?
    this.statusToggle = page.locator('input.form-check-input').nth(0);
    this.ecommerceToggle = page.locator('input.form-check-input').nth(1);

    // ─── Buttons ───
    this.submitButton = page.locator('button:has-text("Create Category"), button[type="submit"]').last();
    this.updateButton = page.locator('button:has-text("Update"), button[type="submit"]').last();
    this.cancelButton = page.locator('button:has-text("Cancel"), a:has-text("Cancel")').last();
    this.resetFormButton = page.locator('button:has-text("Reset Form")').first();
    this.addNewButton = page.locator('a:has-text("Add New Category")').first();

    // ─── Feedback ───
    this.validationErrors =
      page.locator('.invalid-feedback, .text-danger, [class*="error-msg"], span.text-red-500');
    // The red "*" required markers match the selector above, so assert on this.
    this.validationMessages = this.validationErrors.filter({ hasNotText: /^\s*\*\s*$/ });
    this.toast = page.locator('.alertify-notifier .ajs-message').first();

    // ─── Confirmation dialog (AlertifyJS — NOT role="dialog") ───
    this.confirmDialog = page.locator('.alertify .ajs-dialog');
    this.confirmYesButton = this.confirmDialog.locator('button.ajs-ok');
    this.confirmNoButton = this.confirmDialog.locator('button.ajs-cancel');
  }

  // ─── Navigation ──────────────────────────────────────────────────────────────

  async gotoTree() {
    await this.page.goto('/admin/categories', { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(1500);
  }

  /**
   * Open a GUARANTEED-EMPTY create form. Pass a parentId to create a SUBcategory.
   * The `category` draft in localStorage survives navigation and reloads, so it
   * is cleared and the page reloaded before the form is handed back.
   */
  async openCreateForm(parentId = null) {
    const url = parentId ? `/admin/categories/create/${parentId}` : '/admin/categories/create';
    await this.page.goto(url, { waitUntil: 'domcontentloaded' });
    await this.page.evaluate(() => {
      try { localStorage.removeItem('category'); } catch { /* private mode */ }
    });
    await this.page.reload({ waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(1200);
  }

  async gotoEdit(id) {
    await this.page.goto(`/admin/categories/${id}/edit`, { waitUntil: 'domcontentloaded' });
    await this.page.waitForLoadState('networkidle').catch(() => {});
    await this.page.waitForTimeout(1200);
  }

  // ─── Field actions ───────────────────────────────────────────────────────────

  async fillName(v) { await this.nameField.fill(v); }
  async fillCode(v) { await this.codeField.fill(v); }
  async fillThreshold(v) { await this.thresholdField.fill(String(v)); }
  async threshold() { return this.thresholdField.inputValue(); }

  async setStatus(on) {
    if ((await this.statusToggle.isChecked()) !== on) await this.statusToggle.click();
  }

  async setEcommerce(on) {
    if ((await this.ecommerceToggle.isChecked()) !== on) await this.ecommerceToggle.click();
  }

  /** Fill the form. `threshold` is left at its default of 60 when omitted. */
  async fill({ name, code, threshold, status, ecommerce } = {}) {
    if (name !== undefined) await this.fillName(name);
    if (code !== undefined) await this.fillCode(code);
    if (threshold !== undefined) await this.fillThreshold(threshold);
    if (status !== undefined) await this.setStatus(status);
    if (ecommerce !== undefined) await this.setEcommerce(ecommerce);
  }

  // ─── Submitting ──────────────────────────────────────────────────────────────

  async submit() { await this.submitButton.click(); }

  async expectCreated(timeout = 40000) {
    await this.page.waitForURL(/\/admin\/categories(\?.*)?$/, { timeout });
  }

  /**
   * Submit and wait for a real OUTCOME. "Still on /create" is also true while
   * the POST is in flight, so race the redirect against a visible message.
   * 30s, not 15 — this QA box degrades badly under load.
   */
  async submitAndSettle() {
    await this.submit();
    await Promise.race([
      this.page.waitForURL(/\/admin\/categories(\?.*)?$/, { timeout: 30000 }).then(() => 'created'),
      this.validationMessages.first().waitFor({ state: 'visible', timeout: 30000 }).then(() => 'rejected'),
    ]).catch(() => 'blocked-natively');
    await this.page.waitForTimeout(600);
  }

  async errorMessages() {
    return this.page.evaluate(() =>
      [...document.querySelectorAll('.invalid-feedback, .text-danger, span.text-red-500, [class*="error-msg"]')]
        .map((e) => e.innerText.replace(/\s+/g, ' ').trim())
        .filter((t) => t && t !== '*'));
  }

  // ─── Reading the tree ─────────────────────────────────────────────────────────

  /**
   * The WHOLE tree, flattened to {id, name, code, level, parentId}.
   * One request, nested response — this is the reliable way to count or to find
   * a node, because the screen is a tree with no pager to walk.
   */
  async allCategories() {
    const res = await this.page.request.get('/admin/fetch-categories',
      { headers: { 'x-requested-with': 'XMLHttpRequest' } });
    const json = await res.json();
    const flat = [];
    const walk = (nodes, level, parentId) => {
      for (const n of nodes || []) {
        flat.push({ id: n.id, name: n.name, code: n.code, level, parentId: n.parent_category_id ?? parentId });
        walk(n.children, level + 1, n.id);
      }
    };
    walk(json.data, 1, null);
    return flat;
  }

  async findByName(name) {
    return (await this.allCategories()).find((c) => c.name === name) || null;
  }

  async idByName(name) {
    const c = await this.findByName(name);
    return c ? c.id : null;
  }

  async childrenOf(id) {
    return (await this.allCategories()).filter((c) => c.parentId === id);
  }

  /** How deep the subtree under a node goes, counting the node itself as 1. */
  async depthUnder(id) {
    const all = await this.allCategories();
    const down = (nodeId) => {
      const kids = all.filter((c) => c.parentId === nodeId);
      return kids.length ? 1 + Math.max(...kids.map((k) => down(k.id))) : 1;
    };
    return down(id);
  }

  /** The chain of names from the root down to this node. */
  async pathOf(id) {
    const all = await this.allCategories();
    const byId = new Map(all.map((c) => [c.id, c]));
    const path = [];
    let cur = byId.get(id);
    while (cur) { path.unshift(cur.name); cur = cur.parentId ? byId.get(cur.parentId) : null; }
    return path;
  }

  // ─── Tree screen helpers ──────────────────────────────────────────────────────

  /** The tree node row for a category name, as rendered on screen. */
  nodeByName(name) {
    return this.page.locator('div', { hasText: new RegExp(`^\\s*${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`) }).first();
  }

  /** Visible "<n> subcategories" label for a node, or null when it has none. */
  async subcategoryLabel(name) {
    return this.page.evaluate((n) => {
      const el = [...document.querySelectorAll('*')]
        .find((e) => e.children.length === 0 && e.textContent.trim() === n);
      if (!el) return null;
      let cur = el;
      for (let i = 0; i < 6 && cur; i += 1) {
        const m = (cur.innerText || '').match(/(\d+)\s+subcategor/i);
        if (m) return m[0];
        cur = cur.parentElement;
      }
      return null;
    }, name);
  }

  /** The "Add subcategory" link a node exposes, as a URL. */
  async addChildUrlFor(name) {
    return this.page.evaluate((n) => {
      const el = [...document.querySelectorAll('*')]
        .find((e) => e.children.length === 0 && e.textContent.trim() === n);
      if (!el) return null;
      let cur = el;
      for (let i = 0; i < 8 && cur; i += 1) {
        const a = cur.querySelector && cur.querySelector('a[href*="/categories/create/"]');
        if (a) return a.getAttribute('href').replace(/^https?:\/\/[^/]+/, '');
        cur = cur.parentElement;
      }
      return null;
    }, name);
  }

  /** Delete a category through its icon button. Returns true when it is gone. */
  async deleteById(id, { confirm = true } = {}) {
    await this.gotoTree();
    const btn = this.page.locator(`a[href*="/categories/${id}/edit"]`).first()
      .locator('xpath=ancestor::*[self::div or self::li][1]')
      .locator('button[title="Delete category"]').first();
    if (!(await btn.count())) return null;   // delete not offered on this node
    await btn.click();
    await this.confirmDialog.waitFor({ state: 'visible', timeout: 15000 });
    await (confirm ? this.confirmYesButton : this.confirmNoButton).click();
    await this.page.waitForTimeout(2500);
    return (await this.findByName((await this.allCategories()).find((c) => c.id === id)?.name || '')) === null;
  }
}

module.exports = { CategoryPage };
