# Consolidated Issues / Bugs Report

**Reviewer:** QA (automation) Lead
**Date:** 2026-06-30
**Scope:** Login, Location (Add), Counter (Add), Master Product (Add)
**Environment:** `https://posqa.artisanscloud.com.my/admin` · Chromium (Playwright) · POM-based suite
**Basis:** Observations made while *building and executing* the Page Objects and specs — including inspection runs, locator changes, and failures — not only the final green results.

> ⚠️ Several entries are **suspected** rather than confirmed bugs. These are marked clearly under *Notes/Assumptions*. Per the request, false positives are included rather than skipped.

---

## Summary Table

| # | Module | Type | Severity | One-line |
|---|--------|------|----------|----------|
| 1 | Global (all admin pages) | Functional / UI-UX | High | Notifications modal auto-opens on every navigation and blocks the page |
| 2 | Location – Basic Info (Email) | Validation / UX | Medium | Syntactically valid email rejected with a misleading message |
| 3 | Counter – List | Functional | High | List search box does not filter results (works on Location list) |
| 4 | Master Product – Details | UI-UX | Medium | Sticky top-bar intercepts clicks on dropdown options |
| 5 | Master Product – Details (Product Type) | Functional / UX | Medium | Re-selecting the default option silently deselects it |
| 6 | Master Product – Basic Info (Article #) | UI-UX / Data Integrity | Medium | "Generate" silently overwrites a user-entered Article Number |
| 7 | Master Product – Details (Inclusive Tax) | Data Integrity / Config | Medium | Documented dropdown has zero selectable options |
| 8 | Master Product – Tabs | UI-UX | Low | "Tabs" render all sections at once (no real segmentation) |
| 9 | Master Product – Create page | Performance | Medium | Very heavy page; date picker hung; needed extended timeouts |
| 10 | Counter & Master Product – Toggles | Accessibility | Medium | Toggle inputs have no `name`/`id`/associated label |
| 11 | Multiple | Maintainability / UI | Low | Inconsistent field naming & missing stable IDs |
| 12 | Location – Business rules | Validation / Coverage | Medium | Cash-out-limit and open/close-time rules not confirmed enforced |
| 13 | Login | Security / Coverage | Medium | No negative-path test; verify credential handling |
| 14 | Global | Validation / Coverage | Low | Invalid-input vectors (whitespace, length, XSS) untested |
| 15 | Test environment | Performance | Informational | Transient network errors during a run — **local**, not the app |

---

**Issue #:** 1
**Module:** Global (every authenticated admin page)
**Type:** Functional / UI-UX
**Severity:** High
**Steps to Reproduce:**
1. Log in to `/admin`.
2. Navigate to any create page (e.g. `/admin/locations/create`, `/admin/counters/create`, `/admin/master-products/create`).
3. Observe the page immediately after load.
**Expected Behavior:** The form is interactable on load. Notifications should be opt-in (bell icon), not a blocking overlay.
**Actual Behavior:** A HeadlessUI dialog (`[role="dialog"]`, high z-index ~`z-[9000]`) auto-opens on essentially every navigation, sitting on top of the form and intercepting pointer events. Every test suite had to intercept `/admin/fetch-notifications` (and `/admin/fetch-read-notifications`) and/or click "Close" before any interaction was possible.
**Evidence:** `beforeEach` hooks in all three CRUD specs block these endpoints; without the block, clicks land on the dialog. Repro is consistent across Location, Counter, and Master Product.
**Notes/Assumptions:** This may be an intentional "you have notifications" prompt, but auto-opening as a modal on *every* page load is highly disruptive and is the single biggest obstacle to both real users and automation. Recommend it not be modal, or only appear once per session.

---

**Issue #:** 2
**Module:** Location – Basic Information (Email)
**Type:** Validation / UX
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/locations/create`.
2. Fill all mandatory fields, set Email to `test@artisans.com` (valid format).
3. Submit.
**Expected Behavior:** Either accept the syntactically valid address, or, if domain deliverability is enforced, show a message that explains the real reason (e.g. "email domain could not be verified / has no mail server").
**Actual Behavior:** Submission fails (server `302` back to `/admin/locations/create`) with the message **"The email field must be a valid email address."** The same flow with `someone@brandelier.com` succeeds (`302` → `/admin/locations`). The server appears to do a DNS/MX deliverability check beyond format validation.
**Evidence:** Location inspection runs — `test@brandelier.com` → POST `302` → `/admin/locations` (created, appears in list); `test@artisans.com` → POST `302` → `/admin/locations/create` with the "valid email address" error. This was the root cause of locations silently not being created early in the engagement.
**Notes/Assumptions:** The *deliverability* check may be intended. The **bug is the misleading message** — it says the format is invalid when the format is fine. Flagging the strictness too, in case rejecting all non-resolving domains is unintended.

---

**Issue #:** 3
**Module:** Counter – List (`/admin/counters`)
**Type:** Functional
**Severity:** High
**Steps to Reproduce:**
1. Create a counter (e.g. name `MINI NAME <ts>`, code `MINICODE<ts>`).
2. Go to `/admin/counters`.
3. Type the counter's name or code into the list **Search…** box; wait.
**Expected Behavior:** The table filters to rows matching the search term (this is how the Location list behaves).
**Actual Behavior:** Typing into the Counter list search box does **not** filter to the matching row — the full (unfiltered) page of 10 rows remained and the target row was not surfaced; in the first suite run, searching by an existing code even resulted in the row not being found at all. The record provably exists (it sits at the top of the unfiltered, newest-first list).
**Evidence:** Counter diagnostics — after `search.fill(name)` the table still showed 10 rows and `found:false`; the same counter was confirmed present at the top of the unfiltered list (id 137). The `gotoEditBySearch` helper had to be rewritten to read the unfiltered list instead of relying on search.
**Notes/Assumptions:** I could not fully confirm whether search is *completely* broken or simply requires a different trigger (e.g. pressing Enter / server round-trip) — one attempt to test the Enter path was cut short by a browser resource error (see #9/#15). At minimum, **the Counter list search behaves inconsistently with the Location list search**, which filtered correctly on input.

---

**Issue #:** 4
**Module:** Master Product – Details (dropdowns)
**Type:** UI-UX
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/master-products/create`, go to the Details section.
2. Open a dropdown whose options render near the top of the viewport (observed with Product Type).
3. Attempt to click an option.
**Expected Behavior:** Dropdown options are clickable; nothing overlaps them.
**Actual Behavior:** The fixed/sticky top navigation bar (`div.top-bar-boxed … md:fixed md:top-0`) overlays and **intercepts pointer events** on dropdown options positioned near the top, so the option cannot be clicked. I had to switch the dropdown helper to keyboard selection (type-to-filter + Enter) to work around it.
**Evidence:** Playwright actionability log during `selectProductType`: `<div class="top-bar-boxed … md:fixed … md:top-0 …"> intercepts pointer events` (retried 36×, then timed out).
**Notes/Assumptions:** Affects real users on smaller viewports too (the option list can sit under the sticky header). Likely a z-index / scroll-offset issue.

---

**Issue #:** 5
**Module:** Master Product – Details (Product Type)
**Type:** Functional / UX
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/master-products/create` → Details. Product Type defaults to "Regular Product".
2. Open the Product Type dropdown and select "Regular Product" again.
**Expected Behavior:** Selecting the already-selected value is a no-op (value stays "Regular Product").
**Actual Behavior:** In this single-select VueMultiselect, the current value is rendered as a `multiselect__option--selected` option; re-selecting it toggles it **off** (clears the field). The all-fields test had to *skip* re-selecting the default to avoid emptying it.
**Evidence:** The selected option carried `data-deselect="Press enter to remove"` and `multiselect__option--selected`; combined with #4 this caused the original TC-MP-002 timeout.
**Notes/Assumptions:** Partly inferred from the component's deselect affordance rather than a clean independent repro of "field became empty." Worth a quick manual confirmation. If Product Type is functionally required, being able to clear it by clicking it is a defect.

---

**Issue #:** 6
**Module:** Master Product – Basic Information (Article Number)
**Type:** UI-UX / Data Integrity
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/master-products/create`.
2. Type a deliberate Article Number, e.g. `MANUAL-XYZ-123`.
3. Click **Generate**.
**Expected Behavior:** Either Generate is disabled / asks for confirmation when the field already has a user value, or it only fills when empty.
**Actual Behavior:** Generate **silently overwrites** the user-entered value with a new random code (`MANUAL-XYZ-123` → `Q64D994758ZM`), with no warning or undo.
**Evidence:** Generate-behavior inspection — `MANUAL VALUE: "MANUAL-XYZ-123"` → `AFTER GENERATE: "Q64D994758ZM"` → `OVERWRITTEN? true`.
**Notes/Assumptions:** This is one of the behaviors I was asked to "capture as baseline." Independently I'd flag silent destruction of user input as a usability/data-integrity risk, even if minor.

---

**Issue #:** 7
**Module:** Master Product – Details (Inclusive Tax Categories)
**Type:** Data Integrity / Configuration
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/master-products/create` → Details.
2. Open the "Select Inclusive Tax Categories" dropdown.
**Expected Behavior:** A documented, visible field should offer selectable values (the regular "Tax Categories" dropdown has "Apparel Tax", "Footwear Tax").
**Actual Behavior:** The Inclusive Tax Categories dropdown is empty — `"List is empty."` / `"No elements found."` There is nothing to select, so the field cannot be exercised.
**Evidence:** Dropdown-options inspection: `INCLUSIVE TAX: ["No elements found. Consider changing the search query.","List is empty."]`.
**Notes/Assumptions:** Could be environment/seed data rather than a code bug (QA env may lack inclusive-tax records). Flagging as a data/config gap that blocks coverage of a documented field.

---

**Issue #:** 8
**Module:** Master Product – Tabbed form
**Type:** UI-UX
**Severity:** Low
**Steps to Reproduce:**
1. Open `/admin/master-products/create` (default "Basic Information" tab).
2. Query for fields that belong to other tabs (e.g. Details `code`, Configuration toggles).
**Expected Behavior:** Tab content is segmented — only the active tab's fields are visible.
**Actual Behavior:** All tab sections appear to be rendered and visible simultaneously; the Details `code` field reports visible while on the Basic Information tab. The "tabs" act more like scroll anchors than true tab panels.
**Evidence:** Inspection: `Details "code" visible on initial load? true`; all-tabs' inputs/toggles present and visible in one DOM snapshot.
**Notes/Assumptions:** Likely intended as a single scrollable form with a tab strip. Minor, but worth confirming — if it's *meant* to hide inactive tabs, this is a bug; also affects how users perceive validation errors on "other" tabs.

---

**Issue #:** 9
**Module:** Master Product – Create page (and general app responsiveness)
**Type:** Performance
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/master-products/create` repeatedly.
2. Click the "Original Created At" date input.
**Expected Behavior:** Page loads and date picker opens promptly.
**Actual Behavior:** The create page is heavy (CKEditor + many VueMultiselect components); it required `domcontentloaded` + a manual settle delay and a raised 90s test timeout to be reliable. A `.dp__input` (date picker) click hung an inspection until the 90s test timeout. During Counter inspection, repeated navigation produced `net::ERR_INSUFFICIENT_RESOURCES` (browser ran out of connection/memory resources), suggesting heavy or looping background requests.
**Evidence:** Inspection timeouts on the date picker; `ERR_INSUFFICIENT_RESOURCES` on `page.goto('/admin/counters')` after several navigations.
**Notes/Assumptions:** The `ERR_INSUFFICIENT_RESOURCES` may be aggravated by notification polling (#1). The date-picker "hang" was not isolated cleanly — could be the heavy page rather than the picker itself. Recommend profiling the create page and reviewing background request volume.

---

**Issue #:** 10
**Module:** Counter & Master Product – toggle switches
**Type:** Accessibility
**Severity:** Medium
**Steps to Reproduce:**
1. Inspect the toggle inputs (Counter: Is Locked / Is Self Checkout / Status; Master Product: Non-Inventory, Batch Product, etc.).
**Expected Behavior:** Each form control has a stable `name`/`id` and a programmatically associated `<label for>` (or aria-label).
**Actual Behavior:** Toggle `<input class="form-check-input">` elements have **no `name` and no `id`**; labels sit as sibling text inside `.form-check.form-switch` without a `for` association. Locators had to be anchored by visible label text instead of any stable identifier.
**Evidence:** Toggle inspections (Counter and MP): `name:null`, `id:null`; label-text anchoring required (`.form-check.form-switch:has-text("…")`).
**Notes/Assumptions:** Affects screen-reader users (controls without accessible names) and makes automation brittle. Also relevant: these toggles are styled checkboxes — confirm they are keyboard-focusable/operable.

---

**Issue #:** 11
**Module:** Multiple (Location, Master Product)
**Type:** Maintainability / UI consistency
**Severity:** Low
**Steps to Reproduce:** Inspect form field attributes across modules.
**Expected Behavior:** Consistent, stable, semantic naming/IDs and no internal labels leaking to the UI.
**Actual Behavior:** Observed inconsistencies:
- Location phone field uses an array-style name `phone_numbers[0][phone]` while siblings use plain names (`mobile`, `fax`).
- VueMultiselect search inputs have empty `name=""` across the app, so dropdowns are only addressable via placeholder text.
- A literal visible label **"Rich Text Editor"** appears next to the Master Product Description field (looks like an editor aria/region label surfacing as visible text).
**Evidence:** Field/label inspections across Location and Master Product create pages.
**Notes/Assumptions:** None are functional defects on their own, but collectively they indicate inconsistent naming conventions and missing test hooks (`data-testid`). Adding stable IDs/testids would reduce both UI ambiguity and test fragility.

---

**Issue #:** 12
**Module:** Location – Basic Information / business rules
**Type:** Validation / Coverage
**Severity:** Medium
**Steps to Reproduce:**
1. Cash-out limits: set Info `2000` > Warning `500` and submit.
2. Times: set Open `22:00` later than Close `10:00` and submit.
**Expected Behavior:** Clear, field-level validation: Info < Warning < Restrict; Open < Close.
**Actual Behavior:** The automated checks (TC-LOC-012, TC-LOC-014) only assert that *some* error or toast appears (`hasError || hasToast`). I did **not** independently confirm which rule (if any) fired, nor that the specific business constraint is enforced server-side.
**Evidence:** Test assertions are intentionally lenient; no targeted message capture exists.
**Notes/Assumptions:** This is as much a **coverage gap** as a potential bug. These two tests could be giving false confidence — they would also pass if the error were unrelated (e.g. a different required field). Recommend tightening to assert the exact rule/message, then re-verifying enforcement.

---

**Issue #:** 13
**Module:** Login
**Type:** Security / Coverage
**Severity:** Medium
**Steps to Reproduce:** Review `tests/admin/login.spec.js` and `tests/auth.setup.js`.
**Expected Behavior:** Negative-path login tests exist (wrong password, locked account, empty fields); credentials are sourced from environment/secret and never committed.
**Actual Behavior:** Only the happy-path login is asserted; the "wrong password shows error" test is **commented out**. Credentials are read from `.env` (`POS_USERNAME`/`POS_PASSWORD`), but earlier setup used a hardcoded username/password.
**Evidence:** `login.spec.js` contains a commented-out negative test; run logs show `injected env (3) from .env`.
**Notes/Assumptions:** Not certain whether `.env` is git-ignored or whether any hardcoded credential remains in the tree — **please verify**. No lockout/brute-force behavior was tested. Treat the security angle as "needs confirmation," the missing negative coverage as a real gap.

---

**Issue #:** 14
**Module:** Global – input validation coverage
**Type:** Validation / Coverage
**Severity:** Low
**Steps to Reproduce:** N/A (gap analysis).
**Expected Behavior:** Required text fields should reject whitespace-only input, trim leading/trailing spaces, enforce max length, and be safe against script injection.
**Actual Behavior:** These vectors were **not tested** in any module. We confirmed empty-required and duplicate-code handling, and that hyphenated codes are preserved, but:
- Whitespace-only "Name"/"Code" not tested.
- Leading/trailing space trimming not tested.
- Max-length / very long input not tested.
- XSS/script payloads in text fields and the rich-text editor not tested.
**Evidence:** Absence in current specs.
**Notes/Assumptions:** No bug claimed — flagged so it can be added to the test plan. The rich-text Description editor (CKEditor) in particular warrants an HTML-injection/sanitization check.

---

**Issue #:** 15
**Module:** Test environment (not the application)
**Type:** Performance / Reliability
**Severity:** Informational
**Steps to Reproduce:** Ran the full Master Product suite end-to-end.
**Expected Behavior:** Stable network for the duration.
**Actual Behavior:** Mid-run, four tests failed with `net::ERR_INTERNET_DISCONNECTED` and `net::ERR_NETWORK_CHANGED` on `page.goto`. Re-running the same four immediately afterward → all passed.
**Evidence:** Full-suite run output (tests 8–11 failed on navigation; isolated re-run = 5 passed).
**Notes/Assumptions:** These were **local/runner network blips, NOT application defects.** Documented for transparency so they aren't mistaken for server issues. Recommendation: add 1 retry (`retries: 1`) for resilience against transient network errors.

---

## Coverage gaps & recommendations (non-defect)

- **Tighten lenient assertions** (Issue #12) and add **negative login** (Issue #13).
- **Add input-validation tests** (Issue #14): whitespace-only, trimming, max-length, XSS — especially the CKEditor description.
- **Add stable `data-testid` hooks** (Issues #10/#11) to de-risk locators and improve accessibility.
- **Add cleanup** for created records — every CRUD suite currently leaves real Locations/Counters/Products in the QA environment on each run.
- **Enable retries** (`retries: 1`) to absorb transient infra errors (Issue #15).
- **Profile the heavy create pages** and review notification polling (Issues #1/#9).

## What I treated as "expected" only because instructed (worth an independent look)
- Using `@brandelier.com` instead of `@artisans.com` to make Location saves succeed → underlying email validation/message is questionable (Issue #2).
- Capturing Generate-overwrite as "baseline" → silent overwrite of user input is questionable (Issue #6).
- Skipping re-selection of the default Product Type → the deselect-on-reselect behavior is questionable (Issue #5).
- Accepting `hasError || hasToast` as "validation works" → does not prove the specific business rule is enforced (Issue #12).

---

# Session 2 — Product Variant (depends on Master Product)

**Date:** 2026-06-30
**Scope:** Product Variant creation flow reached via Master Products list → row kebab → **Manage Variants** → **Add New Product Variant** (`/admin/product-variants/{masterProductId}/create`).
**Context:** Created a realistic variant-enabled master product (ZARA → Women's Apparel → "Zara Tailored Wool-Blend Blazer", Variant Template "Color & Size & Style") and explored adding variants to it.

> Several of these were discovered while trying to satisfy a *matrix-style* variant spec (add Color/Size/Style options → auto-generate the cartesian combination table). **This app does not implement that model** — see #16. The two most serious findings are #17 (created variants don't appear) and #18 (duplicate combinations accepted).

---

**Issue #:** 16
**Module:** Product Variant – Add Product Variant
**Type:** Functional
**Severity:** Medium
**Steps to Reproduce:**
1. Open a master product's variant area (kebab → Manage Variants → Add New Product Variant).
2. Go to the "Variant Selection" tab; open the Color/Size/Style attribute dropdowns.
3. Try to select multiple values per attribute and use "Generate" to produce combinations.
**Expected Behavior:** For a variant-enabled product, a typical flow lets you add multiple values per attribute (e.g. 2 colors, 3 sizes, 2 styles) and auto-generates the full cartesian matrix (12 rows), each editable for price/stock.
**Actual Behavior:** Attribute dropdowns are **single-select** (selecting a second value replaces the first), and there is **no combination matrix/table**. Each variant is created one-at-a-time by picking exactly one value per attribute. The "Generate" button only auto-fills the variant's UPC — it does not generate combinations.
**Evidence:** Selecting "Black" then another color left `multiselect__single = "Black"` (no tags). After "Generate", `tables: 0`, `bodyRows: 0`; UPC field populated (e.g. `NIX18488VCLC`).
**Notes/Assumptions:** May be an intentional design choice. Flagged because it diverges sharply from standard e-commerce variant management and makes bulk variant setup very tedious (manually creating each combination). Not a crash/defect on its own.

---

**Issue #:** 18
**Module:** Product Variant – Variant Selection
**Type:** Data Integrity
**Severity:** High
**Steps to Reproduce:**
1. Create a variant with a specific combination (e.g. Color=Black, Size=One Size, Style_4=Faux Fur Comfort, Style=Classic). Submit.
2. Create another variant for the **same product** with the **identical** combination. Submit.
**Expected Behavior:** The duplicate combination should be blocked or flagged (a product should not have two identical Color+Size+Style variants).
**Actual Behavior:** The duplicate is **accepted** — second submit returns `302` and "Success! Product added successfully." with no warning or error.
**Evidence:** Second identical-combo submit: POST `/admin/product-variants/6412/store` → `302`, redirect to list, toast "Product added successfully.", no errors.
**Notes/Assumptions:** No uniqueness constraint at *creation* — the duplicate is accepted into the pending-approval queue with no warning. **Not yet verified** whether duplicates are caught at the **approval** step (now that #17 is understood as an approval workflow, dedup could plausibly be enforced there). Recommend confirming approval-time behaviour before treating this as a hard defect; at minimum, the lack of a duplicate warning at entry is a UX gap. Tracked by test **PV-005** (currently an expected-failure asserting creation-time blocking).

---

**Issue #:** 19
**Module:** Product Variant – Variant Selection (attribute option pools)
**Type:** Data Integrity / UI-UX
**Severity:** Medium
**Steps to Reproduce:**
1. For an **apparel** product (ZARA blazer), open the Color, Size, and Style attribute dropdowns.
**Expected Behavior:** Option values are scoped to the product/brand/category (apparel colors and clothing sizes).
**Actual Behavior:** The option pools are **global and unscoped**, mixing values from unrelated product types: Color offers watch/jewellery materials ("Rose Gold / Brown", "White Gold / Diamond", "Transparent / Platinum"); Size offers **watch case sizes** ("44mm", "40mm", "42mm", "43.5mm") and shoe sizes ("EU 35") for a blazer; Style mixes model names across brands ("Sky Moon Tourbillon", "GMT-Master II", "RM 56-02", "GG Marmont").
**Evidence:** Dropdown option dumps on the blazer's variant form (Color_26, Size_27, Style_4 lists).
**Notes/Assumptions:** Allows nonsensical data entry (a blazer in size "44mm"). At minimum a UX problem; arguably a data-integrity risk.

---

**Issue #:** 20
**Module:** Product Variant – Variant Selection (attribute naming)
**Type:** UI-UX / Configuration
**Severity:** Medium
**Steps to Reproduce:**
1. Create a product with the "Color & Size & Style" variant template, open its Add Variant → Variant Selection tab.
**Expected Behavior:** Three cleanly named required attributes: Color, Size, Style.
**Actual Behavior:** The tab shows **four** required attributes with internal-ID-suffixed names: **`Color_26 *`, `Size_27 *`, `Style_4 *`,** plus a separate **`Style *`**. The variant list/filter screen exposes an even larger global set (`RAM_3, ROM_2, SIZE_36, COLOUR_4, STYLE_7, Color_26, Size_27, Style_4, Style, Color, Size, First Attribute`).
**Evidence:** Labels and multiselect placeholders captured on the create form and Filters panel.
**Notes/Assumptions:** The numeric suffixes look like internal attribute IDs leaking into the UI; the duplicate "Style" attribute suggests a misconfigured template. Confusing for users and indicates inconsistent attribute definitions.

---

**Issue #:** 21
**Module:** Product Variant – Variant Selection (validation messaging)
**Type:** Validation / UX
**Severity:** Low
**Steps to Reproduce:**
1. Fill some but not all required attributes (e.g. omit the 4th "Style"), Generate, Submit.
**Expected Behavior:** A field-specific message identifying which attribute is missing (e.g. "Style is required").
**Actual Behavior:** A single generic message **"The attribute is required."** appears, not tied to a specific attribute — unhelpful when 4 attributes exist.
**Evidence:** Omitting "Style" → POST `302` back to `/create` with error text "The attribute is required."
**Notes/Assumptions:** Validation itself works (submission is correctly blocked); only the message clarity is the issue.

---

**Issue #:** 22
**Module:** Product Variant – Add Product Variant form
**Type:** Functional / Coverage
**Severity:** Low
**Steps to Reproduce:**
1. Review all fields/tabs of the Add Product Variant form.
**Expected Behavior:** If variants carry stock, a stock/quantity field would be present per variant.
**Actual Behavior:** The form has **extensive pricing** (Retail, Franchise 1–3, Wholesale, Company/Tender, Branch, Staff, Capital, Minimum, Purchase Cost, Online) but **no stock/quantity/inventory field**. The task's "set stock per variant" could not be satisfied here.
**Evidence:** Full input inventory of the variant create form (no `quantity`/`stock` input).
**Notes/Assumptions:** Stock is very likely managed in a separate Inventory module, so this may be by design — flagged only because it blocks the requested per-variant stock testing.

---

**Issue #:** 23
**Module:** Product Variant – Variant Selection ("+" add-value control)
**Type:** UI-UX
**Severity:** Low
**Steps to Reproduce:**
1. On the Variant Selection tab, click the "+" button next to an attribute dropdown.
**Expected Behavior:** A way to add a new option value for that attribute (inline field or modal).
**Actual Behavior:** Clicking the first "+" opened no detectable modal/inline input in automation (`modalText: null`, no inputs/buttons captured).
**Evidence:** Exploration of the four "+" controls — no modal content detected after click.
**Notes/Assumptions:** **Uncertain** — it may open a lightweight popover/inline editor my snapshot missed, or require an attribute to be selected first. Flagged for manual confirmation rather than asserted as broken.

---

# Session 3 — Product Collection (rule builder)

**Date:** 2026-07-24
**Scope:** Inventory → Product Collection. Create form at `/admin/product-collection-create`; rule builder with Filter Type → operator/value, global And/Or connector, tiers. Full mapping in `docs/product-collection-rules.md`. Issues below found during Phase-1 exploration (before any tests).

---

**Issue #:** 24
**Module:** Product Collection – Name filter
**Type:** Functional / Validation
**Severity:** Medium
**Steps to Reproduce:** Add a rule → Filter Type = Name → open the "Select Condition Operator" dropdown.
**Expected Behavior:** Text filters typically offer contains / equals / starts with / ends with (the task explicitly relies on differentiating these).
**Actual Behavior:** Only **`Contains`** and **`Equal`** are available. No *starts with* / *ends with*.
**Evidence:** Operator dropdown options for Name = `["Contains","Equal"]`.
**Notes/Assumptions:** Not a crash — a capability gap. It makes the requested "contains vs starts-with vs ends-with" differentiation impossible; those cases will be logged as coverage gaps.

---

**Issue #:** 25
**Module:** Product Collection – numeric filters (Price, Sale Amount, Sale Unit Sold, Order Amount)
**Type:** Functional
**Severity:** Medium
**Steps to Reproduce:** Filter Type = Price (or any aggregate) → open "Select Condition Operator".
**Expected Behavior:** Numeric filters usually offer `>=`, `<=`, and `between` in addition to `>`, `<`, `=` — needed to express inclusive ranges and boundaries.
**Actual Behavior:** Only **`Less Than`, `Greater Than`, `Equal`**. No `>=`, no `<=`, no `between`.
**Evidence:** Operator options = `["Less Than","Greater Than","Equal"]` on Price, Sale Amount, Sale Unit Sold, Order Amount.
**Notes/Assumptions:** Boundary testing reduces to strict `<` / `>` / `=`. Inclusive-boundary and range assertions from the task cannot be exercised.

---

**Issue #:** 26
**Module:** Product Collection – all filters
**Type:** Functional
**Severity:** Low
**Steps to Reproduce:** Inspect the operator options across every filter type.
**Expected Behavior:** An *is empty* / *is not empty* operator to target null/blank optional fields.
**Actual Behavior:** No *is empty* / *is not empty* operator exists on any filter.
**Evidence:** No filter's operator list contains an empty/not-empty option (Name = Contains/Equal; numerics = Less/Greater/Equal; the rest are value pickers with no operator).
**Notes/Assumptions:** The task's empty/not-empty inverse test is not expressible here.

---

**Issue #:** 27
**Module:** Product Collection – multi-select filters (Category, Department, Brand, Tag, Type, Attributes)
**Type:** Functional
**Severity:** Medium
**Steps to Reproduce:** Filter Type = Brand (or Category/Tag/Type/Department) → observe there is no operator, only a value multi-select.
**Expected Behavior:** An explicit *is any of* / *is none of* pair so collections can exclude a set (negation).
**Actual Behavior:** These filters have **no operator** — only a value multi-select, implicitly "is any of". There is **no "is none of"** (no negation).
**Evidence:** Selecting Brand reveals only `Select Brands`; no "Select Condition Operator" appears.
**Notes/Assumptions:** The task's "is none of is a true inverse of is any of" test cannot be run — negation isn't offered for these types.

---

**Issue #:** 28
**Module:** Product Collection – aggregate filters (Sale Unit Sold, Sale Amount, Order Amount)
**Type:** Functional / Data Integrity
**Severity:** High
**Steps to Reproduce:** Filter Type = Sale Amount (or Sale Unit Sold / Order Amount).
**Expected Behavior:** A transactional metric must be scoped to a time window (e.g. "sales in the last 30 days"); a date/period selector should be required or at least available.
**Actual Behavior:** Only a numeric value + Less/Greater/Equal. **No date-range/period control at all** — the metric is effectively all-time and ambiguous.
**Evidence:** After selecting Sale Amount, the only new controls are the operator dropdown and a numeric input; `datepickers: 0`.
**Notes/Assumptions:** Explicitly flagged per the task's aggregate-filter requirement. An all-time-only aggregate is rarely the intended business rule and makes results non-deterministic as history grows.

---

**Issue #:** 29
**Module:** Product Collection – Order Unit Sold filter
**Type:** Functional
**Severity:** High
**Steps to Reproduce:** Add a rule → Filter Type = **Order Unit Sold**.
**Expected Behavior:** An operator + numeric value input appear, like the sibling aggregate filters.
**Actual Behavior:** **Nothing renders** — no operator dropdown and no value input. The filter cannot be configured or used.
**Evidence:** After selecting "Order Unit Sold": new dropdowns = `[]`, no numeric input detected (siblings Sale Unit Sold / Order Amount both render operator + numeric).
**Notes/Assumptions:** Appears to be a broken/incomplete filter binding. Selecting it yields an unusable, empty condition.

---

**Issue #:** 30
**Module:** Product Collection – Created By filter
**Type:** Functional / UI-UX
**Severity:** High
**Steps to Reproduce:** Add a rule → Filter Type = **Created By**.
**Expected Behavior:** A user picker (choose the creator user/account).
**Actual Behavior:** Renders **`Less Than` / `Greater Than` / `Equal`** operators plus a **date picker** ("Select Date"). It filters by a **date**, not by a user — the label does not match the control.
**Evidence:** Created By → operator = `["Less Than","Greater Than","Equal"]`, value input placeholder `Select Date`.
**Notes/Assumptions:** Either the filter is mislabelled (should read "Created On/Date") or it is bound to the wrong field. A "greater/less than a user" comparison is meaningless.

---

**Issue #:** 31
**Module:** Product Collection – numeric value inputs
**Type:** UI-UX
**Severity:** Low
**Steps to Reproduce:** Select Price / Sale Amount / Sale Unit Sold / Order Amount and read the value input placeholder.
**Expected Behavior:** A clean placeholder, e.g. "Enter Price".
**Actual Behavior:** Placeholder text is doubled: **"Enter Enter Price"**, **"Enter Enter Sale"**, **"Enter Enter Sold Unit"**, **"Enter Enter Order"**.
**Evidence:** Captured input placeholders across the numeric filters.
**Notes/Assumptions:** Cosmetic label-composition bug (a hard-coded "Enter " prefix prepended to an already-"Enter …" label).

---

**Issue #:** 32
**Module:** Product Collection – tier / logical structure
**Type:** Functional
**Severity:** Medium
**Steps to Reproduce:** Add a filter rule, then click "Add New Filter Rule Tier"; observe the connector control.
**Expected Behavior:** Per-tier And/Or (and ideally nesting) so mixed logic like `(A AND B) OR C` is expressible.
**Actual Behavior:** There is a **single, collection-wide** `Logical Connector Type` (And/Or). Adding tiers adds more single-condition rows but **no new connector** — every tier is joined by the same one operator. **No per-tier connector, no nesting, one condition per tier.**
**Evidence:** After adding a tier: Filter Type dropdowns 1 → 2, but `Logical Connector Type` dropdowns stayed at **1**.
**Notes/Assumptions:** Materially limits the rule engine. The task's mixed-AND/OR-precedence and nested-tier scenarios are **not expressible** in this UI (will be logged as coverage gaps, not test failures).

---

**Issue #:** 33
**Module:** Product Collection – evaluation model
**Type:** Functional / Data Integrity
**Severity:** High
**Steps to Reproduce:**
1. Create collection `Brand=Adidas AND Category=Footwear` (Items = 2).
2. Create a NEW Master Product with Brand=Adidas, Category=Footwear.
3. Reload the collection list and read the Items count.
**Expected Behavior:** Either the collection updates to include the new match (live), or there is a clear manual "sync/recalculate" action to refresh it.
**Actual Behavior:** The count **stayed at 2** (immediately, on reload, and after a delay) — the new matching product did not join. The row kebab offers only **Edit / Delete** (no sync/recalculate); `Last Sync` = `N/A`. Membership is a **stale snapshot** with no user-triggerable refresh.
**Evidence:** Items `2 → 2 → 2`; `Pending Products = 0`; `Last Sync = N/A`; kebab = `["Edit","Delete"]`.
**Notes/Assumptions:** Definitively answers the live-vs-snapshot question: **snapshot at save.** A `Last Sync` column implies a background sync may exist, but none is exposed to the user and none fired within the observation window. Whether editing+re-saving recomputes membership is to be confirmed in Phase 5.

---

**Issue #:** 34
**Module:** Product Collection – reference data (Brand / Tag / Attributes value lists)
**Type:** Data Integrity
**Severity:** Low
**Steps to Reproduce:** Open the value multi-select for Brand, Tag, or Attributes.
**Expected Behavior:** Clean, real reference values.
**Actual Behavior:** Lists are polluted with junk/test/internal data: Brand shows `1, 2, 3, 4, ddajnkc, ddhd`; Tag shows `H&M<`; Attributes shows internal-id names `Color_26, COLOUR_4, RAM_3, ROM_2, SIZE_36, Style_4` (same pollution seen in Product Variant #19/#20).
**Evidence:** Captured option lists on the collection create form.
**Notes/Assumptions:** Environment/seed-data hygiene issue; makes the pickers noisy and error-prone. Related to variant-module findings #19/#20.

---

**Issue #:** 35
**Module:** Product Collection – Name filter (Equal operator)
**Type:** Functional
**Severity:** Medium
**Steps to Reproduce:**
1. Ensure a product exists with an approved variant whose master name is exactly `X`.
2. Create a collection with a single rule: Name **Equal** `X`.
3. Open the collection's Selected Products.
**Expected Behavior:** The collection contains exactly that one product.
**Actual Behavior:** Returns **0** products. By contrast, Name **Contains** `<substring of X>` correctly returns the product — so the field is populated; only *Equal* fails to match the exact master name.
**Evidence:** Seed product name `ZZPC1784876255857 Alpha Watch` (approved variant). Collection `Name Contains "ZZPC1784876255857"` → **4** members incl. Alpha; `Name Equal "ZZPC1784876255857 Alpha Watch"` → **0**. Automated in test **PCOL-02** (marked expected-fail pending confirmation).
**Notes/Assumptions:** **Uncertain root cause.** Most likely the Name filter compares against the variant's *derived* name (master name **+** attribute suffix such as size/colour), so an exact match against the bare master name never succeeds; alternatively the Equal comparison is broken. Either way, "Equal" is effectively unusable for product-name matching. Needs a dev confirmation of which field/string the Name filter compares.

---

# Session 4 — Stock Transfer (state machine)

**Date:** 2026-07-27
**Scope:** Inventory → Stock Transfers. Transfer Order lifecycle, Store→Store, direct ship,
full-qty receive. Four stock buckets (Current/Reserved/Transit/Available) asserted at BOTH
locations against the exact spec table, re-read from a FRESH Stock Positions load per status.
Baseline A(sender)=100, B(receiver)=50, transfer N=25. A=Brandelier Experience Store – Bengaluru,
B=Brandelier Flagship Store – Delhi. Automated in `tests/stock-transfer/transfer-order-happy.spec.js`.
Per this module, each issue adds **Status Transition** and **Reserved/Transit Before>After**.

---

**Issue #:** 36
**Module:** Stock Transfer – Transfer Order (Draft → Open)
**Type:** Data Integrity / Functional
**Severity:** High
**Status Transition:** **Draft → Open**
**Reserved/Transit Before>After:**
- A (sender): Reserved **25 > 0** ✅ (released correctly) · Transit 0 > 0 · **Current 100 > 75 ❌ (decremented one step too early)** · Available 75 > 75
- B (receiver): Reserved 0 > 0 · **Transit 0 > 25 ✅** · Current 50 > 50 · Available 50 > 50
**Steps to Reproduce:**
1. Seed product to exact baseline: GRN 100 into A (Bengaluru), GRN 50 into B (Delhi).
2. Create Transfer Order A→B, qty 25 (status Draft). *(Draft asserts correctly: A[100,25,0,75], B[50,0,0,50].)*
3. Open the transfer (kebab **Open** → confirm **Yes**).
4. Re-read Stock Positions (fresh) for both locations.
**Expected Behavior (spec table, Open):** A **[100,0,0,75]**, B **[50,0,25,50]**. (Sender Current stays 100 until *Shipped*; the 25 shows as in-transit at B.)
**Actual Behavior:** A **[75,0,0,75]**, B **[50,0,25,50]**. The **only** divergence is **A.Current = 75 (expected 100)** — the sender's physical stock is decremented at **Open** instead of at **Shipped**. A's Open state is therefore identical to the table's *Shipped* state.
**Evidence:** Spec 1 `TO-HAPPY` stopped at the **Open** `test.step` (stop-on-failure). Fresh reads (by variant UPC `C1SR4367REFW`): A `{current:75,reserved:0,transit:0,available:75}`, B `{current:50,reserved:0,transit:25,available:50}`. Seed: product **STXO 1785326393897**, GRN refs **BR0VE056** (A=100) / **BR0VE057** (B=50). Transfer type Transfer Order (STR-BLR-EXP…). Screenshot + Playwright trace attached in `test-results/…transfer-order…/` (`trace.zip`, `test-failed-1.png`).
**Notes/Assumptions:** **Important nuance:** the *anticipated* client defect (Reserved/Transit failing to release) does **NOT** reproduce in the TO happy path — Reserved released (A: 25>0) and Transit moved to the receiver (B: 0>25) exactly as expected. The lone discrepancy is the **timing of the sender's Current decrement** (Open vs Shipped). May be a deliberate design choice (commit stock out at Open, avoid double-counting the in-transit 25 at both ends) rather than a bug — but it **fails the client's exact bucket table at Open**. **Full-lifecycle continue-and-collect re-run CONFIRMS:** every other state matches the table exactly — Shipped `A[75,0,0,75] B[50,0,25,50]` ✓, Received `A[75,0,0,75]` ✓, Closed `A[75,0,0,75] B[75,0,0,75]` ✓. So the ONLY TO-happy-path divergence is Open A.Current (this issue).
**Cross-flow inconsistency (elevates confidence this is a real bug, not design):** the **Request Order** happy path (spec 2) does it **correctly** — the sender's Current stays at **100** through Draft→Open→**Approved** and only drops to **75 at Shipped** (matching the RO table exactly, 0 mismatches). So Transfer Order and Request Order handle the sender's Current decrement **differently**: RO at Shipped (correct), TO at Open (early). The two flows should behave consistently at the equivalent "stock physically leaves" point.

---

**Issue #:** 37  ⭐ **(the "inventory not released from Reserved" bug — CONFIRMED)**
**Module:** Stock Transfer – Cancel action (Transfer Order)
**Type:** Functional / Data Integrity
**Severity:** Critical
**Status Transition:** Draft → *(Cancel attempted)* → **stays Draft** ; Open → *(Cancel attempted)* → **stays Open** (never reaches Cancelled)
**Reserved/Transit Before>After (the failure):**
- Cancel at **Draft**: A.Reserved **25 > 25** ❌ (must be 25>0) · A.Current 100>100 · A.Available 75>75 (stock frozen at `[100,25,0,75]`; the 25 stays locked in Reserved).
- Cancel at **Open**: A.Current **75 > 75** ❌ (must restore to 100) · B.Transit **25 > 25** ❌ (must release to 0) — the 25 stays committed/in-transit and is unrecoverable.
**Steps to Reproduce:**
1. Seed A=100. Create a Transfer Order A→B, qty 25 (Draft) → A becomes `[100,25,0,75]`.
2. Row kebab → **Cancel** → confirm dialog *"Are you sure you want to cancel the Stock Transfer?"* → click **Yes**.
3. Observe the transfer status and A's stock buckets.
**Expected Behavior:** Transfer becomes **Cancelled**; the reserved 25 is **released** back to Available → A returns to `[100,0,0,100]`. (At Open, the committed/in-transit 25 is likewise returned.)
**Actual Behavior:** Clicking **Yes** does **nothing server-side** — it fires **ZERO network requests** and throws a **JavaScript `TypeError: Cannot read properties of undefined (reading 'length')`** (also surfaced as a `pageerror`). The transfer status is **unchanged** (stays Draft / Open) and the stock is **unchanged** — the reserved/committed 25 units are **permanently locked**. Reproduced at both Draft and Open.
**Evidence:** Instrumented run — on the Cancel→Yes click: `REQUESTS fired: []`, `RESPONSES: []`, console `["TypeError: Cannot read properties of undefined (reading 'length') … /build/assets", "PAGEERROR: …(reading 'length')"]`; status after = `Draft`; A after = `{current:100,reserved:25,transit:0,available:75}` (identical to before). Seed product **STXV 1785393632082** (UPC `J8QB383947LN`), transfer **STR-BLR-EXPTO00000188**. The Cancel confirm's **Yes** button is present/visible (bounding box `738,239 / 89×40`) — the failure is the click handler crashing, not a missing button. Trace + screenshot attached in `test-results/…cancel…`. Automated in `tests/stock-transfer/cancellation.spec.js` (both CANCEL-DRAFT and CANCEL-OPEN fail on the un-released Reserved/Current).
**Notes/Assumptions:** **This is the target defect — "inventory not updated from Reserved."** Because the frontend cancel handler crashes before the API call, a transfer can **never** be cancelled from the UI, and any reserved stock it holds is **stranded** (Draft reserves are locked; Open transfers strand the 25 in-transit). Root cause is a client-side JS error (`…undefined (reading 'length')`) in the cancel confirm handler — a dev should inspect the cancel action's JS. High customer impact: every abandoned/mistaken transfer leaks its reserved quantity, silently eroding available stock.

---

**Issue #:** 38
**Module:** Stock Transfer – Create (From/To validation)
**Type:** Validation / Data Integrity
**Severity:** Medium
**Status Transition:** N/A (create-time validation)
**Reserved/Transit Before>After:** N/A (a self-transfer nonetheless reserves stock against the same location, which can corrupt accounting)
**Steps to Reproduce:**
1. Create a Transfer Order. Set **From** = *Brandelier Experience Store – Bengaluru*.
2. Set **To** = the **same** Bengaluru store (the To picker does not exclude the From location).
3. Add a product, qty 5, Submit.
**Expected Behavior:** Blocked — a transfer's source and destination must differ (the To dropdown should exclude the selected From, or the save should reject From == To).
**Actual Behavior:** Saves successfully (toast *"Stock transfer added successfully."*). A store-to-**itself** transfer is created.
**Evidence:** `createOrder` with `from == to == Bengaluru` → `errors: []`, saved. Automated in `edge-negative.spec.js` → **EDGE-SAME-LOCATION** (fails, documenting this gap). By contrast, **qty = 0 IS correctly blocked** ("Transfer stock must be at least 0.01"), and **over-transfer via Registered Products is safely capped** at the available qty (150-of-100 request saved as 100; no negative stock).
**Notes/Assumptions:** A self-transfer is meaningless and reserves stock against the same location, risking phantom reserved/transit and (given cancel is broken, #37) unrecoverable state. **Related open item:** the live `To: -145` negative-stock screenshot was **not** reproduced via the Registered Products form (which caps qty); negative stock likely requires the **Custom Products** or **Bulk Upload** entry paths — to be verified.

---

**Issue #:** 39  ⭐ **(second "inventory not updated" bug — same JS crash signature as #37)**
**Module:** Stock Transfer – Partial Receive (delivery-note page)
**Type:** Functional / Data Integrity
**Severity:** Critical
**Status Transition:** Shipped → Received → *(Partial Receive attempted)* → **stays Received forever** (never reaches Partially-Received / Closed)
**Reserved/Transit Before>After (the failure):**
- B (receiver): **Current 50 > 50 ❌** (the 15 received units are never credited; must become 65) · **Transit 25 > 25 ❌** (must drop by the 15 received) · Reserved 0 > 0 · Available 50 > 50
- A (sender): unchanged `[75,0,0,75]` (the 25 already left A at Ship, correctly).
**Steps to Reproduce:**
1. Seed A=100, B=50. Create Transfer Order A→B qty **25**; Open; Mark as Shipped (Direct). *(After Ship, correctly: A[75,0,0,75], B[50,0,25,50] — 25 in transit at B.)*
2. Mark as Received. Row kebab → **Add Delivery Notes** → delivery-note page (`/admin/stock-transfers/{id}/delivery-note`).
3. Set the **Received** qty to **15** (less than the shipped 25) and click **Partial Receive** → confirm alertify **Yes**.
4. Re-read Stock Positions (fresh) for B; check the transfer status and remaining actions.
**Expected Behavior:** The 15 received units land in **B.Current** (50→65); B.Transit drops accordingly; the transfer records a partial/discrepancy state and can be finalized (the 10-unit shortfall handled as a discrepancy).
**Actual Behavior:** The two backend calls **succeed (HTTP 200)** — `POST …/update-received-quantities` → 200 and `POST …/stock-transfer-partially-receive` → 200 — **but the UI throws `TypeError: Cannot read properties of undefined (reading 'length')`** (also a `pageerror`, plus a 404 resource), and **no stock moves**: B stays `[50,0,25,50]`. The transfer is **stuck at "Received"**; the only remaining actions are `["Export","Add Delivery Notes"]`. Re-entering **Add Delivery Notes → Close** does **NOT** finalize either — status stays Received and B stays `[50,0,25,50]`. **The 15 "received" units are never credited and the 25 is permanently stranded in Transit; the transfer can never reach Closed.**
**Evidence:** Instrumented run (reproduced **identically twice**, deterministic) — delivery-note page buttons `["Partial Receive","Set 'Received' quantity same as 'Quantity'","Close","Received Extra Items?"]`; on Partial Receive(15): `REQUESTS ["POST …/update-received-quantities","POST …/stock-transfer-partially-receive"]`, `RESPONSES ["200 …","200 …"]`, `ERRORS ["…404…","TypeError: Cannot read properties of undefined (reading 'length')","PAGEERR: …(reading 'length')"]`; `status after partial: Received`; `B after partial: [50,0,25,50]`; finalize attempt (Add Delivery Notes→Close) → `status: Received`, `B: [50,0,25,50]`. Seed products **STXPV 1785409623140 / 1785409970811**, transfers **3325 / 3327**. Automated in `tests/stock-transfer/partial-and-discrepancy.spec.js` (asserts B.Current==65, fails) and verified in `_partialverify.spec.js`.
**Notes/Assumptions:** **Second confirmed instance of "inventory not updated."** The backend accepts the partial receive (200) yet the destination is never credited and the transfer is bricked — a worse outcome than #37 because here the server *did* mutate (received-qty updated) while the stock ledger did not, risking a lasting server-side inconsistency. **Same JS error signature as #37 (`…undefined (reading 'length')`)** strongly implies a **shared broken front-end component** across the transfer status/receive actions — a dev should fix that handler once to likely resolve both #37 and #39. **Contrast:** the **full**-receive path works — receiving the full shipped qty via the delivery-note **Close** button credits B correctly and reaches Closed (spec 1, TO-HAPPY). So the defect is specific to **partial** receipt (received qty < shipped qty).

---

**Issue #:** 40
**Module:** Stock Transfer – Custom Products entry method
**Type:** Data Integrity / Functional
**Severity:** Medium
**Status Transition:** Draft → Open → Shipped (custom line never affects the ledger at any step)
**Reserved/Transit Before>After:** N/A — a Custom line causes **no** bucket change at all (that is the finding).
**Steps to Reproduce:**
1. On the Transfer create form, switch to the **Custom Products** tab (free-text `Enter Product Name` + `Enter Quantity`, no product search, no available-stock cap).
2. **Case A (match):** enter a Product Name **identical to an existing catalogued product** (which has 100 in store A) and Quantity **245**; submit; Open; Mark as Shipped.
3. **Case B (ghost):** enter a never-seen Product Name and Quantity 40; submit.
4. Re-read Stock Positions for the referenced product / the ghost name.
**Expected Behavior:** Either (a) a custom transfer of a real product decrements that product's stock and is capped/validated like Registered Products, or (b) if custom lines are intentionally catalogue-independent, the destination should still be credited the transferred quantity so the two locations' physical counts reconcile. Over-transfer (245 of 100) should be capped or rejected.
**Actual Behavior:** The custom transfer **saves and advances through Open and Shipped with ZERO ledger effect**. Case A: the matching product's stock stayed **[100,0,0,100]** at Draft, Open **and** Shipped — no decrement, no reserve, no negative, no cap enforcement (the 245 was simply ignored by the ledger). Case B: the ghost name never appears in Stock Positions (`null` at both stores) — an inert line item.
**Evidence:** `custom-products.spec.js` — CASE-A seed **STXC 1785410580247** (UPC `I86M2421IGUO`), custom line named `STXC 1785410580247` qty 245: save `Success`, A `[100,0,0,100]` at Draft/Open/Ship. CASE-B ghost `GHOSTLINE 1785410755513` qty 40: save `Success`, stock rows A=`null` B=`null`.
**Notes/Assumptions:** **May be partly by-design** (Custom Products likely exist to transfer off-catalogue/misc items), but two concerns remain: (1) a custom line named exactly as a real SKU creates a "transfer" that moves **no** actual stock — the system's numbers will silently diverge from the physical move; (2) there is **no** available-stock validation on the custom quantity (245 accepted against 100). **Bearing on the `-145` hunt:** negative stock is **NOT** produced via Custom Products (inert) **nor** via Registered Products (capped at available). The live `To: -145` therefore likely originates from **Bulk Upload** or from **multiple concurrent drafts over-committing the same stock** — pursued next.

---

### `-145` negative-stock hunt — conclusion (entry-method sweep)

Per the request to "use all entry methods … hunt this bug," all deterministic single-user paths to reproduce the live `To: -145` were exercised and negative stock was **not** produced by any of them:

| Path | Test | Result |
|---|---|---|
| **Registered Products**, over-transfer (150 of 100) | `edge-negative.spec.js` → EDGE-OVER-TRANSFER | Silently **capped at available** (saved as 100). A → `[100,100,0,0]`. No negative. |
| **Custom Products**, over-qty (245 of 100) + ghost name | `custom-products.spec.js` | **Inert** — zero ledger effect through Open & Ship (#40). No negative. |
| **Multiple drafts** over-committing same stock (60 + 60 of 100) | `overcommit.spec.js` | Second draft **capped at remaining 40**. A → `[100,100,0,0]`. No negative. |

**Remaining unverified causes of `-145`** (could not be reproduced deterministically here): **Bulk Upload** (needs a format-specific import file; not automated this session) and a **genuine concurrency race** (two transfers submitted at the exact same instant — not reproducible with `--workers=1`). Recommendation: manual test of Bulk Upload with an over-quantity row, and a two-tab concurrent-submit test, are the next steps to pin down the `-145`. Note also that the broken **Cancel (#37)** and **Partial Receive (#39)** flows can leave stock in inconsistent/stranded states that could contribute to negative displays downstream.

---

### Reconciliation reports (spec 10) — reachable; two reports corroborate #37 & #39

The Reports module (`/admin/menu/Reports`) exposes four transfer-relevant reports; all return **HTTP 200** (not phased/denied in this env):

| Report | URL | Behaviour |
|---|---|---|
| **Reserved Inventory** | `/admin/reserved-inventory-reports` | Loads **populated** (10 rows). Columns incl. Item Name / Upc / **Reference** / **Stock**. |
| **Transit Inventory** | `/admin/transit-inventory-reports` | Loads **populated** (10 rows). Columns incl. … / Reference / **Batch** / **Stock**. |
| **Stock Movement Ledger** | `/admin/stock-movement-ledger-report` | Inertia SPA; **filter-driven** — renders a table (`Name, Categories, Brand, …, Actions`) after Filters + Search. |
| **Stock Movement Summary** | `/admin/stock-movement-summary-report` | Inertia SPA; **filter-driven** — needs specific filters to populate (empty with a generic Search). |

**Cross-report corroboration of the two critical bugs (independent of the Stock Positions view):**
- **Reserved Inventory** lists **`STXOC 1785411346472`** — the units reserved by the over-commit drafts that can never be released because **Cancel is broken (#37)**. Stranded Reserved stock accumulates here.
- **Transit Inventory** lists **`STXPV 1785409970811`** — the 25 units stranded in transit by the broken **Partial Receive (#39)**, plus **`STXR 1785411650271`** from the via-transit routing test.

No new defect in the reports themselves (the initial "no columns" reading was a pre-hydration/filter artifact of the Inertia SPA, since corrected). **These two reports are the recommended monitoring surface for the stranded-stock caused by #37/#39.**

---

## Session 4 — Stock Transfer: coverage summary

**Modules / entry methods exercised:** Transfer Order + Request Order full lifecycles; Registered / Custom / (Bulk = not automated) entry methods; Direct **and** via-Transit routing; full **and** partial receive; Cancel; edge/negative & over-commit; reconciliation reports.

| Area | Spec file | Result |
|---|---|---|
| TO happy path (all buckets, both locations) | `transfer-order-happy.spec.js` | Lifecycle correct except **#36** (Open early-decrement) |
| RO happy path (incl. Approve) | `request-order-happy.spec.js` | **Clean** (0 mismatches) |
| Reserved/Transit release per transition | `reserved-transit-release.spec.js` | Documents bucket movement; feeds #36/#37 |
| Shipment routing (Direct vs via-Transit) | `shipment-routing.spec.js` | **Clean** — "Transit" status, 25 in transit, conserved, no premature credit |
| Partial receive / discrepancy | `partial-and-discrepancy.spec.js` | **#39** (Critical) — received units never credited |
| Cancellation (Draft & Open) | `cancellation.spec.js` | **#37** (Critical) — Cancel crashes, Reserved stranded |
| Custom Products entry | `custom-products.spec.js` | **#40** — inert (no ledger effect) |
| Over-commit (multi-draft) | `overcommit.spec.js` | Safe — second draft capped at remaining available |
| Edge / negative | `edge-negative.spec.js` | **#38** (same From=To); qty=0 blocked; over-transfer capped |
| Reconciliation reports | `report-reconciliation.spec.js` | Reachable; Reserved/Transit corroborate #37/#39 |

**Not automated (phased/complex — skip-with-note):**
- **Batch products (spec 7)** and **Serial products (spec 8)** — require seeding batch-tracked and serial-tracked products *and* the transfer form's batch/serial selection UI. The catalogue supports them (Reports → *Batch Expiry*, *Product Serial Number*; Transit Inventory has a **Batch** column), but building compliant batch/serial seed data is a separate effort. **Recommend a dedicated follow-up.**
- **Bulk Upload entry** — needs a format-specific import template; deferred (see `-145` conclusion).

**Headline:** the client's target defect — *"inventory not updated / not released from Reserved"* — is **confirmed twice**: **#37** (Cancel strands Reserved) and **#39** (Partial Receive strands Transit and never credits the destination). Both throw the **same** front-end `TypeError: Cannot read properties of undefined (reading 'length')`, indicating **one shared broken handler** across the transfer status/receive actions — the single highest-value fix.

---

# Session 5 — Products Pending Approval (load time)

**Date:** 2026-09-15
**Scope:** Inventory → Products Pending Approval (`/admin/draft-products`, list API `GET /admin/fetch-draft-products`).
Client report: *"sometimes takes more than 4 minutes to load, even when there are no products in the list."*
Read-only investigation — nothing approved, deleted or edited. 92 real page loads, 30 in-page reloads, ~700 list-API calls,
Chromium / Firefox / WebKit, throttled network and CPU, concurrency, fault injection.
Full scenario tables and production checks: `docs/pending-approval-performance.md`.
Automated in `tests/admin/products-pending-approval.spec.js` (PPA-01…04 budgets pass; PPA-05…16 are `test.fail()` records of #41–#49).

> **RE-TEST 2026-09-17 (after the report went to the dev team): 0 of 10 fixed, 10 of 10 still reproduce, no regressions.**
> No new build has reached QA — the page's six JavaScript bundles are **byte-identical** to 15 Sep (same Vite content hashes and MD5s), and `JTable`'s error-swallowing `.catch` is unchanged. Server side is unchanged too: 285 timed API calls plus 15 follow-ups, **not one case changed status or row count**. All 12 automated defect checks (PPA-05…16) failed again at the same assertions; the 4 load-time budgets (PPA-01…04) passed again. Performance was the same or better (QA was quieter: sampler p50 531 ms vs 741 ms), except the dashboard-burst contention in #50, which measured **4.7×** today against 2.3× on 15 Sep. Full comparison: `docs/pending-approval-performance.md` §0.

**Headline:** the 4-minute load did **not** reproduce on QA (list API ~0.5 s; page 1–4.5 s; slowest list call 7.3 s).
But the table renders **any** slow or failed request as endless placeholder rows followed by **"No records to show"** (#41–#43) —
which is exactly the reported symptom if the production server or proxy stalls and times out. An empty result costs the same
as a non-empty one (median 466 ms vs 514 ms), so the cost is in the query, not the rows returned.

---

**Issue #:** 41  ⭐ **(turns a server stall or failure into "the list is empty")**
**Module:** Products Pending Approval – list table (JTable)
**Type:** Functional / UI-UX
**Severity:** High
**Steps to Reproduce:**
1. Open `/admin/draft-products` while `GET /admin/fetch-draft-products` fails — e.g. HTTP 500, 504 Gateway Time-out, 419, 401, 429, or the connection drops.
2. Observe the table.
**Expected Behavior:** A visible error ("Couldn't load products — Retry"), distinct from a genuinely empty list; the list reloads when the connection returns.
**Actual Behavior:** The table shows **"No records to show — Try adjusting your filters or search term."** for every failure type, with no toast, no error and nothing in the console. After a Wi-Fi drop the empty state persists when the connection returns (no retry). The footer is left stale ("Showing 1– of entries" / "Showing 1–10 of entries").
**Evidence:** Fault-injection runs D02–D08 and D16. Source: `JTable-*.js` — `.catch(e => { if (e.message === 'canceled') {…; return} N.isDataFetching = false })` with `records` already cleared to `[]`, so the empty-state branch renders. Spec PPA-05.
**Notes/Assumptions:** This is why a production stall that ends in a gateway or PHP timeout would be reported as "takes 4 minutes, and there are no products". The fix is in one shared component (JTable), so it benefits every list page that uses it.

---

**Issue #:** 42
**Module:** Products Pending Approval – session expiry while on the page
**Type:** Functional / Security-UX
**Severity:** High
**Steps to Reproduce:**
1. Open `/admin/draft-products` (1 pending product listed).
2. Let the session expire (reproduced by removing the `posqa_session` cookie).
3. Type in the table search.
**Expected Behavior:** Redirect to login (or a "session expired — sign in again" prompt).
**Actual Behavior:** The **real server** returns **401**; the table shows **"No records to show"** while the footer still reads **"Showing 1–1 of 1 entries"**. The user stays on the page with a contradictory, empty list. (Reloading does redirect to login correctly.)
**Evidence:** Run D09 against the live QA server — list call `401` in 886 ms; UI snapshot `emptyText: "No records to show"`, `footer: "Showing 1–1 of 1 entries"`. Spec PPA-06.
**Notes/Assumptions:** Session cookies are issued with `Max-Age=7200`; anyone who leaves the page open for two hours hits this.

---

**Issue #:** 43
**Module:** Products Pending Approval – loading state
**Type:** UI-UX / Performance perception
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/draft-products` while the list API is slow (reproduced with a 90-second browser-side delay).
2. Watch the table for 90 seconds.
**Expected Behavior:** After a reasonable wait (e.g. 15–30 s) the user is told the list is still loading or has timed out, with a way to retry.
**Actual Behavior:** Ten grey placeholder rows for the full 90 s (snapshots at 10 s, 30 s, 60 s and 89 s identical); footer reads **"Showing 1– of entries"**; no message, no client timeout, no retry. Rows appear only when the response finally arrives.
**Evidence:** Run D01, spec PPA-07. No axios timeout is configured for the list request.
**Notes/Assumptions:** Combined with #41, a request that stalls for minutes and then fails is indistinguishable, to the user, from a slow page with no products.

---

**Issue #:** 44
**Module:** Products Pending Approval – list API input validation
**Type:** Validation / Stability
**Severity:** Medium
**Steps to Reproduce:** Call `GET /admin/fetch-draft-products` (logged in) with:
1. `per_page=-1&page=1&sort_direction=desc`
2. `per_page=10&page=1&sort_direction=desc&sort_by=not_a_column`
3. `per_page=10&page=1&sort_direction=desc&date_range[]=2026-09-01` (one date only)
**Expected Behavior:** HTTP 422 with a validation message (as `per_page=abc` already does).
**Actual Behavior:** All three return **HTTP 500 `{"message":"Server Error"}`**. Also accepted without validation: `per_page=0` (returns rows), `per_page=100000`, `sort_direction=sideways`, `batch=garbage`.
**Evidence:** API matrix C10 and C19 (5/5 calls = 500 each), follow-up F06. Specs PPA-08…PPA-10.
**Notes/Assumptions:** An unvalidated `sort_by` reaching the query builder is also worth a security look (column-name injection).

---

**Issue #:** 45
**Module:** Products Pending Approval – search
**Type:** Functional
**Severity:** Low
**Steps to Reproduce:** Search the table for `%` (or `_`).
**Expected Behavior:** Only products whose name/code/UPC/price contains a literal `%` (normally none).
**Actual Behavior:** **Every pending product is returned** — the characters reach SQL `LIKE` unescaped.
**Evidence:** API matrix C26 / C27 (`total_records` 1 = all). Spec PPA-11.

---

**Issue #:** 46
**Module:** Products Pending Approval – table footer
**Type:** UI
**Severity:** Low
**Steps to Reproduce:** Search for a term with no match.
**Expected Behavior:** "Showing 0 of 0 entries" (or no range).
**Actual Behavior:** **"Showing 1–0 of 0 entries"**. While loading it reads "Showing 1– of entries".
**Evidence:** Runs B01, B08, B11–B13; spec PPA-12.

---

**Issue #:** 47
**Module:** Products Pending Approval – Filters panel
**Type:** Performance
**Severity:** Low
**Steps to Reproduce:** Open the page, wait for the list, click **Filters** without changing anything.
**Expected Behavior:** The panel opens; the list isn't re-queried until a filter changes.
**Actual Behavior:** A second `fetch-draft-products` fires (now with `product_sync_type_id=1`) plus `get-categories-list`. **Reset Filters** also sends an empty `status=` parameter.
**Evidence:** Run B07, spec PPA-13.

---

**Issue #:** 48
**Module:** Products Pending Approval – Employee filter
**Type:** Functional
**Severity:** Medium
**Steps to Reproduce:**
1. Note the pending product's **Created By** (Riya).
2. Filters → Employee → search "Riya" → select it (the picker supplies employee **id 258**).
**Expected Behavior:** The products Riya created are listed.
**Actual Behavior:** **0 results.** The row stores `created_by_id: 43, created_by_type: "ADMIN"`; `employee_id=43` returns the product, `employee_id=258` doesn't. The filter compares an employee id with an admin id.
**Evidence:** API matrix C31 (258 → 0), follow-up F13 (43 → 1); `get-filtered-employees?search_text=Riya` → `[{id:258,"Riya "},{id:265,"Priya Shah"}]`. Spec PPA-14.
**Notes/Assumptions:** Products created by admin users can never be found through this filter. Needs dev confirmation of which id the filter should use.

---

**Issue #:** 49
**Module:** Products Pending Approval – Sync Status and Product Collection filters
**Type:** Functional
**Severity:** Medium
**Steps to Reproduce:** Call the list API (or use the filters) with `product_sync_type_id` = 2 (Sync With Ecommerce), 5 (Not Sync With Ecommerce), 3, 4 or 99; then with `product_collection_ids[]=99999999`.
**Expected Behavior:** Sync options are mutually exclusive; a collection that doesn't exist returns nothing.
**Actual Behavior:** **The same product is returned for every sync value (including 99) and for the non-existent collection** — both filters are ignored on this list.
**Evidence:** Follow-ups F07–F12; specs PPA-15, PPA-16.

---

**Issue #:** 50
**Module:** Global shell + Dashboard (affects Products Pending Approval)
**Type:** Performance
**Severity:** Medium
**Steps to Reproduce:**
1. Log in, then open Inventory → Products Pending Approval within ~2 s of the dashboard rendering.
2. Inspect network traffic and document size.
**Expected Behavior:** A lean page shell; work the user abandons isn't left running on the server.
**Actual Behavior:**
- Every page embeds the **full Ziggy route table — 533 KB of a 561 KB HTML document** (page data is 26 KB).
- A cold load makes ~120 requests including **105 JavaScript files** (~610 KB); on emulated Slow 3G the page takes 27.8 s.
- The dashboard fires **20 analytics calls** (`get-operational-*`, half with `refresh=1`) plus 4 others ~2 s after rendering; when the user navigates away the browser cancels them but the server still runs them. During that burst the list API was **~2.3× slower** on QA (1.10 s vs 0.47 s).
- `get-current-date-time` is requested **twice** on every page.
**Evidence:** Probe runs 1–3, E2, D13–D14.
**Notes/Assumptions:** On QA's data these cost seconds, not minutes; on production data, several users logging in together multiply the analytics burst (hypothesis H3 in the doc).

---

## Session 5 — what production needs to confirm

The QA evidence points to a production-side stall that the UI presents as an empty list. To close it, check production at the times the client reports:
1. nginx `fastcgi_read_timeout` / `proxy_read_timeout`, PHP-FPM `request_terminate_timeout`, PHP `max_execution_time` — is any ≈ 240 s?
2. Access log for `/admin/fetch-draft-products`: `request_time` > 60 s, status 499 / 502 / 504.
3. Slow-query log / `EXPLAIN` of the list query (it computes `total_records` and a per-row `match_count` against active products).
4. PHP-FPM "max_children reached" warnings; DB/CPU load.
5. **Not tested (needs permission):** bulk Approve/Delete with many selected products — synchronous POST, no progress indicator, list reloads only afterwards.

---

# Session 6 — Employees, Cashiers, Promoters, GRN stock

**Date:** 2026-09-21 → 2026-09-23
**Scope:** Employee (Add), Cashier (Add), Promoter (Add), Vendor (Add), Counter (Add), GRN Bulk Upload
**Basis:** Building the Employee/Cashier/Promoter page objects and seeders, bulk-seeding 100 employees / 10 cashiers / 20 promoters, loading stock via GRN, and writing `tests/admin/add-cashier.spec.js`.

> The two highest-severity entries below share one shape: **the app returns a success redirect and stores nothing (or less than was submitted)**. On this app a redirect to the list is *not* proof of a write. Every seeder now re-reads the list and reconciles instead of trusting it.

## Summary Table — Session 6

| # | Module | Type | Severity | One-line |
|---|--------|------|----------|----------|
| 51 | Promoter – Add + list | Data Visibility | **High** | Promoter for an inactive employee is created but never listed; its employee id is silently consumed |
| 52 | GRN – Bulk Upload | Data Integrity | **High** | Batch/serial/warranty products are accepted but receive no stock |
| 53 | Cashier – Security | Validation / Security | Medium | "PIN (4 digits)" accepts letters — only length is validated |
| 54 | Cashier – Account Details | Functional | Medium | Code is never auto-generated despite the field promising it |
| 55 | Employee – List | UI-UX | Low | Name column omits the last name |

---

**Issue #:** 51  *(corrected 2026-09-23 — see "Correction" below)*
**Module:** Promoter – Add Promoter (`/admin/promoters/create`) + Promoter list
**Type:** Data Visibility / UX
**Severity:** High
**Steps to Reproduce:**
1. Pick an employee whose Status is OFF (inactive).
2. Open `/admin/promoters/create`, select that employee, fill Username, Password, Confirm Password and Locations. Submit.
3. Look for the promoter in the Promoters list, and in its search box, by staff id.
4. Now open `/admin/promoters/create` again and select the same employee.
5. Finally, set that employee's Status to Active and re-check the Promoters list.
**Expected Behavior:** Either list the promoter (as the Cashier module does, badged "Inactive"), or refuse to create it and say why. The record should never exist while being unreachable.
**Actual Behavior:** The promoter **is created**, but it is **absent from the Promoters list and from the list search** for as long as the employee is inactive. The form gives no message either way — it redirects exactly as on success. Because the record exists, the employee id is consumed: step 4 returns **"The employee id has already been taken."** for a promoter nobody can see, edit, or change the password of. Activating the employee (step 5) makes the promoter appear, with its original creation timestamp.
**Evidence:**
- A batch of 20 promoters reported 20/20 created; the list held 16. The 4 absent were `E080227015`, `E080227020`, `E080227025`, `E080227030` — every inactive employee in the batch and only those (4/4 inactive absent, 16/16 active listed).
- Re-attempting each of those ids returns "The employee id has already been taken." while the unfiltered list (page size 100) and a direct search both report nothing.
- `E080227015` later showed Status Active; its promoter `nadia.patel.p0775402` then appeared in the list carrying its original `22-09-2026 02:27 PM` creation time — i.e. it had existed all along.
**Notes/Assumptions:** Hiding promoters of inactive staff may well be deliberate, but three things follow from it that are not: the user gets no feedback that the record will be invisible; the record cannot be managed while hidden; and the employee is permanently unusable for promoters with no way to discover why. **Cashiers behave differently** — they list records for inactive employees with an "Inactive" badge — so the two modules disagree. Covered by `TC-PRM-012` in `tests/admin/add-promoter.spec.js`, marked `test.fail()`.
**Correction:** This entry originally stated that **nothing was persisted**. That was wrong, and was based on the list and its search both reporting the record missing. Follow-up (employee-id uniqueness still tripping, plus the record surfacing once the employee was activated) proved the row exists. It is a visibility defect, not data loss. The severity stays High because the record is unreachable and the employee id is silently burned.

---

**Issue #:** 52
**Module:** GRN – Bulk Upload (`/admin/goods-received-notes/create`)
**Type:** Data Integrity
**Severity:** High
**Steps to Reproduce:**
1. Download the Bulk Upload sample file (columns `upc, quantity, derivative_name, fob, ..., batch_expiry_date, batch_number, batch_notes, batch_external_id, serial_number, remarks`).
2. Fill only `upc` and `quantity` for a batch-tracked, serial-tracked or warranty product.
3. Select a store and vendor, upload the file, Submit.
4. Check Stock Positions for that UPC at that location.
**Expected Behavior:** Either receive the stock, or reject the row and name it in the "Unmatched Products" modal / Failed File, as the app already does for UPCs it cannot match.
**Actual Behavior:** The rows are **accepted silently**, the GRN is created and reports success, and **no stock position row is produced** for those products. They are not listed as unmatched and no Failed File is generated.
**Evidence:** GRN 841 (`BR0VE0100`) + GRN 842 (`BR0VE0101`) received 100 products at 100 units each into `Check Save CHK-1782811097689`. Per-UPC verification of all 100 found **87 with stock, 13 without**. The 13 are exactly the batch/serial/warranty items: "Batch item for testing 12" x3, "Serial Product Aditya21" x3, "Serial Product", "Batch Product", "Warranty product 1", "dupatta", and 3 serial-tracked luxury watches.
**Notes/Assumptions:** Almost certainly because `batch_number` / `batch_expiry_date` / `serial_number` were left blank — the template carries those columns for exactly these product types. The defect is the **silent acceptance**, not the requirement. Unconfirmed: whether a serial-tracked product needs one serial per unit (i.e. 100 serials for qty 100).

---

**Issue #:** 53
**Module:** Cashier – Security (`/admin/cashiers/create`)
**Type:** Validation / Security
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/cashiers/create`, select a free employee, fill Username, Group and Locations.
2. Enter `abcd` as both PIN and Confirm PIN.
3. Submit.
**Expected Behavior:** Rejected — the field is labelled "PIN (4 digits)" and a POS PIN is a numeric credential.
**Actual Behavior:** **Accepted and saved.** The server validates LENGTH ONLY. The cashier is created and appears in the list.
**Evidence:** Cashier created for `E080227018` with PIN `abcd`. Boundaries *are* enforced correctly: 3 chars -> "The pin field must be at least 4 characters."; 5 chars -> "The pin field must not be greater than 4 characters."; mismatch -> "The pin field confirmation does not match."
**Notes/Assumptions:** Covered by `TC-CSH-015` in `tests/admin/add-cashier.spec.js`, marked `test.fail()` so it flips to failing when the product enforces digits. If PINs are entered on a numeric POS keypad, an alphabetic PIN may lock the cashier out of their own till.

---

**Issue #:** 54
**Module:** Cashier – Account Details (`/admin/cashiers/create`)
**Type:** Functional / Consistency
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/cashiers/create` and note the Code placeholder: **"e.g. ABC123 (auto-generated if empty)"**.
2. Fill every required field and leave Code blank.
3. Submit, then inspect the Code column in the list and the Code field on the cashier's edit page.
**Expected Behavior:** A code is generated, as the placeholder states and as sibling modules do.
**Actual Behavior:** The cashier is saved with **no code at all** — blank in the list *and* blank on the edit form.
**Evidence:** All 10 seeded cashiers (ids 112-121) have an empty Code. Counter Code **does** auto-generate when blank (asserted by `TC-CNT-001`), and employee Card Number auto-generated for all 100 seeded employees, so the behaviour is inconsistent across modules.
**Notes/Assumptions:** Covered by `TC-CSH-014`, marked `test.fail()`. Either generate the code or correct the placeholder. Unknown whether a codeless cashier can sign in at the POS.

---

**Issue #:** 55
**Module:** Employee – List (`/admin/employees`)
**Type:** UI-UX / Data Display
**Severity:** Low
**Steps to Reproduce:**
1. Create an employee with both First Name and Last Name (e.g. Aarav / Sharma).
2. Find the employee in the list and read the Name column.
**Expected Behavior:** The full name, as the Cashier and Promoter lists show.
**Actual Behavior:** Only the first name is rendered. The cell contains `"Aarav "` — **with a trailing space** — while the edit form correctly holds "Sharma".
**Evidence:** Employee 450 "Aarav Sharma": list cell `"Aarav "`, edit form `last_name = "Sharma"`. The cashier list for the same people renders full names ("Harsh Vora", "Chen Abdullah").
**Notes/Assumptions:** The trailing space suggests a template concatenating first + last where `last_name` arrives empty — i.e. the list endpoint likely does not return it. Display-only; no data loss.

---

## Session 6 — notes that are not defects

- **Counter form markup changed** (2026-09-22) and silently broke `add-counter.spec.js`: the toggle labels moved out of `.form-check.form-switch` (that div is now textless), "Status" was renamed **"Active Status"**, and Cancel became an `<a>`. Not a product bug, but the labels are still not associated with their inputs — see Issue #10. Page object re-anchored to the `div.p-4.rounded-xl` card; suite back to 10/10.
- **Vendors are location-scoped.** A store with no vendor linked cannot receive a GRN at all, because Vendor is required and its dropdown lists only vendors covering the chosen store. Worth a UX note ("no vendors serve this location") rather than an empty dropdown.
- **No delete anywhere.** Employees, cashiers, promoters and vendors have no delete/archive in the admin UI, so seeded test data is permanent. GRNs *can* be cancelled.
- **UPC `GY128649I5JP` ("Assembly products")** is rejected outright by GRN Bulk Upload as unmatched. Plausibly correct for a non-inventory product type — **not confirmed either way**, so not filed as a defect.
- **Corrected in-session:** an earlier note claimed Stock Positions' location search under-reported (87 rows vs 100 products). Per-UPC verification showed 87 was **correct** — the gap was Issue #52, not a search defect.

---

## Session 6 (cont.) — Promoter module test pass

Added `tests/admin/add-promoter.spec.js` (12 cases, all green; TC-PRM-012 is an expected-failure covering Issue #51).

### Validation rules confirmed on the live form

| Field | Rule | Message |
|---|---|---|
| Employee | required, **one promoter per employee** | "The employee id field is required." / "The employee id has already been taken." |
| Username | required (native HTML5 — no DOM message), unique company-wide | "This username already exists in the Brandelier company." |
| Password | required (native), **min 8 characters** | "The password field must be at least 8 characters." |
| Confirm Password | must match | "The confirmed password does not match the original password. Please re-enter your password and confirm it." |
| Locations | required, multi-select | "The location ids field is required." |
| Promoter Group | **optional** (no asterisk on the label, and omitting it saves fine) | — |
| Code | optional | — |

Worth noting the contrast with Cashier: **Cashier Group is required, Promoter Group is not**, and the promoter password enforces a minimum length while the cashier PIN enforces only a maximum/minimum of 4 with no character-class check (Issue #53).

---

**Issue #:** 56
**Module:** Global — every admin *create* page
**Type:** Functional / Front-end error
**Severity:** Low (no user-visible symptom found, but it is an uncaught exception)
**Steps to Reproduce:**
1. Open the browser devtools console.
2. Load `/admin/promoters/create`, `/admin/cashiers/create` or `/admin/employees/create`.
**Expected Behavior:** No uncaught exceptions on page load.
**Actual Behavior:** Every one of those pages throws an uncaught **`TypeError: Cannot read properties of undefined (reading 'length')`** from `build/assets/inertia-helpers-C08XHr_V.js`, reported both as a `pageerror` and a console error, on each load.
**Evidence:** Captured via Playwright `page.on('pageerror')` on all three create pages; identical stack frame (`inertia-helpers-C08XHr_V.js:12:44617`) each time.
**Notes/Assumptions:** The forms still work, so this is filed Low. It is listed because an uncaught error in a shared helper can mask later failures and makes console-based debugging noisy. Not yet checked whether it also fires on edit pages or list pages.

---

## Session 6 (cont.) — automation notes, not product defects

These cost real debugging time and are recorded so the next person does not repeat them:

- **vue-multiselect, adding a second value.** Clicking `.multiselect__tags` opens the list only while nothing is selected; once a tag exists the same click **removes** the tag. Re-open with the caret `.multiselect__select`, and pass `force: true` because the sticky top bar (Issue #4) intercepts clicks on anything scrolled to the top.
- **Never write to the search box once a tag exists.** The input collapses to `style="width: 0px"`, and filling it clears the existing tags — so a second pick silently *replaces* the first rather than adding to it. `CashierPage.selectLocations()` had this bug from the start; it went unnoticed because the seeders only ever passed one location.
- **A success redirect is not proof of a write** on this app (Issues #51, #52). Re-read the list and reconcile.
- **Do not assert "rejected" straight after submit.** "Still on /create" is also true while the POST is in flight, which makes a rejection check pass for the wrong reason. Race the redirect against the validation message, and keep that race well under Playwright's 30s test timeout — when native HTML5 validation blocks submit, *neither* branch ever resolves.
- **List grids paint skeleton rows first**, so `waitForSelector('tbody tr')` resolves while every `<td>` is still empty.
- **Employee edit saves with "Update", not "Submit"** (already noted for other modules — it bit again here).
- **Machine suspended mid-run** with `ERR_NETWORK_IO_SUSPENDED`; unrelated to the app, see the Session 1 note about the workstation.

---

# Session 7 — Templates (Inventory)

**Date:** 2026-09-23
**Scope:** Inventory → Templates (list, create, edit, delete)
**Basis:** Building `pages/admin/TemplatePage.js` and `tests/admin/add-template.spec.js` (15 cases, green; TC-TPL-014 is an expected-failure covering Issue #57), and creating the six variant templates Color / Size / Style / Color & Size / Color & Style / Size & Style.

## Summary Table — Session 7

| # | Module | Type | Severity | One-line |
|---|--------|------|----------|----------|
| 57 | Templates – List | ~~Functional~~ | ~~High~~ | **WITHDRAWN** — Delete works; its AlertifyJS confirmation was not being detected |
| 58 | Templates – Create form | Data Integrity / UX | **High** | The create form persists a draft to localStorage and restores it silently — survives reload and new tabs |
| 59 | Templates – Create/Edit | UI-UX | Medium | "Is Variant?" disables the Modules picker, so ticking it first makes a module impossible to set |

### Validation rules confirmed on the live form

| Field | Rule | Message |
|---|---|---|
| Name | required (native HTML5 — no DOM message), unique | "The name has already been taken." |
| Code | required (native), unique | "The code has already been taken." |
| Description | optional | — |
| Is Variant? | checkbox, **OFF** by default | — |
| Select Modules | optional; options are Member, Master Product, Product | — |

---

**Issue #:** 57  *(WITHDRAWN 2026-09-23 — not a defect)*
**Module:** Templates – List (`/admin/templates`)
**Type:** — (retracted)
**Severity:** — (retracted)
**Original claim:** "Row Delete button does nothing at all — no request, no dialog, no deletion."
**Reality:** **Delete works correctly.** Clicking it opens a confirmation reading *"Are you sure you want to delete the selected template?"* with **YES** / **NO**, and YES removes the template. Verified by deleting four templates and confirming they were gone after a reload; NO leaves the record untouched.
**Why it was reported wrongly:** the confirmation is an **AlertifyJS** dialog — `div.alertify .ajs-dialog`, with `button.ajs-ok` (YES) and `button.ajs-cancel` (NO). It sets no `role="dialog"` and never renders into `#headlessui-portal-root`, which is what the probe searched, and my overlay sweep additionally filtered on `z-index > 40` which it does not meet. So the dialog was on screen the whole time and simply was not being detected; no YES was ever clicked, hence no request and no deletion. A screenshot taken at the moment of the click showed it plainly.
**Lesson for the suite:** this app uses AlertifyJS for confirmations as well as for toasts (`.alertify-notifier .ajs-message`). Do not look for `[role="dialog"]` here. When a control appears to do nothing, screenshot it before concluding it is dead — the DOM node count rose by 19 on click, which was the signal that something *had* rendered.
**Coverage:** `TC-TPL-014` (confirm + YES deletes) and `TC-TPL-015` (NO keeps) in `tests/admin/add-template.spec.js`, both passing.

---

**Issue #:** 58  *(revised 2026-09-23 — mechanism corrected, severity unchanged)*
**Module:** Templates – Add Template (`/admin/templates/create`)
**Type:** Data Integrity / UX
**Severity:** High
**Steps to Reproduce:**
1. Open `/admin/templates/create`. Type a Name and Code, and tick **Is Variant?**. Do **not** submit.
2. Navigate away — to the list, or anywhere else.
3. Come back to `/admin/templates/create`, by any route.
4. Now press F5 to hard-reload. Then open the page in a **brand new browser tab**.
**Expected Behavior:** A new create form opens empty. An abandoned draft should either be discarded or offered explicitly ("restore your unsaved template?").
**Actual Behavior:** Every field — including the **Is Variant?** checkbox — is still populated, in all four cases. The form **persists a draft to `localStorage` under the key `template`** and silently restores it on load. It therefore survives navigation, a full page reload, and a new tab, and there is no visible indication that what is on screen is last session's data. Only clearing that storage key produces a blank form.
**Evidence:** `localStorage` keys on the page are `admin_recently_visited_page`, `template`, `permissions`. Directly reproduced: after setting Is Variant ON with Name `LEAK TEST` / Code `leak-test`, then visiting the list and hard-reloading the create page, the form read back `isVariant=true, name="LEAK TEST", code="leak-test"`; a newly opened tab showed the same. It also produced a false test result — a template submitted with the Code box apparently blank saved with the *previous* attempt's code (`probe-a-123109`), which first looked like "Code is not required" and is not; Code is properly required.
**Notes/Assumptions:** The original report blamed a Vue component that was not being remounted. The real mechanism is deliberate `localStorage` persistence with no expiry, no user-visible restore prompt and no clear-on-submit path that was observed. Risk: a user who abandons one template and later starts another can unknowingly save the earlier Name, Code or Is Variant setting. Worth checking whether other create forms in the app do the same — the storage key is generic enough (`template`) to suggest a shared mechanism. `TemplatePage.openCreateForm()` removes the key, and `TC-TPL-005` asserts the form opens empty before testing that Code is required.

---

**Issue #:** 59
**Module:** Templates – Add/Edit Template
**Type:** UI-UX / Functional
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/templates/create`.
2. Tick **Is Variant?** *first*.
3. Try to choose anything under **Select Modules**.
4. Now start over: choose a module first, *then* tick Is Variant?, and submit.
**Expected Behavior:** Consistent — either a variant template can have modules or it cannot. Whichever it is, the order the user fills the form in should not decide it.
**Actual Behavior:** Ticking Is Variant? adds `multiselect--disabled` to the Modules picker, so no module can be chosen while it is on. But a module chosen **beforehand** is retained, stays attached through the toggle, and **saves successfully**. So the same end state is reachable or unreachable purely depending on field order. Un-ticking Is Variant? re-enables the picker.
**Evidence:** Class observed changing to `multiselect--disabled multiselect jmulti-wrap` on toggle; a template created module-first saved as `Is Variant = true` with `Modules = Master Product`. The pre-existing `Color & Size & Style` template (id 32) is in exactly that state, so it is a reachable and apparently intended combination. Covered by `TC-TPL-009`.
**Notes/Assumptions:** If variant templates genuinely should not carry modules, the save should strip them and the existing template is wrong. If they should, the picker must not be disabled. Low user impact but a real trap: a user who ticks the box first simply cannot attach a module and gets no explanation.

---

## Session 7 — templates created

Six variant templates were added alongside the pre-existing `Color & Size & Style`, all matching its configuration (**Is Variant = true**, **Modules = Master Product**):

| Id | Name | Code | Description |
|---|---|---|---|
| 216 | Color | `color` | Colour-only variant template |
| 217 | Size | `size` | Size-only variant template |
| 218 | Style | `style` | Style-only variant template |
| 219 | Color & Size | `color-size` | Colour and size variant template |
| 220 | Color & Style | `color-style` | Colour and style variant template |
| 221 | Size & Style | `size-style` | Size and style variant template |
| 32 | Color & Size & Style | `color-size-style` | *(pre-existing)* Default Template — has attributes Colors / Styles / Sizes |

None has attributes attached yet (`Attached Attributes = N/A`); that is the next step.

Two templates created accidentally while probing validation were **renamed into Color and Size** rather than left as junk, because Issue #57 means they could not be deleted.

---

## Session 7 (cont.) — Template Attributes

**Date:** 2026-09-23
**Scope:** Inventory → Templates → (row) Attributes — attach, detach, and the per-template attribute list
**Basis:** Building `pages/admin/TemplateAttributePage.js` and `tests/admin/template-attributes.spec.js` (18 cases, green; TC-TAT-005 is an expected-failure covering Issue #60), and attaching attributes to the six variant templates.

### How the screen works

| Aspect | Behaviour |
|---|---|
| Attach | "Attach Attribute" opens a modal with a **single-select** "Select Attribute" picker. One attribute per submit, so a two-attribute template needs two round trips. |
| De-duplication | Already-attached attributes are correctly **removed from the picker**, so the same attribute cannot be attached twice. |
| Detach | Row Delete → AlertifyJS confirmation → removed. NO keeps it. |
| Empty submit | Correctly refused server-side (**HTTP 422**) and nothing is attached — but see Issue #60 for what the user is told. |
| Attributes available | Colors (`color-26`), Sizes (`size-27`), Styles (`style-4`), and a codeless **Style** |

> There are **two** style attributes: `Styles` (code `style-4`) and a codeless `Style` created 11-06-2026. The pre-existing template uses `Styles`, so that is what was attached. Worth confirming whether the codeless `Style` is a duplicate that should be removed — it is indistinguishable in the picker except by exact name.

---

**Issue #:** 60
**Module:** Templates → Attributes — Attach Attribute modal
**Type:** UI-UX / Error handling
**Severity:** Medium
**Steps to Reproduce:**
1. Open any template's attributes screen, e.g. `/admin/templates/216/attributes`.
2. Click **Attach Attribute**.
3. Without choosing anything in the required **Attribute \*** picker, click **Submit**.
**Expected Behavior:** A message naming the problem — e.g. "Please select an attribute" — or an inline error against the required field.
**Actual Behavior:** A red toast appears reading literally **"Error! undefined"**. No inline error is shown against the field, and the modal stays open. Nothing is attached, which is correct; the user simply is not told why.
**Evidence:** `POST /admin/templates/216/old-attributes` returns **422** — so the server validates correctly and presumably returns a message — but the client renders `undefined` in its place. Toast element is `.ajs-message.ajs-error` with text `Error! undefined`. Reproduced on a fresh template and on one that already had an attribute. Covered by `TC-TAT-005` in `tests/admin/template-attributes.spec.js`, marked `test.fail()`.
**Notes/Assumptions:** The client is reading the wrong property off the error response. Low functional risk — nothing is corrupted — but "undefined" in front of a user is poor, and it masks any other 422 reason this endpoint might return, which could hide a real problem later. Also noted: the endpoint is named **`old-attributes`**, which looks like a legacy route still in use by the current UI; worth confirming that is intentional.

---

## Session 7 (cont.) — attributes attached

Each variant template now carries the attributes its name implies:

| Id | Template | Attributes |
|---|---|---|
| 216 | Color | Colors |
| 217 | Size | Sizes |
| 218 | Style | Styles |
| 219 | Color & Size | Colors + Sizes |
| 220 | Color & Style | Colors + Styles |
| 221 | Size & Style | Sizes + Styles |
| 32 | Color & Size & Style | Colors + Sizes + Styles *(pre-existing)* |

`TC-TAT-011` asserts this mapping for all seven templates, so any drift is caught.

---

## Session 8 — Template Attribute options

**Date:** 2026-09-23
**Scope:** Inventory → Template Attributes → Edit → Options (manual rows, bulk upload, Export)
**Basis:** Attempting to load ~300 colour, ~220 size and ~200 style options into the existing Colors / Sizes / Styles attributes.

### How the options editor works

| Control | Behaviour |
|---|---|
| **+ Add Option** | Appends one blank option row to the form |
| **Add New** (tab) → Choose File | Uploads an `.xlsx/.xls/.ods` of options and **APPENDS** them to the rows already in the form |
| **Update Record** (tab) → Choose File | Second upload mode, for updating existing options |
| **Download** | Sample file: columns `value`, `value color code`, `group`, `group color code` |
| **Export** | Present, but produced no download when clicked |
| **UPDATE** | Persists whatever rows the form currently holds |
| Creating a `Select` attribute | Requires at least one option — "Row 1: The value column is required." |

---

**Issue #:** 61  *(WITHDRAWN — see the withdrawal note at the end of this section)*
**Module:** Template Attributes – Edit → Options (`/admin/template-attributes/<id>/edit`)
**Type:** Functional / Data limit
**Severity:** **High**
**Steps to Reproduce:**
1. Open an attribute with few options, e.g. Colors (`/admin/template-attributes/70/edit`), which has 8.
2. Click **+ Add Option** repeatedly and watch the row count.
3. Separately, on the **Add New** tab, upload a sample file containing 50 options to an attribute that already has 9.
4. Then upload one more option to that same attribute.
**Expected Behavior:** Either the attribute accepts as many options as the business needs, or — if 50 is a deliberate limit — the UI says so: a message on the button, a validation error on upload, and a count such as "50 / 50 options used".
**Actual Behavior:** **An attribute cannot hold more than 50 options, and nothing tells the user.**
- **+ Add Option** adds rows normally up to 50, then **silently stops responding**. No toast, no message, no disabled state.
- A bulk upload that would take the attribute past 50 is **silently truncated**: uploading 50 options onto an attribute holding 9 results in exactly 50 total (9 original + the first 41 of the file). The remaining 9 rows are dropped with **no warning** — and the toast still reads "Success! The file processed successfully."
- Subsequent uploads to an attribute already at 50 do **nothing at all**: no rows added, no toast, no network request.
**Evidence:**
- Colors (8 options): "+ Add Option" 8 → 9 on one click, then 60 further clicks took it to exactly **50** and no higher.
- Styles (9 options): uploaded a 50-row file → ended at **50** total, i.e. only 41 of the 50 landed, while the toast reported success. Three further 50-row uploads changed nothing and produced no message.
- A single-option upload to an attribute at 50: row count unchanged, no toast, no request issued.
**Notes/Assumptions:** This is a hard blocker for any realistic catalogue. A colour attribute for fashion retail needs several hundred values; shoe sizing alone (EU/UK/US, half sizes) exceeds 50 before apparel sizes are considered. Two things need separating: **whether 50 is intended**, and **the silence**. Even if the limit stays, silent truncation of an upload is data loss the user cannot see — they are told the file processed successfully.
**Established by the addendum below:** the cap is enforced SERVER-SIDE. A PUT carrying 60 options returns HTTP 200 and stores 50, discarding the rest without any error.

**Issue #61 — addendum (2026-09-23): the cap is SERVER-SIDE, and the API silently truncates**

The open question in the entry above — whether 50 is a form limit or a real one — is now answered, and the answer is worse than a UI restriction.

**What was done:** the attribute save request was captured from the form and replayed directly against the API with more options than the form allows.

- Save endpoint: `PUT /admin/template-attributes/<id>`, `content-type: application/json`.
- Payload shape: `{ name, description, code, field_type, from, to, options: [ { value, code, group, group_code } ], default_value, is_required, is_color_attribute, watchEnabled }`.
- Replayed that exact call carrying **60 options**.

**Result:**
- The server returned **HTTP 200** — a normal success response, no validation errors (`"errors":{}`).
- Reading the attribute back showed **exactly 50 options**: `CAPTEST 1` … `CAPTEST 50`. Entries 51–60 were **discarded without any error, warning or message**.

**Why this matters more than the UI limit:**
1. The truncation happens **server-side**, so it cannot be worked around from the front end, and any integration posting to this endpoint is affected too — not just users of the admin form.
2. The API reports **success** while dropping data. A caller has no way to know that 10 of its 60 records were thrown away short of reading the record back and counting.
3. `PUT` **replaces the entire options array** rather than merging — the pre-existing `SEED`, `ALPHA`, `BRAVO` options were gone after the replay. Combined with the silent cap, a client that reads 50, appends 10 and saves will lose its additions with a 200 response.

**Recommended fix, in priority order:**
1. Stop silently discarding. If a limit must exist, reject the request with a clear `422` naming it ("a maximum of 50 options is allowed; 60 supplied").
2. Confirm whether 50 is a deliberate business rule or an incidental limit (pagination default, validation rule, column size). It looks arbitrary from the outside.
3. If it is deliberate, surface it in the UI: disable **+ Add Option** at the limit with a tooltip, show "50 / 50 options used", and fail the bulk upload loudly rather than reporting "The file processed successfully" after dropping rows.
4. Raise the limit, or provide a supported way to model large option sets. Colour and size attributes for fashion retail routinely need several hundred values — EU/UK/US shoe sizing with half sizes alone exceeds 50 before apparel sizes are counted.

---

**Issue #61 — WITHDRAWN 2026-09-23. Not a defect. Both the original entry and its addendum above were wrong.**

**What was claimed:** that an attribute cannot hold more than 50 options; that "+ Add Option" silently stops at 50; that bulk uploads are silently truncated; and — in the addendum — that the cap is enforced server-side, with `PUT` returning HTTP 200 while discarding everything past the 50th.

**What is actually true:** there is **no cap**. The options panel **lazy-loads roughly 50 rows at a time** and paints more as the list is scrolled. Every "50" in the original report was a count of *rendered DOM inputs*, not of stored options.

**How it was disproved:**
- The reporter of this project added 75 colours by hand; the form still showed 50.
- Searching the options panel for `color50`, `color60` and `color75` returned each one — so they existed all along.
- Scrolling to the bottom of the list took the rendered count from **50 to 83** without any save.
- Counting properly (scroll until the row count stops growing) gave the real figures: Colors **83**, Styles **59** — the latter being the 9 originals plus all 50 rows of the upload I had recorded as "truncated to 50".
- Loading the full datasets afterwards worked with nothing missing: Colors **83 → 382**, Sizes **7 → 224**, Styles **59 → 207**.

**Consequences for the earlier evidence:**
- "+ Add Option stops at 50" — it did not; new rows were being appended outside the rendered window.
- "PUT with 60 options stores 50" — the server stored all 60; only 50 were painted when I counted.
- "Upload silently truncated, toast still says success" — the upload was complete and the toast was honest.

**The real lesson, for whoever automates this screen next:** never count `input[name$=".value"]` straight after load on this form. Scroll until the count stabilises, or use the options search box, which queries the whole set rather than the rendered window. The same caution applies to any other lazily-rendered list in this admin.

**Still open from this session, and genuinely defective:** Issue #60 (the "Error! undefined" toast on the attach-attribute modal) stands — that one was reproduced against an HTTP 422 response and is unaffected by this correction.

---

# Session 9 — Seasons (Inventory)

**Date:** 2026-09-24
**Scope:** Inventory → Seasons (list, create, edit)
**Basis:** Building `pages/admin/SeasonPage.js` and `tests/admin/add-season.spec.js` (13 cases, green; TC-SEA-008 is an expected-failure covering Issue #62), and creating 80 retail seasons.

### How the module behaves

| Field / control | Behaviour |
|---|---|
| **Name** | Required (native HTML5 — no DOM message), unique: "The name has already been taken." |
| **Code** | **Optional** (no asterisk), unique when supplied: "The code has already been taken." Saved blank if omitted — not auto-generated |
| Row actions | **Edit only — there is no Delete** |
| Toolbar | Add New Season, Export |
| Clear Form / Cancel | Both work as expected |

---

**Issue #:** 62
**Module:** Seasons – Add Season (`/admin/seasons/create`)
**Type:** Data Integrity / UX
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/seasons/create` and type something into **Code**. Do not submit.
2. Navigate to the Seasons list.
3. Click **Add New Season** again.
**Expected Behavior:** A new create form opens empty.
**Actual Behavior:** The Code (and Name) still hold the abandoned values. The form persists a draft to `localStorage` under the key **`season`** and restores it on load, so stale values survive navigation and a reload.
**Evidence:** Typed `DRAFT-LEAK-CHECK` into Code, went to the list, returned to the create form — the field still read `DRAFT-LEAK-CHECK`. `localStorage` keys on the page are `admin_recently_visited_page`, **`season`**, `permissions`. Covered by `TC-SEA-008`, marked `test.fail()`.
**Notes/Assumptions:** **This is the same defect as Issue #58 on the Templates form**, which used the key `template`. Two modules now share it, so it is very likely a shared form component rather than a one-off — worth fixing centrally and checking every other create form. It also matters more here than it looks: with no delete available (see #63), a season saved by accident with a stale code cannot be removed, only renamed.

---

**Issue #:** 63
**Module:** Seasons – List (`/admin/seasons`)
**Type:** Functional / Coverage
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/seasons` and inspect the Action column on any row.
**Expected Behavior:** Consistent with sibling masters. Templates and Template Attributes both offer Delete with an AlertifyJS confirmation.
**Actual Behavior:** The only row action is **Edit**. There is no Delete, no archive and no bulk action, so a season created in error is permanent and can only be renamed.
**Evidence:** Action cell markup contains a single `a.action-pill--edit` and nothing else. Confirmed across rows and asserted by `TC-SEA-010`, which will start failing if a Delete is ever added.
**Notes/Assumptions:** Not necessarily a bug — it may be deliberate, since seasons are likely referenced by products and historical orders. But it is inconsistent with Templates and Template Attributes, which do allow deletion, and it means QA cannot clean up after itself here. If deletion is genuinely unsafe, a soft "Active / Inactive" toggle would let mistakes be retired without breaking references. Worth a product decision rather than silence.

---

## Session 9 — seasons created

80 retail seasons were added, taking the list from 9 to 89 (plus 3 rows the test suite leaves behind per run, see below).

| Family | Count | Examples |
|---|---|---|
| Spring/Summer, Autumn/Winter, Resort, Pre-Fall, Cruise, Holiday | 30 | `Spring/Summer 2025` [SS25], `Pre-Fall 2027` [PF27] |
| Festive & cultural | 12 | `Ramadan 2025` [RM25], `Hari Raya 2026` [HR26], `Deepavali 2025` [DP25], `Chinese New Year 2026` [CNY26] |
| Trade events & promotions | 12 | `Black Friday 2025` [BF25], `End of Season Sale 2026` [EOSS26] |
| Regional / climate | 6 | `Monsoon 2025` [MN25], `Summer Vacation 2026` [SV26] |
| Continuity lines | 12 | `Core Basics` [CORE], `Never Out of Stock` [NOOS], `Made to Order` [MTO] |
| Capsule drops | 6 | `Capsule Drop 1` … `Capsule Drop 6` |
| Collaborations | 2 | `Designer Collaboration` [COLAB], `Anniversary Edition` [ANNV] |

Every code is unique across the whole list, and none clashes with the pre-existing `SP` / `SM` / `AT` / `WT`.

**Note on test residue:** because there is no delete, `add-season.spec.js` leaves 3 `QA Season …` rows per run and cannot tidy them. They are named so they sort together and are obvious. The stray `QA Season B …` row from an earlier probe was **renamed into `Spring/Summer 2023`** rather than abandoned, for the same reason.

**Pre-existing data note:** the season at id 18 is spelt **"Autmn"** (missing the `u`). Not introduced by this work — flagged for correction, since the seeded set uses the correct "Autumn/Winter …" spelling and the two will sort apart.

---

# Session 10 — Departments (Inventory)

**Date:** 2026-09-24
**Scope:** Inventory → Departments (list, create, edit, delete)
**Basis:** Building `pages/admin/DepartmentPage.js` and `tests/admin/add-department.spec.js` (17 cases, green; TC-DEP-015 is an expected-failure covering Issue #64), and creating 150 merchandise departments.

### How the module behaves

| Field / control | Behaviour |
|---|---|
| **Name** | Required (native HTML5 — no DOM message), unique: "The name has already been taken." |
| **Code** | Optional, unique when supplied: "The code has already been taken." Saved blank if omitted |
| **Commission Type** | Two BUTTONS — Percentage (default) and Flat. Neither carries `aria-pressed` or a distinguishing class |
| **Commission amount** | The field IDENTITY depends on the type: Percentage → `commission_percentage`, Flat → `flat_commission`. Switching type REPLACES the field, discarding whatever was typed in the other |
| Percentage bounds | 0–100 enforced: "The commission percentage field must not be greater than 100.00." / "…must be at least 0.0." Stored to 2 dp (`7.50`) |
| Row actions | **Edit and Delete** — delete works, confirmed via AlertifyJS ("Are you sure you want to delete this department?", YES/NO) |

> Because the toggle exposes nothing useful in its markup, the only reliable way to read the active commission type is **which field exists**. `DepartmentPage.commissionType()` does that, and `TC-DEP-009` pins the behaviour so a change is caught.

---

**Issue #:** 64
**Module:** Departments – Add Department (`/admin/departments/create`)
**Type:** Data Integrity / UX
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/departments/create` and type something into **Code**. Do not submit.
2. Navigate to the Departments list.
3. Click **Add New Department** again.
**Expected Behavior:** A new create form opens empty.
**Actual Behavior:** The abandoned values are still there. The form persists a draft to `localStorage` under the key **`department`** and restores it on load.
**Evidence:** Typed `DEPT-LEAK-CHECK` into Code, went to the list, came back — the field still read `DEPT-LEAK-CHECK`. `localStorage` keys: `admin_recently_visited_page`, **`department`**, `permissions`. Covered by `TC-DEP-015`, marked `test.fail()`.
**Notes/Assumptions:** **This is the third module with the identical defect** — Templates (`template`, Issue #58), Seasons (`season`, Issue #62) and now Departments (`department`). Three independent modules storing a draft under a key named after themselves is a shared form component, not three coincidences. Recommend fixing once, centrally, and auditing every other create form in the admin rather than filing a fourth, fifth and sixth copy of this.

---

## Session 10 — departments created

150 merchandise departments were added, taking the list from 5 to 155.

| Segment | Count | Examples |
|---|---|---|
| Womens | 20 | `Womens - Dresses` [DEPT-WDRS], `Womens - Lingerie` [DEPT-WLNG] |
| Mens | 18 | `Mens - Shirts` [DEPT-MSHT], `Mens - Suits & Tailoring` [DEPT-MSUT] |
| Sports | 11 | `Sports - Running` [DEPT-SRUN], `Sports - Yoga & Pilates` [DEPT-SYOG] |
| Home, Accessories, Footwear | 10 each | `Home - Bedding`, `Accessories - Sunglasses`, `Footwear - Trainers` |
| Beauty, Kids | 9 each | `Beauty - Skincare`, `Kids - Baby` |
| Bags, Jewellery | 8 each | `Bags - Backpacks`, `Jewellery - Rings` |
| Watches, Seasonal, Services | 6 each | `Watches - Luxury Timepieces`, `Seasonal - Festive Gifting`, `Services - Alterations` |
| Clearance | 4 | `Clearance - Womens` |
| Concessions / partners | 20 | `Designer Boutique`, `Sustainable Edit`, `Sample Sale` |

Commission split: **140 Percentage** (rates varied 2–10% by segment) and **10 Flat** (the Services and Clearance departments, 5–75). Every code is unique and none clashes with the pre-existing `DEPT-WTCH` / `DEPT-FTWR` / `DEPT-WAPP` / `DEPT-MAPP`.

Unlike Seasons, departments **can** be deleted, so `add-department.spec.js` removes everything it creates in `afterAll` and leaves no residue.

---

## Session 10 — automation notes, not product defects

- **The list grid caps page size at 100.** With 155 departments there are two pages, and a helper that only read page one reported "50 missing" when nothing was missing. This is the same family of mistake as the withdrawn Issue #61 (counting rendered rows on a lazily-loaded list). `allDepartments()` and `allSeasons()` now page through to the end. **Rule for this admin: never trust a single read of a list — check the footer count and page until it is satisfied.**
- **Do not call `page.reload()` straight after confirming a delete.** The app refreshes the list itself, and the explicit reload races it, failing with `net::ERR_ABORTED; maybe frame was detached?`. Navigate to the list instead.
- Duplicate-name/code assertions are **flaky under two workers** on this server — TC-DEP-005 took 50 s in parallel and 6.7 s alone. Timeouts of 30 s on the validation-message assertions absorb it.

---

# Session 11 — Tags (Inventory)

**Date:** 2026-09-24
**Scope:** Inventory → Tags (list, create, edit, delete, search)
**Basis:** Building `pages/admin/TagPage.js` and `tests/admin/add-tag.spec.js` (12 cases, green), and creating 1000 product tags.

### How the module behaves

| Aspect | Behaviour |
|---|---|
| Form | A single **Name*** field — the simplest create form in the admin |
| Save | `POST /admin/tags` with `{"name": "..."}` |
| Uniqueness | Enforced and **CASE-INSENSITIVE**: seeding `cotton` was refused because `Cotton` already existed. Message: "The name has already been taken." |
| Row actions | Edit and Delete; delete confirmed via AlertifyJS ("Are you sure you want to delete this tag?") |
| Draft persistence | **None.** No `tag` key in localStorage |
| Bulk import | None anywhere in the module |

> **Notable — Tags does NOT leak a draft.** Templates (`template`), Seasons (`season`) and Departments (`department`) all persist an abandoned create form to localStorage; Tags does not. That is a useful counter-example for Issues #58 / #62 / #64: whatever component leaks, this module is not using it, so the fix has a working reference implementation inside the same codebase.

### No new product defects

Nothing in this module misbehaved. Everything that looked like a bug during this session turned out to be a fault in my own tooling — recorded below because the same traps will catch the next person.

---

## Session 11 — tags created

1000 product tags were added, taking the list from 76 to **1066**. 970 created, 30 refused as duplicates of existing tags (correctly), 0 errors.

| Family | Examples |
|---|---|
| Materials (40) | `cotton-blend`, `cashmere`, `shearling`, `jacquard` |
| Fits (18) | `slim-fit`, `oversized`, `compression-fit` |
| Occasions (20) | `blacktie`, `loungewear`, `date-night` |
| Features (30) | `waterproof`, `wrinkle-free`, `packable` |
| Trends (20) | `y2k`, `gorpcore`, `quiet-luxury` |
| Sustainability (12) | `organic`, `upcycled`, `carbon-neutral` |
| Care (10) | `machine-wash`, `dry-clean-only` |
| Seasons, tiers, audience, products, merchandising | `resort`, `investment-piece`, `maternity`, `best-seller` |
| Combinations | `womens-dress`, `mens-jacket`, `silk-blouse`, `casual-trainers` |

### Seeding method, stated plainly

There is no bulk import in this module and the UI form takes ~6 s per record, so 1000 through the form would have run well over an hour. The seeder therefore posts to **the same endpoint the form posts to**, through a real logged-in browser session (cookies and CSRF included). The tests themselves all drive the real UI.

---

## Session 11 — automation notes, not product defects

Three things cost time here, all of them variations on "do not trust one read of a paginated view":

- **`x-inertia` makes the status meaningless.** With that header the app replies **409** (asset-version conflict) *while still creating the record*. Without it the reply is 200 — but a duplicate also returns 200, so the response **body** is what distinguishes them.
- **The first POST after login does not stick.** Warm the session with a GET of the create page before any bulk posting.
- **Search results paginate too.** Searching `cotton` showed 10 rows of 31 and I concluded the tag was missing; raising the page size showed all 31 and revealed it existed as `Cotton`. Then a next-arrow paging walk in the page object stopped early and reported the same tag missing again. `TagPage.allTagNames()` now derives the page count from the footer total and clicks numbered pages, and `TC-TAG-011` asserts the collected count equals the footer total so an incomplete walk fails loudly instead of quietly passing.
- One test also asserted a tag (`summer-shorts`) that the generator never produced — the combination loop reached 1000 first. Assertions should be drawn from the dataset, not assumed from its shape.

## Session 12 — Unit of Measures (UOM) and Derivatives

**Basis:** Building `pages/admin/UnitOfMeasurePage.js` and `tests/admin/add-uom.spec.js` (38 cases), and seeding 50 units with 57 derivatives. The module is two screens: the unit list at `/admin/unit-of-measures`, and a per-unit derivative list at `/admin/unit-of-measures/<id>/derivatives`.

### What the module does, as built

| Screen | Fields | Row actions |
|---|---|---|
| Unit of Measure | Name\*, Allow Decimal Quantity? (checkbox, defaults **OFF**) | Derivatives, Edit, **Archive** |
| Derivative | Name\*, Type\* (Ratio \| Flat), Quantity\* | Edit, **Delete**, Status switch |

**Validation is sound on both forms.** Name is required, trimmed (whitespace-only is refused), unique **case-insensitively**, and capped at 255 characters — 255 is accepted, 300 is refused. Quantity is required, must be numeric, must be at least 0.01, and is capped by width. Empty submits are blocked natively. Duplicate derivative names are refused **within a unit** but allowed across units, which is the correct scope.

### The Allow Decimal flag reaches further than its label suggests — and this is correct

A unit's **Allow Decimal Quantity?** setting swaps the **entire numeric ruleset** applied to its *derivatives* — not merely whether fractions are allowed:

| | decimals OFF | decimals ON |
|---|---|---|
| Minimum | "The ratio field must be at least **1**." | "The ratio field must be at least **0.01**." |
| Non-numeric input | "must be an **integer**." | "must be a **number**." |
| A value of 0.25 | refused | accepted |

Verified both ways against two units differing only in that flag. This is coherent, sensible behaviour and **not a defect** — but nothing in the UI says so, and it is why `Swatch -> 0.25 Square Foot` was refused on the first seeding pass. Anyone adding fractional conversions must set the parent flag first. Covered by `TC-UOM-038`.

---

### Issue #65 — The Add UOM form restores an abandoned draft (fourth module with this defect)

**Module:** Unit of Measures – Add UOM (`/admin/unit-of-measures/create`)
**Type:** Data Integrity / UX
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/unit-of-measures/create` and type something into **Name**. Do not submit.
2. Navigate to the Unit of Measures list.
3. Open the create form again.
**Expected Behavior:** A new create form opens empty.
**Actual Behavior:** The abandoned Name is still there. The form persists a draft to `localStorage` under the key **`unitOfMeasure`** and restores it on load.
**Evidence:** Typed `LEAK-PROBE-XYZ` into Name, went to the list, came back — the field still read `LEAK-PROBE-XYZ`. `localStorage` keys: `admin_recently_visited_page`, **`unitOfMeasure`**, `permissions`. Covered by `TC-UOM-012`, marked `test.fail()`.
**Notes/Assumptions:** **This is the fourth module with the identical defect** — Templates (`template`, #58), Seasons (`season`, #62), Departments (`department`, #64) and now Unit of Measures (`unitOfMeasure`). As noted against #64, this is one shared form component, not four coincidences. **Tags is the counter-example**: its create form stores no draft at all, so a working reference implementation already exists in this codebase. Fix centrally against that, and audit the remaining create forms rather than filing a fifth copy.

---

### Issue #66 — Archiving a UOM is irreversible and unreachable, yet the name stays reserved forever

**Module:** Unit of Measures – list (`/admin/unit-of-measures`)
**Type:** Data Integrity / Functional
**Severity:** High
**Steps to Reproduce:**
1. Create a unit of measure, e.g. `Widget`.
2. Click **Archive** on its row and confirm.
3. Try to find it again anywhere in the admin.
4. Create a new unit of measure named `Widget`.
**Expected Behavior:** Either the archived record is reachable somewhere (an archived view, a filter, a restore action), or its name is released for re-use. One of the two.
**Actual Behavior:** **Neither.** The row leaves the list with no way back, and the name is permanently consumed.
**Evidence:**
- The list page has **no archived view, no status filter, no tabs and no bulk-select** — every control on it was enumerated: a page-size dropdown, Export, one Archive button per row, and the pager. Nothing else.
- `/admin/unit-of-measures/<id>/edit` and `/<id>/derivatives` both return **404** after archiving; `?archived=1`, `?status=archived`, `/archived`, `/archive` and `/<id>/restore` return the normal list or 404. No route exposes archived rows.
- Re-creating the archived name is refused with **"The name has already been taken."** Covered by `TC-UOM-015` (documents the one-way removal) and `TC-UOM-016` (marked `test.fail()` on the name never being released).
**Notes/Assumptions:** The underlying delete is a soft delete — the row is still in the table, holding its unique name, which is why the name check still sees it. The impact is that a typo'd unit name is unrecoverable *and* unusable: archive `Kilogrma`, and you can never create it, fix it, or re-use the correction. Secondary point on the same flow: the confirmation dialog for **Archive** reads *"Are you sure want to delete?"* — the wrong verb for the action, and missing a word.

---

### Issue #67 — The Quantity digit-limit message states a limit the server does not enforce

**Module:** Unit of Measures – Add Derivative (`/admin/unit-of-measures/<id>/derivatives/create`)
**Type:** UX / Validation messaging
**Severity:** Low
**Steps to Reproduce:**
1. Open any unit's **Add Derivative** form.
2. Enter a Name and a Quantity of `99999999` — eight digits.
3. Submit.
**Expected Behavior:** Either the value is accepted (it is under the stated 9-digit limit), or the message names the limit actually applied.
**Actual Behavior:** Refused with **"Ratio should not be more than 9 digits."** — for an eight-digit number.
**Evidence:** Measured across the boundary: `9999999` (7 digits) **accepted**; `99999999` (8) **refused**; `999999999` (9) **refused**; `9999999.99` (7 integer + 2 decimal) **accepted**; `99999.99` **accepted**. The real rule is **seven integer digits**, consistent with a `decimal(9,2)` column — the "9 digits" in the message is the column's total precision, which includes the two decimal places the user never sees. Covered by `TC-UOM-028` (`test.fail()` on the wording) and `TC-UOM-029` (asserts the real 7-in/8-out boundary, and passes).
**Notes/Assumptions:** Same field, same family: every server message on this input calls it **"ratio"** while the form labels it **"Quantity"** — "The ratio field must be a number.", "The ratio field must be at least 0.01.", "The ratio field must be an integer." A user reading those has no field called "ratio" in front of them.

---

## Session 12 — units created

The list went from **5 to 55**. The five that existed (`Pieces`, `Set`, `Pair`, `Pack`, `Carton`) were left in place and given the derivatives they were missing.

The vocabulary was chosen to fit the catalogue built in the previous sessions — Colour/Size/Style templates with shoe sizes, and a tag set full of cashmere, denim, silk, leather and jacquard — so it covers finished garments and footwear, the fabric and trim they are made from, and the weights, volumes and areas an accessories line needs.

| Group | Count | Examples |
|---|---|---|
| Counts and packaging | 15 | `Dozen`, `Gross`, `Case`, `Crate`, `Pallet`, `Bale`, `Twin Pack` |
| Fabric, trim, haberdashery | 12 | `Roll`, `Bolt`, `Cone`, `Spool`, `Skein`, `Hank`, `Swatch`, `Ream` |
| Length | 7 | `Metre`, `Centimetre`, `Yard`, `Foot`, `Inch` |
| Weight | 8 | `Kilogram`, `Gram`, `Tonne`, `Pound`, `Ounce`, `Carat` |
| Volume | 5 | `Litre`, `Millilitre`, `Fluid Ounce`, `Gallon`, `Bottle` |
| Area | 3 | `Square Metre`, `Square Foot`, `Square Yard` |

**Allow Decimal Quantity** was set deliberately, not uniformly: ON for the continuous measures you can genuinely sell a fraction of (2.5 metres of lining, 0.75 kg of trim), OFF for the discrete ones you cannot (half a carton). That is 22 units decimal-enabled and 28 not.

### Derivatives — 57 across the estate

Every unit with a real-world conversion got one, in the shape the existing data already used (`1 <unit> = <qty> <derivative>`) — which is the pattern the request described, KG with a derivative of G.

| | |
|---|---|
| Weight | `Kilogram -> Gram 1000`, `Gram -> Milligram 1000`, `Tonne -> Kilogram 1000`, `Quintal -> Kilogram 100`, `Pound -> Ounce 16`, `Ounce -> Gram 28.35`, `Carat -> Milligram 200` |
| Length | `Metre -> Centimetre 100` and `-> Millimetre 1000`, `Kilometre -> Metre 1000`, `Yard -> Foot 3` and `-> Inch 36`, `Foot -> Inch 12` |
| Volume | `Litre -> Millilitre 1000`, `Gallon -> Litre 3.79`, `Fluid Ounce -> Millilitre 29.57`, `Bottle -> Millilitre 750` |
| Area | `Square Metre -> Square Foot 10.76`, `Square Yard -> Square Foot 9`, `Swatch -> Square Foot 0.25` |
| Packaging | `Dozen -> Pieces 12`, `Gross -> Dozen 12` and `-> Pieces 144`, `Case -> Box 6`, `Pallet -> Carton 48`, `Ream -> Sheet 500` |
| Textile | `Roll -> Metre 50`, `Bolt -> Yard 40`, `Cone -> Metre 5000`, `Spool -> Metre 200`, `Skein -> Metre 100`, `Hank -> Metre 85` |
| Pre-existing units | `Pair -> Pieces 2`, `Pack -> Pieces 6`, `Carton -> Pack 12` and `-> Pieces 72`, `Set -> Pieces 3` |

Base units that nothing converts down to — `Millimetre`, `Inch`, `Milligram`, `Millilitre`, `Square Foot`, `Sheet` — were deliberately left without derivatives.

**On Ratio vs Flat:** the app offers both, marks the field required, stores them identically (`derivative_type` 1 and 2) and **documents no difference anywhere in the UI**. The convention applied here is Ratio for a true unit conversion and Flat for a fixed pack count (`Box -> 24 Pieces`, `Twin Pack -> 2 Pieces`). If the product means something else by Flat, those rows are the ones to revisit — this is a stated assumption, not a finding.

Full detail: `reports/uom-seed.xlsx` (one sheet of units, one of derivatives with a plain-English "1 X = n Y" column).

### Seeding method, stated plainly

There is no bulk import in this module and the two forms take ~6 s each, so ~105 records through the UI would have run the best part of fifteen minutes. The seeder posts to **the same endpoints the forms post to**, through a real logged-in browser session. The tests themselves all drive the real UI.

Because archiving is irreversible (#66), `scripts/seed-uoms.js` **never archives anything** — records left over from exploratory probing were *renamed* into units the catalogue wanted rather than archived, so no name was burned.

---

## Session 12 — automation notes, not product defects

- **A 405 does not mean the write failed.** The seeder's rename step reported `http-405` and I treated it as a failure; the rename had in fact gone through, and the record was sitting there correctly renamed. This is the third status code in this project that lies about the outcome, after the `x-inertia` 409 and the duplicate-returns-200 case. **Reconcile against the list, never against the status.**
- **The rename endpoint is `PUT /admin/unit-of-measures/<id>/update`**, not a `POST` to the collection. Guessed wrong first; captured it off the real form instead.
- **The derivative "Status" column looked empty and was not.** Every row rendered blank text because Status is a *switch*, not a label — reading `innerText` showed nothing while `innerHTML` showed a checked checkbox. Reporting on the text alone would have produced a false defect, exactly like the withdrawn #57. `derivativeRows()` now reads the checkbox's `checked` property.
- **The Type picker toggles.** It arrives with `Ratio` chosen, and clicking `Ratio` deselects it, leaving Type empty and the third label falling back from "Ratio \*" to the generic "Quantity \*". I briefly had this down as a label bug; it is the vue-multiselect behaviour already recorded for this app. `selectType()` only clicks when the value must change.

---

### Issue #68 — Archived units of measure are still offered when creating a product

**Module:** Master Products – Add Master Product (`/admin/master-products/create`), Unit of Measure picker
**Type:** Data Integrity
**Severity:** High
**Related:** #66 (archiving a UOM is irreversible and unreachable)
**Steps to Reproduce:**
1. Create a unit of measure, e.g. `Widget`, then **Archive** it from the Unit of Measures list.
2. Open `/admin/master-products/create`.
3. Open the **Unit Of Measure** dropdown and look for `Widget`.
**Expected Behavior:** An archived unit is not offered — it has been removed from the list, cannot be edited and cannot be restored, so nothing new should be attachable to it.
**Actual Behavior:** The archived unit is still in the dropdown and can be selected and saved against a product.
**Evidence:** The Unit of Measures list showed **63** records while the create page's picker offered **66**. The three extra entries were units archived minutes earlier by the UOM suite's teardown, confirmed archived because `/admin/unit-of-measures/<id>/edit` returns **404** for each:

| id | name | in list | in picker | `/edit` |
|---|---|---|---|---|
| 213 | `QA UOM create 17902578730475` | no | yes | 404 |
| 215 | `QA UOM decimal 179025789166016` | no | yes | 404 |
| 219 | `QA UOM long…` | no | yes | 404 |
| 221 | `QA UOM edit 179025803840851 renamed` | no | yes | 404 |

The picker is populated from the `unitOfMeasures` prop the create page ships in its Inertia payload, and that query is not filtering out soft-deleted rows the way the list query does.

**Notes/Assumptions:** This is the other half of #66. The archive is a soft delete, and while the *list* query excludes those rows, the *reference data* query does not — so an archived unit stays permanently selectable while being permanently unmanageable. A product saved against one points at a unit nobody can open, edit or restore, and the archived name also still blocks re-creating a working replacement. Worth auditing every other reference dropdown fed the same way (Brand, Vendor, Department, Category) for the same omission — this was found only because the UOM count happened not to match.

---

## Session 13 — Master Products and Product Variants

**Basis:** Seeding the catalogue that exercises everything built in Sessions 7–12 — the 7 variant templates, their 813 attribute options, the 155 departments, the 1066 tags and the 55 units of measure — and taking every variant through the approval queue. Built `scripts/product-data.js`, `scripts/seed-products.js` and `scripts/repair-products.js`.

### How the module fits together

| Step | Screen | Endpoint |
|---|---|---|
| Master product | `/admin/master-products/create` | `POST /admin/master-products` |
| Variant | `/admin/product-variants/<mpId>/create` | `POST /admin/product-variants/<mpId>/store` |
| Approval | `/admin/draft-products` | `POST /admin/draft-products/approved` `{selectedRecords:[…]}` |
| Update | `/admin/master-products/<id>/edit` | `POST /admin/master-products/<id>` with `_method=put` |

A variant's attributes travel as `product_variant_values: [{id, selected_value, is_required}]`, where `id` is the **template attribute** id — Colors 70, Sizes 71, Styles 72. **`category_ids` and `type_id` are required** on a master product and easy to miss; Category is only reachable through a modal in the UI.

**The approval queue is not optional.** Every new variant lands in Products Pending Approval and is absent from Manage Variants until approved, after which `Approved By` is stamped on the row.

### What was seeded

254 master products and **exactly 5000 variants**, verified from the app rather than from the seeder's own log.

| Template | Variants |
|---|---|
| Color | 382 |
| Size | 224 |
| Style | 207 |
| Color & Size | 1050 |
| Color & Style | 1050 |
| Size & Style | 1037 |
| Color & Size & Style | 1050 |

**Attribute coverage is complete and computed, not assumed:** 382/382 colours, 224/224 sizes, 207/207 styles. The single-attribute templates carry their entire option list, which is the most that can exist without duplicate combinations. 949 distinct tags are in use, averaging 4.2 per variant.

### Corrections to earlier documentation in this repo

`pages/admin/ProductVariantPage.js` described the variant form as having **four** attribute pickers with legacy ids (`Color_26`, `Size_27`, `Style_4`, and a separate `Style`). It now renders **three** — Colors, Styles, Sizes — because Session 7 attached the current attributes centrally. Both the header comment and the `ATTR` map were stale, and `product-variant.spec.js` was passing style values (`Classic`, `Edgy`, `Trendy`) that are not in the seeded Styles options. Both are fixed.

---

### Issue #69 — A master product can be created twice with the same name, and neither copy can be removed

**Module:** Master Products (`/admin/master-products`)
**Type:** Data Integrity
**Severity:** Medium
**Steps to Reproduce:**
1. Create a master product named `Widget`.
2. Create another master product with the same name `Widget`.
**Expected Behavior:** Either the name is refused as taken — as it is for units of measure, tags, seasons, departments, templates and categories — or duplicates are permitted deliberately and there is a way to remove one.
**Actual Behavior:** The second is accepted silently with no warning, and **neither can be deleted or archived**: the only row action is Edit, and the bulk actions are Select All, Clear, Sync to Company and Export. The duplicate is permanent.
**Evidence:** Five pairs exist from an interrupted seeding run — ids 6579/6587, 6580/6588, 6581/6589, 6582/6590, 6583/6591 — each pair sharing a name exactly, confirmed both in the tree UI and via `POST /admin/fetch-master-products`, which returns both rows for one `search_text`.
**Notes/Assumptions:** My own seeder created those duplicates; the product-side finding is that the app accepted them without complaint and offers no way back. Every other master-data module in this admin enforces a unique name, so this looks like an omission rather than a decision. The absence of any delete makes it more than cosmetic — a mistyped product is unremovable, and the only remedy is to edit it into something useful.

---

## Session 13 — automation notes, not product defects

These cost the most time of anything in this project, and all of it was my own tooling.

- **Judging a write by its response is wrong in this app, and I did it anyway.** `seed-products.js` treated any HTTP 200 without a matching `"errors":{…}` body as success. This app returns 200 with a re-rendered page on failure too, so failed writes were recorded as successes: of **4711 variants the state file claimed, only 2762 existed**. This is the fourth response-level trap here, after the `x-inertia` 409, duplicate-returns-200, and the 405 that had actually succeeded. **The rule is now absolute: reconcile against a read-back, never against a status.**
- **Concurrency silently dropped ~45% of writes.** Posting four variants at a time to the same master product lost roughly half of them with no error. The three master products seeded serially in the smoke test have all 20 variants; everything seeded after concurrency was switched on sits at 10–13 of 20. I verified a serial run, then changed the mechanism and trusted it — that is the actual mistake. `repair-products.js` posts serially and verifies each master product against two app-side reads, which closed the gap to exactly 5000.
- **Master product names are not unique, so a resumed run duplicates.** The seeder only wrote its state every five products, so an interrupt lost the id mapping and the next run created the record again. It now looks for an existing product by name, reuses the lowest id, and saves the id **before** any variant work.
- **A "already taken" UPC means the variant exists** — that is resume noise, not a failure, and is now counted as done.
- **The session expires mid-run and the failure is silent.** After about an hour the approval step read the queue, got a non-JSON reply, and reported "queue empty" while 2702 variants sat waiting. Long-running scripts now re-authenticate when a read stops returning JSON.
- **`POST /admin/fetch-master-products` returns the dashboard's sales summary, with HTTP 200, if the XSRF header is missing.** Not an error — just the wrong data, which looks like "no results".

---

## Session 14 — Categories

**Basis:** Building `pages/admin/CategoryPage.js` and `tests/admin/add-category.spec.js` (23 cases, 21 green with two expected-failures covering #70 and #72), seeding a mixed-depth taxonomy of 1750 nodes, and then assigning those categories across the 254 master products.

### How the module works

| | |
|---|---|
| Tree | `/admin/categories` — a **tree**, not a grid: no `thead`/`tbody`, no pager |
| Read it | `GET /admin/fetch-categories` returns the whole tree **nested** in one request |
| Create root | `/admin/categories/create` |
| Create child | `/admin/categories/create/<parentId>` — **the parent is in the URL, not the form** |
| Create | `POST /admin/categories` with `parent_category_id` |

**Form:** Name\*, Code, Stock Age Threshold\* (**pre-filled with 60**), Description (rich text), Status? (defaults ON), Available in E-commerce? (defaults OFF), three image uploads.

**Validation is sound:** Name required, trimmed, max 255; threshold must be an integer of at least 1. The pre-filled threshold is easy to mistake for the field being optional — clearing it gives "This Stock Age Threshold is required."

**Nesting is not capped at three levels.** A fourth level was created successfully, which matches the intended design that any subcategory may have its own.

### What was seeded

The tree went from **42 to 1792** nodes (+1750): 59 new roots, 335 level-2, 1356 level-3. Measured from the tree, root branches end at depth 1/2/3/4+ in the proportion **19/22/31/1** — the mix of standalone, two-level and three-level categories that was asked for. Level-3 names are drawn from vocabulary already in the system: the materials, fits, occasions and tiers behind the seeded tags and attribute options, giving paths like `Womens › Womens Dresses › Womens Dresses Cotton`.

### Categories assigned to products

All **254 master products** were updated to carry their whole branch plus the broad category they already had — 104 products on four categories, 150 on three, **174 distinct categories in use**, none left on a single category. Watches, jewellery, beauty and home stop at level 2 deliberately, because a fabric leaf on a watch ("Fine Jewellery Rings Cashmere") is data that contradicts itself. Verified from the app, with vendor, department, UOM, brand, variant template and tax category all intact afterwards and variant counts unchanged.

---

### Issue #70 — A category name must be unique across the whole tree, not within its parent

**Module:** Categories – Add Category (`/admin/categories/create`)
**Type:** Design limitation / Data modelling
**Severity:** Medium
**Steps to Reproduce:**
1. Create a category `Mens` and a category `Womens`.
2. Add a subcategory `Shirts` under `Mens`.
3. Add a subcategory `Shirts` under `Womens`.
**Expected Behavior:** In a hierarchy, a child name should only need to be unique among its siblings — `Mens › Shirts` and `Womens › Shirts` are both ordinary retail categories.
**Actual Behavior:** The second is refused with "The name has already been taken."
**Evidence:** The same name was accepted under one parent, then refused **under a different parent** and again **at top level**. Covered by `TC-CAT-014`, marked `test.fail()`.
**Notes/Assumptions:** This is a real constraint rather than a crash, but it forces every name in a large taxonomy to be branch-qualified — which is why all 1750 seeded categories read `Womens Dresses Cotton` rather than plain `Cotton` nested three deep. Worth confirming whether the uniqueness index was meant to be scoped to `parent_category_id`.

---

### Issue #71 — The subcategory form never says which parent it belongs to

**Module:** Categories – Add Category (`/admin/categories/create/<parentId>`)
**Type:** UX
**Severity:** Medium
**Steps to Reproduce:**
1. On the Categories tree, use a node's add-subcategory control.
2. Read the form.
**Expected Behavior:** The form states what it is creating a child of — a heading like "Add Subcategory to Womens", or the parent shown as a read-only field.
**Actual Behavior:** The heading reads **"Add Category"** and the parent is never named anywhere on the screen. `/create` and `/create/<parentId>` are visually identical.
**Evidence:** Opened `/admin/categories/create/806` whose parent was `QA Cat Top …`; the parent name appears nowhere in the page text. Covered by `TC-CAT-015`, marked `test.fail()`.
**Notes/Assumptions:** The only thing distinguishing a root from a child is a URL segment, so a mis-click or a stale tab files a category in the wrong branch with no warning and no confirmation step. Compounded by #72: because the draft is shared between the two forms, a half-typed root category reappears pre-filled on a subcategory form, making a wrong-parent save easy.

---

### Issue #72 — The Add Category form restores an abandoned draft, and shares it with the subcategory form

**Module:** Categories – Add Category
**Type:** Data Integrity / UX
**Severity:** Medium
**Steps to Reproduce:**
1. Open `/admin/categories/create` and type something into **Name**. Do not submit.
2. Navigate to the Categories tree.
3. Open any **add subcategory** form from a node.
**Expected Behavior:** A new create form opens empty, and a subcategory form certainly does not inherit a root category's abandoned input.
**Actual Behavior:** The Name reappears on both forms. The draft is stored under the localStorage key **`category`** and survives in-app navigation, a hard reload **and a new tab**.
**Evidence:** Typed `DRAFT-PROBE-…` into Name at `/create`, then opened `/create/237` — the field still read `DRAFT-PROBE-…`. localStorage keys: `admin_recently_visited_page`, **`category`**, `permissions`. Covered by `TC-CAT-020` and `TC-CAT-023`, both `test.fail()`.
**Notes/Assumptions:** **This is the fifth module with this defect** — Templates (`template`, #58), Seasons (`season`, #62), Departments (`department`, #64), Unit of Measures (`unitOfMeasure`, #65) and now Categories. Tags remains the only create form in the admin that stores nothing, so a working reference implementation exists in this codebase. Two details make this one worse than the others: the key is written **only once something is typed**, so a pristine form looks clean and the defect hides from a casual check — I initially reported this form as the clean counter-example and was wrong — and the draft crosses between the root and subcategory forms, which interacts badly with #71.

---

## Session 14 — automation notes, not product defects

- **A pristine form is not evidence of no draft.** The `category` key appears only after the first keystroke. Checking an untouched form and concluding "no leak" is exactly how I got #72 wrong, and it was the test suite — not the probe — that caught it. **Check for a draft after typing, not before.**
- **One defect produced two red tests.** `TC-CAT-007` (whitespace-only name) failed because the leaked draft supplied a real name instead of spaces, so no error appeared. When two unrelated-looking tests fail together, look for a shared cause before treating them as separate.
- **A name can resolve to the wrong node.** `Handbags` exists twice: as a pre-existing level-2 leaf and as a seeded root — which was skipped precisely because the name was taken (#70). Taking the first match gave a childless node and silently collapsed 21 products to one category. Name lookups now prefer a node that actually has children.
- **`waitForURL` on the dashboard needs `waitUntil: 'commit'`.** The dashboard fires a dozen `get-operational-*` requests, so waiting for `load` times out at 90s on a slow QA box and every script fails at login.
