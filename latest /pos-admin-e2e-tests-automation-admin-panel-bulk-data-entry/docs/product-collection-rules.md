# Product Collection — Rule Builder Mapping (Phase 1)

**Module:** Inventory → Product Collection
**Explored:** 2026-07-24 (live QA env `posqa.artisanscloud.com.my`)
**Status:** Phase 1 mapping for review. **No tests written yet** (per instruction).

## URLs (note the inconsistent singular/plural naming)
| Purpose | URL |
|---|---|
| List | `/admin/product-collection` |
| Create form | `/admin/product-collection-create` |
| Save (POST) | `/admin/product-collections-store` |
| Edit | `/admin/product-collections/{id}/edit` |
| Members view | *(no URL)* — click the **Items** count on a list row → **"Selected Products"** modal |

## Create form structure
- **Name*** — free text (the collection name; input `name="name"`)
- **Logical Connector Type*** — dropdown: **`And`**, **`Or`** — a **single, collection-wide** connector
- **Available Online** — toggle (collection-level)
- **Filter Type*** — dropdown (15 options, below); selecting one reveals that filter's operator/value controls
- Buttons: **Add New Filter Rule Tier**, **Remove Rule**, **Clear Form**, **Cancel**, **Create Collection**

---

## 1–2. Filter Type × Operator × Value matrix

Operator dropdown (when present) is labelled **"Select Condition Operator"**.

