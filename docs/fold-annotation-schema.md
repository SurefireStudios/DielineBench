# Fold annotation schema (proposed, not populated)

The strongest DielineBench hypothesis is about what a flat design becomes once it is folded, but the EPS files cannot answer that. They contain no:

- mountain/valley direction;
- fold angle;
- print side;
- glue semantics;
- assembly order.

None of these is inferred automatically. This schema defines what a human would have to record, from a physical sample or source documentation, before any 3D question could be graded.

- Machine-readable schema: [`fold-annotation.schema.json`](fold-annotation.schema.json) (`dielinebench.fold-annotation/0.1`).
- Empty templates for the recommended structures: `corpus/pool/fold-annotation-templates/` (SPD082, SPD386B, SPD212, SPD190, SPD256). Every fold line is pre-listed with the panels it hinges; every semantic field is `null`.

## Identifiers

Annotations refer to the Gate 1 oracle model of the same design:

| Id | Meaning | Ordering |
|---|---|---|
| `F01…` | Fold lines (collinear crease runs) | top-to-bottom, left-to-right by centre |
| `P01…` | Panels | same ordering |
| `K1…` | Pieces | — |
| `C01…` | Cut paths | — |

Each annotation stores the SHA-256 of the model file. If the model changes, the annotation is void, so ids can never drift silently.

## Fields

| Field | Level | Meaning |
|---|---|---|
| `printSide` | design | Which face of the flat sheet is the printed (outside) face once assembled: `drawn-face` (facing the viewer in the EPS), `reverse-face` or `unknown` |
| `folds[].foldLine` | fold | `F..` id; every fold line appears once |
| `folds[].panels` | fold | Panel pairs hinged by this fold (copied from the model) |
| `folds[].direction` | fold | `mountain` / `valley` **as seen from the drawn face** |
| `folds[].angleDeg` (+ `angleTolerance`) | fold | Dihedral angle in the assembled state: 0 = flat, 180 = folded back on itself |
| `folds[].folded` | fold | Whether the crease is folded at all; some scores stay flat |
| `folds[].insideFaceOf` | fold | Per panel: does its drawn face end up inside the fold? |
| `folds[].confidence` | fold | `established` / `probable` / `unknown` |
| `assembly.joins[]` | design | Panel pairs fixed together (`glued`, `tucked`, `slot-lock`, `other`), with which faces touch |
| `assembly.order` | design | Ordered steps listing folds and joins |
| `assembly.pieceRelations` | design | Multi-piece designs: how pieces relate once assembled |
| `overlaps` (optional) | design | Overlap stacks, outermost first, as seen from outside the finished object |

## Rules

1. **Unknown stays `null`.** A partial annotation is fine; a guessed one is not.
2. **Record the method:** physical sample (board, scale, photos) or source documentation.
3. **The annotator's role is stated as it is.** Human designer review is not professional certification.
4. **Fold semantics can make a question gradeable only for folds marked `established`.**

## Expected effort

These are estimates, not measurements:

- **Making the samples:** about 30–60 minutes per design for the cutting and creasing (print at a recorded scale, since the files' physical scale is unverified; then cut, crease and fold).
- **Annotating:** about 5–10 minutes per design for single-piece designs with fewer than 15 folds (SPD082, SPD386B), and 20–30 minutes for SPD190, SPD256 and SPD212.
