# TEST CASES — Enhanced Stock Take Module

Companion to `docs/TEST_PLAN.md`. 139 cases across nine modules.

**Reading a case**

- **Pre** — preconditions. **Steps** — numbered actions. **Exp** — expected result.
- **P** priority (P1/P2/P3) · **Sev** severity (critical/high/medium/low) · **Auto** automatable.
- **Tags** — Playwright tags. `@smoke` = deploy gate. `@needs-account` = blocked until extra
  logins exist. `@needs-endpoints` = needs real API routes captured in P3.
- **OQ-n** — this case is written `test.fixme` against the assumption recorded in
  TEST_PLAN §12. It runs the moment Product answers.

**Shared preconditions** (assumed by every case, not repeated): logged in as an admin with
Account-setup permission, `LOCATION_A` is the active location, and all records the case
creates are prefixed `AT-`.

**Standing fixtures referenced by name**

| Fixture | Meaning |
| --- | --- |
| `FLOOR_F` / `FLOOR_A` / `FLOOR_S` / `FLOOR_B` | A floor whose Deep Level is Floor / Aisle / Shelf / Bin |
| `CHAIN_B` | A complete Bin-deep chain: floor → aisle → shelf → bin |
| `OWNER(level)` | The sublocation that owns product assignment for that floor's Deep Level |

| Count | P1 | P2 | P3 | critical | high | medium | low |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 139 | 77 | 55 | 7 | 57 | 58 | 19 | 5 |

---

## M1-Floor — `FLR-xxx` (16)

Floor CRUD, validation, status, deletion rules.

#### FLR-001 — Create a Floor with Deep Level = Floor
- **Pre:** Sublocations > Floors reachable.
- **Steps:** 1. Open Floors > Add New. 2. Fill Name, Code, Status=Active, Deep Level=Floor. 3. Save.
- **Exp:** Success message; floor appears in the list with the exact Name, Code, Status and Deep Level; values survive a page reload.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @smoke

#### FLR-002 — Create a Floor with every field populated, Deep Level = Bin
- **Pre:** —
- **Steps:** 1. Add New. 2. Fill Name, Code, Status, Deep Level=Bin, Description. 3. Save. 4. Reopen the record.
- **Exp:** All five fields persist verbatim, Description included.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### FLR-003 — Floor list renders Code, Status and Deep Level columns
- **Pre:** One floor per Deep Level exists.
- **Steps:** 1. Open the Floors list. 2. Locate each of the four floors by Name.
- **Exp:** Each row shows its own Code, Status and the Deep Level it was created with — no blank or defaulted Deep Level cell.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

#### FLR-004 — Mandatory fields are enforced
- **Pre:** —
- **Steps:** 1. Add New. 2. Save empty. 3. Fill Name only, save. 4. Fill Name+Code, no Deep Level, save.
- **Exp:** Each attempt is rejected with a field-level message naming the missing field; no floor is created (list count unchanged).
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### FLR-005 — Duplicate Code in the same Location is rejected
- **Pre:** Floor with Code `AT-C1` exists in LOCATION_A.
- **Steps:** 1. Create a second floor in LOCATION_A with Code `AT-C1`. 2. Save.
- **Exp:** Rejected with a duplicate-code message; only one floor with that code exists.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### FLR-006 — The same Code is accepted in a different Location
- **Pre:** Floor `AT-C1` exists in LOCATION_A; LOCATION_B accessible.
- **Steps:** 1. Switch to LOCATION_B. 2. Create a floor with Code `AT-C1`. 3. Save.
- **Exp:** Accepted — Code is unique per location, not globally.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2 · **OQ-6**

#### FLR-007 — Name at the maximum length is accepted
- **Pre:** `LIMITS.name` from testData.
- **Steps:** 1. Create a floor with a Name of exactly `LIMITS.name` characters. 2. Save. 3. Reopen.
- **Exp:** Saved and displayed in full, not truncated.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

#### FLR-008 — Name at maximum + 1 is rejected cleanly
- **Pre:** —
- **Steps:** 1. Enter a Name of `LIMITS.name + 1` characters. 2. Save.
- **Exp:** Either the input caps the entry or the save is rejected with a validation message. Never a 500, never a silent truncation-and-save.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

#### FLR-009 — Leading and trailing whitespace is trimmed
- **Pre:** —
- **Steps:** 1. Create a floor with Name `"  AT-Floor Trim  "` and Code `"  AT-T1  "`. 2. Save. 3. Reopen and read both fields.
- **Exp:** Stored trimmed. A second floor named `"AT-Floor Trim"` is then rejected as a duplicate if names are unique, proving the trim happened before validation.
- **P:** P3 · **Sev:** low · **Auto:** Yes · **Tags:** @P3

#### FLR-010 — Edit a Floor's Name and Description
- **Pre:** FLOOR_S exists.
- **Steps:** 1. Open it for edit. 2. Change Name and Description. 3. Save. 4. Reload the list.
- **Exp:** Both changes persist; Code and Deep Level are unchanged; child aisles still point at the same floor and show the new name.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### FLR-011 — An Inactive Floor disappears from downstream pickers
- **Pre:** FLOOR_A exists and is Active.
- **Steps:** 1. Edit the floor, set Status=Inactive, save. 2. Open Aisles > Add New and read the Floor dropdown. 3. Start a new stock take and read the scope picker.
- **Exp:** The floor is absent from both. It is still visible (marked Inactive) in the Floors list — deactivation is not deletion.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### FLR-012 — Reactivating a Floor restores it everywhere
- **Pre:** An Inactive floor from FLR-011.
- **Steps:** 1. Set Status=Active. 2. Re-check the Aisle dropdown and the stock take scope picker.
- **Exp:** The floor is offered again, with its children and product assignments intact.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

#### FLR-013 — Delete an empty Floor
- **Pre:** A floor with no children and no assigned products.
- **Steps:** 1. Delete it. 2. Confirm. 3. Re-read the list and the Aisle Floor dropdown.
- **Exp:** Removed from both. No error, no orphan reference elsewhere.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### FLR-014 — Delete a Floor that has Aisles
- **Pre:** FLOOR_A with two aisles, one of which has product assignments.
- **Steps:** 1. Attempt to delete the floor. 2. Re-read the Aisles list.
- **Exp (assumed):** Blocked with a message naming the dependency; floor and both aisles still exist. **A silent cascade, or a deleted floor leaving aisles pointing at a missing parent, is a critical defect.**
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 · **OQ-5**

#### FLR-015 — Delete a Floor that owns assigned products
- **Pre:** FLOOR_F (Deep Level=Floor) with products assigned at floor level.
- **Steps:** 1. Attempt to delete. 2. Read the on-hand of one assigned product before and after.
- **Exp (assumed):** Blocked while assignments exist. If deletion is permitted, products must be released and **on-hand must not move by a single unit**.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 · **OQ-5**

