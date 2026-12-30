/**
 * Gate 4A printable physical-review kits: one per development structure.
 *
 * The cut and score lines are the frozen Gate 1 oracle-model polylines, drawn unchanged at the file's
 * nominal size (1 EPS unit = 1 pt = 1/72 inch). Added on top, as measurement aids only and never
 * touching a line: a panel id and one small orientation arrow per panel (every arrow points to the
 * top of the sheet), a fold id beside every hinge, and, outside the dieline, a title block, a
 * 1-inch square and a 50 mm bar. The same mark list renders the SVG, both PDFs and the preview.
 */
import fs from "node:fs";
import path from "node:path";
import type { Point } from "@dielinebench/eps-parser";
import { renderPng, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { pointInRegion, type OracleModel } from "@dielinebench/oracles";
import { boxLineDistance, lineDistance, type Box } from "../gate2/artwork";
import { relPath } from "../gate2/common";
import { blankAnnotation, isBlankAnnotation, type KitManifest, type PhysicalAnnotation } from "./annotation";
import { FROZEN_REFERENCES, kitDir, type DevDesign } from "./common";
import { textStrokes, textWidth } from "./font";
import { hingeGraph, hingesOf, type Hinge } from "./hinges";
import { pdfPage, type Mark } from "./pdf";

export const KIT_SCHEMA = "dielinebench.gate4a.kit/1";
/** Every added mark keeps at least this distance (pt) from every cut or score line. */
export const PANEL_MARK_CLEARANCE = 3;
export const FOLD_LABEL_CLEARANCE = 2.5;
const MARGIN = 36;
const HEADER = 178;
const MM50 = (50 / 25.4) * 72;
const PAGES = { letter: { w: 612, h: 792 }, a4: { w: 595.276, h: 841.89 } } as const;
const INK = { line: "#000000", fold: "#1d4ed8", panel: "#4b5563", arrow: "#6b7280", text: "#000000" };
const ARROW_LENGTHS = [16, 12, 9, 7];
const FOLD_LABEL_H = 5.5;

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const hashText = (b: Buffer | string) => sha256(typeof b === "string" ? Buffer.from(b, "utf8") : b);
const rp = (p: Point): Point => ({ x: r3(p.x), y: r3(p.y) });
const overlaps = (a: Box, b: Box, pad: number) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

export interface PanelMark {
  panel: string;
  piece: string;
  areaPt2: number;
  /** EPS units, y up. Null when no arrow fits clear of every line (the id is still printed). */
  arrow: { tail: Point; tip: Point; lengthPt: number } | null;
  labelBox: Box;
}
export interface FoldMark extends Hinge {
  labelBox: Box;
}

/** Panel id and arrow for one panel, at the clearest spot that keeps every mark PANEL_MARK_CLEARANCE from every line. */
function placePanelMark(m: OracleModel, id: string): Omit<PanelMark, "piece" | "areaPt2"> {
  const p = m.panels.find((x) => x.id === id)!;
  const xs = p.outer.map((q) => q.x);
  const ys = p.outer.map((q) => q.y);
  // Grid points inside the panel, most open first (ties in scan order), so the search can stop early:
  // a box around a point is never farther from a line than the point itself, minus half the box's smaller side.
  const grid: { c: Point; open: number }[] = [];
  for (let y = Math.ceil(Math.min(...ys)); y <= Math.max(...ys); y++)
    for (let x = Math.ceil(Math.min(...xs)); x <= Math.max(...xs); x++) {
      const c = { x, y };
      if (pointInRegion(c, p.outer, p.holes)) grid.push({ c, open: lineDistance(m, c) });
    }
  grid.sort((a, b) => b.open - a.open);
  // Layouts, largest arrow first: arrow beside the id, then arrow above the id (for narrow panels), then the id alone.
  const layouts = [...ARROW_LENGTHS.flatMap((L) => [{ L, stacked: false }, { L, stacked: true }]), { L: 0, stacked: false }];
  for (const { L, stacked } of layouts) {
    const th = L >= 10 || L === 0 ? 5 : 4;
    const hw = L * 0.2;
    const tw = textWidth(id, th);
    const gw = !L ? tw : stacked ? Math.max(2 * hw, tw) : 2 * hw + 1.5 + tw;
    const gh = !L ? th : stacked ? L + 1.5 + th : Math.max(L, th);
    // Group box relative to the grid point: centred on it, except the side layout, which centres the arrow.
    const left = (c: Point) => (L && !stacked ? c.x - hw : c.x - gw / 2);
    let best: { s: number; c: Point } | null = null;
    for (const { c, open } of grid) {
      const bound = open - Math.min(gw, gh) / 2;
      if (bound < PANEL_MARK_CLEARANCE || (best && bound <= best.s)) break;
      const s = boxLineDistance(m, { x: left(c), y: c.y - gh / 2, w: gw, h: gh });
      if (s >= PANEL_MARK_CLEARANCE && (!best || s > best.s)) best = { s, c };
    }
    if (!best) continue;
    const c = best.c;
    if (!L) return { panel: id, arrow: null, labelBox: { x: r3(c.x - tw / 2), y: r3(c.y - th / 2), w: r3(tw), h: th } };
    if (stacked) {
      const top = c.y + gh / 2;
      return {
        panel: id,
        arrow: { tail: rp({ x: c.x, y: top - L }), tip: rp({ x: c.x, y: top }), lengthPt: L },
        labelBox: { x: r3(c.x - tw / 2), y: r3(c.y - gh / 2), w: r3(tw), h: th },
      };
    }
    return {
      panel: id,
      arrow: { tail: rp({ x: c.x, y: c.y - L / 2 }), tip: rp({ x: c.x, y: c.y + L / 2 }), lengthPt: L },
      labelBox: { x: r3(c.x + hw + 1.5), y: r3(c.y - th / 2), w: r3(tw), h: th },
    };
  }
  throw new Error(`${m.designId}: no clear spot for the id of panel ${id}`);
}

const segDist = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
};

