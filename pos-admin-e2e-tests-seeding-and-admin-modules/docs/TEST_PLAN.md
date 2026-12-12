# TEST PLAN — Enhanced Stock Take Module (Multi-Level Sublocations)

| Field | Value |
| --- | --- |
| Feature | Enhanced Stock Take Module — Floor / Aisle / Shelf / Bin sublocations |
| System under test | Artisans POS (`BASE_URL`, default `https://posqa.artisanscloud.com.my`) |
| Document | `docs/TEST_PLAN.md` — v1.0 (Phase P0) |
| Author | QA Automation |
| Approver | QA Lead |
| Status | **Draft — awaiting Open Question sign-off from Product** |
| Related | `docs/TEST_CASES.md` (139 cases), `README.md` |

---

## 1. Purpose

Define the scope, approach, architecture and exit criteria for an automated
regression suite covering the Enhanced Stock Take Module, and to produce **one
combined issue count** per run that the QA Lead can gate a release on.

The specification we were given is a feature description, not an acceptance
spec. It is silent or ambiguous on fourteen points that materially change the
expected result of a test. Those are logged in §12 as **OQ-1 … OQ-14**. Each
one has a real test written against a stated assumption and marked
`test.fixme`, so nothing is silently guessed and nothing is silently skipped —
the fixme list *is* the agenda for the Product review.

---

## 2. Scope

### 2.1 In scope

| Area | Coverage |
| --- | --- |
| Sublocation setup | Floor, Aisle, Shelf, Bin — create, read, edit, delete, status |
| Manage Deep Level | The full 4×4 visibility matrix + server-side enforcement |
| Product assignment | Excel/UPC upload, Brand, Category, Department, combinations |
| Stock take execution | Create at all four levels, count, variance, partial save, finalise, cancel, export |
| Cross-module integrity | Roll-ups, single-movement guarantee, audit trail, multi-location isolation |
| Security & robustness | Injection payloads stored-not-executed, permissions, tenancy, boundaries |

### 2.2 Out of scope

- Performance/load beyond the single 5,000-row upload budget in **PA-006**.
- Cross-browser: Chromium only for this cycle (the app is an internal admin panel;
  Firefox/WebKit projects can be enabled later from the same config).
- Mobile/responsive layouts, accessibility audit, localisation of UI chrome
  (unicode *data* handling is covered by **NEG-003**).
- Upstream inventory features already covered by the existing suites
  (`tests/admin`, `tests/stock-transfer`) — we assert on-hand values as an
  oracle, we do not re-test transfers or GRN.
- Reporting/BI dashboards outside the stock take variance report.

---

## 3. Test basis and the "one true oracle"

Everything in the suite ultimately checks one of these statements from the spec:

| Ref | Spec statement | Verified by |
| --- | --- | --- |
| S1 | Deep Level controls how deep the hierarchy goes | DL-001…DL-004, AIS-012, SHF-011, BIN-010 |
| S2 | Deep Level names the single level that owns product assignment | DL-005…DL-009, BIN-011 |
| S3 | Only relevant levels are displayed during setup **and stock take execution** | DL-016, STK-001…STK-004 |
| S4 | Product assignment logic is identical at every level | PA-001…PA-022 run parameterised over all four owning levels |
| S5 | Four assignment methods; multiple filters give "combined matching products" | PA-008…PA-014 (**OQ-1**) |
| S6 | Floors are created per Location | FLR-016, DI-007, STK scoping |
| S7 | Child screens depend on their parent | AIS-003, SHF-003, BIN-003 and the dependency cases |

**The load-bearing assertion of the whole suite** is S2: *exactly one* level owns
product assignment. DL-009 asserts it positively (the owning level has the panel)
and negatively (the other three do not), and DL-010…DL-012 assert it is enforced
by the **server**, not by a hidden menu item. A UI that merely hides the panel
while the API still accepts the write is a critical defect, and the most likely
one in a feature shaped like this.

---

## 4. Module map

The reporter groups by these IDs. They are fixed — do not rename.

