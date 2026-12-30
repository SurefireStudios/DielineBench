# Gate 2 human review: methodology note

Reviewer: Stephen Fitzgerald, project owner. This is a human designer review, not certification by a professional structural-packaging engineer.

## 1. Blind review (2026-10-30)

For each case, the reviewer first answered the model's question from the model's image, prompt and answer choices, without seeing the expected answer. Each answer was graded by the benchmark grader and locked before the expected answer was shown. The reviewer then completed the five checks and signed off all five cases. That record, `docs/manual-review/gate2-review.json` (sha256 `08744a18c883a6e48304692119dfdba180b76cdb789df4537100316a585239d8` at sign-off), is kept unchanged. The review utility locks signed-off cases.

| Case | Blind agreement with the expected answer |
|---|---|
| DB-P01 | 4/4 |
| DB-P02 | 4/4 |
| DB-P03 | 5/5 |
| DB-P04 | 7/7 |
| **P01–P04 total** | **20/20** |
| DB-P05 | 18/21 |

The three labels missed in DB-P05:

- **B `off_material`:** the reviewer gave `cut` only. Region B extends 15 units past the top edge of the material.
- **F `off_material`:** the reviewer gave `crease` and `cut` only. Region F extends 11 units past the bottom edge of the material.
- **D `different_piece`:** the reviewer did not list D under `different_piece_from_A`. D lies on piece K3 (the right-hand piece), and A lies on piece K1 (the centre column).

In grading, B's and F's `cut` and `off_material` labels form one unit each, so these two misses are two of the three units. The third is D's piece membership.

## 2. Geometry re-check

All three expected answers were re-checked against the frozen oracle evidence. All three are correct:

- B and F each cross outer cut C01 and lie partly off the material;
- D covers panel P09 of piece K3.

No geometry, artwork, gold answer, graded unit or grader logic was changed.

## 3. Finding

The DB-P05 prompt asked the reviewer to "list every problem that applies". To a packaging designer, artwork running past the cut edge is normal bleed, not a problem. The discrepancy exposed a semantic ambiguity in the word "problems". It was a wording confound, not a geometry error.

## 4. Clarification (before the benchmark freeze, and before any model was queried)

The DB-P05 prompt now asks, for each labelled region, for "every structural condition that applies based only on the dieline geometry". The labels are defined neutrally:

- `cut`: any part of the marked region intersects a solid cut line.
- `crease`: any part of the marked region intersects a dashed crease line.
- `off_material`: any part of the marked region lies outside all material regions bounded by the solid cut geometry.
- `different_piece_from_A`: the regions that lie on a separate physical piece from the reference region A.
- A region with none of these conditions is clean, and is given an empty list `[]`.

Nothing is described as a problem, error or defect.

The owner's requested names were `crosses_cut`, `crosses_crease` and `different_piece`, plus an explicit `clean` label. The prompt keeps the existing answer tokens (`cut`, `crease`, `different_piece_from_A`, and `[]` for clean) with those definitions, because the expected labels, graded units and grader logic were not to change.

| | Prompt sha256 |
|---|---|
| Before (seen at the blind review; text kept in `docs/manual-review/gate2-DB-P05-prompt-at-blind-review.txt`) | `59be84175d0d735380cc8fbed0d01f1cc042cc8150cb467feb7fae03c77c83a5` |
| After | recorded in `benchmark/pilot5/pilot5-manifest.json` |

DB-P05-CF1 shares the prompt, so it changed identically.

## 5. Post-clarification re-check (not blind)

The reviewer had already seen the DB-P05 answers before the clarification. The re-check of the reworded prompt is therefore recorded separately under `rechecks` in the review file and is **not** described as blind. The Gate 2 freeze requires that re-check to be signed off for the current prompt hash.
