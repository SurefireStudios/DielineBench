/**
 * Separate 3D feasibility experiment (not part of Pilot-5): a printable SPD082
 * dieline with fold ids, an empty fold-annotation file and instructions for
 * physically making and recording the folded structure. Nothing is populated.
 */
import fs from "node:fs";
import path from "node:path";
import type { Point } from "@dielinebench/eps-parser";
import { PATHS, renderPng, stableJson } from "@dielinebench/corpus-analyzer";
import type { OracleModel } from "@dielinebench/oracles";
import { alongLine, boxLineDistance, clearestPointInPanel, type Box } from "./artwork";
import { FEASIBILITY_DIR, type FrozenDesign } from "./common";
import { textPath, textWidth } from "./font";

const MARGIN = 54; // 0.75 inch
const f2 = (v: number) => v.toFixed(2);

/** SVG at the file's nominal size: 1 EPS unit = 1 pt = 1/72 inch. */
export function printableSvg(m: OracleModel): string {
  const pts = m.lines.flatMap((l) => l.polylines.flat());
  const minX = Math.min(...pts.map((p) => p.x)) - MARGIN;
  const maxX = Math.max(...pts.map((p) => p.x)) + MARGIN;
  const minY = Math.min(...pts.map((p) => p.y)) - MARGIN - 90;
  const maxY = Math.max(...pts.map((p) => p.y)) + MARGIN;
  const w = maxX - minX;
  const h = maxY - minY;
  const px = (p: Point): [number, number] => [p.x - minX, maxY - p.y];
  const poly = (pl: readonly Point[]) => `M${pl.map((p) => px(p).map(f2).join(" ")).join(" L")}`;
  const text = (s: string, at: Point, size: number, color: string) =>
    `<path d="${textPath(s, at.x, at.y, size, px)}" fill="none" stroke="${color}" stroke-width="0.6" stroke-linecap="round" stroke-linejoin="round"/>`;
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f2(w)}pt" height="${f2(h)}pt" viewBox="0 0 ${f2(w)} ${f2(h)}">`,
    `<rect width="${f2(w)}" height="${f2(h)}" fill="#ffffff"/>`,
  ];
  // Panel ids at each panel's clearest point; fold ids beside their line, clear of every line and other label.
  const taken: Box[] = [];
  for (const p of m.panels) {
    const c = clearestPointInPanel(m, p.id);
    const bx = { x: c.x - textWidth(p.id, 5) / 2, y: c.y - 2.5, w: textWidth(p.id, 5), h: 5 };
    taken.push(bx);
    out.push(text(p.id, bx, 5, "#9ca3af"));
  }
  for (const l of m.lines) {
    const crease = l.kind.endsWith("crease");
    out.push(`<path d="${l.polylines.map(poly).join(" ")}" fill="none" stroke="#000" stroke-width="0.6"${crease ? ' stroke-dasharray="4 2.5"' : ""}/>`);
  }
  for (const l of m.lines.filter((x) => x.kind === "crease")) {
    const w = textWidth(l.id, 6);
    const spot = [0.5, 0.35, 0.65, 0.2, 0.8]
      .flatMap((t) => [7, -7, 10, -10].map((o) => alongLine(m, l.id, t, o)))
      .map((c) => ({ x: c.x - w / 2, y: c.y - 3, w, h: 6 }))
      .find((bx) => boxLineDistance(m, bx) >= 1.5 && !taken.some((t) => bx.x < t.x + t.w + 1 && t.x < bx.x + bx.w + 1 && bx.y < t.y + t.h + 1 && t.y < bx.y + bx.h + 1));
    if (!spot) throw new Error(`${m.designId}: no clear spot for fold label ${l.id}`);
    taken.push(spot);
    out.push(text(l.id, spot, 6, "#2563eb"));
  }
  // Scale check: a 1 inch (72 pt) square and a 50 mm bar. Measure both after printing.
  const base = { x: minX + MARGIN, y: minY + 20 };
  out.push(`<path d="${poly([base, { x: base.x + 72, y: base.y }, { x: base.x + 72, y: base.y + 72 }, { x: base.x, y: base.y + 72 }, base])}" fill="none" stroke="#000" stroke-width="0.5"/>`);
  const mm50 = (50 / 25.4) * 72;
  out.push(`<path d="${poly([{ x: base.x + 90, y: base.y }, { x: base.x + 90 + mm50, y: base.y }])}" stroke="#000" stroke-width="1.2"/>`);
  out.push(text("1", { x: base.x + 34, y: base.y + 30 }, 9, "#000"));
  out.push(text("50", { x: base.x + 90 + mm50 / 2 - 6, y: base.y + 6 }, 9, "#000"));
  out.push("</svg>");
  return out.join("\n");
}

