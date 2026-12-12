// pages/admin/PendingApprovalPage.js
// Module: Inventory → Products Pending Approval
//
// ─────────────────────────────────────────────────────────────────────────────
// STRUCTURE
//   Page:  /admin/draft-products          (Inertia component draft_products/Index)
//   List:  GET /admin/fetch-draft-products?per_page&page&sort_direction[&sort_by][&search_text][&filters…]
//          → {"total_records": n, "data": [...]}. The table (JTable) fires this once on mount.
//   Other: GET /admin/get-draft-product-ids   (Select All)
//          GET /admin/get-categories-list     (Filters panel)
//          POST /admin/draft-products/approved, /admin/draft-products/delete/products  — never used here.
//
//   Table states (JTable):
//     loading → `tr.jtable__skeleton-row` × per_page
//     empty   → `.jtable__empty-text` "No records to show"
//     rows    → `table.jtable tbody tr`
//   NOTE: JTable renders the *empty* state for any failed request too (500/419/504/…),
//   so "No records to show" alone does not prove the list is empty — check the response.
// ─────────────────────────────────────────────────────────────────────────────

const LIST_API = '/admin/fetch-draft-products';

class PendingApprovalPage {
  constructor(page) {
    this.page = page;
    this.skeletonRows = page.locator('tr.jtable__skeleton-row');
    this.emptyText = page.locator('.jtable__empty-text');
    this.dataRows = page.locator('table.jtable tbody tr:not(.jtable__skeleton-row)');
    this.search = page.locator('input.jtable-search__input');
    this.footer = page.locator('.jtable-footer__count');
    this.filtersButton = page.getByRole('button', { name: 'Filters' });
    this.perPageToggle = page.locator('.jtable-per-page .dropdown-toggle');
  }

  /** Resolves on the next list API response. */
  waitForList(predicate = () => true) {
    return this.page.waitForResponse((r) => r.url().includes(LIST_API) && predicate(r), { timeout: 300000 });
  }

  /** Resolves once the skeleton is gone and the table shows rows or the empty message. */
  async waitForSettled(timeout = 300000) {
    await this.page.locator('table.jtable tbody tr').first().waitFor({ timeout });
    await this.skeletonRows.first().waitFor({ state: 'detached', timeout });
    await this.page.locator('.jtable__empty-text, table.jtable tbody tr:not(.jtable__skeleton-row)').first().waitFor({ timeout });
  }

  /** Direct URL. Returns { ms, response } where ms runs from navigation start to a settled table. */
  async open() {
    const start = Date.now();
    const [response] = await Promise.all([
      this.waitForList(),
      this.page.goto('/admin/draft-products', { waitUntil: 'domcontentloaded' }),
    ]);
    await this.waitForSettled();
    return { ms: Date.now() - start, response };
  }

  /** The route a user takes: top menu Inventory → Products Pending Approval. */
  async openViaMenu() {
    await this.page.goto('/admin/menu/Inventory', { waitUntil: 'domcontentloaded' });
    const link = this.page.getByRole('link', { name: 'Products Pending Approval' });
    await link.waitFor();
    const start = Date.now();
    const [response] = await Promise.all([this.waitForList(), link.click()]);
    await this.waitForSettled();
    return { ms: Date.now() - start, response };
  }

  /** Types into the table search (1s debounce in JTable) and waits for the matching response. */
  async searchFor(text) {
    const start = Date.now();
    const [response] = await Promise.all([
      this.waitForList((r) => new URL(r.url()).searchParams.get('search_text') === text),
      this.search.fill(text),
    ]);
    await this.waitForSettled();
    return { ms: Date.now() - start, response };
  }

  async state() {
    if (await this.skeletonRows.count()) return 'loading';
    if (await this.emptyText.isVisible().catch(() => false)) return 'empty';
    if (await this.dataRows.count()) return 'rows';
    return 'unknown';
  }

  /** Visible error feedback of any common kind (toast, alert, inline). */
  errorFeedback() {
    return this.page.locator('.alertify-notifier .ajs-message, .toast, [role="alert"], .swal2-popup, .jtable__error');
  }
}

module.exports = { PendingApprovalPage, LIST_API };
