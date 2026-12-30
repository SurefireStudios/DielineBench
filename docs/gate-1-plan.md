# Gate 1 plan (narrowed) — candidate pool and geometry oracles

Status: **executed 2026-10-27; human design review complete; approved 2026-10-30; pool frozen** (`corpus/pool/gate1-freeze.json`). Results: `corpus/reports/gate-1-report.md`.

This replaces the earlier draft (about 30 designs, raster checks across all 196, an override table for line semantics, knockout clipping). The project owner narrowed Gate 1 so the project does not over-engineer before a model failure has been shown.

## Objective

Freeze a small, human-verified candidate pool and prove that deterministic geometry oracles are correct for exactly the structures the Pilot-5 may use. Gate 1 does not validate all 196 designs.

## Decisions (project owner, 2026-10-27)

| # | Decision |
|---|---|
| D1 | Exclude designs with dotted or non-standard line semantics from the pool. No override system. |
| D2 | Keep the 3-unit gap-closing rule for corpus analysis. In pool designs, a human reviews every closed gap longer than 1.5 units. |
| D3 | Exclude the knockout-fill designs SPD196, 330, 332, 350 and 352. No polygon clipping. |
| D4 | A panel is a geometric material face of the cut + crease graph. No semantic roles (glue flap, dust flap, front panel). |
| D5 | The project owner reviews as a human designer. This is described as human designer review, not professional structural-packaging-engineer certification. |
| D6 | The EPS and JPG corpus is private source material and is never published or redistributed. Later benchmark assets are derived or generated, not a dump of the source CD. |

## Scope

- Narrow the 27-design shortlist to about 12–15 designs, chosen for diversity and interpretability. Roughly two each of: simple/control, panel membership, cut vs crease, asymmetric, orientation, flap/occlusion, complex/full preflight. Overlap between these is fine.
- The complexity score is for triage only. It makes no claim that a more complex structure is harder for a model.
- "Orientation", "occlusion/flap" and "complex fold" stay hypotheses until human fold semantics exist.

## Work

1. **Independent checks**, on pool designs only:
   - panel counts;
   - adjacency;
   - piece count;
   - every closed gap over 1.5 units;
   - cut versus crease;
   - panel area against material area;
   - any ambiguity surfaced rather than forced.
2. **Oracles**, all with an explicit ambiguity state: `panelAt`, `regionCrossings`, `adjacentPanels`, `pieceOf`, `pieceCount`, `panelCount`, `lineKind`.
3. **Validation**: deterministic tests plus human-labelled probe points. The probes cover interiors, near-crease and near-cut points, outside points, multi-piece cases and tricky geometry.
4. **Local human-review packet.**
5. **3D feasibility**: choose 3–5 pool structures for later physical annotation and propose a schema. Nothing is populated or inferred.
6. **Pilot-5 structure recommendation.** No questions.

## Hard stop

No frontier-model queries, adversarial artwork, benchmark prompts, scoring rubrics or publishing, and no start on Gate 2.

## Revision (2026-10-28): human review

The engineering side is accepted provisionally, and human structure review is still required for all 13 designs. Probe labelling is reduced to a precommitted, stratified subset.

**Probe subset**

- **Size:** exactly 4 probes per design, 52 in total.
- **Slots:**
  1. a clear interior (for a multi-piece design, from a secondary piece when possible);
  2. near or on a crease;
  3. near or on a cut;
  4. a tricky probe if the design has one, otherwise an outside probe.
- **Locking:** the algorithm and the selected ids are in `docs/manual-review/gate1-human-probe-selection.json`, written before any label existed. Later runs verify the file and never recompute it.
- **The other 104 probes** are automated diagnostics only.

**Human probe acceptance**

- A definite oracle answer must equal the human label.
- An ambiguous answer accepts `on-line`, `unsure` or a declared candidate.
- Every disagreement is reviewed and explained individually.
- Oracle geometry is never changed to make a label pass.

**Gate 1 exit**

1. All 13 structure checklists are signed off by the human designer.
2. All 52 precommitted probes are labelled.
3. Every determinate label agrees, or its disagreement is resolved.
4. Tests are green.
5. No frontier model has been queried.
6. No benchmark prompt, rubric or adversarial artwork exists.

The review is done in a local-only utility (`pnpm gate1:review`). It is not product UI.

## How it was implemented

| Piece | Where |
|---|---|
| Oracles | `packages/oracles` |
| Raster region labelling of the JPGs | `packages/corpus-analyzer/src/rasterRegions.ts` |
| Pipeline | `scripts/gate1/` (`pnpm gate1`) |
| Probe selection | `scripts/gate1/selection.ts` |
| Review utility | `scripts/gate1/review-server.ts`, `review-ui.html` (`pnpm gate1:review`) |
| Tests | `tests/oracles.test.ts` |
| Fold-annotation schema | `docs/fold-annotation.schema.json` and `docs/fold-annotation-schema.md` |
