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

**Issue #:** 17
**Module:** Product Variant – Manage Variants list
**Type:** UI-UX (originally filed Functional/Data Integrity — **CORRECTED, see below**)
**Severity:** ~~Critical~~ → **Low** (downgraded)
**Status:** ✅ **NOT A DEFECT — intended approval workflow** (clarified by product owner, 2026-06-30).
**Steps to Reproduce:**
1. Add a product variant (select all 4 required attributes, Generate UPC, set a retail price, Submit).
2. Observe the success toast and redirect to `/admin/product-variants/{id}`; the list shows zero rows.
**Expected Behavior (original assumption):** A created variant appears immediately in the Manage Variants list.
**Actual Behavior (correct, intended):** A new variant first enters **"Products Pending Approval"** (`/admin/draft-products`). It only appears in Manage Variants **after it is approved** (tick the row → "Approve (N)" → alertify "Yes" → toast "Product approved successfully."). I verified the full path: the created variant is present in `/admin/draft-products`, and after approval it appears in Manage Variants ("Showing 1–1 of 1 entries", UPC found).
**Evidence:** Variant present in `/admin/draft-products` ("Showing 1–10 of 21 entries", UPC matched); approval toast "Product approved successfully."; subsequently `listContains(upc) === true` in Manage Variants. Automated end-to-end in test **PV-006**.
**Notes/Assumptions:** Reclassified from Critical to a **Low UX** observation. The only residual concern is **feedback**: the create success toast says *"Product added successfully."* with **no mention that the variant is pending approval**, and the Manage Variants list shows "0 of 0" with no hint that the item is waiting in the approval queue. Consider a clearer post-create message (e.g. "submitted for approval") or a pending indicator. (I originally filed this as a critical bug because the UI gave no indication an approval step existed — that lack of signalling is the remaining, minor issue.)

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
