// @ts-check
// src/config/selectors.js
//
// EVERY selector, route and API endpoint in the suite. Nowhere else.
//
// Each value starts life as a `TODO:` placeholder describing the control. P3
// (selector discovery via codegen) replaces them with real locators.
//
// Rules:
//   1. Prefer [data-testid]. Then role + accessible name. Then label. Then a
//      stable CSS hook.
//   2. Never an nth-child chain, never an index-based XPath. A locator that
//      depends on position breaks the first time the dev team adds a column.
//   3. Anything with no stable hook goes in the README "needs a data-testid"
//      list so the dev team can fix it at source.
//
// Values are strings resolved through `sel()`; BasePage turns them into
// locators. A value may carry an engine prefix — `testid=`, `role=`, `label=`,
// `placeholder=`, `text=` — otherwise it is treated as CSS.

const SELECTOR_ERROR = 'SELECTOR_NOT_CONFIGURED';
const TODO = 'TODO:';

/**
 * Flat, dotted keys so `sel()` is one function, and so a level can be
 * interpolated: sel(`sub.${level}.name`).
 * @type {Record<string, string>}
 */
const RAW = {
  // ── login ────────────────────────────────────────────────────────────────
  // VERIFIED in P3 against posqa.artisanscloud.com.my/admin (DOM dump, 2026-09-08).
  // The app ships no data-testid attributes anywhere, so these are name-based
  // and role-based — see the README list of hooks to request from the dev team.
  'login.username': '[name="username"]',
  'login.password': '[name="password"]',
  'login.submit': 'role=button|Login',
  // P3 finding: a rejected login redirects back to /admin rendering NO message
  // at all — no .alert, .invalid-feedback, .text-danger or [role="alert"].
  // Left unconfigured on purpose: there is no element to point at yet.
  'login.error': 'TODO: invalid-credentials message — none rendered as of P3; confirm with the dev team',
  // Present in the header on every authenticated admin page, so it survives a
  // change to the dashboard's own content.
  'login.loggedInMarker': 'input[placeholder="Search menu..."]',

  // ── global chrome ────────────────────────────────────────────────────────
  // The app uses vue-multiselect everywhere; the only stable handle is the
  // inner input's placeholder, which is the pattern the existing suites use too.
  'app.locationSwitcher': '.multiselect:has(input[placeholder="Select Location"])',
  'app.locationOption': '.multiselect__option',
  // AlertifyJS: .alertify-notifier holds .ajs-message toasts.
  'app.toastSuccess': '.alertify-notifier .ajs-message.ajs-success',
  'app.toastError': '.alertify-notifier .ajs-message.ajs-error',
  // .text-danger alone also matches the bare "*" required markers; .mt-2 is the
  // message itself. Two validation layers: HTML5 required on Name and Code blocks the submit in
  // the browser with no POST at all, and the server answers everything else with
  // inline .text-danger.mt-2 messages. :user-invalid only matches once a submit
  // has been attempted, so this cannot pass on a form the user never submitted.
  'app.fieldError': '.text-danger.mt-2, form :user-invalid',
  'app.confirmDialog': 'TODO: delete confirmation modal — not yet triggered',
  'app.confirmYes': 'TODO: confirm button inside the delete modal',
  'app.confirmCancel': 'TODO: cancel button inside the delete modal',
  'app.loadingIndicator': 'TODO: spinner/skeleton shown while a list loads',
  'app.permissionDenied': 'TODO: 403 page marker — needs the no-permission account',

  // ── navigation to the sublocation screens ────────────────────────────────
  // The menu is section-based: /admin/menu/<Section> renders the link list.
  // The four sublocation screens sit directly under Account Setup — there is no
  // "Sublocations" grouping, and no "Manage Inventory" grouping either.
  'nav.accountSetup': 'role=button|Account Setup',
  'nav.sublocations': 'TODO: no Sublocations grouping exists — the four screens are direct entries',
  'nav.floors': 'role=link|Floors',
  'nav.aisles': 'role=link|Aisle',
  'nav.shelves': 'role=link|Shelves',
  'nav.bins': 'role=link|Bins',
  'nav.inventory': 'role=button|Inventory',
  'nav.manageInventory': 'TODO: no Manage Inventory grouping exists in the Inventory menu',
  // FINDING: /admin/stock-takes exists and returns 200, but it appears in
  // NEITHER the Inventory nor the Account Setup menu. Reachable only by URL.
  'nav.stockTakes': 'TODO: no Stock Takes menu entry exists — see the P3 findings in the README',

  // ── sublocation screens ──────────────────────────────────────────────────
  // The four screens are identical in shape, so the keys are identical too.
  // SublocationPage is constructed with a level and reads its own block.
  // All four lists share one shape:
  //   Id | Name | <Parent> | Code | Brands | Categories | Departments |
  //   Description | Status | Created By | Created At | Updated By | Updated At | Action
  // Cells carry NO class, id or data attribute — only position. Rather than the
  // nth-child chains the brief forbids, cell lookups resolve their column index
  // from the <th> text at run time (see COLUMNS below and cellText()), so a
  // reordered or inserted column cannot silently read the wrong cell.
  'sub.floor.addNew': 'role=link|Add New Floor',
  'sub.floor.searchInput': 'input.jtable-search__input',
  'sub.floor.row': 'table.jtable tbody tr',
  'sub.floor.tableHeader': 'table.jtable thead th',
  'sub.floor.rowEdit': 'a[href*="/edit"]',
  'sub.floor.rowDelete': 'button.action-pill--delete',
  'sub.floor.rowView': 'a[href*="/products"]',
  'sub.floor.rowStatus': 'td',
  'sub.floor.rowCode': 'td',
  // FINDING: the Floors list has no Deep Level column at all (see COLUMNS).
  'sub.floor.rowDeepLevel': 'TODO: no Deep Level column exists on the Floors list — FLR-003 will fail on this',
  'sub.floor.rowParent': 'td',
  // A Floor has no parent, but it does carry Location, which is what scopes it.
  'sub.floor.parentSelect': '.multiselect:has(input[placeholder="Select Location"])',
  'sub.floor.parentOption': '.multiselect__option',
  'sub.floor.name': '[name="name"]',
  'sub.floor.code': '[name="code"]',
  'sub.floor.status': 'input.form-check-input',
  'sub.floor.description': '[name="description"]',
  'sub.floor.deepLevel': '.multiselect:has(input[placeholder="Select Manage Deep Level"])',
  // Create forms say Submit, edit forms say Update — same control, two labels.
  'sub.floor.save': 'button:has-text("Submit"), button:has-text("Update")',
  'sub.floor.cancel': 'role=button|Cancel',
  'sub.floor.emptyState': 'TODO: "no records" message — list was never empty during discovery',

  'sub.aisle.addNew': 'role=link|Add New Aisle',
  'sub.aisle.searchInput': 'input.jtable-search__input',
  'sub.aisle.row': 'table.jtable tbody tr',
  'sub.aisle.tableHeader': 'table.jtable thead th',
  'sub.aisle.rowView': 'a[href*="/products"]',
  'sub.aisle.rowEdit': 'a[href*="/edit"]',
  'sub.aisle.rowDelete': 'button.action-pill--delete',
  'sub.aisle.rowStatus': 'td',
  'sub.aisle.rowCode': 'td',
  'sub.aisle.rowParent': 'td',
  'sub.aisle.parentSelect': '.multiselect:has(input[placeholder="Select Floor"])',
  'sub.aisle.parentOption': '.multiselect__option',
  'sub.aisle.name': '[name="name"]',
  'sub.aisle.code': '[name="code"]',
  'sub.aisle.status': 'input.form-check-input',
  'sub.aisle.description': '[name="description"]',
  'sub.aisle.save': 'button:has-text("Submit"), button:has-text("Update")',
  'sub.aisle.cancel': 'role=button|Cancel',
  'sub.aisle.emptyState': 'TODO: "no records" message on the Aisles list',

  'sub.shelf.addNew': 'role=link|Add New Shelf',
  'sub.shelf.searchInput': 'input.jtable-search__input',
  'sub.shelf.row': 'table.jtable tbody tr',
  'sub.shelf.tableHeader': 'table.jtable thead th',
  'sub.shelf.rowView': 'a[href*="/products"]',
  'sub.shelf.rowEdit': 'a[href*="/edit"]',
  'sub.shelf.rowDelete': 'button.action-pill--delete',
  'sub.shelf.rowStatus': 'td',
  'sub.shelf.rowCode': 'td',
  'sub.shelf.rowParent': 'td',
  'sub.shelf.parentSelect': '.multiselect:has(input[placeholder="Select Aisle"])',
  'sub.shelf.parentOption': '.multiselect__option',
  'sub.shelf.name': '[name="name"]',
  'sub.shelf.code': '[name="code"]',
  'sub.shelf.status': 'input.form-check-input',
  'sub.shelf.description': '[name="description"]',
  'sub.shelf.save': 'button:has-text("Submit"), button:has-text("Update")',
  'sub.shelf.cancel': 'role=button|Cancel',
  'sub.shelf.emptyState': 'TODO: "no records" message on the Shelves list',

  'sub.bin.addNew': 'role=link|Add New Bin',
  'sub.bin.searchInput': 'input.jtable-search__input',
  'sub.bin.row': 'table.jtable tbody tr',
  'sub.bin.tableHeader': 'table.jtable thead th',
  'sub.bin.rowView': 'a[href*="/products"]',
  'sub.bin.rowEdit': 'a[href*="/edit"]',
  'sub.bin.rowDelete': 'button.action-pill--delete',
  'sub.bin.rowStatus': 'td',
  'sub.bin.rowCode': 'td',
  'sub.bin.rowParent': 'td',
  'sub.bin.parentSelect': '.multiselect:has(input[placeholder="Select Shelf"])',
  'sub.bin.parentOption': '.multiselect__option',
  'sub.bin.name': '[name="name"]',
  'sub.bin.code': '[name="code"]',
  'sub.bin.status': 'input.form-check-input',
  'sub.bin.description': '[name="description"]',
  'sub.bin.save': 'button:has-text("Submit"), button:has-text("Update")',
  'sub.bin.cancel': 'role=button|Cancel',
  'sub.bin.emptyState': 'TODO: "no records" message on the Bins list',

  // ── product assignment panel (appears on the owning level only) ──────────
  // VERIFIED: the assignment controls live ON the owning level's create/edit form
  // and render only there — after the parent is picked, or on a Floor whose Deep
  // Level is Floor. Their presence is the Deep Level assertion.
  'assign.panel': '.multiselect:has(input[placeholder="Select Categories"])',
  'assign.uploadTab': 'text=upload a custom product list',
  'assign.fileInput': 'TODO: file input for the UPC Excel upload',
  'assign.uploadSubmit': 'TODO: Upload/Import button',
  'assign.uploadResultSummary': 'TODO: post-upload summary (imported / skipped / not found counts)',
  'assign.uploadRejectedRows': 'TODO: list of rejected or unmatched UPCs after an upload',
  'assign.uploadError': 'TODO: upload validation error (wrong type, too large, empty)',
  'assign.brandSelect': '.multiselect:has(input[placeholder="Select Brands"])',
  'assign.categorySelect': '.multiselect:has(input[placeholder="Select Categories"])',
  'assign.departmentSelect': '.multiselect:has(input[placeholder="Select Departments"])',
  'assign.filterOption': '.multiselect__option',
  // There is no separate Apply: filters are saved with the form.
  'assign.applyFilters': 'role=button|Submit',
  'assign.clearFilters': 'TODO: Clear/Reset filters button',
  'assign.assignedCount': 'TODO: headline count of assigned products',
  'assign.assignedRow': 'TODO: a row in the assigned-products table',
  'assign.assignedRowRemove': 'TODO: remove action on an assigned-product row',
  'assign.assignedSearch': 'TODO: search box over the assigned-products table',
  'assign.assignedEmpty': 'TODO: "no products assigned" / "no products matched" message',
  'assign.pagination': 'TODO: pagination control under the assigned-products table',

  // ── stock take ───────────────────────────────────────────────────────────
  'stk.createButton': 'TODO: Create/New Stock Take button',
  'stk.listRow': 'TODO: a row in the Stock Takes list',
  'stk.listStatus': 'TODO: status cell in the Stock Takes list',
  'stk.searchInput': 'TODO: search box on the Stock Takes list',
  'stk.formName': 'TODO: stock take name/reference input',
  'stk.formLocation': 'TODO: location selector on the stock take form',
  'stk.formLevelSelect': 'TODO: level selector (Floor/Aisle/Shelf/Bin) on the stock take form',
  'stk.formScopeSelect': 'TODO: sublocation scope picker on the stock take form',
  'stk.formScopeOption': 'TODO: an option inside the sublocation scope picker',
  'stk.formResponsibleSelect': 'TODO: responsible-user picker per sublocation',
  'stk.formSave': 'TODO: Save/Create button on the stock take form',
  'stk.countSheet': 'TODO: count sheet container',
  'stk.countRow': 'TODO: a product row on the count sheet',
  'stk.countRowProduct': 'TODO: product name/UPC cell on a count row',
  'stk.countRowSublocation': 'TODO: sublocation path cell on a count row',
  'stk.countRowOnHand': 'TODO: system/on-hand quantity cell on a count row',
  'stk.countRowInput': 'TODO: counted-quantity input on a count row',
  'stk.countRowVariance': 'TODO: variance cell on a count row',
  'stk.countRowStatus': 'TODO: counted / not-counted indicator on a count row',
  'stk.saveDraft': 'TODO: Save draft / partial save button',
  'stk.finalise': 'TODO: Finalise/Complete button',
  'stk.cancelTake': 'TODO: Cancel stock take action',
  'stk.reopen': 'TODO: Reopen/Recount action on a finalised take (may not exist — OQ-7)',
  'stk.export': 'TODO: Export button on the count sheet',
  'stk.varianceReport': 'TODO: variance report container',
  'stk.varianceTotal': 'TODO: total variance figure on the variance report',
  'stk.unassignedBucket': 'TODO: "unassigned products" section, if one exists (OQ-4)',
  'stk.lockedBanner': 'TODO: banner shown when another user holds the count (OQ-11)',

  // ── audit trail ──────────────────────────────────────────────────────────
  'audit.panel': 'TODO: audit trail / activity log container',
  'audit.row': 'TODO: an entry in the audit trail',
  'audit.rowAction': 'TODO: action cell in an audit entry',
  'audit.rowUser': 'TODO: user cell in an audit entry',
  'audit.rowTimestamp': 'TODO: timestamp cell in an audit entry',

  // ── inventory oracle (existing screens — read-only for us) ───────────────
  'inv.stockPositionSearch': 'TODO: product search on the stock position / on-hand screen',
  'inv.stockPositionOnHand': 'TODO: on-hand / current quantity cell for a product at a location',
};