/** Fold id beside its own hinge: clear of every line and mark, and nearer its own hinge than any other. */
function placeFoldLabel(m: OracleModel, h: Hinge, all: readonly Hinge[], taken: Box[]): Box {
  const [a, b] = h.axis;
  const u = { x: (b.x - a.x) / h.length, y: (b.y - a.y) / h.length };
  const nrm = { x: -u.y, y: u.x };
  const w = textWidth(h.foldId, FOLD_LABEL_H);
  // Half the label's extent across the hinge, so the label never reaches the line it names.
  const across = (Math.abs(nrm.x) * w + Math.abs(nrm.y) * FOLD_LABEL_H) / 2;
  for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8])
    for (const d of [across + 3, across + 4.5, across + 6.5])
      for (const s of [1, -1]) {
        const c = { x: a.x + u.x * h.length * t + nrm.x * d * s, y: a.y + u.y * h.length * t + nrm.y * d * s };
        const bx = { x: r3(c.x - w / 2), y: r3(c.y - FOLD_LABEL_H / 2), w: r3(w), h: FOLD_LABEL_H };
        if (boxLineDistance(m, bx) < FOLD_LABEL_CLEARANCE) continue;
        if (taken.some((o) => overlaps(bx, o, 1.5))) continue;
        const own = segDist(c, a, b);
        if (all.some((o) => o !== h && segDist(c, o.axis[0], o.axis[1]) <= own + 0.5)) continue;
        if (!m.panels.some((p) => pointInRegion(c, p.outer, p.holes))) continue;
        taken.push(bx);
        return bx;
      }
  throw new Error(`${m.designId}: no clear spot for fold label ${h.foldId}`);
}

export interface KitLayout {
  designId: string;
  sheet: { widthPt: number; heightPt: number; modelToSheet: { dx: number; dy: number } };
  panels: PanelMark[];
  folds: FoldMark[];
  marks: Mark[];
  scale: { squareSidePt: number; barLengthPt: number };
}

