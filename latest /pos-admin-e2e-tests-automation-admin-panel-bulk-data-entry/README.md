# POS Admin Panel — E2E Tests

Playwright end-to-end tests for the Artisans POS admin panel
(`https://posqa.artisanscloud.com.my`).

## Setup

```bash
npm install
npx playwright install        # one-time: download browser binaries
cp .env.example .env          # then fill in POS_USERNAME / POS_PASSWORD
```

The tests read credentials and the target URL from `.env` (git-ignored).
See `.env.example` for the required variables:

| Variable       | Purpose                                  |
| -------------- | ---------------------------------------- |
| `POS_USERNAME` | Admin-panel login username               |
| `POS_PASSWORD` | Admin-panel login password               |
| `BASE_URL`     | Target environment (optional; QA default)|

## Running tests

```bash
npm test                 # run the full suite (headless, Chromium)
npm run test:headed      # run with a visible browser
npm run test:ui          # interactive Playwright UI mode
npm run test:admin       # only the admin-panel tests
npm run report           # open the last HTML report
npm run codegen          # record a new test against the QA site
```

## How auth works

`tests/auth.setup.js` logs in once and saves the session to
`playwright/.auth/user.json`. The `chromium` project depends on this `setup`
project and reuses the saved state, so individual specs don't log in again.
Credentials come from `POS_USERNAME` / `POS_PASSWORD` in `.env`.

## Project structure

```
.
├─ pages/                       # Page Objects (selectors + actions)
│  └─ admin/
│     └─ LocationPage.js
├─ tests/
│  ├─ auth.setup.js             # one-time login, saves storage state
│  └─ admin/
│     ├─ login.spec.js          # login smoke test
│     └─ add-location.spec.js   # Locations → Add New (TC-LOC-001…019)
├─ playwright.config.js
└─ package.json
```

Conventions:
- Test files end in `.spec.js`.
- Page Objects live under `pages/` mirroring the area under test, and are
  imported by tests with a relative path (lowercase `pages/` — required for
  Linux/CI which is case-sensitive).

## Notes / TODO

- Credentials and base URL are loaded from `.env` via `dotenv` (wired in
  `playwright.config.js`). `.env` is git-ignored; commit changes to
  `.env.example` instead.
- Generated folders (`playwright-report/`, `test-results/`, `playwright/.auth/`)
  are git-ignored.

---

# Enhanced Stock Take suite

A second, self-contained suite covering the Enhanced Stock Take Module
(multi-level sublocations: Floor / Aisle / Shelf / Bin). It has its own config,
projects, storage state and reporter, and does **not** interfere with the
existing suites above.

Plain JavaScript (CommonJS `require` / `module.exports`), matching the rest of
the repo. Types come from JSDoc comments, so `npm run typecheck` still checks
the suite via `tsc --noEmit` without any TypeScript sources or a build step —
`tsconfig.json` exists only for that check and for editor hints.

- Plan: [docs/TEST_PLAN.md](docs/TEST_PLAN.md)
- Cases: [docs/TEST_CASES.md](docs/TEST_CASES.md) — 139 cases, nine modules

## Running it

```bash
npm run typecheck        # tsc --noEmit
npm run st:harness       # scaffold self-check — no app, no credentials needed
npm run st:smoke         # @smoke set
npm run st:p1            # @P1 release gate
npm run st               # full suite
npm run st:execution     # 07 + 09 only (inventory-mutating), single worker
npm run st:report        # open the HTML report
```

Every run writes `reports/issue-summary.md`, `reports/issue-summary.json` and
`reports/defect-log.csv`, and prints the combined issue count plus a per-module
breakdown to the console.

## Structure

```
src/
  config/selectors.js     every selector, route and endpoint — nowhere else
  config/testData.js      deep level matrix, catalogue data, limits, payloads
  pages/                  SublocationPage (all four screens), ProductAssignment,
                          StockTake, Login, StockPosition
  fixtures/app.js         app fixture + meta() annotation helper
  utils/                  dataFactory (AT- names), excel (ExcelJS), api
  reporters/              combined-issue-reporter.js
tests/stock-take/
  00-harness.spec.js      scaffold self-check
  global.setup.js         login once, save storage state
  01-floor … 09-data-integrity
```