/**
 * Column headings, per level. The list tables give their cells no class, id or
 * data attribute — position is the only thing distinguishing them — so instead
 * of the nth-child chains the brief forbids, `cellText()` reads the <th> row and
 * resolves the index by heading text. A reordered or inserted column then moves
 * the lookup with it instead of silently reading the wrong cell.
 *
 * P3 FINDING: there is no "Deep Level" column on the Floors list. A user cannot
 * see a floor's Deep Level without opening it. FLR-003 asserts that column and
 * will fail — deliberately left failing, since that is the defect.
 */
const COLUMNS = {
  floor: { code: 'Code', status: 'Status', parent: 'Location', deepLevel: null },
  aisle: { code: 'Code', status: 'Status', parent: 'Floor', deepLevel: null },
  shelf: { code: 'Code', status: 'Status', parent: 'Aisle', deepLevel: null },
  bin: { code: 'Code', status: 'Status', parent: 'Shelf', deepLevel: null },
};

/**
 * @param {string} level
 * @param {'code'|'status'|'parent'|'deepLevel'} cell
 * @returns {string} the column heading to look for
 */
function column(level, cell) {
  const perLevel = COLUMNS[level];
  if (!perLevel) throw new Error(`${SELECTOR_ERROR}: no column map for level "${level}".`);
  const heading = perLevel[cell];
  if (!heading) {
    throw new Error(
      // Deliberately NOT the SELECTOR marker: the app lacks this column, so the
      // reporter must file it as a defect, not as unfinished scaffold.
      `PRODUCT_GAP: the ${level} list has no "${cell}" column.\n` +
        `  Columns present: ${Object.values(perLevel).filter(Boolean).join(', ')}.\n` +
        `  This is a product gap, not a scaffold gap — see the P3 findings in the README.`,
    );
  }
  return heading;
}

