# Gate 4A — Physical ground-truth establishment

**Status (2026-11-02):** the print kits, annotation schema and local review page are built. **Waiting for the project owner to physically make and record the three samples.** No transform has been computed, no oracle or task exists, and no model has been queried in Gate 4A.

Question Gate 4A starts to answer: can frontier multimodal models predict what a flat structural design becomes after physical folding and assembly? Gate 4A only establishes the physical ground truth. It runs no evaluation.

## Scope

| | |
|---|---|
| Development structures | `SPD082`, `SPD386B`, `SPD190` (exactly these three) |
| Status | Development only. Anything learned from them may shape later development tasks. They are not held out. |
| Not used | `SPD256` and `SPD212`. No held-out structure is selected in Gate 4A. |
| Frozen work (unchanged) | Gate 1 `eb0faa4c1a2e76aaf076749bd675553ec8643533c5e0a34061651ab32f83c242` · Gate 2 / Pilot-5 `2534b4dfb046ae909df11883de2c9476bec91ba310d4d59a42977c79ab851a46` · Gate 3 results `84f82c0dd353b2ed1accb267e897eb4d54ce812e19a3dc76c465251ad2133bd1` |
| Pilot-5 | Remains an immutable calibration benchmark. |

Every Gate 4A command first verifies all three freezes in full (19/19, 78/78, 101/101 hashes) and refuses on any mismatch. Each structure's oracle model must match its frozen Gate 1 hash.

The earlier `benchmark/feasibility-3d/SPD082/` kit and `docs/fold-annotation.schema.json` (0.1) are left as they are and are not used by Gate 4A. The new kit replaces them for this gate because it records each hinge separately and adds arrows, panel faces and photos.

## What may not be inferred

The EPS files do not contain fold semantics, so none of these is ever computed, guessed or filled in by software or by a language model:

- mountain/valley direction;
- finished fold angle;
- printed face inside or outside;
- glue, tuck or slot relationships;
- overlap order;
- assembly sequence.

They come only from the physical sample and the owner's observation. **Unknown is always preferable to a guess**, and an unknown value is never graded.

## Part 1 — Print kits (`benchmark/physical-dev/<id>/`)

Built by `pnpm gate4a` (`scripts/gate4a/kit.ts`). Deterministic, with no timestamps. The build refuses to change a kit under an annotation that has already been started.

| File | Content |
|---|---|
| `print-letter.pdf`, `print-a4.pdf` | One vector page each. Drawing at nominal size (1 EPS unit = 1 pt = 1/72 in). |
| `print.svg` | The same marks as an SVG |
| `preview.png` | Screen preview (1600 px wide) |
| `README.md` | Instructions in designer terms |
| `kit-manifest.json` | Fold ids and hinge axes, panel ids, arrow positions, scale geometry, frozen references, file hashes |
| `annotation.json` | The blank record (every semantic field `unknown`/null) |
| `photos/` | Photo folder |

**Geometry.** The cut and score lines are the frozen Gate 1 oracle-model polylines, drawn unchanged: cuts solid, scores dashed.

**Measurement aids (not artwork).** These are added on top:

- one panel id and one small arrow per panel. All 44 panels have one; narrow panels get the arrow above the id. Every arrow points to the top of the sheet (+y in EPS units). Each mark keeps ≥ 3 pt from every line.
- one blue fold id per hinge, ≥ 2.5 pt from every line, and nearer its own hinge than any other.
- outside the dieline: a title block stating that the inked side is the printed reference face, a 72 pt (1 in) square, a 50 mm bar and a cut/score legend.

**Fold ids = hinges.** A Gate 1 fold line can hinge several panel pairs, and these may fold differently, so Gate 4A records every hinge separately:

- a line with one pair keeps its id (`F01`);
- a line with several pairs gets a letter per pair, ordered top-to-bottom, then left-to-right (`F05A`…`F05D`).

The axis is the shared boundary of the two panel polygons on that crease.

| Structure | Panels | Hinges (fold ids) | Hinge graph | Printed size (approx.) |
|---|---|---|---|---|
| SPD082 | 13 | 12 | one piece, a tree (no loops) | 105 × 140 mm |
| SPD386B | 8 | 7 | one piece, a tree | 140 × 43 mm |
| SPD190 | 23 | 22 | one piece, a tree | 80 × 145 mm |