| Module | Prefix | Cases | Focus | Risk |
| --- | --- | --- | --- | --- |
| M1-Floor | FLR | 16 | Floor CRUD, validation, status, deletion rules | High |
| M2-Aisle | AIS | 12 | Aisle CRUD + dependency on Floor | High |
| M3-Shelf | SHF | 11 | Shelf CRUD + dependency on Aisle | High |
| M4-Bin | BIN | 11 | Bin CRUD + dependency on Shelf | High |
| M5-DeepLevel | DL | 16 | The visibility matrix + server-side enforcement | **Critical** |
| M6-Products | PA | 22 | Excel/UPC upload + Brand/Category/Department | **Critical** |
| M7-StockTake | STK | 23 | Create, count, variance, finalise | **Critical** |
| M8-Negative | NEG | 16 | Validation, boundaries, injection, permissions | High |
| M9-Integrity | DI | 12 | Roll-ups, no double counting, audit trail | **Critical** |
| **Total** | | **139** | | |

Priority split (actual): **P1 77 · P2 55 · P3 7**. Severity: **critical 57 · high 58 · medium 19 · low 5**. The P1 share is deliberately high: in an inventory feature almost any wrong answer either moves stock incorrectly or hides stock, and both block a release.

---

## 5. The Deep Level matrix — the core oracle

One Floor is created per Deep Level and every cell below is asserted. This table
is encoded once in `src/config/testData.js` as `DEEP_LEVEL_MATRIX` and is the
single source of truth for M5.

| Deep Level | Aisle screen | Shelf screen | Bin screen | Product assignment owned by |
| --- | --- | --- | --- | --- |
| Floor | ✗ unusable | ✗ unusable | ✗ unusable | **Floor** |
| Aisle | ✓ usable | ✗ unusable | ✗ unusable | **Aisle** |
| Shelf | ✓ usable | ✓ usable | ✗ unusable | **Shelf** |
| Bin | ✓ usable | ✓ usable | ✓ usable | **Bin** |

"Unusable" is asserted at three depths, in increasing order of value:

1. **UI** — the menu entry / create button is absent or disabled, and the parent
   dropdown on that screen does not offer the floor.
2. **Route** — a direct `goto()` of the create URL returns 403/404 or redirects;
   it must not render a working form.
3. **API** — a direct `POST` to the create endpoint returns 4xx **and** a
   follow-up read proves no record was created.

---

## 6. Test data strategy

- **Isolation.** Every test creates its own data. No test reads a record another
  test created, except inside an explicit `test.describe.serial` block.
- **Naming.** All generated records are prefixed `AT-` plus a short run token and
  a counter (`AT-FLR-K7Q2-014`). This makes automation data trivially greppable
  and safely bulk-deletable in the QA environment.
- **Locations.** Two locations are required (`LOCATION_A`, `LOCATION_B` in
  `.env`) to prove scoping (FLR-016, DI-007). The existing suites use
  *Bengaluru* and *Delhi*; we will reuse them unless the Lead prefers dedicated
  automation locations.