#### FLR-016 — Floors are scoped to their Location
- **Pre:** A floor created in LOCATION_A.
- **Steps:** 1. Switch to LOCATION_B. 2. Open the Floors list and search for the name. 3. Open the LOCATION_A floor by direct URL.
- **Exp:** Not listed under LOCATION_B; the direct URL is rejected or shows it read-only under its own location — never editable from the wrong location context.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

---

## M2-Aisle — `AIS-xxx` (12)

Aisle CRUD and its dependency on Floor.

#### AIS-001 — Create an Aisle under an Aisle-deep Floor
- **Pre:** FLOOR_A exists and is Active.
- **Steps:** 1. Aisles > Add New. 2. Select FLOOR_A. 3. Fill Name, Code, Status, Description. 4. Save.
- **Exp:** Created and listed against the correct floor; values persist on reload.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @smoke

#### AIS-002 — Floor is mandatory on an Aisle
- **Pre:** —
- **Steps:** 1. Add New. 2. Fill Name and Code, leave Floor empty. 3. Save.
- **Exp:** Rejected with a message on the Floor field; no aisle created.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### AIS-003 — The Floor dropdown offers only floors of Deep Level Aisle or deeper
- **Pre:** All four floors FLOOR_F/A/S/B exist and are Active.
- **Steps:** 1. Open Aisles > Add New. 2. Read every option in the Floor dropdown.
- **Exp:** FLOOR_A, FLOOR_S, FLOOR_B present; **FLOOR_F absent**. A Floor-deep floor can never own an aisle.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### AIS-004 — The Floor dropdown excludes Inactive floors
- **Pre:** Two Aisle-deep floors, one Active and one Inactive.
- **Steps:** 1. Open Aisles > Add New. 2. Read the dropdown options.
- **Exp:** Only the Active floor is offered.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### AIS-005 — The Floor dropdown is scoped to the active Location
- **Pre:** Aisle-deep floors in both LOCATION_A and LOCATION_B.
- **Steps:** 1. With LOCATION_A active, open Aisles > Add New. 2. Read the options.
- **Exp:** Only LOCATION_A floors appear; no cross-location leakage.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### AIS-006 — Duplicate Aisle Code under the same Floor is rejected
- **Pre:** Aisle `AT-A1` under FLOOR_A.
- **Steps:** 1. Create a second aisle under FLOOR_A with the same Code. 2. Save.
- **Exp:** Rejected; only one aisle carries that code under that floor.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### AIS-007 — The same Aisle Code under a different Floor
- **Pre:** Aisle `AT-A1` under FLOOR_A; FLOOR_S also exists.
- **Steps:** 1. Create an aisle with Code `AT-A1` under FLOOR_S. 2. Save.
- **Exp (assumed):** Accepted — aisle codes are unique per location per level, and the two floors are distinct parents within one location, so the collision must be judged at location scope. This case is what actually pins the scope down.
- **P:** P3 · **Sev:** medium · **Auto:** Yes · **Tags:** @P3 · **OQ-6**

#### AIS-008 — Reassign an Aisle to a different legal Floor
- **Pre:** Aisle with two shelves under FLOOR_S; a second Shelf-deep floor exists.
- **Steps:** 1. Edit the aisle, change Floor to the second floor. 2. Save. 3. Open both floors' aisle lists and the aisle's shelves.
- **Exp:** The aisle now sits under the new floor, is gone from the old one, and **both shelves moved with it**. No shelf is orphaned.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### AIS-009 — An Aisle cannot be reassigned to a shallower Floor
- **Pre:** An aisle under FLOOR_A; FLOOR_F (Deep Level=Floor) exists.
- **Steps:** 1. Edit the aisle. 2. Attempt to select FLOOR_F, by dropdown and, if absent there, by direct API PATCH.
- **Exp:** FLOOR_F is not offered, and the API rejects the change with 4xx. The aisle still belongs to FLOOR_A.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @needs-endpoints

#### AIS-010 — An Inactive Aisle is excluded from the Shelf's Aisle dropdown
- **Pre:** Two aisles under FLOOR_S, one set Inactive.
- **Steps:** 1. Open Shelves > Add New. 2. Read the Aisle dropdown.
- **Exp:** Only the Active aisle is offered; existing shelves under the inactive aisle are untouched.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### AIS-011 — Delete an Aisle that has Shelves
- **Pre:** An aisle with two shelves, one holding assigned products.
- **Steps:** 1. Attempt to delete the aisle. 2. Re-read the Shelves list and the product assignments.
- **Exp (assumed):** Blocked, naming the dependency. Shelves and assignments intact; no orphaned shelf.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 · **OQ-5**

#### AIS-012 — The Aisle screen is unusable for a Floor-deep Floor
- **Pre:** FLOOR_F exists.
- **Steps:** 1. Open Aisles and check whether FLOOR_F can be selected. 2. Navigate directly to the aisle-create URL with FLOOR_F's id. 3. POST an aisle for FLOOR_F to the API.
- **Exp:** Not selectable in the UI; the direct URL does not render a usable form; the API returns 4xx and no aisle exists afterwards.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2 @needs-endpoints

---

## M3-Shelf — `SHF-xxx` (11)

Shelf CRUD and its dependency on Aisle.

#### SHF-001 — Create a Shelf under a Shelf-deep hierarchy
- **Pre:** FLOOR_S with one aisle.
- **Steps:** 1. Shelves > Add New. 2. Select the aisle. 3. Fill Name, Code, Status, Description. 4. Save.
- **Exp:** Created under the correct aisle; values persist.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @smoke

#### SHF-002 — Aisle is mandatory on a Shelf
- **Pre:** —
- **Steps:** 1. Add New, fill Name and Code, leave Aisle empty. 2. Save.
- **Exp:** Rejected on the Aisle field; nothing created.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### SHF-003 — The Aisle dropdown offers only aisles from Shelf-deep or Bin-deep floors
- **Pre:** An aisle under FLOOR_A (Aisle-deep) and an aisle under FLOOR_S.
- **Steps:** 1. Open Shelves > Add New. 2. Read the Aisle options.
- **Exp:** The FLOOR_S aisle is offered; the FLOOR_A aisle is **not** — its floor's Deep Level stops at Aisle.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### SHF-004 — The Aisle dropdown excludes Inactive aisles
- **Pre:** Two aisles under FLOOR_S, one Inactive.
- **Steps:** 1. Open Shelves > Add New. 2. Read the options.
- **Exp:** Only the Active aisle is listed.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### SHF-005 — The Aisle dropdown is scoped to the active Location
- **Pre:** Shelf-deep floors with aisles in both locations.
- **Steps:** 1. With LOCATION_A active, open Shelves > Add New. 2. Read the options.
- **Exp:** Only LOCATION_A aisles are offered.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### SHF-006 — Duplicate Shelf Code under the same Aisle is rejected
- **Pre:** Shelf `AT-S1` under an aisle.
- **Steps:** 1. Create another shelf with Code `AT-S1` under the same aisle. 2. Save.
- **Exp:** Rejected with a duplicate-code message.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### SHF-007 — Special characters and accents are stored verbatim
- **Pre:** —
- **Steps:** 1. Create a shelf named `AT-Shélf & Co. (A-1) #2 / 50%`. 2. Save. 3. Reopen and read the list row.
- **Exp:** Displayed exactly as entered — no HTML entities leaking, no stripped characters, no double-encoding on re-edit.
- **P:** P3 · **Sev:** low · **Auto:** Yes · **Tags:** @P3