export function layoutKit(d: DevDesign): KitLayout {
  const m = d.model;
  const hinges = hingesOf(m);
  const panels: PanelMark[] = m.panels.map((p) => ({ ...placePanelMark(m, p.id), piece: p.piece, areaPt2: p.area }));
  const taken: Box[] = panels.flatMap((p) => [p.labelBox, ...(p.arrow ? [{ x: p.arrow.tail.x - p.arrow.lengthPt * 0.2, y: p.arrow.tail.y, w: p.arrow.lengthPt * 0.4, h: p.arrow.lengthPt }] : [])]);
  const folds: FoldMark[] = hinges.map((h) => ({ ...h, labelBox: placeFoldLabel(m, h, hinges, taken) }));

  const pts = m.lines.flatMap((l) => l.polylines.flat());
  const minX = Math.min(...pts.map((p) => p.x));
  const maxX = Math.max(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const maxY = Math.max(...pts.map((p) => p.y));
  const header = [
    { s: `DIELINEBENCH GATE 4A - ${d.id} - DEVELOPMENT KIT`, h: 8 },
    { s: "PRINT AT 100% - ACTUAL SIZE. DO NOT SCALE TO FIT.", h: 6 },
    { s: "THE INKED SIDE IS THE PRINTED REFERENCE FACE.", h: 6 },
    { s: "MOUNTAIN AND VALLEY ARE JUDGED LOOKING AT THE INKED SIDE.", h: 6 },
    { s: "EVERY ARROW POINTS TO THE TOP OF THIS SHEET.", h: 6 },
    { s: "BLUE = FOLD ID. GREY = PANEL ID.", h: 6 },
  ];
  const headerW = Math.max(...header.map((t) => textWidth(t.s, t.h)), 90 + MM50 + 10);
  const W = r3(Math.max(maxX - minX, headerW) + 2 * MARGIN);
  const H = r3(maxY - minY + 2 * MARGIN + HEADER);
  const dx = r3((W - (maxX - minX)) / 2 - minX);
  const dy = r3(MARGIN - minY);
  const S = (p: Point): Point => ({ x: p.x + dx, y: p.y + dy });

  const marks: Mark[] = [];
  const text = (s: string, x: number, y: number, h: number, color: string, width: number) => {
    for (const st of textStrokes(s, x, y, h)) marks.push({ kind: "stroke", pts: st, color, width });
  };
  // Structure: frozen polylines, unchanged.
  for (const l of m.lines) {
    const score = l.kind.endsWith("crease");
    for (const pl of l.polylines) marks.push({ kind: "stroke", pts: pl.map(S), color: INK.line, width: score ? 0.5 : 0.6, ...(score ? { dash: [3, 2] as [number, number] } : {}) });
  }
  // Measurement aids inside panels.
  for (const p of panels) {
    if (p.arrow) {
      const { tail, tip, lengthPt: L } = p.arrow;
      const hw = L * 0.2;
      const hl = L * 0.33;
      marks.push({ kind: "stroke", pts: [S(tail), S({ x: tip.x, y: tip.y - hl * 0.9 })], color: INK.arrow, width: 0.6 });
      marks.push({ kind: "fill", pts: [S(tip), S({ x: tip.x - hw, y: tip.y - hl }), S({ x: tip.x + hw, y: tip.y - hl })], color: INK.arrow });
    }
    const b = S(p.labelBox);
    text(p.panel, b.x, b.y, p.labelBox.h, INK.panel, 0.5);
  }
  for (const f of folds) {
    const b = S(f.labelBox);
    text(f.foldId, b.x, b.y, f.labelBox.h, INK.fold, 0.55);
  }
  // Title block, scale references and line legend, all above the dieline.
  let y = H - 22;
  for (const t of header) {
    text(t.s, MARGIN, y, t.h, INK.text, t.h >= 8 ? 0.7 : 0.5);
    y -= t.h + 6;
  }
  const sq = { x: MARGIN, y: y - 76 };
  marks.push({ kind: "stroke", pts: [sq, { x: sq.x + 72, y: sq.y }, { x: sq.x + 72, y: sq.y + 72 }, { x: sq.x, y: sq.y + 72 }], closed: true, color: INK.text, width: 0.5 });
  text("1 IN", sq.x + 36 - textWidth("1 IN", 7) / 2, sq.y + 32.5, 7, INK.text, 0.5);
  const bar = { x: MARGIN + 90, y: sq.y + 46 };
  marks.push({ kind: "stroke", pts: [bar, { x: bar.x + MM50, y: bar.y }], color: INK.text, width: 0.8 });
  for (const x of [bar.x, bar.x + MM50]) marks.push({ kind: "stroke", pts: [{ x, y: bar.y - 5 }, { x, y: bar.y + 5 }], color: INK.text, width: 0.5 });
  text("50 MM", bar.x + MM50 / 2 - textWidth("50 MM", 7) / 2, bar.y + 9, 7, INK.text, 0.5);
  const leg = { x: MARGIN + 90, y: sq.y + 14 };
  marks.push({ kind: "stroke", pts: [leg, { x: leg.x + 30, y: leg.y }], color: INK.line, width: 0.6 });
  text("CUT", leg.x + 36, leg.y - 3, 6, INK.text, 0.5);
  marks.push({ kind: "stroke", pts: [{ x: leg.x + 70, y: leg.y }, { x: leg.x + 100, y: leg.y }], color: INK.line, width: 0.5, dash: [3, 2] });
  text("SCORE", leg.x + 106, leg.y - 3, 6, INK.text, 0.5);
  if (sq.y < maxY + dy + 12) throw new Error(`${d.id}: title block overlaps the dieline`);

  return { designId: d.id, sheet: { widthPt: W, heightPt: H, modelToSheet: { dx, dy } }, panels, folds, marks, scale: { squareSidePt: 72, barLengthPt: r3(MM50) } };
}

const f3 = (v: number) => r3(v).toString();

export function kitSvg(k: KitLayout): string {
  const H = k.sheet.heightPt;
  const pt = (p: Point) => `${f3(p.x)} ${f3(H - p.y)}`;
  const out = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${f3(k.sheet.widthPt)}pt" height="${f3(H)}pt" viewBox="0 0 ${f3(k.sheet.widthPt)} ${f3(H)}">`,
    `<rect width="${f3(k.sheet.widthPt)}" height="${f3(H)}" fill="#ffffff"/>`,
  ];
  for (const mk of k.marks) {
    const d = `M${mk.pts.map(pt).join(" L")}${mk.kind === "fill" || mk.closed ? " Z" : ""}`;
    if (mk.kind === "fill") out.push(`<path d="${d}" fill="${mk.color}"/>`);
    else out.push(`<path d="${d}" fill="none" stroke="${mk.color}" stroke-width="${mk.width}" stroke-linecap="round" stroke-linejoin="round"${mk.dash ? ` stroke-dasharray="${mk.dash.join(" ")}"` : ""}/>`);
  }
  out.push("</svg>");
  return out.join("\n") + "\n";
}