/**
 * Routes. Same discipline: a wrong URL is as fatal as a wrong selector, and the
 * direct-URL enforcement tests (DL-010) are worthless without real ones.
 * `:param` segments are substituted by `route()`.
 * @type {Record<string, string>}
 */
const ROUTES = {
  // VERIFIED in P3: /admin serves the login form (HTTP 200, "Sign In").
  'route.login': '/admin',
  // From the repo's existing tests/auth.setup.js, which has been landing here
  // since before this suite; not re-verified in P3 because login is failing.
  'route.dashboard': '/admin/dashboard',
  'route.floors': '/admin/floors',
  'route.floorCreate': '/admin/floors/create',
  'route.floorEdit': '/admin/floors/:id/edit',
  'route.aisles': '/admin/aisles',
  'route.aisleCreate': '/admin/aisles/create',
  'route.aisleEdit': '/admin/aisles/:id/edit',
  'route.shelves': '/admin/shelves',
  'route.shelfCreate': '/admin/shelves/create',
  'route.shelfEdit': '/admin/shelves/:id/edit',
  'route.bins': '/admin/bins',
  'route.binCreate': '/admin/bins/create',
  'route.binEdit': '/admin/bins/:id/edit',
  'route.stockTakes': '/admin/stock-takes',
  'route.stockTakeCreate': 'TODO: no create route found — the Stock Takes screen is an approval queue, see the P3 findings',
  'route.stockTakeDetail': 'TODO: stock take detail path containing :id',
  'route.stockPosition': '/admin/stock-positions',
};