| # | Filter Type | Operators (exact, in order) | Value control | Value source | Operator changes value input? | Notes / issues |
|---|---|---|---|---|---|---|
| 1 | **Name** | `Contains`, `Equal` | free text (`Enter Product Name`) | — | No | No *starts with* / *ends with* (**#24**) |
| 2 | **Category** | *(none)* | multi-select `Select Categories` | live categories | — | Implicit "is any of"; no negation (**#27**) |
| 3 | **Department** | *(none)* | multi-select `Select Departments` | live departments | — | as above |
| 4 | **Brand** | *(none)* | multi-select `Select Brands` | live brands | — | Live list polluted: `1,2,3,4,ddajnkc,ddhd` (**#34**) |
| 5 | **Tag** | *(none)* | multi-select `Select Tags` | live tags | — | Polluted: `H&M<` etc. (**#34**) |
| 6 | **Price** | `Less Than`, `Greater Than`, `Equal` | numeric (`Enter Enter Price`) | — | No | No `>=` / `<=` / `between` (**#25**); doubled "Enter" label (**#31**) |
| 7 | **Type** | *(none)* | multi-select `Select Types` | live product types (Regular Product, Special Order, Custom Order, Postage Cost, Assembly Product, Serial Product, Service) | — | Implicit "any of" |
| 8 | **Is Available In Pos** | *(none)* | single-select `Select Is Available`: `Yes` / `No` | — | — | Boolean-as-dropdown |
| 9 | **Is Available In Ecommerce** | *(none)* | single-select `Yes` / `No` | — | — | as above |
| 10 | **Created By** | `Less Than`, `Greater Than`, `Equal` | **date picker** (`Select Date`) | — | No | **Mislabelled** — filters by a **date**, not a user (**#30**) |
| 11 | **Sale Unit Sold** | `Less Than`, `Greater Than`, `Equal` | numeric (`Enter Enter Sold Unit`) | — | No | Aggregate; **no date window** (**#28**); doubled label (**#31**) |
| 12 | **Sale Amount** | `Less Than`, `Greater Than`, `Equal` | numeric (`Enter Enter Sale`) | — | No | Aggregate; **no date window** (**#28**) |
| 13 | **Order Unit Sold** | **(none rendered)** | **(none rendered)** | — | — | **Broken — no operator or value control appears** (**#29**) |
| 14 | **Order Amount** | `Less Than`, `Greater Than`, `Equal` | numeric (`Enter Enter Order`) | — | No | Aggregate; **no date window** (**#28**) |
| 15 | **Attributes** | *(none)* | two multi-selects: `Select Attribute` + `Select Values` | live attributes/values | Values populate after Attribute chosen | Attribute list polluted with internal-id names (`Color_26`, `RAM_3`, `SIZE_36`…) (**#34**) |

### Value-input observations
- **No two-field ("between") controls** exist anywhere — numeric filters take a single value.
- **No "is empty" / "is not empty"** operators exist on any filter (**#26**).
- Live-populated dropdowns (Brand/Category/Department/Tag/Type/Attributes) **are** driven by real system data.
- **Aggregate filters (Sale Unit Sold, Sale Amount, Order Amount) have NO date/period selector** — the metric is **all-time**, with no way to scope a window (**#28**). *Order Unit Sold* renders nothing at all (**#29**).

---

## 3. Tiers & logic model
- **"Add New Filter Rule Tier"** adds another single-condition row (a second **Filter Type** dropdown appears). **Verified:** 1 → 2 Filter Type dropdowns.
- **One condition per tier.** There is **no** "add condition within a tier" control — only add/remove whole tiers ("Remove Rule").
- **Connector is global.** After adding a tier there is still exactly **one** `Logical Connector Type` dropdown. So **all** tiers are joined by a single `And` **or** single `Or`.
- ⇒ **Cannot mix AND and OR**, **no per-tier connector**, **no nesting** (**#32**). This materially limits Phase 4 (mixed AND/OR precedence, nested tiers) — those scenarios are **not expressible** in this UI.

## 4. Evaluation model — **SNAPSHOT (not live)**
- On save, membership is computed immediately: the list row shows **Items** (matched count), **Pending Products**, **Last Sync**.
- **Verified snapshot:** collection `Brand=Adidas AND Category=Footwear` showed **Items = 2**. I then created a **new** product matching that rule → the count **stayed at 2** (immediately, on reload, and after a delay). The new match did **not** auto-join.
- **No manual recalculate/sync:** the row kebab exposes only **Edit** and **Delete**. `Last Sync` was `N/A` and no user-triggerable refresh was found (**#33**).
- **No pre-save preview:** the create form shows no "matching products" count before saving.
- **Members ARE viewable:** clicking the **Items** count opens a **"Selected Products"** modal listing the member products — this is the surface Phase 3 assertions will read.
- **Reopen works:** the edit page repopulates every condition/operator/value exactly (connector, Brand→Adidas, Category→Footwear all reloaded correctly).

---

## Issues found in Phase 1 (appended to `issues-report.md` as #24–#34)
| # | Severity | One-line |
|---|---|---|
| 24 | Medium | Name filter lacks *starts with* / *ends with* (only Contains/Equal) |
| 25 | Medium | Numeric filters lack `>=`, `<=`, `between` (only Less/Greater/Equal) |
| 26 | Low | No *is empty* / *is not empty* operators anywhere |
| 27 | Medium | Multi-select filters have no *is none of* (negation) |
| 28 | High | Aggregate filters (Sale/Order) have **no date-range control** — all-time only |
| 29 | High | **Order Unit Sold** renders no operator/value — filter is non-functional |
| 30 | High | **Created By** filters by a **date**, not a user (operator/label mismatch) |
| 31 | Low | Value placeholders show doubled text ("Enter Enter Price") |
| 32 | Medium | Only one global And/Or connector — no mixed logic, no per-tier connector, no nesting |
| 33 | High | Membership is a stale snapshot; new matching product not added; no manual sync |
| 34 | Low | Brand/Tag/Attribute reference lists polluted with junk/internal-id values |
| 35 | Medium | Name **Equal** on the exact master product name returns 0 (Contains works) |

---

## Phase 2 — Seed data (CREATED)

**Critical prerequisite discovered:** a collection only ever contains products that have an
**approved variant**. A bare master product never matches, even when its Brand/Category fit
(verified: an Adidas/Footwear master product with no variant was excluded from a freshly
computed `Brand=Adidas AND Category=Footwear` collection). Every seed product below therefore
has **one approved variant** (Black / One Size / Faux Fur Comfort / Classic) carrying the price.

Also note: **Price, POS/Ecommerce availability and Tags are NOT master-product fields** — the
master product form/list expose only Name, Code, Brand, Category, Department, Type, Template.
Price lives on the **variant** (`retail_price`), which is what the collection `Price` filter reads
(confirmed by PCOL-07/08/09 boundary results).

**Shared name token:** `ZZPC1784876255857` — used with a `Name Contains <token>` clause to isolate
the controlled set from the noisy live catalog so exact membership can be asserted.

| Product name | Brand | Category | Type | Variant price |
|---|---|---|---|---|
| `ZZPC1784876255857 Alpha Watch` | Adidas | Footwear | Regular Product | **100** |
| `ZZPC1784876255857 Gamma Sneaker` | Adidas | Footwear | **Special Order** | **500** |
| `ZZPC1784876255857 Delta Watch` | Gucci | Bags & Accessories | Regular Product | **500.01** |
| `ZZPC1784876255857 Beta Bag` | Gucci | Bags & Accessories | Regular Product | **1000** |

**Coverage rationale:** 2 brands × 2 categories; both a Regular and a Special Order type; price
boundary set **100 / 500 / 500.01 / 1000** so `Greater Than 500` must exclude 500 and include
500.01; two names containing "Watch" (Alpha, Delta) vs two that don't (Beta, Gamma) to prove
`Contains` is a real substring match.

**Aggregate filters:** sales/order history cannot be seeded through the admin UI, and the filters
expose **no date window** (#28) while **Order Unit Sold renders no controls at all** (#29). These
four filters are therefore **not covered by assertions** and are logged as testability gaps rather
than tested superficially.

**Not covered (capability gaps, not test omissions):** starts-with/ends-with (#24), `>=`/`<=`/
`between` (#25), is-empty/is-not-empty (#26), is-none-of (#27), mixed AND/OR + nesting (#32),
and POS/Ecommerce + Tag filters (attributes are not settable on the master product, so no
controlled match/non-match pair could be seeded).

---

## Phase 3–6 results (`tests/admin/product-collection.spec.js`)

**16 passed / 0 unexpected failures.** Every test asserts **exact membership** — count **plus**
presence **plus** absence — never mere presence.

| Test | Rule | Expected members | Result |
|---|---|---|---|
| PCOL-01 | Name Contains token | all 4 seeds | ✅ |
| PCOL-02 | Name **Equal** exact master name | Alpha only | 🟡 expected-fail (**#35** — returns 0) |
| PCOL-03 | Contains token AND Contains "Watch" | Alpha, Delta | ✅ |
| PCOL-04 | + Brand=Adidas | Alpha, Gamma | ✅ |
| PCOL-05 | + Category=Bags & Accessories | Beta, Delta | ✅ |
| PCOL-06 | + Type=Special Order | Gamma | ✅ |
| PCOL-07 | + Price **> 500** | Delta(500.01), Beta(1000); **500 excluded** | ✅ boundary |
| PCOL-08 | + Price **= 500** | Gamma | ✅ |
| PCOL-09 | + Price **< 500** | Alpha(100) | ✅ |
| PCOL-10 | **OR** of two Name-contains | union (Alpha, Delta) | ✅ |
| PCOL-11 | **AND** Brand=Gucci & Category=Bags | intersection (Beta, Delta) | ✅ |
| PCOL-12 | Contradiction Price >1000 AND <100 | empty, no error | ✅ |
| PCOL-13 | Reopen saved rule | reloads exactly | ✅ |
| PCOL-14 | No collection name | blocked + validation error | ✅ |
| PCOL-15 | Blank filter value | blocked | ✅ |

**Evaluation model answer: SNAPSHOT.** Membership is materialised at save; a newly created
matching product did **not** join an existing collection (Items stayed 2 across reload + delay),
`Last Sync` = `N/A`, and the row kebab offers only Edit/Delete — **no manual recalculate** (#33).