Geometry observations, recorded and not corrected:

- **SPD082 F06** (P08/P11): the hinge spans 98.19 pt against a model shared length of 97.42 pt, because Gate 1 flagged a 0.77 pt "crease drawn on top of cut" contact at its end.
- **Straightness.** F07A, F07B and F08 have shared-edge vertices 0.77–1.12 pt off a straight axis. That is inside the 1.5 pt on-line tolerance.

## Part 2 — Review page (`pnpm gate4a:review`)

- **Local only.** It binds to 127.0.0.1:4320, rejects any other Host header and any cross-origin POST, and serves only the kit preview and the photos.
- **Saving.** Every save is validated, written to `annotation.json` and appended to `saves.log` with its SHA-256.
- **Photo uploads** are written once (`wx`) and never overwritten.
- **Entry.** The owner never types coordinates or matrices: everything is a dropdown, a short text field or a fold/panel id.
- **Trial mode.** `GATE4A_REVIEW_DIR` points the page at a copy, for trying it out.

## Part 3 — Photos

There are eight required views for each structure:

- flat printed sheet before cutting;
- cut and scored sheet;
- partly assembled;
- assembled front, back, top and bottom;
- one perspective view showing at least three faces.

Other photos are optional. File names are stored in the record and their hashes go into the freeze. **No computer vision is run on any photo**; photos are human-review evidence only.

## Annotation schema

`dielinebench.gate4a.physical-annotation/1` is defined in [`gate4a-physical-annotation.schema.json`](gate4a-physical-annotation.schema.json) and validated by `scripts/gate4a/annotation.ts`.

| Level | Field | Values |
|---|---|---|
| record | `kit.manifestSha256`, `kit.oracleModelSha256` | The record is void if the kit or oracle model changes |
| record | `annotator {name, role}`, `date` | Role default: "human designer review (not a certified structural-packaging engineer)" |
| record | `material {stock, note}` | Free text |
| record | `printScale` | `paper` letter/a4/other; `printedAtActualSize` yes/no/unknown; `squareMeasuredMm`; `barMeasuredMm` (a warning if either is > 1% off nominal) |
| fold (per fold id) | `folded` | yes / no / unknown |
| | `direction` | mountain / valley / unknown, **from the printed reference face** |
| | `angle` | 0 / 45 / 90 / 135 / 180 / custom (+ `customAngleDeg` 0–180) / unknown |
| | `confidence` | physically-established / probable / unknown |
| | `note` | |
| panel (per panel id) | `printedFace` | exterior / interior / mixed-occluded / unknown |
| | `arrowDirection` | up / right / down / left / not-visible / unknown |
| | `finalFace` | front / back / left / right / top / bottom / interior / other / unknown |
| | `note` | |
| relations[] | `a`, `kind`, `b`, `outer`, `note` | `kind`: adjacent (meet after assembly) / overlaps / tuck / slot / glue; `outer` (overlaps only): a / b / unknown |
| assembly.steps[] | `action`, `folds[]`, `panels[]`, `joinType`, `note` | `joinType`: none / fold-only / glue / tuck / slot / tape / other / unknown |
| photos | the eight required views + `other` | File names in `photos/` |
| record | `status`, `notes` | in-progress / complete |

Conventions:

- **Reference face** is the printed (inked) side, which is the EPS drawn face, not mirrored.
- **Direction.** Valley means the panels come toward the viewer of the printed face and the printed faces meet inside the fold. Mountain means they go away from the viewer and the printed faces end up outside.
- **Angle** is the turn from flat: 0° flat, 90° right angle, 180° folded flat back.
- **Arrow direction.** Look straight at the panel's printed face with the object in its natural position. On upright faces, up is up. On top and bottom faces, the object's front edge is at the bottom of the view, so "up" means toward the back.

**Validation.**

- **Errors**, which block saving: unknown ids, invalid values, a custom angle outside 0–180, a relation from a panel to itself, `outer` on a non-overlap, unsafe photo names, or kit hashes that do not match.
- **Warnings**, which never change a value:
  - not folded but with a direction or a non-zero angle;
  - folded at 0°;
  - "established" while the direction or angle is unknown;
  - a mis-scaled print;
  - a missing photo file;
  - a relation recorded twice;
  - "complete" while something required is still missing.

