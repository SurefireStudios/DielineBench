# Gate 2: Pilot-5 construction

Status: **FROZEN 2026-10-30.** The freeze file is `benchmark/pilot5/pilot5-freeze.json`, sha256 `2534b4dfb046ae909df11883de2c9476bec91ba310d4d59a42977c79ab851a46`, with 78 file hashes. The review went as follows: blind human review P01–P04 20/20, P05 18/21; P05 prompt reworded to neutral wording; non-blind P05 re-check signed off. See `docs/manual-review/gate2-review-methodology.md`.

The guiding rule: *the model sees pixels; the grader sees geometry.*

## How to run it

| Command | What it does |
|---|---|
| `pnpm gate2` | Rebuilds every case from the frozen Gate 1 inputs; refuses if the Gate 1 freeze hash changed. Writes the cases, the placement counterfactuals, the manifest, the review packet and the 3D kit. Once Pilot-5 is frozen it never rewrites frozen files. |
| `pnpm gate2:review` | Local review page at http://127.0.0.1:4318/. For each case the reviewer first answers blind, from the same image, question and answer choices as the model. That answer is graded, saved and locked; only then does the server release the expected answer, evidence, source drawing and counterfactuals. The checklist and sign-off follow. Gold files are never served. Saves to `docs/manual-review/gate2-review.json`. |
| `pnpm gate2:freeze` | Writes `benchmark/pilot5/pilot5-freeze.json`. Refuses until all five cases are signed off with every check agreed, and only if a fresh rebuild matches every file on disk. `--check` verifies an existing freeze. |
| `pnpm gate2:grade <caseId> <response-file> …` | Offline grading of saved responses. |

## Layout

```
benchmark/pilot5/
  cases/DB-P0n/model/{image.png,prompt.txt}             the only files a model may ever see
  cases/DB-P0n/grader/render-spec.svg                   canonical render specification of image.png
  cases/DB-P0n/grader/{artwork.json,gold.json}          numeric artwork, oracle-derived gold and evidence
  counterfactuals/DB-P0n-CFk/…                          placement counterfactuals, same layout, not official tasks
  pilot5-manifest.json                                  provenance (deterministic)
  review-packet/                                        local human review packet (gitignored)
benchmark/feasibility-3d/SPD082/                        separate 3D kit, not part of Pilot-5
```

## The five cases

The case designs come from the frozen Gate 1 Pilot-5 (`corpus/pool/gate1-freeze.json`): SPD372A, SPD404A, SPD156, SPD082 and SPD212, with none substituted. Every counterfactual is a placement counterfactual (see below).

| Case | Design | Capability | What the model must do | Graded units | Placement counterfactual |
|---|---|---|---|---|---|
| DB-P01 | SPD372A | `structural_reading` (control) | Count panels and pieces; say whether each of two arrowed lines is a cut or a crease | 4 | CF1: arrow X moves from a crease to the outer cut (X flips) |
| DB-P02 | SPD404A | `region_crossings` | For each of 4 artwork rectangles, say whether a cut, a crease, both or neither runs through it. The middle line changes from cut to crease to cut but looks like one line. | 4 | CF1: A moves off the crease (A becomes `neither`). CF2: D moves onto a crease (D becomes `crease`) |
| DB-P03 | SPD156 | `panel_membership` | For 5 dot pairs, say whether both dots are on the same panel. Two pairs straddle free lock slits (same panel) and two straddle creases (different panels). | 5 | CF1: dot D moves to C's side of the crease (C-D becomes `same`) |
| DB-P04 | SPD082 | `adjacency_topology` | For 7 pairs of lettered panels, classify the join: `fold`, `cut` (they touch along a cut slit) or `none` | 7 | CF1: label G moves to a far-column panel (E-G becomes `none`) |
| DB-P05 | SPD212 | `structural_preflight` | For 6 regions on a three-piece layout, report every structural condition that applies (`crease`, `cut`, `off_material`, or `[]` when clean), defined neutrally rather than as problems, and list the regions on a different piece from A | 21 | CF1: C moves up onto a crease (C gains `crease`) |

Expected responses (computed by the oracles; unchanged by the grading corrections):

```
DB-P01 {"panels":3,"pieces":1,"X":"crease","Y":"cut"}
DB-P02 {"A":"crease","B":"cut","C":"both","D":"neither"}
DB-P03 {"A-B":"same","C-D":"different","E-F":"same","G-H":"same","I-J":"different"}
DB-P04 {"A-B":"cut","A-C":"fold","B-D":"fold","E-F":"cut","E-G":"fold","F-H":"fold","C-G":"none"}
DB-P05 {"A":["crease"],"B":["cut","off_material"],"C":[],"D":[],"E":["off_material"],"F":["crease","cut","off_material"],"different_piece_from_A":["D"]}
```

The exact prompts are in `cases/DB-P0n/model/prompt.txt`. Each counterfactual uses the same prompt text as its case.

## Placement counterfactuals

All six counterfactuals are **placement counterfactuals**:

- the frozen source structure (the dieline geometry) stays the same;
- one synthetic mark or region is moved, so that one known geometric relationship changes and so does its gold answer;
- the prompt text and image frame are unchanged, so the two images differ only where the mark moved.

They do **not** modify the package geometry. A true structural-geometry counterfactual, such as turning a cut into a crease, would need a modified oracle model. It may be explored later, but it is not part of Pilot-5. The counterfactuals are diagnostic assets, not official tasks.

## Model-facing images and the render specification