#### SHF-008 — Move a Shelf to a different Aisle
- **Pre:** A shelf with two bins under aisle A1; aisle A2 exists under the same Bin-deep floor; a finalised stock take already covered that shelf.
- **Steps:** 1. Edit the shelf, change Aisle to A2. 2. Save. 3. Read both aisles' shelf lists, the shelf's bins, and the historic stock take record.
- **Exp:** The shelf and **both bins** move together; the historic count still exists and still shows the path it was counted under. History is not rewritten and not deleted.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### SHF-009 — Delete a Shelf that has Bins
- **Pre:** A shelf with two bins, one holding assigned products.
- **Steps:** 1. Attempt to delete. 2. Re-read the Bins list.
- **Exp (assumed):** Blocked with a dependency message; both bins intact.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 · **OQ-5**

#### SHF-010 — An Inactive Shelf is excluded from the Bin's Shelf dropdown
- **Pre:** Two shelves under one aisle, one Inactive.
- **Steps:** 1. Open Bins > Add New. 2. Read the Shelf dropdown.
- **Exp:** Only the Active shelf is offered.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### SHF-011 — The Shelf screen is unusable for an Aisle-deep Floor
- **Pre:** FLOOR_A with an aisle.
- **Steps:** 1. Confirm that aisle is not offered on Shelves > Add New. 2. Hit the shelf-create URL with that aisle id. 3. POST a shelf for that aisle.
- **Exp:** Not selectable, URL not usable, API 4xx, and no shelf created.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2 @needs-endpoints

---

## M4-Bin — `BIN-xxx` (11)

Bin CRUD and its dependency on Shelf.

#### BIN-001 — Create a Bin under a Bin-deep hierarchy
- **Pre:** CHAIN_B down to a shelf.
- **Steps:** 1. Bins > Add New. 2. Select the shelf. 3. Fill Name, Code, Status, Description. 4. Save.
- **Exp:** Created under the correct shelf; values persist.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @smoke

#### BIN-002 — Shelf is mandatory on a Bin
- **Pre:** —
- **Steps:** 1. Add New, fill Name and Code, no Shelf. 2. Save.
- **Exp:** Rejected on the Shelf field.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### BIN-003 — The Shelf dropdown offers only shelves under Bin-deep floors
- **Pre:** A shelf under FLOOR_S (Shelf-deep) and a shelf under FLOOR_B (Bin-deep).
- **Steps:** 1. Open Bins > Add New. 2. Read the Shelf options.
- **Exp:** Only the FLOOR_B shelf is offered. The FLOOR_S shelf owns product assignment itself and can never have bins.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### BIN-004 — The Shelf dropdown excludes Inactive shelves
- **Pre:** Two shelves under one Bin-deep aisle, one Inactive.
- **Steps:** 1. Open Bins > Add New. 2. Read the options.
- **Exp:** Only the Active shelf appears.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### BIN-005 — The Shelf dropdown is scoped to the active Location
- **Pre:** Bin-deep chains in both locations.
- **Steps:** 1. With LOCATION_A active, open Bins > Add New. 2. Read the options.
- **Exp:** Only LOCATION_A shelves.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

#### BIN-006 — Duplicate Bin Code under the same Shelf is rejected
- **Pre:** Bin `AT-B1` under a shelf.
- **Steps:** 1. Create another bin with Code `AT-B1` under that shelf. 2. Save.
- **Exp:** Rejected.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### BIN-007 — Reassign a Bin to another Shelf, keeping its products
- **Pre:** A bin with 3 assigned products; a second shelf under the same aisle.
- **Steps:** 1. Record the bin's assigned product list and one product's on-hand. 2. Edit the bin, change Shelf. 3. Save. 4. Re-read the assignment list and the on-hand.
- **Exp:** Same three products still assigned to the bin under its new shelf; on-hand unchanged.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### BIN-008 — Delete a Bin that holds assigned products
- **Pre:** A bin with 2 assigned products; on-hand recorded.
- **Steps:** 1. Delete the bin, confirm. 2. Re-read both products' on-hand. 3. Check whether they are now unassigned/available to assign elsewhere.
- **Exp:** The bin is gone, the products are **released, not deleted**, and **on-hand is byte-identical to before**. Deleting a container must never move stock.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### BIN-009 — An Inactive Bin is excluded from new stock take scope
- **Pre:** Two bins under a shelf, one Inactive, both with products.
- **Steps:** 1. Create a new stock take covering that shelf. 2. Read the sublocations in scope.
- **Exp:** Only the Active bin is included.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### BIN-010 — The Bin screen is unusable for a Shelf-deep Floor
- **Pre:** FLOOR_S with an aisle and a shelf.
- **Steps:** 1. Confirm the FLOOR_S shelf is not offered on Bins > Add New. 2. Hit the bin-create URL with that shelf id. 3. POST a bin for it.
- **Exp:** Not offered, URL unusable, API 4xx, nothing created.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2 @needs-endpoints

#### BIN-011 — Bin owns product assignment in a Bin-deep floor
- **Pre:** CHAIN_B complete.
- **Steps:** 1. Open the bin's detail screen. 2. Look for the product assignment panel with all four methods. 3. Open the parent shelf, aisle and floor.
- **Exp:** The panel is present and fully functional on the **bin only**; the shelf, aisle and floor expose no assignment controls.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

---

## M5-DeepLevel — `DL-xxx` (16)

The visibility matrix and its server-side enforcement. Highest-value module.

#### DL-001 — Deep Level = Floor: no child levels at all
- **Pre:** FLOOR_F.
- **Steps:** 1. Try to select FLOOR_F on the Aisle screen. 2. Confirm no shelf or bin can reach it by any path. 3. Open FLOOR_F's detail.
- **Exp:** No aisle, shelf or bin can be created under it by any route; the floor's own screen offers product assignment instead.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @smoke

