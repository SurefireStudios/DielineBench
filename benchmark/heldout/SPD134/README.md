# SPD134 — held-out physical-review kit

SPD134 is one of the two **held-out** structures of the final DielineBench benchmark. No evaluated model has seen it (proof: `benchmark/heldout/heldout-structures.json`).

**Keep it held out.** Do not give these files, photos of the sample, or descriptions of it to any AI assistant or model, including for help filling in the record. The Gate 4A records were partly filled by an outside assistant from photos; that must not happen here.

Nothing here says how SPD134 folds. The fold ids, panel ids and arrows are labels only. Every fold direction, angle, inside/outside face, final orientation, join and assembly step must come from your physical sample. Unknown is always better than a guess.

## Files

| File | Use |
|---|---|
| `print-letter.pdf` | Print this on US Letter |
| `print-a4.pdf` | Or this on A4 (same drawing, same size) |
| `print.svg` | The same sheet as a vector file |
| `preview.png` | Screen preview only, not for printing |
| `kit-manifest.json` | Fold ids, panel ids, arrow positions and file hashes (for the record) |
| `annotation.json` | Your record. Fill it in on the review page (`pnpm gate5:review`), not by hand |
| `saves.log` | One line per save, with the record's hash (the save history) |
| `photos/` | Your photos, uploaded on the review page or copied here |

The dieline prints at its nominal size: about 80 × 140 mm (1 unit in the source file = 1 pt = 1/72 inch). The physical scale of the source files has never been verified, which is why you measure the scale references. Small parts are easier on thin card with a craft knife.

## What is printed

- **Cut lines** are solid; **score lines** are dashed. They are the frozen Gate 1 geometry, unchanged.
- **Blue labels** are fold ids, one per hinge between two panels (14 hinges). A long score line that hinges several panel pairs gets one id per pair, with a letter (for example F05A, F05B).
- **Grey labels** are panel ids (15 panels).
- **Small grey arrows**, one per panel where there is room, all point to the top of the printed sheet. They are the directional reference: you record where each one ends up.
- **The inked side is the printed reference face.** Every mountain, valley, outside and inside is judged from this side.
- Above the dieline: a 1-inch square and a 50 mm bar.

## Make the sample

1. **Print at 100% / actual size** ("Actual size", not "Fit"). Card stock if you can.
2. **Measure and record both scale references:** the square (should be 25.4 mm) and the bar (should be 50 mm).
3. **Cut** every solid line.
4. **Score** every dashed line with a blunt point and a ruler, before folding.
5. **Assemble naturally**, the way this structure is meant to go together. Do not force it into a shape you expect. If it can go together more than one way, note every way you find. That is exactly what the next step needs.
6. **Photograph the required views** (below).

## Required photos

1. Flat printed sheet, before cutting
2. Cut and scored sheet, still flat
3. Partly assembled
4. Assembled: front
5. Assembled: back
6. Assembled: top
7. Assembled: bottom
8. Assembled: one view showing at least three faces

Photos are evidence for review only. Nothing is read from them automatically.

## How to read a fold

Look at the inked side of the flat sheet:

- **Valley:** the two panels come up toward you, so their inked faces meet inside the fold.
- **Mountain:** the two panels go down away from you, so the inked faces end up outside and the ridge points at you.
- **Angle** is how far the fold has turned from flat in the finished object: 0 = flat, 90 = right angle, 180 = folded flat back.

## Final orientation

For every panel you can see on the finished object, record which way its grey arrow points. Stand the object the way it naturally sits and look straight at the panel's inked side. On an upright panel, up is up. On a top or bottom panel, turn your view so the object's front edge is at the bottom of what you see; "up" then means toward the back. If you cannot see the arrow, choose "Not visible". If you are not sure, leave it Unknown.

These records are the reference answers for the final benchmark. A task is built only where your sample establishes the answer.

## Recording

Run `pnpm gate5:review` and open the page it prints. It covers every fold, every panel (inked face, arrow direction, final face), panel relationships, assembly steps, materials, scale, notes and photos. It saves to `annotation.json` in this folder and appends every save to `saves.log`.
