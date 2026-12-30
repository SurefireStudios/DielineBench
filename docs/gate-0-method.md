# Gate 0 method

Every stage is deterministic, needs no network or API key, and never writes to the source archives.

```
EPS.zip / 200dpi JPG.zip  (read-only, outside the repo)
  └─ corpus:inventory  → corpus/raw/{eps,jpg} working copies, SHA-256 inventory, pairing checks
     └─ corpus:parse   → corpus/normalized/<id>.json  (classified geometry, exact source coordinates)
        └─ corpus:analyze  → features + panel candidates (written back), classification summary,
           │                 features.json, complexity, candidate-rankings
           ├─ corpus:previews → corpus/previews/<id>.{svg,png}, contact sheets
           ├─ corpus:validate → EPS↔JPG pixel correspondence (all 196), manual-validation reports
           └─ corpus:report   → anomalies, candidate shortlist, dataset-index.json, gate-0-report.md
```

## 1. Parsing (packages/eps-parser)

- **Container.** 195 files are plain-text EPS. One (SPD324) has a DOS EPS binary header (`C5 D0 D3 C6`) with a TIFF preview. Its PostScript section is extracted using the header offsets.
- **Line endings.** The files use classic-Mac CR line endings, normalized to LF. Every path records 1-based line numbers in that normalized text.
- **Scope.** Only the page section between `%%EndSetup` and `%%PageTrailer` is interpreted. The prolog and setup sections only define Illustrator procsets. No PostScript is executed.
- **Operator table.** The table is fixed and contains only operators that occur in the corpus:
  - geometry: `m l L c C v V y Y`
  - paint: `N n F f S s B b`, plus `*` (guide)
  - style: `w d j J M K k G g R O A Ar XR D Ap`
  - structure: `u U *u *U Lb Ln LB`
  - tag: `XT`
  - raster: `XG Xh XI XH`

  Any other operator is reported as unknown. If a path was under construction when it appeared, it is reported with severity `geometry`. Result on this corpus: **0 unknown operators**.
- **No transforms.** No `cm`, `concat`, `translate`, `scale` or `rotate` occurs in any page section. The `XT /BBAccumRotation` values are Illustrator bookkeeping only; the coordinates are already final.
- **Curves.** `v` uses the current point as the first control point. `y` uses the end point as the second control point. Closing operators (`s b f n`) add the closing segment explicitly.

## 2. Classification (packages/corpus-analyzer/src/classify.ts)

Rules are applied in this order. Every path records the reasons for its class.

| Rule | Class |
|---|---|
| Illustrator guide (`(N) *`, `(S) *`, `(s) *`) | excluded — not printed (3,214 guides) |
| On a hidden or non-printing layer | excluded (SPD386A and SPD390B carry a hidden template layer holding a scanned raster) |
| Unpainted path | excluded |
| Zero length, butt caps | excluded — a stray anchor point paints nothing (192 in the corpus) |
| White fill, no stroke | excluded as a *knockout fill*, but still used as an occluder |
| Non-white filled shape | unclassified (SPD154 black dots, SPD196 tiny fills) |
| White fill + stroke | stroke classified by its dash; the fill is used as an occluder |
| Non-black stroke | unclassified (never occurs; every stroke is CMYK 0 0 0 1) |
| Extends > 1 unit outside `%%HiResBoundingBox` | unclassified (never occurs) |
| Solid stroke `[]` | **candidate CUT** |
| Dash `[3]` | **candidate CREASE** |
| Other dash with on-length > 0.1 (`[9 3]`, `[5]`, `[5 1]`) | candidate CREASE, flagged for review |
| Dotted (on-length ≤ 0.1, e.g. `[0.01 2]`) | **unclassified**: role is ambiguous (perforation, score or annotation) |

Stroke width is **not** used to classify. Width 0.5 carries every crease, but also 364 cut paths.

**Painter's model.** A white fill hides every line painted before it. `measureOcclusion` reports how much cut and crease length lies under a later knockout fill, by sampling at 0.5 units with a stroke-half-width margin. Geometry is never removed; it is kept as drawn and flagged.

## 3. Structure (packages/geometry)