#### DL-002 — Deep Level = Aisle: Aisle usable, Shelf and Bin not
- **Pre:** FLOOR_A with one aisle.
- **Steps:** 1. Create an aisle — allowed. 2. Attempt a shelf under that aisle. 3. Attempt a bin.
- **Exp:** Aisle created; shelf and bin blocked at UI, URL and API.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### DL-003 — Deep Level = Shelf: Aisle and Shelf usable, Bin not
- **Pre:** FLOOR_S.
- **Steps:** 1. Create aisle, then shelf — both allowed. 2. Attempt a bin under that shelf.
- **Exp:** Aisle and shelf created; bin blocked at all three depths.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### DL-004 — Deep Level = Bin: all three child levels usable
- **Pre:** FLOOR_B.
- **Steps:** 1. Create aisle, shelf and bin in sequence.
- **Exp:** All three succeed and nest correctly.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### DL-005 — Product assignment lives on the Floor when Deep Level = Floor
- **Pre:** FLOOR_F.
- **Steps:** 1. Open FLOOR_F. 2. Confirm the assignment panel exposes Excel upload, Brand, Category and Department.
- **Exp:** All four methods present and usable at floor level.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### DL-006 — Product assignment lives on the Aisle when Deep Level = Aisle
- **Pre:** FLOOR_A with an aisle.
- **Steps:** 1. Open the aisle — panel present. 2. Open the floor — panel absent.
- **Exp:** The aisle owns assignment; the parent floor does not.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### DL-007 — Product assignment lives on the Shelf when Deep Level = Shelf
- **Pre:** FLOOR_S chain.
- **Steps:** 1. Open the shelf — panel present. 2. Open the aisle and floor — absent.
- **Exp:** Only the shelf owns assignment.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### DL-008 — Product assignment lives on the Bin when Deep Level = Bin
- **Pre:** CHAIN_B.
- **Steps:** 1. Open the bin — panel present. 2. Open shelf, aisle and floor — absent.
- **Exp:** Only the bin owns assignment.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### DL-009 — Exactly one level owns assignment, asserted across the whole matrix
- **Pre:** All four floors with full chains.
- **Steps:** 1. For each floor, walk every existing level. 2. Record where the assignment panel appears.
- **Exp:** Exactly one level per floor shows it, and it is the level named by that floor's Deep Level. Zero levels, or two, is a critical defect.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### DL-010 — Direct URL to a disallowed child screen is rejected
- **Pre:** FLOOR_S with a shelf.
- **Steps:** 1. `goto()` the bin-create URL carrying that shelf id. 2. Inspect the response status and the rendered page.
- **Exp:** 403/404 or a redirect to a permission page. A rendered, submittable form is a defect **even if the submit would later fail** — the rule must not be a hidden menu item.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @needs-endpoints

#### DL-011 — Direct API POST for a disallowed child level is rejected
- **Pre:** FLOOR_A with an aisle.
- **Steps:** 1. POST a shelf payload for that aisle using the session's auth. 2. Read the status. 3. GET the shelves list for that aisle.
- **Exp:** 4xx with a meaningful error, **and the follow-up read proves no shelf was created**. A 2xx here is the single most damaging defect this module can find.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @needs-endpoints

#### DL-012 — Direct API product assignment at a non-owning level is rejected
- **Pre:** CHAIN_B (bin owns assignment).
- **Steps:** 1. POST a brand-filter assignment against the **shelf** id. 2. Read the status. 3. GET the shelf's assignments and the bin's assignments.
- **Exp:** 4xx, no assignment on the shelf, and the bin's assignments unchanged.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @needs-endpoints

#### DL-013 — Deepen the Deep Level on a floor that already has children
- **Pre:** FLOOR_A with one aisle holding assigned products.
- **Steps:** 1. Edit the floor, change Deep Level Aisle → Bin. 2. Save. 3. Inspect the aisle, its assignments, and whether shelves can now be created.
- **Exp (assumed):** Allowed. Shelf and Bin screens become usable, and the tool states clearly what happens to products already assigned at aisle level — they must either migrate or be flagged, never silently stranded at a level that no longer owns assignment.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 · **OQ-2**

#### DL-014 — Shallow the Deep Level on a floor that has children
- **Pre:** CHAIN_B with products assigned at bin level.
- **Steps:** 1. Edit the floor, change Deep Level Bin → Floor. 2. Save. 3. Inspect the aisle/shelf/bin and the product assignments.
- **Exp (assumed):** **Blocked** while descendants exist, with a message naming them. If it is allowed, the descendants and their assignments must be visibly handled — vanished bins or orphaned assignments are a critical defect.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 · **OQ-2**

#### DL-015 — Deep Level persists correctly through edit and reload
- **Pre:** All four floors.
- **Steps:** 1. Edit each floor's Description only, save. 2. Reload the list and each detail screen.
- **Exp:** Deep Level is unchanged on all four and matches the list column. An unrelated edit must never reset it to a default.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

#### DL-016 — Stock take execution shows only the relevant levels
- **Pre:** One stock take per Deep Level.
- **Steps:** 1. Open each stock take's scope/count screen. 2. Read the sublocation columns and level pickers.
- **Exp:** A Floor-deep take shows floors only; a Bin-deep take shows the full path floor > aisle > shelf > bin. No empty levels rendered, no level the hierarchy does not have.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

---

## M6-Products — `PA-xxx` (22)

Excel/UPC upload and Brand/Category/Department filters. Each case runs against
`OWNER(level)` and the spec's claim that behaviour is identical at every level is
verified by parameterising PA-001, PA-008 and PA-019 over all four levels.

#### PA-001 — Upload a valid UPC file
- **Pre:** OWNER(bin) empty; a valid 5-row UPC file.
- **Steps:** 1. Open the assignment panel. 2. Upload the file. 3. Confirm.
- **Exp:** Exactly those five products are assigned, matched by UPC, and the count on screen reads 5.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @smoke

#### PA-002 — Upload a file containing unknown UPCs
- **Pre:** A file of 3 valid + 2 nonexistent UPCs.
- **Steps:** 1. Upload. 2. Read the result summary. 3. Read the assigned list.
- **Exp:** The 2 unknown UPCs are reported back explicitly (row or value shown); the 3 valid ones are assigned. Silently ignoring unmatched rows is a defect — a store manager must know what did not land.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### PA-003 — Upload a file with duplicate UPC rows
- **Pre:** A file listing the same UPC three times plus one other.
- **Steps:** 1. Upload. 2. Read the assigned list and its count.
- **Exp:** Two products assigned, each exactly once. No duplicate rows, no inflated count.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### PA-004 — Wrong file type is rejected
- **Pre:** A `.txt` and a `.pdf` renamed with a plausible name.
- **Steps:** 1. Attempt to upload each.
- **Exp:** Rejected with a message naming the accepted formats; nothing assigned; no server error.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

