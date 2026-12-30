# SPD082 3D feasibility experiment (not part of Pilot-5)

This is a separate experiment. Nothing here is ground truth, and no 3D question may be graded from it until a human has physically made the structure and recorded what happened.

The EPS corpus does not record fold direction, fold angle, inside or outside, glue joins or assembly order. Gate 1 confirmed this. This kit lets a human designer establish those facts by hand for one design.

## What is here

| File | Purpose |
|---|---|
| `printable-dieline.svg` | The SPD082 dieline at its nominal size (1 EPS unit = 1 pt = 1/72 inch), with fold ids in blue and panel ids in grey |
| `printable-dieline-preview.png` | A screen preview of the same sheet |
| `fold-annotation.json` | The empty annotation file to fill in (schema `docs/fold-annotation.schema.json`). Every semantic field is `null`. |

Oracle model: `corpus/pool/oracle-models/SPD082.json`, sha256 `2e7c697da2f1a71194d2e9ca5d864e7cc50957ff0c3d020a9c471bd52215db4e`. The annotation is void if the model changes.

## Make the sample

1. **Print `printable-dieline.svg` at 100% (actual size)**, not "fit to page". Use card stock if you can, otherwise plain paper.
2. **Check the scale.** Measure the square in the corner, which should be 1 inch (25.4 mm), and the bar, which should be 50 mm. Write down what you measure, because the physical scale of these files has never been verified.
3. **Cut** along every solid line.
4. **Score** every dashed line with a blunt point and a ruler, before folding.
5. **Fold and assemble** the way a designer would expect this structure to go together. Take photos from a few angles, including one showing the printed side.

## Record what happened

Fill in `fold-annotation.json`, or write the answers on paper and I will transcribe them. For each fold line (F01, F02, F03, F04, F05, F06, F07, F08), record:

| Field | What to write |
|---|---|
| `direction` | `mountain` or `valley`, **as seen from the printed face** of the flat sheet (the face you printed on) |
| `angleDeg` | The angle in the finished object: 0 = flat, 90 = right angle, 180 = folded flat back on itself |
| `folded` | `true` or `false` (some creases stay flat) |
| `insideFaceOf` | For each of the two panels: does its printed face end up inside the fold? |
| `confidence` | `established` only if you physically checked it, `probable` if you are fairly sure, otherwise `unknown` |
| `note` | Anything odd |

For the whole design, also record:

- `printSide`: which face is the outside of the finished object;
- `assembly.joins`: which panels are glued, tucked or slot-locked together;
- `assembly.order`: the steps you took, in order;
- `method`: paper or board, printer scale measured, photo file names, date;
- `annotator`: name, with the role "human designer review (not a certified structural-packaging engineer)".

Leave anything you are unsure of as `null`. A partial record is fine; a guessed one is not.

## Fold ids (preview)

- F01
- F02
- F03
- F04
- F05
- F06
- F07
- F08

The panel each fold hinges is pre-filled in `fold-annotation.json` from the frozen model.