const instructions = (d: FrozenDesign, folds: string[]) => `# SPD082 3D feasibility experiment (not part of Pilot-5)

This is a separate experiment. Nothing here is ground truth, and no 3D question may be graded from it until a human has physically made the structure and recorded what happened.

The EPS corpus does not record fold direction, fold angle, inside or outside, glue joins or assembly order. Gate 1 confirmed this. This kit lets a human designer establish those facts by hand for one design.

## What is here

| File | Purpose |
|---|---|
| \`printable-dieline.svg\` | The SPD082 dieline at its nominal size (1 EPS unit = 1 pt = 1/72 inch), with fold ids in blue and panel ids in grey |
| \`printable-dieline-preview.png\` | A screen preview of the same sheet |
| \`fold-annotation.json\` | The empty annotation file to fill in (schema \`docs/fold-annotation.schema.json\`). Every semantic field is \`null\`. |

Oracle model: \`${d.modelFile}\`, sha256 \`${d.modelSha256}\`. The annotation is void if the model changes.

## Make the sample

1. **Print \`printable-dieline.svg\` at 100% (actual size)**, not "fit to page". Use card stock if you can, otherwise plain paper.
2. **Check the scale.** Measure the square in the corner, which should be 1 inch (25.4 mm), and the bar, which should be 50 mm. Write down what you measure, because the physical scale of these files has never been verified.
3. **Cut** along every solid line.
4. **Score** every dashed line with a blunt point and a ruler, before folding.
5. **Fold and assemble** the way a designer would expect this structure to go together. Take photos from a few angles, including one showing the printed side.

## Record what happened

Fill in \`fold-annotation.json\`, or write the answers on paper and I will transcribe them. For each fold line (${folds.join(", ")}), record:

| Field | What to write |
|---|---|
| \`direction\` | \`mountain\` or \`valley\`, **as seen from the printed face** of the flat sheet (the face you printed on) |
| \`angleDeg\` | The angle in the finished object: 0 = flat, 90 = right angle, 180 = folded flat back on itself |
| \`folded\` | \`true\` or \`false\` (some creases stay flat) |
| \`insideFaceOf\` | For each of the two panels: does its printed face end up inside the fold? |
| \`confidence\` | \`established\` only if you physically checked it, \`probable\` if you are fairly sure, otherwise \`unknown\` |
| \`note\` | Anything odd |

For the whole design, also record:

- \`printSide\`: which face is the outside of the finished object;
- \`assembly.joins\`: which panels are glued, tucked or slot-locked together;
- \`assembly.order\`: the steps you took, in order;
- \`method\`: paper or board, printer scale measured, photo file names, date;
- \`annotator\`: name, with the role "human designer review (not a certified structural-packaging engineer)".

Leave anything you are unsure of as \`null\`. A partial record is fine; a guessed one is not.

## Fold ids (preview)

${folds.map((f) => `- ${f}`).join("\n")}

The panel each fold hinges is pre-filled in \`fold-annotation.json\` from the frozen model.
`;

export function writeFeasibilityPacket(d: FrozenDesign): { dir: string; files: string[] } {
  const dir = path.join(FEASIBILITY_DIR, d.id);
  fs.mkdirSync(dir, { recursive: true });
  const svg = printableSvg(d.model);
  fs.writeFileSync(path.join(dir, "printable-dieline.svg"), svg);
  fs.writeFileSync(path.join(dir, "printable-dieline-preview.png"), renderPng(svg, { fitWidth: 1400 }));
  const templateFile = path.join(PATHS.root, `corpus/pool/fold-annotation-templates/${d.id}.json`);
  const template = JSON.parse(fs.readFileSync(templateFile, "utf8")) as { oracleModelSha256: string; folds: { foldLine: string }[] };
  if (template.oracleModelSha256 !== d.modelSha256) throw new Error(`${templateFile}: oracle model hash does not match the frozen model`);
  const annotation = path.join(dir, "fold-annotation.json");
  // Never overwrite a file the designer may already have started filling in.
  if (!fs.existsSync(annotation)) fs.writeFileSync(annotation, stableJson(template));
  else if (JSON.parse(fs.readFileSync(annotation, "utf8")).oracleModelSha256 !== d.modelSha256) throw new Error(`${annotation}: oracle model hash changed`);
  fs.writeFileSync(path.join(dir, "README.md"), instructions(d, template.folds.map((f) => f.foldLine)));
  return { dir, files: ["printable-dieline.svg", "printable-dieline-preview.png", "fold-annotation.json", "README.md"].map((f) => path.join(dir, f)) };
}