/**
 * API endpoints for the server-side enforcement tests (@needs-endpoints).
 * These are the highest-value cases in the suite — DL-011 proves the Deep Level
 * rule is real and not a hidden menu item — and they cannot be written honestly
 * until P3 captures the actual requests from the network tab.
 * @type {Record<string, string>}
 */
const ENDPOINTS = {
  'api.floors': 'TODO: POST/GET floors endpoint',
  'api.aisles': 'TODO: POST/GET aisles endpoint',
  'api.shelves': 'TODO: POST/GET shelves endpoint',
  'api.bins': 'TODO: POST/GET bins endpoint',
  'api.assignProducts': 'TODO: product assignment endpoint (takes a sublocation id + filters)',
  'api.stockTakes': 'TODO: stock takes endpoint',
  'api.stockTakeCount': 'TODO: submit-count endpoint',
  'api.stockTakeFinalise': 'TODO: finalise endpoint',
};

/**
 * Look a value up, refusing both an unknown key and an unfilled placeholder.
 *
 * The unknown-key branch matters more in JavaScript than it did in TypeScript:
 * there is no compiler to catch `sel('sub.floor.nmae')`, so without this the
 * typo would surface as `undefined.startsWith is not a function` three frames
 * away from the cause.
 *
 * @param {Record<string, string>} table
 * @param {string} kind
 * @param {string} key
 * @param {string} fixHint
 * @returns {string}
 */
