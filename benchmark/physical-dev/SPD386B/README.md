# SPD386B — Gate 4A physical-review kit (development structure)

This kit is for making SPD386B by hand and recording what it physically becomes. It is a development structure: what you learn from it may be used to design later development tasks. It is not a held-out benchmark case.

Nothing here says how SPD386B folds. The fold ids, panel ids and arrows are labels only. Every fold direction, angle, inside/outside face, join and assembly step must come from your physical sample.

## Files

| File | Use |
|---|---|
| `print-letter.pdf` | Print this on US Letter |
| `print-a4.pdf` | Or this on A4 (same drawing, same size) |
| `print.svg` | The same sheet as a vector file |
| `preview.png` | Screen preview only, not for printing |
| `kit-manifest.json` | Fold ids, panel ids, arrow positions and file hashes (for the record; you do not need to read it) |
| `annotation.json` | Your record. Fill it in with the review page (`pnpm gate4a:review`), not by hand |
| `photos/` | Put your photos here, or upload them on the review page |

The dieline prints at its nominal size: about 140 × 43 mm (1 unit in the source file = 1 pt = 1/72 inch). The physical scale of the source files has never been verified, which is why you measure the scale references.

## What is printed

- **Cut lines** are solid; **score lines** are dashed. They are the frozen Gate 1 geometry, unchanged.
- **Blue labels** are fold ids: one per hinge between two panels (7 hinges). A long score line that hinges several panel pairs gets one id per pair, with a letter (for example F05A, F05B), because each pair may fold differently.
- **Grey labels** are panel ids (8 panels).
- **Small grey arrows**, one per panel, all point to the top of the printed sheet. They are measurement aids, not artwork.
- **The inked side is the printed reference face.** Every "mountain", "valley", "exterior" and "interior" you record is judged from this side.
- Above the dieline: a 1-inch square and a 50 mm bar.

## Make the sample

1. **Print at 100% / actual size.** In the print dialog choose "Actual size" or "100%", not "Fit" or "Shrink to fit". Card stock if you can, otherwise plain paper.
2. **Measure and record both scale references:** the side of the square (should be 25.4 mm) and the bar (should be 50 mm). Record what you measure, even if it is exact.
3. **Cut** every solid line.
4. **Score** every dashed line with a blunt point and a ruler, before folding.
5. **Assemble naturally**, the way you would expect this structure to go together. Do not force it into a shape you expect. Note anything that does not work.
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

Photos are evidence for review only. Nothing is inferred from them automatically.

## How to read a fold

Look at the inked side of the flat sheet:

- **Valley:** the two panels come up toward you, so their inked faces meet inside the fold (a V you look into).
- **Mountain:** the two panels go down away from you, so the inked faces end up on the outside and the ridge points at you.
- **Angle** is how far the fold has turned from flat in the finished object: 0 = still flat, 90 = right angle, 180 = folded flat back onto the other panel.

When in doubt, record "unknown". Unknown is always better than a guess.

## Recording

Run `pnpm gate4a:review` and open the page it prints. It covers every fold, every panel, panel relationships, assembly steps, materials, scale and photos. It saves to `annotation.json` in this folder.