- **Planar arrangement.** Curves are flattened (chord ≤ 2 units). Pieces are split at crossings and T-junctions, and end points within **0.5 units** are snapped together. Coincident edges are merged and keep every source kind and path id. Dangling chains are pruned, faces are traced with a half-edge walk, and nested components are resolved as holes.
- **Drafting-gap closing.** Many drawings stop a line 0.5–3 units short of the line it visibly meets; the corpus histogram of free-end gaps has no clean break below 3. A free end (degree 1) is joined to the nearest other geometry within **3 units** in either of two cases:
  - the target is another free end, or
  - the target lies within a 45° cone ahead of the free end.

  The joins are recorded in `stats.arrangement.closedGaps`; source geometry is unchanged. Without this step, 86 designs had low panel confidence and 4 had no closed outline. With it, 5 are low and 0 lack an outline.
- **Material.** Material is even–odd inside the cycles of the cut-only arrangement, after gap closing, with dangling edges and bridges removed. Pieces are the material faces of the cut-only arrangement. Holes are cut loops nested inside material.
- **Panels.** Panels are the material faces of the combined cut + crease arrangement, excluding slivers (area below 0.05% of material, or compactness below 0.01).
  - Neighbours are faces across a crease-only edge; nested regions are resolved to their host face.
  - Panel ids run top-to-bottom, then left-to-right.
- **Panel confidence.**
  - `unavailable`: no material.
  - `low`: dangling crease > 15%, more than 3 slivers, or panel area ≠ material area by > 0.5%.
  - `medium`: no creases, unclassified paths, dangling crease > 2%, 1–3 slivers, chained snaps, a closed gap > 2 units, or crease-connected groups ≠ pieces.
  - `high`: otherwise.
- **Fold lines.** Straight crease segments are grouped into maximal collinear runs (0.5° angle, 0.5-unit offset, ≤ 1-unit gap). Each curved crease run counts as one fold line.

## 4. Validation

- **All 196 designs: pixel correspondence.** The JPG previews are exactly `%%HiResBoundingBox` at 200 dpi; all 196 match within 3 px, and the JFIF density is 200×200 dpi.
  - Classified geometry is rasterized in that pixel frame, in source painting order, with the EPS stroke widths, dash arrays, line caps and knockout fills.
  - Ink is luminance < 160. Recall and precision are measured with a 3-px match radius over a ±4-px offset search.
  - **Negative controls:** removing one crease drops recall to about 0.91, and shifting the cuts by 3 units drops F1 below 0.9 (see `tests/corpus.test.ts`).
- **Manual sample.** SPD074, 076, 078, 080 and 082 each have 10 automated invariants, plus a visual checklist with panel, fold-line and piece counts made independently from the JPG (`docs/manual-review/notes.json`). The reviewer is the AI assistant; **packaging-designer sign-off is still pending.**

## Assumptions

1. Solid = cut and dashed `[3]` = crease is the corpus convention. It holds for every file with creases (191), but it is a drawing convention, not physical ground truth.
2. Coordinates are PostScript points (1/72 in). Nothing states that the drawings are 1:1 with the physical carton, so **no millimetre values are derived**.
3. The 0.5-unit snap and 3-unit gap-close tolerances suit drawings of this size (roughly 150–600 units across). Gaps up to 3 units are treated as drafting imprecision, not intentional nicks.
4. Hidden layers, guides and stray anchor points are not part of the design. The JPGs and `%%HiResBoundingBox` agree on this for every file.
5. The JPGs are previews rendered from these EPS files, so they can validate the parser. They are not an independent ground truth.

## EPS features that cannot be interpreted safely (left flagged, not forced)

- **Dotted strokes** (`[0.01 2]`, `[0.01 1]`, 7 files): could be a perforation, a score or an annotation.
- **Nonstandard dashes** (`[9 3]` SPD288, `[5]` SPD292/298, `[5 1]` SPD322): classified as crease candidates, but they may encode a different fold type (reverse or partial crease).
- **Black filled shapes** (SPD154 dots, about 4 units across): could be punch holes, glue points or registration marks.
- **Knockout fills** (SPD196, 330, 332, 350, 352): the visible structure differs from the drawn vector structure. In SPD352 a white rectangle turns a drawn circle into two D-shaped holes. A geometry-faithful structure needs polygon clipping, which is not done at Gate 0.
- **Mountain/valley direction, fold angles, glue areas, inside/outside print side:** not encoded in the files at all.
