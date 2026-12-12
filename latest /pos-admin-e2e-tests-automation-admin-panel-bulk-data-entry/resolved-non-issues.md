# Resolved / Not a Defect

Companion to `issues-report.md`. Items here were originally filed as issues but later
clarified as **intended behaviour** (or otherwise resolved). They keep their original
issue numbers for traceability and cross-references, but require **no dev action** — do
not forward these as bugs. (This is why the active defect list in `issues-report.md`
skips those numbers.)

---

**Issue #:** 17
**Module:** Product Variant – Manage Variants list
**Type:** UI-UX (originally filed Functional / Data Integrity)
**Severity:** ~~Critical~~ → **Low** (informational)
**Status:** ✅ **NOT A DEFECT — intended approval workflow** (clarified by product owner, 2026-06-30).
**Original report:** After creating a variant (302 + "Product added successfully."), it did not appear in the Manage Variants list ("Showing 1–0 of 0 entries"); searching by UPC returned nothing. Originally filed as a Critical bug.
**Resolution:** This is by design. A new variant first enters **"Products Pending Approval"** (`/admin/draft-products`) and only appears in Manage Variants **after approval** (tick the row → "Approve (N)" → alertify "Yes" → toast "Product approved successfully."). Verified end-to-end: the variant is present in the pending queue, and after approval it appears in Manage Variants ("Showing 1–1 of 1 entries", UPC found). Automated in test **PV-006**, and the flow is documented in `pages/admin/ProductVariantPage.js`.
**Residual (minor) observation:** The create success toast says *"Product added successfully."* with **no mention that the variant is pending approval**, and Manage Variants shows "0 of 0" with no hint the item is waiting in the queue. A clearer post-create message (e.g. "submitted for approval") or a pending indicator would remove the ambiguity that led to this being mis-filed as critical. Purely a UX nicety, not a defect.