## Projects

| Project | Contents | Notes |
| --- | --- | --- |
| `harness` | `00-harness.spec.js` | No app, no login. Proves the scaffold. |
| `setup` | `global.setup.js` | Logs in once → `playwright/.auth/stocktake.json` |
| `config` | specs 01–06, 08 | Fully parallel |
| `execution` | specs 07, 09 | Serial, single worker — they move real inventory |

`execution` depends on `config` so a setup spec can never delete a sublocation
underneath a running count. Run it alone with
`--project=execution --no-deps --workers=1`.

## Conventions

- **Annotations are mandatory.** Every test is declared through `meta()`, which
  attaches `module`, `caseId`, `severity` and a `@P1/@P2/@P3` tag. The reporter
  groups by these; a test without them is invisible to the combined count and is
  listed as a warning at the bottom of the report.
- **All selectors live in `src/config/selectors.js`.** `sel()` throws
  `SELECTOR_NOT_CONFIGURED` immediately if a placeholder is still in place, so an
  unfinished selector fails in milliseconds with the key name, instead of burning
  a 30-second timeout. `data()` does the same for catalogue values.
- **The reporter separates scaffold gaps from product defects.** Failures citing
  `SELECTOR_NOT_CONFIGURED` / `DATA_NOT_CONFIGURED` are counted but reported in
  their own columns.
- **No `waitForTimeout`.** Web-first assertions and `expect().toPass()` only.
- **Assertions are never weakened to go green.** If the app disagrees with the
  expected result, the test stays red — that is the defect.

## Required `.env` keys

`.env` and `.env.example` are outside this tooling's write permissions, so add
these by hand (the first three already exist):

```dotenv
BASE_URL=https://posqa.artisanscloud.com.my
POS_USERNAME=
POS_PASSWORD=

# Locations used for scoping tests (FLR-016, DI-007). Use the EXACT option text
# from the Location picker — "Bengaluru" alone matches two stores.
LOCATION_A=Brandelier Flagship Store – Mumbai
LOCATION_B=Brandelier Flagship Store – Delhi

# Extra accounts — until these exist, @needs-account cases report as blocked
READONLY_USERNAME=       # STK-020: can view a stock take, cannot count/finalise
READONLY_PASSWORD=
NOPERM_USERNAME=         # NEG-010: no Account setup permission
NOPERM_PASSWORD=
SECOND_USERNAME=         # STK-016, NEG-016: concurrent counting
SECOND_PASSWORD=
```

## Controls that need a `data-testid` from the dev team

Running list. Everything below is currently reached by role/label/CSS, which is
what makes the suite fragile; a `data-testid` at source makes it permanent.
Ordered by how much test value depends on it.

| Priority | Control | Suggested testid | Why it matters |
| --- | --- | --- | --- |
| 1 | Product assignment panel container | `product-assignment-panel` | Its presence/absence **is** the Deep Level assertion (DL-005…DL-009). Everything in M5 depends on identifying it unambiguously. |
| 1 | Manage Deep Level control (Floor form) | `floor-deep-level` | The single field the whole feature hangs on. |
| 1 | Count row: quantity input, on-hand cell, variance cell | `count-qty`, `count-onhand`, `count-variance` | STK-007…STK-010 assert exact arithmetic per row, and blank vs zero is only distinguishable with a reliable input handle. |
| 1 | Count row: counted / not-counted indicator | `count-line-status` | STK-010, STK-023 — blank and zero must not be conflated. |
| 2 | Parent dropdowns (Floor/Aisle/Shelf pickers) + their options | `parent-select`, `parent-option` | The dependency and scoping cases read the full option list (AIS-003, SHF-003, BIN-003). |
| 2 | Sublocation list rows + per-row edit/delete actions | `sublocation-row`, `row-edit`, `row-delete` | Row actions are currently kebab menus with `href="javascript:;"`. |
| 2 | Upload result summary and rejected-UPC list | `upload-summary`, `upload-rejected` | PA-002 requires unmatched UPCs to be reported back, not silently dropped. |
| 2 | Stock take status cell (list) and finalise button | `stock-take-status`, `stock-take-finalise` | Lifecycle assertions in M7/M9. |
| 3 | Toasts (success/error) and inline field errors | `toast-success`, `toast-error`, `field-error` | Every validation case reads these. |
| 3 | Confirmation modal + its confirm button | `confirm-dialog`, `confirm-yes` | Deletion semantics (OQ-5) run through it. |
| 3 | Location switcher + its options | `location-switcher`, `location-option` | Multi-location isolation (FLR-016, DI-007). |
| 3 | Assigned-products table rows + remove action | `assigned-row`, `assigned-remove` | PA-016, PA-021. |