- **Products.** Real catalogue data is needed for UPC/Brand/Category/Department.
  In P3 we fill `testData.js` with: 5 known-good UPCs, 2 brands (one with a
  known product count), 1 category, 1 department, 1 weighted/decimal-UOM item,
  1 inactive product, and 1 product that matches *both* a brand and a category
  (this pair is what makes OQ-1's AND/OR question decidable).
- **Excel fixtures** are generated at runtime by `src/utils/excel.js` (ExcelJS)
  into a temp dir, never committed: valid, unknown-UPC, duplicate-UPC, empty,
  wrong-type, 5,000-row.
- **Cleanup.** Best-effort teardown per test. Because deletion semantics are
  themselves under test (OQ-5), teardown failures are logged, never asserted,
  and never fail a test.

---

## 7. Environment and tooling

| Item | Value |
| --- | --- |
| Runner | Playwright Test (JavaScript, CommonJS — matching the existing suites) |
| Browser | Chromium (Desktop Chrome device profile) |
| Auth | One login in the `setup` project → `playwright/.auth/stocktake.json` |
| Config source | `.env` via `dotenv`; `.env.example` shipped |
| Excel | `exceljs` |
| Reporter | custom `src/reporters/combined-issue-reporter.js` + `list` + `html` |
| Artefacts | trace / screenshot / video all `retain-on-failure` |

Required `.env` keys: `BASE_URL`, `POS_USERNAME`, `POS_PASSWORD`,
`READONLY_USERNAME`, `READONLY_PASSWORD`, `NOPERM_USERNAME`, `NOPERM_PASSWORD`,
`SECOND_USERNAME`, `SECOND_PASSWORD`, `LOCATION_A`, `LOCATION_B`.

> **Dependency on the Lead:** three extra user accounts are needed — a read-only
> user (STK-020), a user without Account-setup permission (NEG-010), and a second
> counter user (STK-016, NEG-016). Without them those four cases are blocked.
> They are written and tagged `@needs-account` so they are visible as blocked
> rather than quietly missing.

---

## 8. Automation architecture

```
src/
  config/selectors.js     every selector in the project, nowhere else
  config/testData.js      deep level matrix, UPCs, brands, limits, payloads
  pages/                  SublocationPage (one class, all four screens),
                          ProductAssignmentPage, StockTakePage, LoginPage
  fixtures/app.js         fixtures + meta() helper
  utils/                  dataFactory.js (AT- names), excel.js (ExcelJS), api.js
  reporters/              combined-issue-reporter.js
tests/
  global.setup.js
  01-floor … 09-data-integrity
```

**One shared sublocation page object.** The four setup screens are identical in
shape (parent dropdown, Name, Code, Status, Description), so `SublocationPage`
is constructed with a level and reads its selectors from a per-level map. This
is what makes S4 ("assignment logic is identical at every level") testable by
parameterising one spec over four levels instead of copy-pasting it four times.

**Selectors.** Every selector begins life as `"TODO: …"`. A `sel()` guard throws
`Selector not configured: <key> — fill it in src/config/selectors.js` the moment
an unfilled key is used, so P2 gives instant, honest failures instead of
30-second timeouts. Preference order: `data-testid` → role + accessible name →
label → stable CSS. Never `nth-child` chains or index-based XPath. Controls with
no stable hook get logged in the README's "needs a data-testid" list for the dev
team.

**Annotations — the convention that does not bend.** Every test is declared
through `meta()`, which attaches `module`, `caseId` and `severity` annotations
and the `@P1|@P2|@P3` tag. The reporter reads these; a test without them is
invisible to the combined count. A lint-style guard in the reporter emits a
warning line for any test it sees without a `caseId`.

**Playwright projects.**

| Project | Contents | Parallelism |
| --- | --- | --- |
| `setup` | login, save storage state | 1 |
| `config` | specs 01–06, 08 | `fullyParallel: true` |
| `execution` | specs 07 and 09 (they mutate real inventory) | `workers: 1`, serial |

`execution` depends on `config` completing so that inventory-mutating tests never
run beside setup tests that could be deleting the sublocations underneath them.

**Coexistence with the existing JS suite.** The repo already has
`playwright.config.js` with `testDir: './tests'` and
`testMatch: '**/*.spec.{js,ts}'` — it would swallow these new specs
and run them without the reporter, projects or storage state they need. To avoid
breaking either suite, the new suite ships its own `playwright.stocktake.config.js`
and lives in `tests/stock-take/01-floor.spec.js … 09-data-integrity.spec.js`.
That is a small deviation from the folder layout in the brief; flagged here for
approval at the start of P1 (**ASM-1**).

---

## 9. Execution strategy

| Tag | Command | When |
| --- | --- | --- |
| `@smoke` | `--grep @smoke` | ~8 cases, every deploy, < 5 min |
| `@P1` | `--grep @P1` | pre-release gate |
| full | no grep | nightly + release candidate |
| `@needs-account` | `--grep-invert @needs-account` | until the extra users exist |

No `waitForTimeout` anywhere. Web-first assertions only; polling via
`expect(...).toPass()`. Fixed timeouts are a per-action override, never a sleep.

---

## 10. Entry and exit criteria

**Entry:** feature deployed to QA; the eleven `.env` values available; the three
extra accounts created; at least one catalogue brand with ≥3 active products and
a known category/department; two active locations.

**Exit (release recommendation):**

1. `COMBINED ISSUES FOUND` = 0 for severity *critical* and *high*.
2. Pass rate ≥ 95% overall, and 100% of `@smoke`.
3. Zero remaining `TODO:` selectors (P3 complete).
4. Every OQ answered by Product and its test un-fixme'd and green.
5. Every remaining medium/low defect logged in `defect-log.csv` and triaged.

---

## 11. Priority, severity and defect handling

**Priority** = how soon we run it. P1 = release gate, P2 = full regression,
P3 = nice to have.

**Severity** = what it costs if it breaks:

| Severity | Meaning | Examples |
| --- | --- | --- |
| critical | Data loss, wrong inventory, security/tenancy breach | orphaned children, on-hand off by the variance, another tenant's record readable |
| high | Core workflow blocked or wrong, with a workaround | count sheet lists unmapped products, filter not idempotent |
| medium | Non-blocking functional error | dropdown offers inactive parents, export column order |
| low | Cosmetic, message wording, edge formatting | trimmed-whitespace display, RTL rendering |

**The rule that keeps the count honest:** if the app disagrees with the expected
result, the test stays failing. Assertions are never weakened, `expect.soft` is
never used to hide a real mismatch, and no test is `skip`ped to go green. The
only sanctioned "not run" state is `test.fixme` on an Open Question, which the
reporter counts separately and never folds into the pass rate.

**The reporter** writes `reports/issue-summary.md` (headline
`COMBINED ISSUES FOUND: n`, pass rate, by-module table, by-severity table,
defect detail table), `reports/issue-summary.json` for CI gating, and
`reports/defect-log.csv` for Notion; and prints the combined count plus the
per-module breakdown to the console at end of run.

---

## 12. OPEN QUESTIONS — for Product, before we un-fixme

Each row has a test written against the stated assumption and marked
`test.fixme` with a comment naming that assumption. When Product answers, we
either delete the fixme (assumption confirmed) or invert the assertion and then
delete it. **We do not guess in silence and we do not delete the test.**

| OQ | Question | Why it is ambiguous | Assumption the test encodes | Tests | Impact if wrong |
| --- | --- | --- | --- | --- | --- |
| **OQ-1** | Brand + Category = **AND** or **OR**? | Spec says only "combined matching products" | **AND** (intersection) | PA-012, PA-013 | Assigns far too many or too few products; wrong count sheets everywhere |
| **OQ-2** | Can Deep Level change after children or assignments exist? | Spec presents it as a create-time field only | Deepening (Aisle→Bin) allowed; shallowing while children exist is **blocked** | DL-013, DL-014 | Orphaned aisles/shelves or products stranded at a level that no longer owns assignment |
| **OQ-3** | Can one product sit in two sublocations at once? | Assignment described per level, never as exclusive | **No** — one sublocation per product per location; second assignment is rejected or moves it | PA-015, DI-008 | Double counting on finalise — the worst possible inventory bug |
| **OQ-4** | What happens to products assigned to **no** sublocation during a stock take? | Spec is silent | Excluded from sublocation sheets, surfaced in an "Unassigned" bucket, on-hand untouched | STK-017 | Either invisible stock loss or phantom shrinkage on finalise |
| **OQ-5** | Deleting a parent — block or cascade? | Spec says nothing about deletion | **Block** with a clear message while children or assignments exist | FLR-014, FLR-015, AIS-011, SHF-009 | Silent cascade = orphaned/vanished data (critical) |
| **OQ-6** | Uniqueness scope of **Code**? | Never stated | Unique **per Location, per level** (Floor codes unique within a location; aisle codes within a location) | FLR-005, FLR-006, AIS-007 | Either false duplicate rejections or ambiguous codes on the count sheet |
| **OQ-7** | Can a finalised stock take be reopened? | Spec ends at "finalising" | **No** — finalised is immutable; a recount needs a new stock take | STK-015 | Double adjustment of on-hand if reopen re-applies variance |
| **OQ-8** | On finalise, is a **blank** line skipped or treated as zero? | Spec does not define an uncounted line | **Skipped** — no adjustment, line reported as "not counted" | STK-023 | Treating blank as 0 writes off every product nobody counted |
| **OQ-9** | A sublocation set Inactive **during** an open stock take? | Status is described only at setup | New takes exclude it; an in-flight take keeps it and stays completable | STK-021 | A count that can never be finalised, or silently dropped lines |
| **OQ-10** | Are Brand/Category filters a **snapshot** or a live rule? | "Selection" vs "filter" not distinguished | **Snapshot** at apply time; later-created products do not auto-join | PA-020 | New products silently never counted (snapshot) or scope drifting (live) |
| **OQ-11** | Two users counting the same sublocation simultaneously? | Responsibility assignment implies one owner, never stated | Second user is **blocked/locked out** with a clear message | STK-016, NEG-016 | Lost updates; last-write-wins silently discards a real count |
| **OQ-12** | Decimal quantities for weighted items? | Spec never mentions UOM | **Allowed** for weighted UOM, 3 dp; rejected for each-UOM items | STK-012 | Weighted stock cannot be counted at all, or rounds silently |
| **OQ-13** | Are **inactive products** included by a Brand/Category filter? | Product status not mentioned | **Excluded** | PA-018 | Count sheets padded with dead SKUs |
| **OQ-14** | Max lengths for Name/Code/Description and the legal Code charset? | No limits given | Name 100, Code 20 (`A–Z 0–9 - _`), Description 500 | NEG-013 (charset) | Boundary tests assert the wrong number |
| **OQ-15** | Must the owning level be given a product assignment at the moment it is created? | Spec lists assignment methods but never says one is mandatory at creation. **Raised in P4** after observing the app: an owning-level record with no filter and no upload is rejected; any single filter is accepted | Mandatory — at least one filter or an upload. Encoded in `SublocationPage.ensureAssignment()`, which assigns one Category only when the form renders assignment controls | All create cases (FLR-001, AIS-001, SHF-001, BIN-001 and every chain precondition) | If Product says "optional", the app is wrong and the create cases must stop assigning — a one-line change (`assign: false`) |

**Note on OQ-14 and the boundary cases.** FLR-007/FLR-008 (max, max+1) are *not*
fixme'd. The *behaviour* — accept the maximum, reject maximum+1 without a 500 —
holds whatever the real number is. Only the number is unknown, and it lives in
one place, `LIMITS` in `testData.js`. When Product confirms the limits we change
one constant, not eight tests. The charset rule is genuinely undecidable, so
NEG-013 alone is fixme'd.

---

## 13. Risks

| # | Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- | --- |
| R1 | Fourteen open questions turn out to invert several expected results | High | Medium | Every affected test is fixme'd, not guessed; flipping an assertion is a one-line change |
| R2 | No `data-testid` anywhere in the app; selectors are brittle | High | High | All selectors in one file; `sel()` guard; README list of hooks the dev team should add |
| R3 | Specs 07/09 mutate real QA inventory and interfere with other suites | Medium | High | Serial `execution` project, `workers: 1`, unique AT- data, on-hand read immediately before and after each assertion |
| R4 | The three extra user accounts never materialise | Medium | Medium | Those 4 cases tagged `@needs-account`; reported as blocked, never silently dropped |
| R5 | QA catalogue lacks a product matching both a brand and a category | Medium | High | OQ-1 becomes untestable — P3 explicitly seeds or identifies such a product |
| R6 | Finalise is irreversible, so a failed run leaves QA inventory skewed | Medium | Medium | Small deliberate variances (±2), on-hand recorded before each take, restore steps logged in the run output |
| R7 | Deep-level enforcement is UI-only; API tests need endpoint names we do not have | Medium | High | P3 captures real request URLs from the network tab during codegen; DL-010…DL-012 stay fixme-free but are `@needs-endpoints` until then |
| **R8** | **OCCURRED — the `.env` credentials no longer authenticate.** `POST /admin/login` answers 302 back to the login page. The repo's own `tests/auth.setup.js` fails identically, so **every suite in this repo is blocked**, not only this one | Occurred | Blocking | QA Lead to confirm the account is active and the password current. `npm run st:discover all` then completes P3's reconnaissance in one pass |

---

## 14. Deliverables and phases

| Phase | Deliverable | Status |
| --- | --- | --- |
| **P0** | `docs/TEST_PLAN.md`, `docs/TEST_CASES.md` | **Complete** |
| P1 | Project scaffold; `npm run typecheck` clean; `playwright test --list` loads the reporter | **Complete** (JavaScript + JSDoc, not TypeScript — see the note below) |
| P2 | All nine spec files against placeholder selectors | **Complete** — 139 cases, 1:1 with TEST_CASES.md, 21 fixme'd |
| P3 | Selector discovery; real UPCs/brands/limits; `.env` filled | **BLOCKED** — `.env` credentials are rejected by the QA site (see R8). 4 of 172 selectors/routes verified and filled; the rest need a session. |
| P4 | `@smoke` → `@P1` → full run; `issue-summary.md` reviewed; defects vs selector problems separated | Not started |

**Language (supersedes the brief).** The brief asked for TypeScript; the repo is
CommonJS JavaScript throughout, and matching it won. Types come from JSDoc, so
`npm run typecheck` still checks the suite via `tsc --noEmit` with no TypeScript
sources and no build step. Three checks the compiler used to do for free are now
explicit runtime guards: `sel()` rejects unknown selector keys, `meta()`
validates severity and priority, and `assertLevel()` guards the level parameter.

**Still outstanding from the Lead:** the three extra accounts (5 cases tagged
`@needs-account` fail as *blocked* until they exist), and the eight new `.env`
keys, which are outside this tooling's write permissions — the block to paste is
in the README. ASM-1 (the `tests/stock-take/` subfolder and its own config) and
the Bengaluru/Delhi locations were taken as approved and are one edit to change.
