/**
 * Gate 5 physical-review kits for the two held-out structures (benchmark/heldout/<id>/).
 *
 * The sheet follows the frozen Gate 4A kit layout (scripts/gate5/layout.ts): the frozen Gate 1 oracle-model cut
 * and score lines, a panel id and one small reference arrow per panel (every arrow points to the top of the sheet),
 * a fold id beside every hinge, a 1-inch square and a 50 mm bar, all kept clear of every line. The Gate 4A SVG,
 * PDF and photo-slot code is reused read-only. The record is the Gate 4A physical-annotation record, blank: every
 * semantic field starts "unknown". Nothing about how the structure folds is taken from the EPS.
 */
import fs from "node:fs";
import path from "node:path";
import { renderPng, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { relPath } from "../gate2/common";
import { blankAnnotation, isBlankAnnotation, type KitManifest, type PhysicalAnnotation } from "../gate4a/annotation";
import type { DevDesign } from "../gate4a/common";
import { hingeGraph } from "../gate4a/hinges";
import { FOLD_LABEL_CLEARANCE, KitChangedError, kitPdf, kitSvg, PANEL_MARK_CLEARANCE, REQUIRED_PHOTOS, type KitLayout } from "../gate4a/kit";
import { heldoutKitDir, refuseIfFinalFrozen, type FrozenThrough4b, type HeldoutDesignId } from "./common";
import { layoutHeldoutKit, MIN_LABELLED_HINGE_PT } from "./layout";

export const HELDOUT_KIT_SCHEMA = "dielinebench.gate5.heldout-kit/1";

const hashText = (b: Buffer | string) => sha256(typeof b === "string" ? Buffer.from(b, "utf8") : b);

function readme(d: DevDesign, k: ReturnType<typeof layoutHeldoutKit>): string {
  const mm = (pt: number) => ((pt / 72) * 25.4).toFixed(0);
  const pts = d.model.lines.flatMap((l) => l.polylines.flat());
  const w = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
  const h = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
  const noArrow = k.panels.filter((p) => !p.arrow).map((p) => p.panel);
  const outside = k.panels.filter((p) => p.labelOutside).map((p) => p.panel);
  const outsideFolds = k.folds.filter((f) => f.labelOutside).map((f) => f.foldId);
  const unprinted = k.folds.filter((f) => !f.labelBox).map((f) => `${f.foldId} (${f.panels.join("–")}, ${f.length.toFixed(1)} pt)`);
  const loops = hingeGraph(d.model, k.folds as never).pieces.reduce((s, p) => s + p.loops, 0);
  return `# ${d.id} — held-out physical-review kit

${d.id} is one of the two **held-out** structures of the final DielineBench benchmark. No evaluated model has seen it (proof: \`benchmark/heldout/heldout-structures.json\`).

**Keep it held out.** Do not give these files, photos of the sample, or descriptions of it to any AI assistant or model, including for help filling in the record. The Gate 4A records were partly filled by an outside assistant from photos; that must not happen here.

Nothing here says how ${d.id} folds. The fold ids, panel ids and arrows are labels only. Every fold direction, angle, inside/outside face, final orientation, join and assembly step must come from your physical sample. Unknown is always better than a guess.

## Files

| File | Use |
|---|---|
| \`print-letter.pdf\` | Print this on US Letter |
| \`print-a4.pdf\` | Or this on A4 (same drawing, same size) |
| \`print.svg\` | The same sheet as a vector file |
| \`preview.png\` | Screen preview only, not for printing |
| \`kit-manifest.json\` | Fold ids, panel ids, arrow positions and file hashes (for the record) |
| \`annotation.json\` | Your record. Fill it in on the review page (\`pnpm gate5:review\`), not by hand |
| \`saves.log\` | One line per save, with the record's hash (the save history) |
| \`photos/\` | Your photos, uploaded on the review page or copied here |

The dieline prints at its nominal size: about ${mm(w)} × ${mm(h)} mm (1 unit in the source file = 1 pt = 1/72 inch). The physical scale of the source files has never been verified, which is why you measure the scale references. Small parts are easier on thin card with a craft knife.

## What is printed

- **Cut lines** are solid; **score lines** are dashed. They are the frozen Gate 1 geometry, unchanged.
- **Blue labels** are fold ids, one per hinge between two panels (${k.folds.length} hinges). A long score line that hinges several panel pairs gets one id per pair, with a letter (for example F05A, F05B).${outsideFolds.length ? ` ${outsideFolds.join(", ")} hinge tabs too small to hold the id, so each is printed on the waste paper beside its hinge, nearer that hinge than any other.` : ""}${unprinted.length ? `
- **Unprinted fold ids:** ${unprinted.join(", ")}. Each is a corner contact under ${MIN_LABELLED_HINGE_PT} pt long, where a long score line just touches a panel corner, so no printed id could sit nearer it than its neighbours. They are listed on the review page like every other fold. Record what you see at that corner; if you cannot tell, leave it Unknown.` : ""}
- **Grey labels** are panel ids (${k.panels.length} panels).${outside.length ? ` ${outside.join(", ")} are too small to hold their id clear of the lines, so each of those ids is printed on the waste paper just outside its tab, nearer that tab than any other panel. Write the id on the tab in pencil before you cut, if that helps.` : ""}
- **Small grey arrows**, one per panel where there is room, all point to the top of the printed sheet. They are the directional reference: you record where each one ends up.${noArrow.length ? ` Panels without an arrow (no room clear of the lines): ${noArrow.join(", ")}. On those, use the panel id instead: every id is printed upright, so the top of its letters also faces the top of the sheet.` : ""}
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

${REQUIRED_PHOTOS.map(([, label], i) => `${i + 1}. ${label}`).join("\n")}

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

Run \`pnpm gate5:review\` and open the page it prints. It covers every fold, every panel (inked face, arrow direction, final face), panel relationships, assembly steps, materials, scale, notes and photos. It saves to \`annotation.json\` in this folder and appends every save to \`saves.log\`.${loops ? `

**Live picture limit.** The page's live fold picture uses the Gate 4A fold engine, which cannot fold a closed loop of hinges. This sheet has ${loops}, where the corner gussets join three panels around a corner. Lines on the page saying "closes a hinge loop; loops are not supported" are a limit of the preview, not a problem with your answers, and the picture may not match your sample at those corners. Record what your sample shows; the record is what counts.` : ""}
`;
}

export interface HeldoutKit {
  dir: string;
  manifest: Record<string, unknown>;
  files: Record<string, Buffer | string>;
}

/** Builds every kit file in memory (deterministic; no timestamps). */
export function buildHeldoutKit(d: DevDesign, frozen: FrozenThrough4b, heldoutRecordSha256: string): HeldoutKit {
  const k = layoutHeldoutKit(d);
  // The Gate 4A writers read only the sheet and the mark list, which this layout fills the same way.
  const sheet = k as unknown as KitLayout;
  const svg = kitSvg(sheet);
  const files: Record<string, Buffer | string> = {
    "print.svg": svg,
    "print-letter.pdf": kitPdf(sheet, "letter"),
    "print-a4.pdf": kitPdf(sheet, "a4"),
    "preview.png": renderPng(svg, { fitWidth: 1600 }),
    "README.md": readme(d, k),
  };
  const manifest = {
    schemaVersion: HELDOUT_KIT_SCHEMA,
    designId: d.id,
    role: "Gate 5 held-out structure (final benchmark). Never a development structure; no evaluated model may see it before the final benchmark freeze.",
    heldoutRecord: { file: "benchmark/heldout/heldout-structures.json", sha256: heldoutRecordSha256 },
    oracleModel: { file: d.modelFile, sha256: d.modelSha256 },
    epsSha256: d.epsSha256,
    frozenReferences: Object.fromEntries(Object.entries(frozen).map(([g, f]) => [g, { file: f.file, sha256: f.sha256 }])),
    layoutCode: "scripts/gate5/layout.ts: the frozen Gate 4A layout rules, with a held-out title and, for panels too small to hold their id clear of every line, the id on bare paper beside the panel (labelOutside)",
    geometry: "Cut and score lines are the frozen Gate 1 oracle-model polylines, unchanged. Units: EPS source units (1/72 inch, y up), printed at 1 unit = 1 pt.",
    referenceFace: "The printed (inked) face. It is the EPS drawn face, not mirrored. Mountain/valley and exterior/interior are judged from it.",
    arrowConvention: "Each arrow runs from tail to tip in the +y direction of the EPS coordinates, which is the top of the printed sheet.",
    foldSemantics: "None. Every fold direction, angle, face, orientation and relation comes from the physical sample; the record starts with every semantic field unknown.",
    sheet: k.sheet,
    scaleReferences: { squareSidePt: k.scale.squareSidePt, squareSideMm: 25.4, barLengthPt: k.scale.barLengthPt, barLengthMm: 50 },
    clearancesPt: { panelMarks: PANEL_MARK_CLEARANCE, foldLabels: FOLD_LABEL_CLEARANCE },
    panels: k.panels,
    folds: k.folds,
    hingeGraph: hingeGraph(d.model, k.folds as never),
    files: Object.fromEntries(Object.entries(files).map(([f, b]) => [f, hashText(b)])),
  };
  return { dir: heldoutKitDir(d.id as unknown as HeldoutDesignId), manifest, files };
}

/** Writes a kit; never changes one under a record that has been started, and never after the final freeze. */
export function writeHeldoutKit(d: DevDesign, frozen: FrozenThrough4b, heldoutRecordSha256: string, root?: string) {
  refuseIfFinalFrozen();
  const kit = buildHeldoutKit(d, frozen, heldoutRecordSha256);
  const dir = root ? path.join(root, d.id) : kit.dir;
  const manifestText = stableJson(kit.manifest);
  const manifestSha = hashText(manifestText);
  const annotationFile = path.join(dir, "annotation.json");
  const existing = fs.existsSync(annotationFile) ? (JSON.parse(fs.readFileSync(annotationFile, "utf8")) as PhysicalAnnotation) : null;
  const started = !!existing && !isBlankAnnotation(existing);
  if (started && existing.kit?.manifestSha256 !== manifestSha) throw new KitChangedError(`${relPath(annotationFile)} was started against a different kit; the kit was not changed`);
  fs.mkdirSync(path.join(dir, "photos"), { recursive: true });
  const written: string[] = [];
  const put = (f: string, b: Buffer | string) => {
    const file = path.join(dir, f);
    const buf = typeof b === "string" ? Buffer.from(b, "utf8") : b;
    if (fs.existsSync(file) && fs.readFileSync(file).equals(buf)) return;
    fs.writeFileSync(file, buf);
    written.push(f);
  };
  for (const [f, b] of Object.entries(kit.files)) put(f, b);
  put("kit-manifest.json", manifestText);
  if (!started) put("annotation.json", stableJson(blankAnnotation(kit.manifest as unknown as KitManifest, manifestSha)));
  return { dir, written, manifestSha256: manifestSha, manifest: kit.manifest };
}
