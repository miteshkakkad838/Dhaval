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