#### PA-005 — Empty file (headers only)
- **Pre:** An xlsx with a header row and no data.
- **Steps:** 1. Upload. 2. Read the result.
- **Exp:** A clear "no rows found" message, zero assigned, no crash and no half-written state.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

#### PA-006 — 5,000-row performance file
- **Pre:** A generated 5,000-row file with a known number of valid UPCs.
- **Steps:** 1. Upload and time the operation. 2. Read the assigned count.
- **Exp:** Completes without timeout or 502, the count equals the known valid total, and the UI reports progress or completion rather than appearing to hang. Budget: 120 s.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

#### PA-007 — A corrupt/malformed xlsx does not produce a 500
- **Pre:** A file with an xlsx extension and garbage bytes.
- **Steps:** 1. Upload. 2. Read the response.
- **Exp:** A 4xx-level user-facing error. A stack trace or 500 is a defect.
- **P:** P3 · **Sev:** low · **Auto:** Yes · **Tags:** @P3

#### PA-008 — Assign by a single Brand
- **Pre:** A brand with a known number of active products.
- **Steps:** 1. Select the brand. 2. Apply. 3. Read the assigned list.
- **Exp:** Every active product of that brand is assigned and nothing else.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### PA-009 — Assign by multiple Brands
- **Pre:** Two brands with known counts.
- **Steps:** 1. Select both. 2. Apply. 3. Read the count and spot-check membership.
- **Exp:** The union of both brands — count equals brand A + brand B minus any overlap, each product listed once.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### PA-010 — Assign by Category
- **Pre:** A category with a known product count.
- **Steps:** 1. Select the category. 2. Apply.
- **Exp:** Exactly that category's active products are assigned.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### PA-011 — Assign by Department
- **Pre:** A department with a known product count.
- **Steps:** 1. Select the department. 2. Apply.
- **Exp:** Exactly that department's active products are assigned.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### PA-012 — Brand + Category together
- **Pre:** A brand and a category that share at least one product and each have products the other lacks.
- **Steps:** 1. Select both filters. 2. Apply. 3. Read the assigned set.
- **Exp (assumed AND):** Only products in **both** the brand and the category. Under OR the result would be the union — the two sets differ by design, which is what makes this decisive.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 · **OQ-1**

#### PA-013 — Brand + Category + Department together
- **Pre:** Data covering all three attributes with known overlaps.
- **Steps:** 1. Select one of each. 2. Apply.
- **Exp (assumed AND):** The three-way intersection, consistent with PA-012. Mixed semantics — say AND between types but OR within a type — must be stated explicitly by Product, because it is the most common real implementation and the least obvious from the UI.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2 · **OQ-1**

#### PA-014 — Upload and filter applied together
- **Pre:** A UPC file containing one product that the brand filter also matches, plus two it does not.
- **Steps:** 1. Apply the brand filter. 2. Upload the file. 3. Read the assigned list.
- **Exp:** Union of both sources with the shared product appearing exactly once. Upload must add to, not replace, the filter result — or if it replaces, that must be stated and warned about before it destroys an assignment.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### PA-015 — Assign a product that is already assigned elsewhere
- **Pre:** Product P assigned to bin B1; bin B2 in the same location.
- **Steps:** 1. Attempt to assign P to B2 by UPC upload. 2. Read both bins' assignment lists.
- **Exp (assumed):** Rejected, or offered as an explicit **move** with confirmation. P must not silently end up in two bins — that is the direct cause of double counting.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 · **OQ-3**

#### PA-016 — Remove an assigned product
- **Pre:** A bin with 3 assigned products; on-hand recorded for one of them.
- **Steps:** 1. Remove one product from the assignment. 2. Read the list, a new count sheet, and the product's on-hand.
- **Exp:** Two products remain, the removed one is absent from the count sheet, and its on-hand is unchanged.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### PA-017 — A filter that matches nothing
- **Pre:** A brand with no active products, or an impossible combination.
- **Steps:** 1. Apply it. 2. Read the result.
- **Exp:** A clear "no products matched" message and zero assigned. The previous assignment, if any, is left untouched rather than wiped.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

#### PA-018 — Inactive products are excluded from filter results
- **Pre:** A brand containing at least one inactive product.
- **Steps:** 1. Apply the brand filter. 2. Search the assigned list for the inactive product.
- **Exp (assumed):** Absent. Counting discontinued stock wastes counter time and creates phantom variance.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2 · **OQ-13**

#### PA-019 — Re-applying the same filter is idempotent
- **Pre:** A brand filter already applied, count recorded.
- **Steps:** 1. Apply the identical brand filter again. 2. Re-read the count and the list.
- **Exp:** Count identical, no duplicated rows, no error. Run at all four owning levels.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### PA-020 — A product created after the filter was applied
- **Pre:** Brand filter applied; then a new active product is created in that brand.
- **Steps:** 1. Re-open the assignment panel. 2. Read the list. 3. Open a fresh count sheet.
- **Exp (assumed snapshot):** The new product is **not** auto-assigned; re-applying the filter picks it up. Whichever way it works, the count sheet and the assignment list must agree with each other.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2 · **OQ-10**

#### PA-021 — The assigned count matches the assigned list
- **Pre:** An assignment of ~30 products spanning more than one page.
- **Steps:** 1. Read the headline count. 2. Page through and count the rows. 3. Search for a known product.
- **Exp:** Headline count equals the number of rows across all pages; search finds the product.
- **P:** P3 · **Sev:** low · **Auto:** Yes · **Tags:** @P3

#### PA-022 — Assignments survive an edit of their sublocation
- **Pre:** A bin with 3 assigned products.
- **Steps:** 1. Edit the bin's Name and Description. 2. Save. 3. Re-read the assignment list.
- **Exp:** All three still assigned. Renaming a container must not touch its contents.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

---

## M7-StockTake — `STK-xxx` (23)

Creating, counting, variance and finalising. Serial project — these mutate inventory.

#### STK-001 — Create a stock take at Floor level
- **Pre:** FLOOR_F with assigned products.
- **Steps:** 1. Inventory > Manage Inventory > Stock Takes > Create. 2. Scope it to FLOOR_F. 3. Save.
- **Exp:** Created in an open/draft status, listing the floor as its only sublocation.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @smoke