## Selector discovery (P3)

`playwright codegen` needs a human at the keyboard. `scripts/discover.js` does
the same reconnaissance programmatically — it logs in with the `.env`
credentials, walks the app, and prints the real hooks each screen offers so they
can be pasted into `src/config/selectors.js`.

```bash
npm run st:discover all            # menu + URL probe + a dump of every screen found
npm run st:discover menu           # navigation tree only
npm run st:discover screen /admin/floors
npm run st:discover probe /admin/floors /admin/bins
npm run st:discover form /admin    # dump a screen without logging in
npm run st:discover loginerror     # find the failed-login error element
```

It only prints; it never writes to `selectors.js`. That edit stays deliberate.

### P3 status — selector discovery complete for the setup screens

Credentials work again. The four sublocation screens were walked and mapped;
**88 of 156 selectors and 16 of 18 routes are now real.** What remains needs
either catalogue data, the extra accounts, or a screen that does not exist yet.

| Screen | Route | Notes |
| --- | --- | --- |
| Floors | `/admin/floors` | list, `/create`, `/:id/edit`, `/:id/products` |
| Aisles | `/admin/aisles` | parent picker "Select Floor" |
| Shelves | `/admin/shelves` | parent picker "Select Aisle" |
| Bins | `/admin/bins` | parent picker "Select Shelf" |
| Stock Takes | `/admin/stock-takes` | reachable, but see finding F2 |

All four list tables share one shape — `Id | Name | <Parent> | Code | Brands |
Categories | Departments | Description | Status | … | Action` — which is what
makes the single shared `SublocationPage` correct rather than merely tidy.

### P3 findings — for the QA Lead and Product

**F1 — RETRACTED and replaced by OQ-15.** First reported as "Brands *and*
Categories *and* Departments are all required". That was wrong. Re-verified
2026-09-15 by saving a Floor with exactly one filter, three runs each:
Brand-only, Category-only and Department-only all save (`POST 302` →
`/admin/floors`). Only an owning-level record with **no** assignment at all is
rejected — and the server words that as three separate "is required" messages,
which is what misled the first reading.

The real rule is: *the owning level cannot be saved without at least one
assignment* — one filter, or an uploaded product list. The spec never says
assignment is mandatory at creation, so this is logged as **OQ-15** (see
TEST_PLAN.md §12), not as a defect. The suite satisfies it in
`SublocationPage.ensureAssignment()`, which assigns one Category only when the
form renders the assignment controls — i.e. only on the owning level.

What *is* still a finding, at low severity: the three filter labels carry no `*`
although one of them is required.

The failures first attributed to F1 were mostly **suite bugs, now fixed**:
`createFloor` never selected the required Location, and `setDeepLevel` clicked
the already-selected "Floor", which vue-multiselect treats as a *deselect*.

**F2 — Stock Takes has no menu entry, and is an approval queue, not a count
sheet.** `/admin/stock-takes` returns 200 but appears in neither the Inventory
nor the Account Setup menu. Its columns are `Requested By | Reference Number |
Location | Submitted By | Submitted At | Comparison Date | Status | Notes |
Action` with "Approve Stock Take" actions — it reviews counts submitted from
elsewhere. No create-a-stock-take-over-a-sublocation screen was found, so
**M7 (23 cases) and much of M9 have nothing to drive yet.**

