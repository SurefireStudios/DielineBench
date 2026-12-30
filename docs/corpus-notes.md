# Corpus notes (Gate 0 findings)

Source: a structural-package-design reference CD with 196 dielines (`SPD074`–`SPD422`, some as A/B pairs). Every EPS was written by Adobe Illustrator 8.0, and the original EPS titles survive (e.g. SPD082 = “Cube.eps”). The EPS files are dated 2003; the JPGs, 2005.

## What the files contain

- **Inventory.** 196 EPS and 196 JPG, paired one-to-one by ID with no duplicates. The JPG archive also contains a `.DS_Store`, which is ignored and recorded. Every JPG is JFIF at 200 dpi.
- **Geometry.**
  - 1,114 cut paths and 1,526 crease paths, plus 14 unclassified and 193 excluded non-guide paths.
  - 3,214 Illustrator guides: construction lines, often spanning ±8,000 units.
- **Stroke colour.** Every stroke is CMYK `0 0 0 1`. There are no colour-coded layers (no red bleed, no green glue).
- **Dash patterns.**

  | Pattern | Files | Use |
  |---|---:|---|
  | `[]` solid | 196 | cut |
  | `[3]` | 191 | crease |
  | `[0.01 2]` | 4 | dotted |
  | `[0.01 1]` | 3 | dotted |
  | `[5]` | 2 | variant crease |
  | `[5 1]` | 1 | variant crease |
  | `[9 3]` | 1 | variant crease |

  182 files follow the solid/`[3]` convention with no unclassified path.
- **Stroke widths.** Two widths dominate: 1 and 0.5. Every crease is 0.5, but 364 cut paths are also 0.5, so width does not separate cut from crease.
- **Curves.** 95 files contain curves.
- **Pieces and components.** 31 designs have multiple pieces (e.g. a carton plus an insert). 95 have more than one cut component; most of the rest are holes and free-floating lock slits.
- **No-crease designs.** Five designs have no crease at all (SPD408A, 414A, 414B, 416, 418); these are flat cut parts.
- **Duplicates.** No exact or mirror-image duplicate structures on a 0.5-unit grid. SPD380B and SPD382B have identical counts and topology and differ only in lengths (likely size variants); worth a human look.

## Parser accuracy

- All 196 files parse with no failure and no unknown operator. The only warning is the informational DOS-EPS-container notice (SPD324).
- **Pixel correspondence against the JPGs.**
  - F1 median 1.0, minimum 0.966; 194 of 196 designs score ≥ 0.98.
  - Every design under 1.0 is explained by content deliberately left unclassified (dotted strokes, black dots). With that content drawn, every design reaches F1 ≥ 0.9999.
- **Manual validation.** All five samples (SPD074–082) pass the 10 automated invariants and the visual checklist, with panel, fold-line and piece counts matching independent counts from the JPG. Packaging-designer sign-off is pending.

## Traps found (and how they are handled)

1. **Stroked guides.** SPD082 contains two diagonal construction lines stored as `(S) *` guides. They look like cuts in a naive parse, but the JPG and the bbox both exclude them. Guides are excluded.
2. **Drafting gaps.** Creases routinely stop 0.9–1.5 units short of the outline, and outline segments miss each other by up to about 3 units. A directional gap closer is applied; see the method.
3. **Knockout fills.** White-filled shapes hide earlier lines; the painter's model is applied.
   - SPD332: creases run under the white-filled window, so the JPG shows no crease inside it.
   - SPD352: a white rectangle turns a drawn circle into two D-shaped holes.
   - Measured hidden length: SPD330 282, SPD350 250.5, SPD332 125.5, SPD352 64.5, SPD196 1.5 units.
4. **Hidden template layers.** SPD386A and SPD390B carry a hidden second layer with the original scanned TIFF (`…scans liners SPD:248-249.tif`). It is excluded.
5. **Stray anchor points.** 192 zero-length paths are leftover Illustrator points that paint nothing.
6. **Creases drawn over cuts.** In 64 files (e.g. SPD074's slot ends), a continuous crease line runs across short cut segments. The cut takes precedence for topology; this is recorded as info.

## Known limitations at Gate 0

- **Five designs with low panel confidence.**
  - SPD196: knockout fill and slivers.
  - SPD216, SPD272, SPD356B: creases with free ends beyond 3 units.
  - SPD296: the parser render matches the JPG, but the panel area exceeds the material area by 15×; the cut-only outline is not resolved correctly.

  None of these is on the shortlist.
- **Panels are faces of the drawn line graph.** A face is not necessarily what a designer would call a panel. A glue strip, a dust flap and a body panel are all just "faces".
- **No fold semantics are inferred:** no fold angle, no mountain/valley direction, no inside/outside side.

## Recommendation

**The corpus is suitable for deterministic, geometry-graded evaluation of 2D structural questions**, on the reviewed subset. Suitable questions:

- which panel a point lies in;
- whether a mark crosses a cut or a crease;
- which panels are adjacent across a fold;
- how many pieces or panels there are;
- whether a line is a cut or a crease.

The evidence:

- 196/196 files parse with no unknown syntax.
- The geometry reproduces the supplied previews pixel-for-pixel.
- Panel segmentation is high or medium confidence for 191 of 196 designs.
- 175 designs carry no review-level anomaly.

**It is not yet sufficient for 3D or assembly questions** (front/back after folding, upside-down artwork, flap occlusion order). Those need fold semantics that the files do not contain. That is the planned human-annotation step for a small selected set, and it belongs to a later gate.

**Before Gate 1, a human should:**

1. Confirm the five manual-validation reports.
2. Decide what the dotted and variant-dash lines mean (7 + 4 files).
3. Accept or reject the 3-unit gap-closing tolerance.
4. Review the 27-design shortlist.