**Freeze readiness** (`completeness.ready`) requires all of:

- annotator, date and material;
- both scale measurements, and "printed at actual size" answered yes or no (see the scale deviation below);
- every fold with `folded` known, and for folded hinges a known direction and angle;
- all eight photo views.

Assembly steps are optional (owner decision, 2026-11-03). Without them the assembly sequence is unknown and no sequence task is built. Nothing else depends on them.

Panel unknowns are allowed and reported; they reduce what can be graded.

**Scale deviation (owner decision, 2026-11-03).** The original rule required "printed at actual size = yes". All three samples were printed larger than actual size: SPD386B about 160%, SPD190 about 113%, and SPD082 unresolved. The owner chose to record the scale rather than block on it. A record is now ready when "printed at actual size" is answered yes or no and both measurements are entered. Mis-scaled measurements still raise a warning. This does not weaken anything the later stages use:

- Mountain/valley, fold angle, faces and assembly order do not depend on uniform scale.
- The transform engine and checks C1–C8 run on the frozen model geometry in points, never on measured sizes.

## Part 4 — Transform engine

**Implemented 2026-11-03**, after the owner's fold records existed, on the owner's instruction to move forward:

- code: `scripts/gate4a/transform.ts`;
- run with `pnpm gate4a:fold`;
- outputs `<id>/fold-result.json`, `<id>/fold-views.svg` and `fold-report.md`.

It follows the plan below unchanged. Tests cover the valley/mountain sign, independence from the reference panel, unknown propagation and hinge integrity.

**Inputs:**

- the frozen panel polygons;
- the hinges and their axes (`kit-manifest.json`);
- the human fold records;
- the reference panel.

**Frame.** The flat sheet lies in z = 0 with EPS x and y. The printed face normal is +z (the viewer of the printed face is at +z).

**Reference panel.** It is fixed at the identity, chosen by a rule set now:

- the single panel recorded as `bottom`;
- otherwise, the panel with the largest area.

The choice is recorded. It changes no relative result.

**Hinge rotation.**

- **Angle.** θ is taken from the record as given: `folded = no` gives 0; `unknown` makes the hinge unknown. Angles are never snapped, smoothed or optimised.
- **Rotation axis.** Let u be the in-plane unit vector perpendicular to the axis, pointing from the axis into the child panel, and let a = u × ẑ. Rotating u about a by +θ gives cos θ·u + sin θ·ẑ.
- **Sign.** A valley is a rotation of +θ about the axis line through its first endpoint (the child panel turns toward +z, so the printed faces come together). A mountain is −θ.
- **Symmetry.** The result must not depend on which side is the child. A unit test will check this by recomputing from the other panel as reference.

**Propagation.** T_child = T_parent · Rot_flat(hinge), breadth-first from the reference panel across the hinge tree. All three structures' hinge graphs are trees, so every panel has exactly one path. A panel whose path contains an unknown hinge is reported as unknown, together with the first unknown hinge on its path. Nothing is filled in for it.

**Output per computed panel:**

- the 4×4 rigid transform;
- the printed-face normal n = R·ẑ;
- the local X/Y axes R·x̂ and R·ŷ (Y is the arrow direction);
- the transformed polygon vertices;
- the transformed area centroid.

**FAIL and surface** (never repair) on any of:

- a non-orthonormal R, or det ≠ +1 beyond 1e-9;
- a hinge whose endpoints differ between its two transformed panels by > 0.01 pt;
- a hinge less straight than 1.5 pt;
- any consistency check below finding an impossible geometry.

If a future structure has a hinge loop, the hinge left out of the spanning tree must close within the edge tolerance, or the result is a FAIL.

## Part 5 — Consistency-check plan (tolerances fixed now, before any annotation)

**Implemented 2026-11-03** in `scripts/gate4a/checks.ts` with the tolerances below, unchanged. Results for the owner's records are in `benchmark/physical-dev/fold-report.md`.