**F3 — RETRACTED.** First reported as "no Custom Product Upload control
exists". Wrong: it exists, as a toggle on the owning level's own form — *"Skip
brand/category/department selection and upload a custom product list for this
aisle instead."* It renders only after the parent is picked (or on a Floor whose
Deep Level is Floor), which is why the static screen dumps never saw it. The
separate `/admin/:level/:id/products` page is a read-only view of the resolved
products, not the assignment screen. PA-001…PA-007 are testable once the upload
selectors and real UPCs are filled.

**F4 — the Floors list has no Deep Level column.** A user cannot see a floor's
Deep Level without opening it, even though it is the field that governs the
whole hierarchy. FLR-003 asserts that column and is left failing.

**F5 — a failed login renders no message at all.** Confirmed with deliberately
bad credentials: no `.alert`, `.invalid-feedback`, `.text-danger` or
`[role="alert"]`. Outside this feature's scope, but a real usability defect.

**F6 — no `data-testid` anywhere in the application.** Every selector is
name-, role- or class-based. The list tables give their cells no attribute at
all, so `cellText()` resolves a column by reading the `<th>` text at run time
rather than using the nth-child chains the brief forbids.

**F7 — the four "identical" list screens style Status differently.** Floors
renders `Active`; Bins renders `ACTIVE`. Cosmetic, low severity — but the
screens are meant to share one shape. Status assertions compare with
`statusIs()`, an anchored case-insensitive match, so casing cannot decide a
result while `Inactive` still can never pass for `Active`.

**F8 — the notification poller stops Playwright interacting with the page.**
The admin panel polls `/admin/fetch-notifications` often enough that the Vue
tree never settles and every click fails "element is not stable". Not a user
defect, but it will affect any automation against this app. The `app` fixture
stubs both notification endpoints, as the stock-transfer suite already did.

### P4 status — first full run invalidated by the environment

Full run 1 (2026-09-15) reported `COMBINED ISSUES FOUND: 87`. It cannot be used
to judge the release:

- **The QA server was degraded.** A raw HTTP request to `/admin`, with no
  browser involved, took 43 s while google.com took 1 s. Earlier the same day
  pages loaded in 1–3 s.
- **The workstation ran out of memory** (≈450 MB free of 6 GB) with four
  parallel Chromium workers, producing page crashes and
  `net::ERR_NETWORK_IO_SUSPENDED`. Local workers are now 2 (`PW_WORKERS` to
  override).
- **M7 and M9 did not run at all** — `execution` depends on `config`, and
  Playwright skips a dependent project when its dependency fails.

Re-classified with the reporter's new `environment` kind:

| Kind | Count | Notes |
| --- | ---: | --- |
| environment | 53 | `page.goto` timeouts, context set-up timeouts, closed browser |
| data | 17 | catalogue values still placeholders |
| defect — verified | 3 | FLR-001, FLR-003, FLR-010: no Deep Level column on the Floors list (F4) |
| defect — needs re-verification | 4 | FLR-007 max-length Name not stored in full; FLR-008, NEG-005 over-length input not visibly rejected; NEG-008 expired session does not redirect to login |
| defect — probably environment | 5 | element timeouts inside the degraded window: SHF-003, FLR-004, AIS-002, BIN-004, FLR-011 |
| selector / redesign | 3 | NEG-009, FLR-016 (no location switcher); NEG-011 (endpoint) |
| blocked | 2 | missing `noperm` and `second` accounts |
| did not run | 35 | all of M7 and M9 |

The reporter now separates `environment` failures, lists cases that did not
run, excludes harness checks from the pass rate, files missing columns as
product gaps, and no longer lets a harness run overwrite `reports/`.

**To finish P4:** re-run once `curl` to `/admin` answers in a few seconds.
