# Structural complexity score (`gate0-v1`)

A 0–100 score built only from measured geometry, not from aesthetics. Implementation: `packages/corpus-analyzer/src/complexity.ts`. A per-design breakdown is stored in `corpus/reports/candidate-rankings.json` (`complexityById`).

## Formula

For each component *i* with measured value *vᵢ*, fixed cap *capᵢ* and weight *wᵢ*:

- count features: `termᵢ = min(1, ln(1 + vᵢ) / ln(1 + capᵢ))`
- ratio features: `termᵢ = min(1, vᵢ / capᵢ)`

`score = 100 × Σ wᵢ · termᵢ`, rounded to 0.1. The weights sum to 1.

Caps are constants, so a design's score does not depend on which other designs are in the corpus. They were frozen at Gate 0 at each feature's corpus 95th percentile, rounded up. The log scale makes early increments count more than late ones (the step from 2 to 6 fold lines matters more than the step from 30 to 34).

| Component | Feature (see `DesignFeatures`) | Weight | Cap | Corpus p50 / p95 / max |
|---|---|---:|---:|---|
| creaseLines | fold lines = maximal collinear crease runs + curved crease runs | 0.20 | 25 | 9 / 22 / 48 |
| cutSegments | cut segments as drawn (line + curve) | 0.15 | 90 | 40 / 85 / 197 |
| curves | curve segments, cut + crease | 0.10 | 30 | 0 / 29 / 76 |
| components | connected components − 1 (pieces, holes, loose slits) | 0.10 | 4 | 0 / 4 / 9 |
| intersections | crease–crease junctions + cut–crease junctions | 0.15 | 50 | 21 / 46 / 79 |
| panels | panel candidates | 0.15 | 30 | 13 / 26 / 47 |
| asymmetry | 1 − max(mirror L/R, mirror T/B, 180° rotation) score | 0.10 | 0.65 (linear) | 0 / 0.634 / 0.737 |
| graphDepth | max BFS depth of the panel crease-adjacency graph | 0.05 | 6 | 3 / 6 / 7 |

## Known limitations

- `cutSegments` depends on drawing style. A curve drawn as many short Béziers scores higher than the same curve drawn as one segment.
- `components` mixes genuinely separate pieces with holes and free-floating slits. All three add structure, but they are different kinds of structure.
- The asymmetry proxy samples line geometry about the bbox centre with a tolerance of diag/150. It knows nothing about panels or artwork.
- Panel-derived terms inherit the panel-segmentation confidence. Five designs are `low` (see `anomalies.md`).
- The score ranks **structural** complexity. It is not a prediction of task difficulty for any model.

Changing any weight, cap, or feature definition must change `COMPLEXITY_VERSION`.