**Live picture (2026-11-03).** The review page folds the unsaved draft with the same engine and checks, so the owner can flip folds and compare the shape with the book drawing and their sample. The owner makes and saves every choice. No AI reads fold directions from the book drawings, because that would make the answer key depend on the skill under test.

| Constant | Value | Why |
|---|---|---|
| `ANGLE_TOL` | 10° | Recorded angles are approximate (45° steps), and paper springs back |
| `EDGE_MEET_TOL` | 4.5 pt (≈ 1.6 mm) | 1.5 × the Gate 1 band (3 pt), allowing for paper thickness, which the zero-thickness model ignores |
| `PLANE_CONTACT_TOL` | 4.5 pt | Same reasoning, for faces lying on each other |
| `PENETRATION_TOL` | 1.5 pt | The Gate 1 on-line tolerance; deeper crossing is physically impossible |
| `CENTROID_MARGIN` | 1 pt | Below this, inside/outside is called ambiguous rather than decided |
| `ARROW_DOMINANCE` | cos 30° | The predicted arrow direction must be clearly one of up/right/down/left |
| Numerical | 0.01 pt, 1e-9 | Hinge integrity and rigidity (engine bugs, not physics) |

Each check compares a human observation with the transform computed from the human fold records. Results are **pass**, **inconsistent** or **not checkable** (an input is unknown).

| # | Check | Rule |
|---|---|---|
| C1 | Hinge integrity | Shared-edge endpoints coincide within 0.01 pt after transform |
| C2 | Rigidity | R orthonormal, det +1 |
| C3 | Observed adjacency (`adjacent`) | Some edge of A and some edge of B lie within `EDGE_MEET_TOL` of each other over ≥ 50% of the shorter edge |
| C4 | Overlap / glue / tuck / slot | Normals parallel or antiparallel within `ANGLE_TOL`; plane separation ≤ `PLANE_CONTACT_TOL`; projected overlap area ≥ 5% of the smaller panel. The model has zero thickness, so an overlap order is a physical fact the transform cannot confirm. It is flagged only if contradicted by a separation greater than `PLANE_CONTACT_TOL` in the opposite order. |
| C5 | Named faces | Outward normal o = n (exterior) or −n (interior). Same-name faces agree within `ANGLE_TOL`; front/back, left/right and top/bottom are antiparallel; front, right and top are mutually perpendicular; and up × forward points right. Only recorded faces are used. |
| C6 | Exterior/interior | With c_obj the area-weighted centroid of the computed panels: exterior needs (c_p − c_obj)·n ≥ `CENTROID_MARGIN`; interior needs ≤ −`CENTROID_MARGIN`; anything in between is ambiguous (not checkable). Valid for closed, roughly convex objects; otherwise reported as not checkable. As implemented, "roughly convex" means every panel the owner named as an outer face, with a known printed side, is a supporting plane: no vertex of any computed panel lies more than `PLANE_CONTACT_TOL` beyond it. |
| C7 | Arrow direction | v = R·ŷ. The object frame comes from C5 (at least two non-parallel named faces, else not checkable). If the face is horizontal (\|n·up\| ≥ cos 45°), view-up = toward the back; otherwise view-up is object up projected onto the face. View-right = view-up × n. The prediction is the largest of v·view-up (up), v·view-right (right) and their negatives (down, left), and must be ≥ `ARROW_DOMINANCE`. It is compared with the recorded direction; not-visible and unknown are skipped. |
| C8 | Impossible geometry | Two panels that are neither hinged nor in a recorded overlap/glue/tuck/slot relation and cross each other by more than `PENETRATION_TOL`: **FAIL**. Coplanar contact with no recorded relation: a warning to investigate. |

Any inconsistency stops oracle building for that structure until it has been investigated with the owner. That means either rechecking the sample and entering a corrected observation with a note, or fixing an engine bug with a test. **Software never edits a human value** to make a check pass.

## Part 6 — Development-only query oracles (after validation)

The oracles will be deterministic functions of the validated record and transform:

- `finalOrientation(panel, artworkRotation)` → up/right/down/left/unknown
- `finalNormal(panel)` → vector, plus a named face only where the owner recorded it
- `finalAdjacent(a, b)` → true/false/unknown
- `printedFace(panel)` → exterior/interior/unknown
- `visibleAfterAssembly(region)` → visible/occluded/unknown, **only** where the overlap order was physically established
- `relativeOrientation(a, b)` → 0/90/180/270/unknown