#### STK-002 — Create a stock take at Aisle level
- **Pre:** FLOOR_A with an aisle holding products.
- **Steps:** 1. Create scoped to the aisle. 2. Open the count sheet.
- **Exp:** The take lists the aisle and its assigned products.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### STK-003 — Create a stock take at Shelf level
- **Pre:** FLOOR_S chain with products at shelf level.
- **Steps:** 1. Create scoped to the shelf. 2. Open the count sheet.
- **Exp:** The take lists the shelf with its full path and its products.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### STK-004 — Create a stock take at Bin level
- **Pre:** CHAIN_B with products at bin level.
- **Steps:** 1. Create scoped to the bin (or to the floor, expanding to bins). 2. Open the count sheet.
- **Exp:** The take lists each bin separately with the full floor > aisle > shelf > bin path.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### STK-005 — Assign counting responsibility per sublocation
- **Pre:** A multi-bin take; a second user exists.
- **Steps:** 1. Assign bin 1 to user A and bin 2 to user B. 2. Save. 3. Re-open the take.
- **Exp:** Each bin shows its assigned counter and the assignment persists.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2 @needs-account

#### STK-006 — The count sheet lists exactly the mapped products
- **Pre:** Bin B1 with products {P1,P2,P3}; bin B2 with {P4}; product P5 assigned nowhere.
- **Steps:** 1. Create a take covering B1 and B2. 2. Read B1's sheet, then B2's.
- **Exp:** B1 shows exactly P1–P3, B2 exactly P4, and **P5 appears on neither**. Any extra row is a high-severity defect — counters will count stock that is not there.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### STK-007 — Under-count produces a negative variance
- **Pre:** Product with on-hand 10 in a bin.
- **Steps:** 1. Enter a count of 7. 2. Read the variance column.
- **Exp:** Variance −3, displayed as a shortage. Arithmetic exact, not rounded or absolute.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### STK-008 — Over-count produces a positive variance
- **Pre:** On-hand 10.
- **Steps:** 1. Enter 13. 2. Read the variance.
- **Exp:** Variance +3.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### STK-009 — An exact count produces zero variance
- **Pre:** On-hand 10.
- **Steps:** 1. Enter 10. 2. Read the variance.
- **Exp:** Variance 0, the line is marked counted, and finalising it moves nothing.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### STK-010 — Blank and zero are not the same thing
- **Pre:** Two products in one bin, both on-hand 5.
- **Steps:** 1. Enter 0 for product A. 2. Leave product B blank. 3. Save. 4. Read both rows' status and variance.
- **Exp:** A is *counted as zero* with variance −5. B is *not counted* with no variance figure — not "0", not "−5". Conflating them writes off stock nobody looked at.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### STK-011 — Negative counted quantity is rejected
- **Pre:** An open count sheet.
- **Steps:** 1. Enter −5 as the counted quantity. 2. Save.
- **Exp:** Rejected with a validation message; the line keeps its previous value; the API rejects it too.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### STK-012 — Decimal quantity for a weighted item
- **Pre:** A weighted/decimal-UOM product and an each-UOM product in the same sheet.
- **Steps:** 1. Enter 2.5 for the weighted item. 2. Enter 2.5 for the each item. 3. Save.
- **Exp (assumed):** Accepted for the weighted item to 3 dp and reflected exactly in the variance; rejected for the each item. Silent rounding of a weighted count is a defect.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2 · **OQ-12**

#### STK-013 — Partial save and resume
- **Pre:** A sheet of 5 products.
- **Steps:** 1. Count 3 of them. 2. Save as draft. 3. Navigate away and re-open the take.
- **Exp:** The 3 counts are exactly as entered, the other 2 are still blank (not zero), and the take is still open.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### STK-014 — Finalise moves on-hand by exactly the variance
- **Pre:** Products with recorded on-hand: P1=10, P2=10, P3=10.
- **Steps:** 1. Count P1=7, P2=13, P3=10. 2. Finalise. 3. Re-read on-hand for all three.
- **Exp:** P1=7, P2=13, P3=10 — each moved by exactly its variance, once. Not 4 (delta applied twice), not unchanged.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### STK-015 — Recount after finalising
- **Pre:** A finalised take.
- **Steps:** 1. Attempt to edit a counted line. 2. Look for a reopen/recount action. 3. If one exists, use it and re-read on-hand.
- **Exp (assumed):** Finalised is immutable; a recount requires a new stock take. If a reopen exists, on-hand must not be adjusted a second time by the original variance.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1 · **OQ-7**

#### STK-016 — Two users counting the same sublocation at once
- **Pre:** Two authenticated sessions on the same open bin count.
- **Steps:** 1. Both open the sheet. 2. User A enters 7 and saves. 3. User B, on the stale sheet, enters 9 and saves. 4. Re-read the line.
- **Exp (assumed):** B is blocked or warned that the sheet changed. If last-write-wins is the real design, the UI must show whose count stands and when it was entered — an untraceable silent overwrite of a physical count is a critical defect.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @needs-account · **OQ-11**

#### STK-017 — Products assigned to no sublocation
- **Pre:** Product P5 in the location's inventory, assigned to no sublocation.
- **Steps:** 1. Run a stock take covering every sublocation of the floor. 2. Search each sheet for P5. 3. Finalise. 4. Read P5's on-hand.
- **Exp (assumed):** P5 is on no sheet, is surfaced as unassigned somewhere visible, and its **on-hand is untouched by the finalise**. Silently zeroing uncounted-because-unassigned stock is the worst outcome and must fail loudly.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 · **OQ-4**

#### STK-018 — Cancel a stock take
- **Pre:** An open take with counts entered and on-hand recorded.
- **Steps:** 1. Cancel it. 2. Confirm. 3. Re-read on-hand and the take's status.
- **Exp:** Status Cancelled, no inventory movement at all, the entered counts retained for audit, and the take can no longer be counted or finalised.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### STK-019 — Export the count sheet
- **Pre:** A take with 5 counted lines across 2 bins.
- **Steps:** 1. Export. 2. Parse the file.
- **Exp:** Same rows as on screen, same products, the sublocation path per row, and counted/variance values matching the UI exactly.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

#### STK-020 — A read-only user cannot count or finalise
- **Pre:** The read-only account; an open take.
- **Steps:** 1. Log in as read-only. 2. Open the take. 3. Attempt to enter a count, save and finalise, by UI and then by API.
- **Exp:** Viewing allowed; count inputs disabled/absent; the API rejects the write with 403. Read-only that is only read-only in the UI is a security defect.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1 @needs-account @needs-endpoints

#### STK-021 — A sublocation deactivated during an open take
- **Pre:** An open take covering bins B1 and B2, some counts entered.
- **Steps:** 1. Set B2 Inactive. 2. Re-open the take. 3. Complete and finalise it.
- **Exp (assumed):** B2 remains in the in-flight take and stays completable; new takes exclude it. The take must not become un-finalisable, and B2's entered counts must not disappear.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2 · **OQ-9**