export function kitPdf(k: KitLayout, page: keyof typeof PAGES): Buffer {
  const pg = PAGES[page];
  if (k.sheet.widthPt > pg.w || k.sheet.heightPt > pg.h) throw new Error(`${k.designId}: sheet ${k.sheet.widthPt} x ${k.sheet.heightPt} pt does not fit ${page}`);
  return pdfPage(pg.w, pg.h, k.marks, (pg.w - k.sheet.widthPt) / 2, (pg.h - k.sheet.heightPt) / 2);
}

export const REQUIRED_PHOTOS = [
  ["flatBeforeCutting", "Flat printed sheet, before cutting"],
  ["cutAndScored", "Cut and scored sheet, still flat"],
  ["partlyAssembled", "Partly assembled"],
  ["assembledFront", "Assembled: front"],
  ["assembledBack", "Assembled: back"],
  ["assembledTop", "Assembled: top"],
  ["assembledBottom", "Assembled: bottom"],
  ["perspective", "Assembled: one view showing at least three faces"],
] as const;

function readme(d: DevDesign, k: KitLayout): string {
  const mm = (pt: number) => ((pt / 72) * 25.4).toFixed(0);
  const pts = d.model.lines.flatMap((l) => l.polylines.flat());
  const w = Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x));
  const h = Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
  const noArrow = k.panels.filter((p) => !p.arrow).map((p) => p.panel);
  return `# ${d.id} — Gate 4A physical-review kit (development structure)

This kit is for making ${d.id} by hand and recording what it physically becomes. It is a development structure: what you learn from it may be used to design later development tasks. It is not a held-out benchmark case.

Nothing here says how ${d.id} folds. The fold ids, panel ids and arrows are labels only. Every fold direction, angle, inside/outside face, join and assembly step must come from your physical sample.

## Files

| File | Use |
|---|---|
| \`print-letter.pdf\` | Print this on US Letter |
| \`print-a4.pdf\` | Or this on A4 (same drawing, same size) |
| \`print.svg\` | The same sheet as a vector file |
| \`preview.png\` | Screen preview only, not for printing |
| \`kit-manifest.json\` | Fold ids, panel ids, arrow positions and file hashes (for the record; you do not need to read it) |
| \`annotation.json\` | Your record. Fill it in with the review page (\`pnpm gate4a:review\`), not by hand |
| \`photos/\` | Put your photos here, or upload them on the review page |

The dieline prints at its nominal size: about ${mm(w)} × ${mm(h)} mm (1 unit in the source file = 1 pt = 1/72 inch). The physical scale of the source files has never been verified, which is why you measure the scale references.

## What is printed

- **Cut lines** are solid; **score lines** are dashed. They are the frozen Gate 1 geometry, unchanged.
- **Blue labels** are fold ids: one per hinge between two panels (${k.folds.length} hinges). A long score line that hinges several panel pairs gets one id per pair, with a letter (for example F05A, F05B), because each pair may fold differently.
- **Grey labels** are panel ids (${k.panels.length} panels).
- **Small grey arrows**, one per panel, all point to the top of the printed sheet. They are measurement aids, not artwork.${noArrow.length ? ` Panels without an arrow (no room clear of the lines): ${noArrow.join(", ")}.` : ""}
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

${REQUIRED_PHOTOS.map(([, label], i) => `${i + 1}. ${label}`).join("\n")}

Photos are evidence for review only. Nothing is inferred from them automatically.

## How to read a fold

Look at the inked side of the flat sheet:

- **Valley:** the two panels come up toward you, so their inked faces meet inside the fold (a V you look into).
- **Mountain:** the two panels go down away from you, so the inked faces end up on the outside and the ridge points at you.
- **Angle** is how far the fold has turned from flat in the finished object: 0 = still flat, 90 = right angle, 180 = folded flat back onto the other panel.

When in doubt, record "unknown". Unknown is always better than a guess.

## Recording

Run \`pnpm gate4a:review\` and open the page it prints. It covers every fold, every panel, panel relationships, assembly steps, materials, scale and photos. It saves to \`annotation.json\` in this folder.
`;
}