An unknown answer never becomes a graded fact.

**Implemented 2026-11-04** in `scripts/gate4a/oracles.ts`, and run with `pnpm gate4a:oracles`, which writes `<id>/oracle-answers.json`. The rules are the Part 5 rules and tolerances, shared through the same code: `viewDirection` (C7) and `edgeMeetFraction` (C3).

- **Gate.** A structure gets no answers while any check fails or is inconsistent, unless the owner has accepted that result as a known model limit in `accepted-limits.json`.
- **`finalOrientation`.** Artwork rotation is clockwise from the sheet's top, seen from the printed side. The view is the C7 view.
- **`finalFace`.** The owner's face name, used only where the geometry agrees within `ANGLE_TOL`.
- **`printedFace`.** The owner's value, used only where C6 passed for that panel.
- **`finalAdjacent`.**
  - True for hinged panels, or where edges meet within `EDGE_MEET_TOL` over at least 50% of the shorter edge.
  - False where no edge point comes within 2 × `EDGE_MEET_TOL`.
  - Otherwise unknown.
- **`visibleAfterAssembly`.** Answered only from an owner-recorded overlap order; none exist yet.
- **`relativeOrientation`.** Answered only for panels whose printed sides face the same way, snapped within `ANGLE_TOL`.

## Part 7 — Development task candidates (after the oracles)

Two or three candidate types per verified structure, all development-only:

- orientation transformation;
- final-face mapping (only where unambiguous);
- emergent adjacency;
- interior/exterior;
- sequential transformation;
- appearance-bias pairs (A looks upright when flat but ends wrong; B looks wrong when flat but ends right).

Gold answers come only from the annotation plus the transform. No final benchmark tasks are selected and no held-out structures are designated in Gate 4A.

**Implemented 2026-11-04** in `scripts/gate4a/tasks.ts`. The output is `benchmark/physical-dev/task-candidates.{json,md}`.

- **Selection.** Types are taken in a fixed priority order (orientation, appearance-bias, emergent-adjacency, interior-exterior, final-face), at most 3 types per structure and 8 questions per type.
- **Gold answers.** Each candidate's gold is an oracle answer, with the call recorded. Tests check that each call reproduces its gold.
- **Orientation and appearance-bias questions** fix the view by naming two owner-named anchor panels, for example "with panel P12 on top and panel P11 facing you", never just "upright".
- **Emergent-adjacency questions** leave out panels that lie flat on each other (glue, tuck, overlap). They pair the farthest-apart meeting pairs with the nearest pairs that do not meet.
- **Coverage.** SPD386B has no named top/front, so it has only adjacency questions. No sequence task exists because no assembly steps are recorded.

## Part 8 — No model calls

Gate 4A code has no network client, credential use or model call (`tests/gate4a.test.ts` checks the source). No LLM supplies any annotation.

## Part 10 — Gate 4A freeze (only after the human physical review is complete)

`benchmark/physical-dev/gate4a-freeze.json` will hash:

- the oracle models and the Gate 1/2/3 freeze references;
- the print kits (every kit file and manifest);
- the three human annotations and `saves.log`;
- the photo inventory with hashes;
- the transform results;
- the consistency-check results;
- the development oracle code.

Readiness: every record has `completeness.ready` and `status: complete`, checks C1–C8 have run with no unresolved inconsistency, and the owner has approved.

**Implemented (2026-11-04, owner: "Reviewed, freeze it").** `pnpm gate4a:freeze` (`scripts/gate4a/freeze-cli.ts`) writes the freeze and `pnpm gate4a:freeze --check` verifies it. It also hashes the task candidates, the accepted-limits file, the retired arrow readings, all Gate 4A code, `tests/gate4a.test.ts` and this plan.

It refuses unless:

- every record validates, is ready and is marked complete;
- the only open check results are owner-accepted model limits;
- the fold results and answer key on disk were built from the current records.

It never overwrites an existing freeze and records no clock time. After the freeze:

- `pnpm gate4a`, `gate4a:fold`, `gate4a:oracles` and `gate4a:candidates` refuse to run;
- the review page refuses to save records or photos.