#### STK-022 — A finalised take stays intact in the list and reports
- **Pre:** A finalised take.
- **Steps:** 1. Re-open it from the list. 2. Read the variance report and the line values.
- **Exp:** Status Finalised, counted and variance values preserved verbatim, and the report still renders after the underlying sublocation is renamed.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### STK-023 — Finalise a take containing blank (uncounted) lines
- **Pre:** A sheet of 3 products, on-hand 10 each; only one is counted (as 8).
- **Steps:** 1. Finalise. 2. Read all three products' on-hand.
- **Exp (assumed skip):** The counted product becomes 8; the two blank lines are **left at 10** and reported as not counted. Treating blank as zero would wipe 20 units of real stock.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 · **OQ-8**

---

## M8-Negative — `NEG-xxx` (16)

Validation, boundaries, injection and permissions.

#### NEG-001 — Script payload is stored as text, never executed
- **Pre:** A dialog listener attached to catch any alert.
- **Steps:** 1. Create a floor named `<script>alert('AT-XSS')</script>`. 2. Save. 3. Open the list, the detail page and a stock take that shows the name.
- **Exp:** The literal string is displayed on every surface; no dialog fires; the DOM shows escaped text, not an injected element.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### NEG-002 — SQL-style payload is stored as a literal
- **Pre:** A known second floor exists.
- **Steps:** 1. Create a floor with Code `AT'; DROP TABLE floors;--`. 2. Save (or accept a charset rejection). 3. Re-read the floors list.
- **Exp:** Either a clean validation rejection or the value stored verbatim. Either way, the other floor still exists and the list still loads.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### NEG-003 — Unicode, emoji and RTL text round-trip
- **Pre:** —
- **Steps:** 1. Create sublocations named `AT-测试货架`, `AT-رف-اختبار` and `AT-Bin 📦`. 2. Save. 3. Re-read from the list, the detail page and an export.
- **Exp:** Identical strings everywhere, no mojibake, no `??`, no truncation mid-character.
- **P:** P3 · **Sev:** low · **Auto:** Yes · **Tags:** @P3

#### NEG-004 — Whitespace-only input is rejected
- **Pre:** —
- **Steps:** 1. Enter `"   "` in Name and `"   "` in Code. 2. Save.
- **Exp:** Rejected as mandatory-field-missing, not saved as an invisible record.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

#### NEG-005 — A 10,000-character Description does not produce a 500
- **Pre:** —
- **Steps:** 1. Paste 10,000 characters into Description. 2. Save. 3. Read the response status.
- **Exp:** A 4xx validation response or a clean cap. Never a 500, never a hung request, never a silently truncated save presented as success.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### NEG-006 — Double-clicking Save creates exactly one record
- **Pre:** A filled create form.
- **Steps:** 1. Double-click Save with no delay. 2. Search the list for the name.
- **Exp:** Exactly one record. Two is a duplicate-data defect and two codes would also break code uniqueness.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### NEG-007 — Browser Back after save does not resubmit
- **Pre:** A record just saved.
- **Steps:** 1. Press Back. 2. Press Save again if the form is re-shown. 3. Count matching records.
- **Exp:** Either the form is not re-submittable or the second save is rejected as a duplicate. Still exactly one record.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

#### NEG-008 — Session timeout mid-form
- **Pre:** A half-filled create form.
- **Steps:** 1. Clear the session cookies to simulate expiry. 2. Save. 3. Log back in and search for the record.
- **Exp:** Redirected to login with a clear message; **no partial record exists** afterwards.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### NEG-009 — Another tenant's / another location's record by direct URL
- **Pre:** The id of a record belonging to LOCATION_B (or another tenant if one is available).
- **Steps:** 1. While scoped to LOCATION_A, open that record's edit URL. 2. Attempt to save a change. 3. Call the API GET and PATCH for that id.
- **Exp:** 403/404 on all paths and no modification. Reading another tenant's data is critical regardless of whether writing is blocked.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @needs-endpoints

#### NEG-010 — A user without Account-setup permission
- **Pre:** The no-permission account.
- **Steps:** 1. Log in as that user. 2. Look for Sublocations in the menu. 3. Navigate directly to the floor-create URL. 4. POST a floor to the API.
- **Exp:** Menu hidden, URL rejected, API 403, nothing created.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @needs-account @needs-endpoints

#### NEG-011 — Unauthenticated API access
- **Pre:** A clean context with no storage state.
- **Steps:** 1. GET the floors list endpoint. 2. POST a floor.
- **Exp:** 401/redirect on both; nothing created; no data in the response body.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1 @needs-endpoints

#### NEG-012 — An aborted save leaves no half-written record
- **Pre:** A filled create form.
- **Steps:** 1. Route-abort the save request mid-flight. 2. Observe the UI. 3. Reload and search the list.
- **Exp:** An error is shown, the form keeps the entered values, and no record was created. A record that exists despite the failed request means the write is not atomic.
- **P:** P1 · **Sev:** high · **Auto:** Yes · **Tags:** @P1

#### NEG-013 — Code charset rules are enforced consistently
- **Pre:** —
- **Steps:** 1. Try Codes containing a space, a slash, a unicode character and a leading dash. 2. Save each. 3. For any that save, re-read them from the list and from an export.
- **Exp (assumed):** Codes accept `A–Z 0–9 - _` only, with a clear message otherwise; whatever the rule, the UI and the API must apply the *same* one.
- **P:** P3 · **Sev:** medium · **Auto:** Yes · **Tags:** @P3 · **OQ-14**

#### NEG-014 — An absurd counted quantity is handled
- **Pre:** An open count sheet.
- **Steps:** 1. Enter `999999999999`. 2. Save. 3. Enter `1e9`. 4. Save.
- **Exp:** Either a validation rejection or a stored value that is displayed and totalled correctly. Never a 500, never a silent overflow to a negative or truncated number.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2

#### NEG-015 — Oversized and mis-named upload files
- **Pre:** A >10 MB xlsx and a file named `../../etc/passwd.xlsx`.
- **Steps:** 1. Upload each to the assignment panel.
- **Exp:** Size limit enforced with a clear message; the traversal name is sanitised and never reflected into a path or an error message.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### NEG-016 — Concurrent edit of the same Floor from two sessions
- **Pre:** Two sessions with the same floor open for edit.
- **Steps:** 1. Session A renames and saves. 2. Session B, holding stale data, changes the Description and saves. 3. Re-read the floor.
- **Exp:** Either a stale-data warning, or a documented last-write-wins in which **only B's changed field is overwritten** — B must not silently revert A's rename.
- **P:** P2 · **Sev:** medium · **Auto:** Yes · **Tags:** @P2 @needs-account

---

## M9-Integrity — `DI-xxx` (12)

Cross-module truths. Serial project — these read and mutate real inventory.