function lookup(table, kind, key, fixHint) {
  const value = table[key];
  if (value === undefined) {
    const known = Object.keys(table);
    const parts = String(key).split('.');
    const namespace = parts.slice(0, -1).join('.');
    const leaf = parts[parts.length - 1];
    // Suggest siblings in the same namespace first — the typo is usually in the
    // leaf, so matching on the leaf finds nothing. Fall back to the same leaf in
    // another namespace, which catches `sub.bin.name` typed as `sub.bnn.name`.
    const near = namespace
      ? known.filter((k) => k.startsWith(`${namespace}.`))
      : [];
    const fallback = known.filter((k) => k.split('.').pop() === leaf);
    const suggestions = (near.length ? near : fallback).slice(0, 6);
    throw new Error(
      `${SELECTOR_ERROR}: unknown ${kind} key "${key}".\n` +
        `  ${known.length} ${kind} keys are defined in src/config/selectors.js.` +
        (suggestions.length ? `\n  Did you mean: ${suggestions.join(', ')}?` : ''),
    );
  }
  if (value.startsWith(TODO)) {
    throw new Error(
      `${SELECTOR_ERROR}: ${kind} "${key}" is still a placeholder.\n` +
        `  Expected: ${value.slice(TODO.length).trim()}\n` +
        `  Fix: ${fixHint}`,
    );
  }
  return value;
}