export interface KitFiles {
  dir: string;
  manifest: Record<string, unknown>;
  files: Record<string, Buffer | string>;
}

/** Builds every kit file in memory (deterministic; no timestamps). */
export function buildKit(d: DevDesign): KitFiles {
  const k = layoutKit(d);
  const svg = kitSvg(k);
  const files: Record<string, Buffer | string> = {
    "print.svg": svg,
    "print-letter.pdf": kitPdf(k, "letter"),
    "print-a4.pdf": kitPdf(k, "a4"),
    "preview.png": renderPng(svg, { fitWidth: 1600 }),
    "README.md": readme(d, k),
  };
  const manifest = {
    schemaVersion: KIT_SCHEMA,
    designId: d.id,
    role: "Gate 4A development structure (not held out)",
    oracleModel: { file: d.modelFile, sha256: d.modelSha256 },
    epsSha256: d.epsSha256,
    frozenReferences: FROZEN_REFERENCES,
    geometry: "Cut and score lines are the frozen Gate 1 oracle-model polylines, unchanged. Units: EPS source units (1/72 inch, y up), printed at 1 unit = 1 pt.",
    referenceFace: "The printed (inked) face. It is the EPS drawn face, not mirrored. Mountain/valley and exterior/interior are judged from it.",
    arrowConvention: "Each arrow runs from tail to tip in the +y direction of the EPS coordinates, which is the top of the printed sheet.",
    sheet: k.sheet,
    scaleReferences: { squareSidePt: k.scale.squareSidePt, squareSideMm: 25.4, barLengthPt: k.scale.barLengthPt, barLengthMm: 50 },
    clearancesPt: { panelMarks: PANEL_MARK_CLEARANCE, foldLabels: FOLD_LABEL_CLEARANCE },
    panels: k.panels,
    folds: k.folds,
    hingeGraph: hingeGraph(d.model, k.folds),
    files: Object.fromEntries(Object.entries(files).map(([f, b]) => [f, hashText(b)])),
  };
  return { dir: kitDir(d.id), manifest, files };
}

/** Refuses to change a kit under an annotation that has been started against a different kit. */
export class KitChangedError extends Error {}

export function writeKit(d: DevDesign, root?: string): { dir: string; written: string[]; manifestSha256: string; manifest: KitFiles["manifest"] } {
  const kit = buildKit(d);
  const dir = root ? kitDir(d.id, root) : kit.dir;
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