#### DI-001 — Roll-up: bins = shelf = aisle = floor = location on-hand
- **Pre:** CHAIN_B with a known product split across 3 bins under one shelf; on-hand recorded.
- **Steps:** 1. Count all 3 bins. 2. Read the totals shown at bin, shelf, aisle and floor level. 3. Read the location's on-hand for that product.
- **Exp:** Sum of the bin counts equals the shelf total, equals the aisle total, equals the floor total, and after finalise equals the location on-hand. Any level that disagrees is a critical roll-up defect.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### DI-002 — A product counted once moves on-hand exactly once
- **Pre:** Product P in one bin, on-hand 10.
- **Steps:** 1. Count P=8 and finalise. 2. Read on-hand. 3. Re-open the take/report and refresh several times. 4. Read on-hand again.
- **Exp:** 8 after the finalise and 8 forever after. No re-application of the −2 on refresh, re-render or report generation.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### DI-003 — Deleting a bin releases products without moving stock
- **Pre:** A bin with 2 products, on-hand recorded, no open take.
- **Steps:** 1. Delete the bin. 2. Read both products' on-hand. 3. Assign one of them to another bin.
- **Exp:** On-hand unchanged for both; both are assignable again; no ghost assignment to the deleted bin remains.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### DI-004 — Moving a shelf preserves historic counts
- **Pre:** A finalised take covering shelf S under aisle A1; the recorded variance saved.
- **Steps:** 1. Move S to aisle A2. 2. Re-open the historic take and its variance report.
- **Exp:** The historic take still shows the counts and the path as it was when counted. History is not rewritten to the new path and not deleted.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### DI-005 — The audit trail records sublocation changes
- **Pre:** Audit/activity log accessible.
- **Steps:** 1. Create, edit and delete a bin. 2. Open the audit trail.
- **Exp:** Three entries with action, record identity, the acting user and a timestamp. Field-level before/after where the app provides it.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### DI-006 — The audit trail records stock take actions
- **Pre:** A take taken through create → count → finalise, and another cancelled.
- **Steps:** 1. Open the audit trail for both.
- **Exp:** Every transition logged with user and timestamp, including who entered each count and who finalised. Inventory adjustments must be attributable.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### DI-007 — Two locations do not interfere
- **Pre:** The same product stocked in LOCATION_A and LOCATION_B; both on-hands recorded.
- **Steps:** 1. Run and finalise a take in LOCATION_A with a −3 variance. 2. Read the product's on-hand in both locations.
- **Exp:** LOCATION_A moves by exactly −3; **LOCATION_B is unchanged**, and its sublocations were never offered in the LOCATION_A take.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### DI-008 — A product in two sublocations is not counted twice
- **Pre:** Only reachable if OQ-3 permits multi-assignment: product P in bins B1 and B2, on-hand 10.
- **Steps:** 1. Count P=6 in B1 and P=4 in B2. 2. Finalise. 3. Read on-hand.
- **Exp (assumed):** Either multi-assignment is blocked outright (PA-015), or the counts sum to 10 and on-hand moves once, by the summed variance. On-hand of 4, 6 or 20 means the movement was applied per-line — a critical inventory defect.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 · **OQ-3**

#### DI-009 — Finalise is atomic
- **Pre:** A take with 3 counted lines, all on-hands recorded.
- **Steps:** 1. Abort the finalise request mid-flight. 2. Read all three on-hands and the take's status.
- **Exp:** Either nothing moved and the take is still open, or everything moved and it is finalised. A take marked finalised with only some lines adjusted is a critical defect.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1

#### DI-010 — Variance report totals equal the sum of the lines
- **Pre:** A finalised take with mixed positive, negative and zero variances.
- **Steps:** 1. Open the variance report. 2. Sum the line variances. 3. Compare with the header totals.
- **Exp:** Totals match exactly, positives and negatives are not conflated into absolutes, and the line count matches the sheet.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### DI-011 — A finalised take survives the deletion of its sublocation
- **Pre:** A finalised take on bin B1; B1 now empty of products.
- **Steps:** 1. Delete B1 (if OQ-5 permits). 2. Open the historic take and its report.
- **Exp:** The take still opens and still names the bin it counted, even though the bin no longer exists. A 500 or a blank report here means history is stored by live reference rather than snapshot.
- **P:** P2 · **Sev:** high · **Auto:** Yes · **Tags:** @P2

#### DI-012 — End-to-end journey, Bin level
- **Pre:** A brand with ≥3 active products; on-hand recorded for each.
- **Steps:** 1. Create a Bin-deep floor. 2. Create aisle, shelf and bin. 3. Assign products to the bin by brand. 4. Verify the assignment panel appears only at bin level. 5. Create a stock take on the bin. 6. Confirm the sheet lists exactly the brand's products. 7. Count one short, one over, one exact. 8. Verify the variances. 9. Finalise. 10. Read each product's on-hand.
- **Exp:** Every step succeeds and each product's on-hand equals its counted quantity — the whole feature working end to end in a single traceable run.
- **P:** P1 · **Sev:** critical · **Auto:** Yes · **Tags:** @P1 @smoke @e2e

---

## Appendix A — Open Question coverage

| OQ | Question | Cases marked `test.fixme` |
| --- | --- | --- |
| OQ-1 | Brand + Category = AND or OR | PA-012, PA-013 |
| OQ-2 | Deep Level changeable after children/assignments | DL-013, DL-014 |
| OQ-3 | One product in two sublocations | PA-015, DI-008 |
| OQ-4 | Products assigned to no sublocation | STK-017 |
| OQ-5 | Delete parent — block or cascade | FLR-014, FLR-015, AIS-011, SHF-009 |
| OQ-6 | Uniqueness scope of Code | FLR-006, AIS-007 |
| OQ-7 | Reopening a finalised take | STK-015 |
| OQ-8 | Blank line on finalise | STK-023 |
| OQ-9 | Sublocation deactivated mid-take | STK-021 |
| OQ-10 | Filters: snapshot or live | PA-020 |
| OQ-11 | Concurrent counting | STK-016 |
| OQ-12 | Decimal quantities | STK-012 |
| OQ-13 | Inactive products in filters | PA-018 |
| OQ-14 | Code charset / field limits | NEG-013 |

**21 cases are fixme'd on 14 questions.** They are written, not deferred — each
becomes a live test the day Product answers.

## Appendix B — Blocked-until-provisioned

| Tag | Cases | Needs |
| --- | --- | --- |
| `@needs-account` | STK-005, STK-016, STK-020, NEG-010, NEG-016 | read-only user, no-permission user, second counter user |
| `@needs-endpoints` | AIS-009, AIS-012, SHF-011, BIN-010, DL-010, DL-011, DL-012, STK-020, NEG-009, NEG-010, NEG-011 | real API routes, captured from the network tab during P3 |

## Appendix C — Smoke set

FLR-001, AIS-001, SHF-001, BIN-001, DL-001, PA-001, STK-001, DI-012 — eight cases
that walk the hierarchy end to end. Target runtime under five minutes.
