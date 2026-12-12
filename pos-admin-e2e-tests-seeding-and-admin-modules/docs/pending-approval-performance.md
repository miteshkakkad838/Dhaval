# Products Pending Approval — load-time investigation

**Client report:** "Inventory → Products Pending Approval sometimes takes more than 4 minutes to load, even when there are no products in the list."
**Date:** 2026-09-15 · **Environment:** `https://posqa.artisanscloud.com.my` (QA) · **Account:** the suite's `.env` account (Riya, EMP001)
**Page:** `/admin/draft-products` (Inertia `draft_products/Index`) · **List API:** `GET /admin/fetch-draft-products`
**Method:** Playwright scripts (Chromium, Firefox, WebKit) + direct API calls. **Read-only** — nothing was approved, deleted or edited.
**Times:** IST. Regression spec: `tests/admin/products-pending-approval.spec.js`. Issues: `issues-report.md` Session 5 (#41–#50).

> **Re-tested 2026-09-17 after the report went to the dev team — see §0. Nothing has changed on QA: the front-end build is byte-identical and all 12 defect checks still fail.**

---

## 0. Re-test — 2026-09-17 (12:45–13:30 IST)

The report was shared with the dev team; this run checks whether the concerns were addressed, and whether anything regressed. Same account, same read-only method, same scripts.

### 0.1 Verdict

| | Result |
|---|---|
| **Fixed** | **0 of 10** issues (#41–#50) |
| **Still reproducing** | **10 of 10** — 12 of 12 automated defect checks fail at the same assertions |
| **Regressed / new defects** | **None found** |
| **Performance** | Same or **better** than 15 Sep — QA was quieter (see §0.4) |

**No new build has reached QA.** The page's JavaScript bundles are byte-identical to 15 Sep (Vite renames a file whenever its content changes, so identical names *and* identical MD5s prove the code is unchanged):

| Bundle | 15 Sep | 17 Sep |
|---|---|---|
| `Index-BD2vXNnv.js` (the page) | `4da53eb8…` | `4da53eb8…` identical |
| `JTable-u-0AFckX.js` (the list table — #41, #43, #46) | `749f2d1f…` | `749f2d1f…` identical |
| `JSimpleTable-BLQEdGAk.js` | `82089ef5…` | `82089ef5…` identical |
| `ProductListFilters-DXAo1_7g.js` (#47) | `86c8bdbc…` | `86c8bdbc…` identical |
| `AttributesFilters-BzVeDa6G.js` | `caa27ca5…` | `caa27ca5…` identical |
| `CategoryHierarchyFilter-SBnlVeSM.js` | `0c540e45…` | `0c540e45…` identical |

The error-swallowing line behind #41 is still exactly:

```js
.catch(e => { if (e.message === `canceled`) { N.isDataFetching = !0; return } N.isDataFetching = !1 })
```

The server side is unchanged too: every API case returned the same status and the same row count as on 15 Sep (285 timed calls, plus 15 follow-ups — **no case changed**).

### 0.2 Issue-by-issue status

| # | Issue | Re-test 17 Sep | Evidence |
|---|---|---|---|
| 41 | Failed request shown as "No records to show" | **Still broken** | 7 failure types (500, 504, 419, 401, 429, connection reset, login HTML) → all "No records to show", `visibleErrors = 0`; Wi-Fi drop still leaves it empty with no retry |
| 42 | Session expiry → empty list, no redirect | **Still broken** | Real server 401 → empty table under footer "Showing 1–1 of 1 entries" |
| 43 | No loading timeout or message | **Still broken** | 90 s stall: 10 placeholder rows at 10 s / 30 s / 60 s / 89 s, no message, rows only at 100 s |
| 44 | `per_page=-1`, unknown `sort_by`, one-value `date_range` → HTTP 500 | **Still broken** | C10, C19, F06 all 500 again (5/5 calls each) |
| 45 | `%` / `_` match every product | **Still broken** | C26, C27 → `total_records` 1 of 1 |
| 46 | Footer "Showing 1–0 of 0 entries" | **Still broken** | B01 ×3, all empty-result filters |
| 47 | Filters panel re-queries the list | **Still broken** | Opening Filters fired `…&product_sync_type_id=1` again |
| 48 | Employee filter uses the wrong id | **Still broken** | employee id 258 → 0 rows; admin id 43 → 1 row |
| 49 | Sync Status + Product Collection filters ignored | **Still broken** | Sync 2/3/4/5/99 and collection 99999999 all return the same product |
| 50 | Page weight and dashboard analytics | **Still broken, contention worse today** | 561 KB document (533 KB route table), 105 JS files, 611 KB cold load; list during the dashboard's 20-call burst **2.40 s vs 0.51 s idle = 4.7×** (15 Sep: 2.3×) |

### 0.3 Regression check — everything re-run

| Group | 15 Sep | 17 Sep | Change |
|---|---|---|---|
| List API, all 285 parameter calls | p50 504 ms · p90 552 ms | p50 492 ms · p90 542 ms | same |
| Empty result vs one row (case medians) | 466 ms vs 514 ms | 455 ms vs 505 ms | same — empty is still not cheaper |
| A1 cold load, direct URL | 2.7 s | 2.6 s | same |
| A2 menu right after login | 7.2 s | 5.4 s | faster |
| A3 menu after dashboard settled | 4.6 s | 2.8 s | faster |
| A4 reload · A5 repeat visit · A6 Back | 3.0 · 1.8 · 1.2 s | 1.6 · 1.2 · 0.8 s | faster |
| A7 new tab · A8 cache disabled | 2.9 · 3.5 s | 1.8 · 2.0 s | faster |
| A9 Firefox · A10 WebKit | 10.2 · 3.2 s | 3.2 · 4.7 s | Firefox faster (15 Sep was a low-memory laptop) |
| Search, sort, page size, filters, Reset, Select All | 0.6–3.9 s | 0.9–2.5 s | same |
| 2 minutes idle on the page | 0 calls, heap flat | 0 calls, heap flat (28 MB) | same |
| Fast 3G · Slow 3G · CPU 6× | 8.0 · 27.8 · 7.5 s | 9.7 · 28.2 · 9.8 s | same |
| 1 / 5 / 10 / 20 parallel list calls | 0.56 / 0.77 / 0.86 / 0.97 s | 0.50 / 0.64 / 0.98 / 1.08 s | same |
| Inventory menu page ×30 | 0 failures | 0 failures | same |
| Rate limit budget | untouched (300) | untouched (300) | same |

No new defect appeared in any of these.

### 0.4 Environment note

QA was **quieter** on 17 Sep than on 15 Sep, so this comparison is fair or generous to the app: the sampler (list call every 20 s for 30 minutes) measured p50 531 ms / max 2.9 s, against p50 741 ms / max 5.9 s on 15 Sep. The laptop was mains-powered throughout and did not enter standby, so no run needed the "LOCAL" exclusion that applied on 15 Sep — except that RAM stayed tight (~0.4 GB free), so the multi-user and multi-tab UI cases (E3/E4) were skipped rather than re-measured; their API-level equivalent (E1, 20 parallel) was run instead.

### 0.5 What to ask the dev team

1. **Was a fix deployed anywhere?** Nothing changed on `posqa`. If they deployed to a different environment, point this suite at it (`BASE_URL` in `.env`) and the whole re-test re-runs in about 40 minutes.
2. The production checks in §4 are still open and unanswered — they are what settles the client's 4-minute report.
3. #41 and #43 remain the highest-value fix: they are a handful of lines in one shared component (`JTable`), and until they land, any production stall will keep being reported as "the page is empty".

---

## 1. Short answer

1. **The 4-minute load did not reproduce on QA.** 92 real page loads, 30 in-page reloads (search/sort/filter) and ~700 list-API calls over ~2.5 hours, across every entry path, filter, sort, page size, three browsers, throttled network/CPU and concurrent users. Slowest list API call: **7.3 s**. Slowest page load: **38.9 s**, and that one happened while the test laptop was running out of battery and memory (see §6). A normal load is **1–4.5 s**; the list API itself is **~0.5 s**.
2. **The page turns any slow or failed server response into exactly what the client describes.** While the list request is pending the table shows placeholder rows indefinitely — no timeout, no message. When the request fails (500, 504 gateway timeout, 419/401 expired session, 429, dropped connection) the table shows **"No records to show"** with no error. So "4 minutes, then an empty list" is what a user sees if the server or proxy stalls and finally times out — the list may not be empty at all. Confirmed by fault injection and, for session expiry, on the real server. (#41, #42, #43)
3. **An empty list is not cheaper to load.** An empty result costs the same as a non-empty one (median 466 ms vs 514 ms across the API matrix): the work is in the query, not in the rows returned. On production data volumes that fixed cost is the first thing to measure.
4. Along the way: 3 inputs that crash the API with HTTP 500, 3 filters that don't work, and several UI defects — listed in §5.

**What production needs to confirm** (can't be seen from QA): see §4.

---

## 2. How the page loads

| Step | What happens | Measured on QA |
|---|---|---|
| Document | `GET /admin/draft-products` — 561 KB HTML, of which **533 KB is the app's full route table (Ziggy)** embedded in every page; page props are only 26 KB | 0.4–0.9 s |
| Assets | ~120 requests, **105 JavaScript files**, ~610 KB transferred with cache disabled | cached after first visit |
| List | JTable mounts and calls `fetch-draft-products?per_page=10&page=1&sort_direction=desc` once | 0.45–0.6 s typical |
| Side calls | `fetch-notifications`, `fetch-read-notifications`, and `get-current-date-time` **twice** | ~0.3 s each |
| Modal | Unread-notifications modal auto-opens and blocks clicks (existing issue #1) | — |

States of the table: **loading** = `tr.jtable__skeleton-row` × per_page · **empty** = "No records to show" · **rows**.
Response shape: `{"total_records": n, "data": [...]}` (1 pending product on QA during testing).

When a user comes from the **dashboard**, the dashboard fires **20 analytics calls + 4 others ~2 s after it renders**. If the user moves on within that window, the browser cancels them but the server still runs them — the list request then competes with them (§3 group E).

---

## 3. Scenarios and results

Verdict key: **OK** = behaves correctly and fast · **DEFECT** = issue raised · **LOCAL** = result invalidated by the test machine · **NR** = not reproduced.

### A. Reaching the page (Chromium unless noted)

| ID | Scenario | Runs | UI settled (median / max) | List API (median / max) | Verdict |
|---|---|---|---|---|---|
| A1 | Fresh login → dashboard settled → direct URL | 5 | 2.7 s / 3.0 s | 1.5 s / 1.6 s | OK |
| A2 | Inventory menu → Products Pending Approval **immediately after login** (dashboard analytics running) | 3 (+2 driver errors: modal) | 7.2 s / 8.0 s ¹ | 0.44 s / 0.46 s | OK |
| A3 | Same menu path after the dashboard settled | 5 | 4.6 s / 9.1 s ¹ | 0.48 s / 1.0 s | OK |
| A4 | Browser reload (F5) on the page | 10 | 3.0 s / 4.3 s | — ² | OK |
| A5 | Repeat visits from the Inventory menu, same session | 9 (+1 menu not rendered) | 1.8 s / 3.0 s | 0.27 s / 0.62 s | OK |
| A6 | Browser Back to the page | 5 | 1.2 s / 1.7 s | 0.26 s / 0.49 s | OK |
| A7 | Open in a new tab, same session | 5 | 2.9 s / 4.2 s | 0.21 s / 0.87 s | OK |
| A8 | Hard reload, browser cache disabled | 5 | 3.5 s / 4.5 s | 0.47 s / 0.70 s | OK |
| A9 | **Firefox**: fresh login → direct URL | 3 | 10.2 s / 16.0 s | 0.72 s / 0.74 s | LOCAL ³ |
| A10 | **WebKit (Safari engine)**: fresh login → direct URL | 3 | 3.2 s / 3.4 s | 0.22 s / 0.24 s | OK |
| E6 | Inventory menu page visited 30× (chasing the A5 miss) | 30 | 0.40 s / 1.6 s | — | NR (30/30 rendered) |

¹ includes up to 4 s the script waits to close the notifications modal. ² A4's API timing used a method later found unreliable; UI times are valid. ³ first two Firefox runs coincided with a low-memory condition on the test laptop; third run 2.6 s.

### B. Using the page

| ID | Scenario | UI settled | List API | Calls fired | Verdict |
|---|---|---|---|---|---|
| B01 | Search with no match → empty list (×3) | 1.6–2.0 s (incl. 1 s debounce) | 0.48–0.50 s | 1 each | OK — footer DEFECT #46 |
| B02 | Search matching the product (×3) | 2.1–2.6 s | 0.56–0.69 s | 1 each | OK |
| B03 | Clear search | 2.0 s | 0.55 s | 1 | OK |
| B04 | Type "Batch" one key at a time | 2.9 s | 0.90 s | **1** (debounce works) | OK |
| B04b | Type, pause 1.2 s, type again | 1.9 s | 0.52 s | 1 | OK |
| B05 | Per page 25 / 50 / 100 / 10 | 1.1–1.7 s | 0.54–0.69 s | 1 each | OK |
| B05b | Per page switched 10→25→50→100 rapidly | 3.9 s | 0.56 s | 3, last one wins | OK |
| B06 | Sort by Name / Code / UPC / Article Number, asc + desc | 0.6–1.6 s | 0.50–0.56 s | 1 each | OK |
| B07 | Open Filters panel (no filter changed) | 1.4 s | 0.54 s | **1 extra list call** + categories | DEFECT #47 |
| B08–B12 | Type = Service / Regular · Batch = Has / No · Sync Status | 0.9–1.3 s | 0.45–0.64 s | 1 each | OK (filters stack) |
| B13 | Date Range 1st → 15th (sends `date_range[]=…&date_range[]=…`) | 2.2 s | 0.51 s | 1 | OK |
| B15 | Reset Filters | 2.5 s | 1.07 s | 1 (sends `status=`) | OK |
| B16 | Select All → `get-draft-product-ids` | — | 0.48 s | — | OK |
| B18 | Leave the page idle 2 minutes | — | — | **0** background calls; memory 33 MB → 33 MB | OK |

### C. List API matrix (5 calls each, sequential)

All 57 parameter cases answered in **0.43–0.55 s median**. Result size doesn't change the cost.

| Group | Cases | Median | Result |
|---|---|---|---|
| Baseline, no params, per_page 25/50/100/100000 | C01–C05, C08 | 0.50–0.53 s | OK (per_page=100000 accepted — not offered by UI) |
| page=2, page=9999 (beyond last page) | C06–C07 | 0.46–0.47 s | OK, empty |
| **per_page=-1** | C10 | 0.53 s | **HTTP 500** — DEFECT #44 |
| per_page=0 | C09 | 0.53 s | accepted, returns rows (should be 422) — #44 |
| per_page=abc | C11 | 0.43 s | 422 OK |
| Sort by name/code/upc/article_number/created_at/retail_price | C12–C18 | 0.50–0.54 s | OK |
| **sort_by=not_a_column** | C19 | 0.52 s | **HTTP 500** — DEFECT #44 |
| sort_direction=sideways | C20 | 0.54 s | accepted silently |
| Search: no match, name, UPC, price "0", single char, quote, 500 chars, unicode | C21–C25, C28–C30 | 0.46–0.55 s | OK |
| **Search "%" and "_"** | C26–C27 | 0.51–0.52 s | **match every product** — DEFECT #45 |
| **Employee filter with the creator's employee id (258)** | C31 | 0.46 s | **0 results** (row stores admin id 43) — DEFECT #48 |
| Batch has/no/all, Type 1/7, Brand, Category, Article number, Attributes, Department, Color, Size, Style, Tag | C33–C53 | 0.45–0.55 s | OK |
| **Sync Status 2, 3, 4, 5, 99** | C38–C40, F07–F11 | 0.54–1.0 s | **same product for every value** — DEFECT #49 |
| **Product Collection id 99999999 (doesn't exist)** | F12 | 0.53 s | **returns the product** — DEFECT #49 |
| Date range (array format): inclusive, same-day, after, reversed | F01–F05 | 0.55–1.9 s | OK |
| **Date range with one value** | F06 | 0.70 s | **HTTP 500** — DEFECT #44 |
| All filters combined → empty | C57 | 0.47 s | OK |
| Reference: Master Products list (95 rows), Supplier Catalog (48 rows, 43 KB) | R01–R02 | 0.46–0.65 s | same cost as this list |
| Reference: `get-current-date-time` (simplest call) | R08 | 0.28 s | ≈ network floor |

### D. Failure and degraded conditions

| ID | Condition (how) | What the user sees | Verdict |
|---|---|---|---|
| D01 | List API answers after **90 s** (browser-side delay) | 10 placeholder rows for the full 90 s, footer "Showing 1– of entries", no message, no timeout, no retry; rows appear at 90 s | DEFECT #43 |
| D02 | HTTP 500 | **"No records to show"**, no error | DEFECT #41 |
| D03 | 504 Gateway Time-out (nginx HTML) | **"No records to show"** | DEFECT #41 |
| D04 | 419 Page Expired | **"No records to show"** | DEFECT #41 |
| D05 | 401 Unauthenticated | **"No records to show"** | DEFECT #41 |
| D06 | 429 Too Many Requests | **"No records to show"** | DEFECT #41 |
| D07 | Connection reset | **"No records to show"** | DEFECT #41 |
| D08 | 200 with the login page HTML (what a session-expiry redirect gives axios) | **"No records to show"**, footer "Showing 1–10 of entries" | DEFECT #41 |
| D09 | **Real server:** session expires while the page is open, user searches | API 401 → **"No records to show"** + footer still "Showing 1–1 of 1 entries"; no redirect to login | DEFECT #42 |
| D10 | Real server: session expired, user reloads | Redirected to login | OK |
| D11 | Corrupted saved column layout (invalid JSON in localStorage) | Table renders; JS error "Cannot read properties of null (reading 'reverse')" logged | Minor |
| D12 | Stale saved column layout (unknown columns) | Table renders, no error | OK |
| D13 | Fast 3G (emulated), cache disabled | Settled 8.0 s, list API 0.59 s | OK |
| D14 | Slow 3G (2 s RTT, 400 kbps), cache disabled | Settled 27.8 s, list API 2.0 s | OK (shell-heavy) |
| D15 | CPU slowed 6× | Settled 7.5 s | OK |
| D16 | Wi-Fi drops while searching, then returns | "No records to show"; stays empty after reconnect, no retry | DEFECT #41 |
| — | **Real** degraded network on the test laptop (after standby) | Login 56–81 s, page 11–19 s, list API 0.8–1.9 s | Not the page — see §6 |

### E. Load and concurrency (API-level; capped at 20 parallel on QA)

| ID | Scenario | List API median / p90 / max | Verdict |
|---|---|---|---|
| E1 | 1 request at a time | 0.56 / 0.57 / 0.57 s | baseline |
| E1 | 5 parallel (×3 rounds) | 0.77 / 3.96 / 4.39 s | spikes appear |
| E1 | 10 parallel | 0.86 / 2.27 / 3.20 s | |
| E1 | 20 parallel | 0.97 / 1.71 / 2.49 s | degrades, doesn't collapse |
| E2 | List call during the dashboard's 20-call analytics burst | 1.10 / 1.20 / 1.20 s vs 0.47 s control | **~2.3× slower** |
| E3 | 5 users log in and open the page at the same moment | API 0.47–1.72 s; UI 28–43 s | UI **LOCAL** (laptop out of memory) |
| E4 | 5 tabs, same session, at once | API 0.50–3.04 s; UI 51–53 s | UI **LOCAL** |
| E5 | Rate-limit headers across two sessions | `x-ratelimit-remaining` stayed at 300 | not a factor |

### F. Over time

| Window (IST) | What | Result |
|---|---|---|
| 12:53–13:21 | List API every 20 s + full page load every ~100 s (sampler, clean) | 83 calls: median 0.74 s, p90 1.66 s, **max 5.9 s**; 6 calls over 2 s. 16 page loads: median 4.5 s, max 8.5 s |
| 13:21–13:28 | Same, laptop on battery | max API 7.3 s; one page load **38.9 s** (flagged LOCAL) |
| 14:40–14:50 | Ad-hoc probes | every QA call 3–15× slower (simplest call 1.3–5.3 s) while Google stayed under 0.75 s; laptop had just resumed from standby — **indicative, not proof** of a server slow period |
| 14:53–15:02 | List vs simplest call vs Supplier Catalog vs Google, every 15 s | 34 rounds: list 0.54 s median (max 1.8 s), empty list 0.50 s, simplest call 0.40 s, Supplier Catalog 0.57 s (max 4.1 s), Google 0.09 s — **when QA is slow, every endpoint is slow together** |

---

## 4. Why the client can see "4 minutes, and empty" — ranked

**H1 — A server/proxy stall ending in a timeout, shown as an empty list (most consistent with the evidence).**
The UI has no timeout (D01) and renders any failure as "No records to show" (D02–D09). If the list request hangs until nginx or PHP-FPM gives up, the user watches placeholder rows for exactly that timeout and then sees an empty table. A 4-minute ceiling is typical of such a timeout.
*Check on production:* `fastcgi_read_timeout` / `proxy_read_timeout` (nginx), `request_terminate_timeout` (PHP-FPM), `max_execution_time` (PHP) — is any of them ≈ 240 s? Access log for `/admin/fetch-draft-products` with `request_time` > 60 s and status 499 / 502 / 504.

**H2 — Production data volume.** The query cost doesn't depend on how many rows come back (§1.3). The response carries `match_count` per row (matching active products) and `total_records`, i.e. at least a count plus a per-row lookup against the product catalogue. On QA's small catalogue that's ~0.25 s server time; on a production catalogue it can be many times that.
*Check on production:* slow-query log / `EXPLAIN` for the `fetch-draft-products` query with default params, and with `total_records = 0`.

**H3 — Busy periods on the server.** Everything on QA slows down together when it is busy (§3 F), and the dashboard's analytics burst makes the list ~2.3× slower on QA (E2). Several users logging in around the same time each trigger 24 calls; cancelled browser requests keep running server-side.
*Check on production:* PHP-FPM log for `max_children` reached; CPU / DB load at the times the client reports.

**H4 — Bulk Approve / Delete (not tested).** "Approve (N)" / "Delete (N)" post synchronously with no progress indicator, and the page only reloads the list after the server finishes. Approving many products at once could look like "the page took minutes to load and now it's empty" — because the products were just approved.
*Needs:* permission to approve/delete disposable draft products on QA, or the client's exact steps.

**Ruled out on QA:** browser choice (Chromium/WebKit fine; Firefox slow only under local memory pressure), client network (Slow 3G 28 s), client CPU (6× slower: 7.5 s), browser cache, leaving the page open (no background traffic, no memory growth), duplicate or runaway requests on search/sort/paging, rate limiting.

---

## 5. Defects raised (details in `issues-report.md`)

| # | Severity | One-line |
|---|---|---|
| 41 | High | Any failed list request (500/504/419/401/429/network) is shown as "No records to show"; no retry after reconnect |
| 42 | High | Session expires on the page → search shows an empty list with a contradicting footer; no redirect to login |
| 43 | Medium | No loading timeout or message — placeholder rows stay indefinitely; footer reads "Showing 1– of entries" while loading |
| 44 | Medium | `per_page=-1`, unknown `sort_by`, one-value `date_range` crash the list API with HTTP 500 (`per_page=0` accepted) |
| 45 | Low | Search doesn't escape `%` / `_` — both match every product |
| 46 | Low | Empty result footer reads "Showing 1–0 of 0 entries" |
| 47 | Low | Opening the Filters panel re-queries the list (adds `product_sync_type_id=1`) |
| 48 | Medium | Employee filter never matches: picker sends the employee id, list compares with the creator's admin id |
| 49 | Medium | Sync Status and Product Collection filters are ignored by the list API |
| 50 | Medium | Page weight and wasted server work: 533 KB route table in every page, 105 JS files, dashboard analytics keep running after the user leaves, `get-current-date-time` twice per page |

---

## 6. Test-machine caveats (why some numbers are flagged LOCAL)

The test laptop has **5.8 GB RAM** and ran on battery from 13:21 IST. Windows event log: **Modern Standby 13:28 → 14:23 and again at 14:50**, network disconnected during standby; **low-virtual-memory condition at 14:55** (0.3 GB free). Runs overlapping those times — the 38.9 s sampler load, E3/E4 UI times, the first two Firefox runs, and a login that couldn't render — are excluded from conclusions. None of the API-level results depend on the laptop.

---

## 7. Recommendations

1. **JTable:** render an error state with a Retry button for non-cancel failures; on 401/419 redirect to login; set an axios timeout (e.g. 30 s) with a clear message. Fixes #41–#43 — and makes the next "4-minute" occurrence self-reporting instead of looking like an empty list.
2. **Production diagnostics** for H1–H3 (timeouts, access log, slow-query log, FPM saturation) at the times the client reports.
3. **API validation:** 422 for bad `per_page`, `sort_by` (whitelist), `date_range`; escape LIKE wildcards.
4. **Filters:** fix Employee (compare like with like), Sync Status and Product Collection; don't re-query on opening the panel.
5. **Page weight:** limit the Ziggy route list to what the page needs; abort or defer dashboard analytics when the user navigates away; call `get-current-date-time` once.

## 8. Re-running

```bash
npx playwright test tests/admin/products-pending-approval.spec.js --project=chromium
# tighten budgets per environment
PPA_UI_BUDGET_MS=6000 PPA_API_BUDGET_MS=1500 npx playwright test tests/admin/products-pending-approval.spec.js
```

16 tests + setup: PPA-01…04 are load-time budgets (pass on QA); PPA-05…16 are `test.fail()` records of #41–#49 and will report "unexpected pass" once each is fixed. Last run: 17/17 as expected, 57 s.