/**
 * Resolve a selector. Throws immediately — and legibly — if it is still a
 * placeholder, instead of burning a 30-second timeout on a locator that was
 * never going to match anything.
 *
 * The `SELECTOR_NOT_CONFIGURED` prefix is what the combined issue reporter
 * greps for to separate "the scaffold is not finished" from "the app is broken".
 *
 * @param {string} key
 * @returns {string}
 */
function sel(key) {
  return lookup(RAW, 'selector', key, `set a real locator for "${key}" in src/config/selectors.js (phase P3).`);
}

/**
 * @param {string} key
 * @param {Record<string, string|number>} [params]
 * @returns {string}
 */
function route(key, params = {}) {
  const value = lookup(ROUTES, 'route', key, `set the real path for "${key}" in src/config/selectors.js (phase P3).`);
  return Object.entries(params).reduce(
    (acc, [name, v]) => acc.split(`:${name}`).join(String(v)),
    value,
  );
}

/**
 * @param {string} key
 * @param {Record<string, string|number>} [params]
 * @returns {string}
 */
function endpoint(key, params = {}) {
  const value = lookup(ENDPOINTS, 'endpoint', key, `capture the real request in P3 and set it in src/config/selectors.js.`);
  return Object.entries(params).reduce(
    (acc, [name, v]) => acc.split(`:${name}`).join(String(v)),
    value,
  );
}

/** True if a selector has been filled in. For reporting, never for skipping. */
function isConfigured(key) {
  const value = RAW[key];
  return value !== undefined && !value.startsWith(TODO);
}

/** @param {Record<string, string>} table */
const pendingIn = (table) => Object.keys(table).filter((k) => String(table[k]).startsWith(TODO));

const pendingSelectors = () => pendingIn(RAW);
const pendingRoutes = () => pendingIn(ROUTES);
const pendingEndpoints = () => pendingIn(ENDPOINTS);
const selectorCount = () => Object.keys(RAW).length;

/** Every key, for the harness spec's worklist. */
const selectorKeys = () => Object.keys(RAW);

module.exports = {
  SELECTOR_ERROR,
  sel,
  column,
  COLUMNS,
  route,
  endpoint,
  isConfigured,
  pendingSelectors,
  pendingRoutes,
  pendingEndpoints,
  selectorCount,
  selectorKeys,
};