- **Canonical inputs.** The PNG files are the canonical model-facing inputs, and the freeze records the hash of every one.
- **Render specification.** Each PNG is rasterised from a deterministic SVG (`grader/render-spec.svg`), which is kept as the canonical render specification and also hashed.
- **Resolution.** A fixed 3 px per EPS unit (216 dpi) plus a 20-unit margin. Images are 1004–1311 px wide.
- **Drawing.** Cuts are solid black and creases dashed black, both 2.4 px. The geometry is the frozen oracle geometry, not the source JPG. Closed drafting gaps, all under 1.5 units, are drawn as the kind of line they close; that is the interpretation accepted at Gate 1.
- **Text.** Labels use a built-in stroke font. resvg runs without system fonts, so installed fonts cannot change the image.
- **Nothing extra.** No panel ids, coordinates or answers are drawn.
- **Raster reproducibility.** Byte-identical PNG regeneration has been verified **only on the build machine** (Windows 11 x64, resvg 2.6.2). Other platforms or renderer versions may anti-alias differently, so cross-platform pixel identity is **not** claimed.
  - After the freeze, the frozen PNGs stay canonical. A pixel-only difference on another machine is reported, not treated as a failure.
  - The gold answers, oracles and grader never read pixels, so they are platform-independent.

## Ambiguity policy

Every graded item must pass three rules:

1. **Definite oracle answer.** The frozen Gate 1 oracle, with its 3-unit band, must give a definite answer.
2. **Clarity margins.** The answer must stay the same under stricter bands:
   - 8 units (about 2.8 mm) for dots and rectangles;
   - 10 units for panel letters;
   - 12 units around arrow targets;
   - panel pairs answered `none` must be at least 10 units apart.

   In practice, a line counts as running through a rectangle only if it runs at least 8 units inside it, and every other line is more than 8 units away.
3. **Refuse, don't drop.** An item that fails either rule makes the build fail. It is never graded and never silently dropped.

## Grader (`dielinebench.pilot5.grader/2`)

**Parsing.** The grader tries these in order:
1. The whole reply, trimmed, parsed as JSON. It must be an object.
2. Otherwise, it extracts exactly one syntactically valid JSON object from the reply, whether surrounded by prose or inside a Markdown code fence.

If there are zero candidate objects, or more than one, the reply is `malformed` and every unit is graded `invalid`.

**Format compliance.** `strictFormatCompliance` (true or false) records whether the reply was the bare JSON object and nothing else. A fenced reply counts as `false`. It is reported as a diagnostic only and never affects any accuracy.

**Validation.** Extracted JSON is validated exactly like raw JSON. Each unit is graded:
- `correct`;
- `incorrect`;
- `missing`: the key is absent or null;
- `invalid`: wrong type, or a value outside the allowed set.

Strings match the allowed options after trimming, ignoring case. Extra top-level keys are reported and ignored. In a list, an unknown value makes that whole list invalid.

### P05 logical dependencies

A region that lies partly on and partly off the board necessarily crosses the board's outer cut line. For such a region, `cut` and `off_material` are two descriptions of one geometric fact. They are graded as **one unit**: `X.cut+off_material`, which is correct only if both labels are given.

This applies to two regions:
- **B**, which crosses outer cut C01 at the top edge;
- **F**, which crosses C01 at the bottom edge and, separately, crease F12.

Both labels stay in the expected response, and each `gold.json` records the relationship under `dependencies`.

The other P05 labels were audited and stay independent:
- **E (entirely off the board).** Here `off_material` does not imply `cut` or `crease` either way, because B also has `off_material` but does cross a cut.
- **`crease`** is never implied by another label.
- **Piece membership** is a separate question.

The geometry was not changed. P05 now has 21 graded units instead of 23, and Pilot-5 has 41 instead of 43.

### Metrics

No primary metric is chosen here, and cases are not selected or tuned on model results.

| Metric | Weighting | Role |
|---|---|---|
| Complete Case Rate | each of the five cases equally | reported |
| Macro Requirement Accuracy | accuracy within each case, then the five averaged equally | reported |
| Micro Requirement Accuracy | pooled over all 41 units | secondary diagnostic only |
| Per-case results | all five, individually | always reported |
| False-finding rate, miss rate | — | diagnostics |
| Strict-format compliance rate | — | diagnostic only, never part of accuracy |

The grader uses no model, no network and no LLM.

## Provenance

`pilot5-manifest.json` records:
- the Gate 1 freeze hash `eb0faa4c…c242`;
- for each case and each counterfactual:
  - the source EPS and JPG hashes;
  - the oracle-model hash;
  - the hashes of the artwork spec, the canonical PNG, the render-spec SVG, the gold answer and the prompt;
  - the counterfactual kind;
- the grader version;
- the rendering settings, including the raster-reproducibility note;
- the hashes of every code file that the gold answers and images depend on, including the oracle package.

The Gate 2 freeze will hash all of these, plus the human review record.

## Known weaknesses

1. **Corpus rights.** The images are derived renders of the private corpus (decision D6). They are gitignored and not published. Before Gate 3, the owner should confirm that sending them to model APIs is allowed.
2. **Precision is deliberately easy.** The clarity margins mean no answer needs fine visual precision. Difficulty is meant to come from structure, so the cases do not test fine near-line reading.
3. **Counterfactuals move marks, not geometry.** They test whether a model tracks a mark's position, not changes to the structure itself.
4. **Panels are geometric faces.** In DB-P03 a hooked lock slit leaves its tab on the same panel. A designer might informally call that tab a flap. The prompt defines panels by "travel without crossing a line", but the reviewer should confirm the wording reads fairly.
5. **The control case is easy.** DB-P01 is meant to be the floor.
6. **E's three negatives.** In DB-P05, E's `crease`, `cut` and piece answers all follow from E being entirely off the board. They are kept as separate units because no other label implies them, but the reviewer may judge them as one fact.
7. **No 3D claims.** No case makes a 3D claim. The SPD082 kit is separate and nothing in it is populated.
