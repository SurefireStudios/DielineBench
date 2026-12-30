/**
 * Local human-review packet for the Gate 1 pool (never published: it embeds
 * renders of the private corpus). One HTML page per design plus an index.
 */
import fs from "node:fs";
import path from "node:path";
import type { Point } from "@dielinebench/eps-parser";
import { PATHS, rel, renderPng, writeText, type NormalizedDesign } from "@dielinebench/corpus-analyzer";
import type { OracleModel } from "@dielinebench/oracles";
import type { CheckResult } from "./checks";
import type { PoolEntry } from "./pool";
import type { Probe } from "./probes";

export const PACKET_DIR = path.join(PATHS.reports, "gate1/review-packet");
const IMG = path.join(PACKET_DIR, "img");
const PIECE_FILL = ["#fde68a", "#bfdbfe", "#bbf7d0", "#fbcfe8", "#ddd6fe"];
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const f2 = (v: number) => v.toFixed(2);

interface Frame {
  sx: number;
  sy: number;
  minX: number;
  maxY: number;
  w: number;
  h: number;
}

/** Margin around the bounding box so outside probes and their labels stay on the drawing. */
const FRAME_PAD = 20;

function frameFor(d: NormalizedDesign, pxPerUnit: number): Frame {
  const bb = d.boundingBox!;
  const w = bb.maxX - bb.minX + 2 * FRAME_PAD;
  const h = bb.maxY - bb.minY + 2 * FRAME_PAD;
  return { sx: pxPerUnit, sy: pxPerUnit, minX: bb.minX - FRAME_PAD, maxY: bb.maxY + FRAME_PAD, w: Math.round(w * pxPerUnit), h: Math.round(h * pxPerUnit) };
}
const X = (fr: Frame, p: Point) => (p.x - fr.minX) * fr.sx;
const Y = (fr: Frame, p: Point) => (fr.maxY - p.y) * fr.sy;
const ringD = (fr: Frame, ring: readonly Point[]) => `M${ring.map((p) => `${f2(X(fr, p))} ${f2(Y(fr, p))}`).join(" L")} Z`;
const lineD = (fr: Frame, pl: readonly Point[]) => `M${pl.map((p) => `${f2(X(fr, p))} ${f2(Y(fr, p))}`).join(" L")}`;

/** Panels shaded by piece and numbered, fold lines labelled, closed gaps ringed, probes marked. */
export function annotatedSvg(d: NormalizedDesign, m: OracleModel, probes: readonly Probe[], view?: { center: Point; radius: number; size: number }): string {
  const fr = frameFor(d, 4);
  const pieceIdx = new Map(m.pieces.map((k, i) => [k.id, i]));
  const els: string[] = [];
  for (const p of m.panels)
    els.push(`<path d="${ringD(fr, p.outer)} ${p.holes.map((h) => ringD(fr, h)).join(" ")}" fill="${PIECE_FILL[pieceIdx.get(p.piece)! % PIECE_FILL.length]}" fill-rule="evenodd" fill-opacity="0.55"/>`);
  for (const l of m.lines) {
    const style =
      l.kind === "cut"
        ? `stroke="#111" stroke-width="2"`
        : l.kind === "crease"
          ? `stroke="#1d4ed8" stroke-width="2" stroke-dasharray="10 7"`
          : `stroke="#dc2626" stroke-width="4"`;
    for (const pl of l.polylines) els.push(`<path d="${lineD(fr, pl)}" fill="none" ${style}/>`);
    if (l.kind.startsWith("gap")) {
      const a = l.polylines[0]![0]!;
      els.push(`<circle cx="${f2(X(fr, a))}" cy="${f2(Y(fr, a))}" r="14" fill="none" stroke="#dc2626" stroke-width="2"/>`);
    }
  }
  const text = (x: number, y: number, s: string, size: number, fill: string, weight = "bold") =>
    `<text x="${f2(x)}" y="${f2(y)}" font-family="Arial" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="middle" dominant-baseline="central" stroke="#fff" stroke-width="3" paint-order="stroke">${esc(s)}</text>`;
  for (const l of m.lines.filter((x) => x.kind === "crease")) {
    let best: { a: Point; b: Point; len: number } | null = null;
    for (const pl of l.polylines)
      for (let i = 1; i < pl.length; i++) {
        const len = Math.hypot(pl[i]!.x - pl[i - 1]!.x, pl[i]!.y - pl[i - 1]!.y);
        if (!best || len > best.len) best = { a: pl[i - 1]!, b: pl[i]!, len };
      }
    if (best) {
      // Slide the label along its segment so it never sits under a probe marker.
      const clearance = (p: Point) => Math.min(Infinity, ...probes.map((q) => Math.hypot(p.x - q.point.x, p.y - q.point.y)));
      const at = (t: number) => ({ x: best!.a.x + (best!.b.x - best!.a.x) * t, y: best!.a.y + (best!.b.y - best!.a.y) * t });
      const spots = [0.5, 0.35, 0.65, 0.2, 0.8].map(at);
      const p = spots.find((s) => clearance(s) >= 10) ?? spots.reduce((u, v) => (clearance(v) > clearance(u) ? v : u));
      els.push(text(X(fr, p), Y(fr, p), l.id, 15, "#1d4ed8", "normal"));
    }
  }
  for (const p of m.panels) els.push(text(X(fr, p.interiorPoint), Y(fr, p.interiorPoint) - 12, p.id, 22, "#111"));
  for (const q of probes) {
    const x = X(fr, q.point);
    const y = Y(fr, q.point);
    els.push(`<circle cx="${f2(x)}" cy="${f2(y)}" r="4" fill="#c026d3"/><circle cx="${f2(x)}" cy="${f2(y)}" r="9" fill="none" stroke="#c026d3" stroke-width="2"/>`);
    els.push(text(x + 22, y + 16, q.id.split("-").at(-1)!, 16, "#c026d3"));
  }
  const vb = view
    ? `${f2(X(fr, view.center) - view.radius * fr.sx)} ${f2(Y(fr, view.center) - view.radius * fr.sy)} ${f2(2 * view.radius * fr.sx)} ${f2(2 * view.radius * fr.sy)}`
    : `0 0 ${fr.w} ${fr.h}`;
  const [w, h] = view ? [view.size, view.size] : [fr.w, fr.h];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${vb}"><rect x="-100000" y="-100000" width="200000" height="200000" fill="#fff"/>${els.join("\n")}</svg>`;
}

/** Radius in design units shown by each probe crop. */
export const PROBE_CROP_RADIUS = 25;

/** Where a probe crop lies on the annotated overview, as fractions of the image (for the review UI's locator). */
export function overviewBox(d: NormalizedDesign, at: Point, radiusUnits = PROBE_CROP_RADIUS): { x: number; y: number; w: number; h: number } {
  const fr = frameFor(d, 4);
  const r4 = (v: number) => Math.round(v * 1e4) / 1e4;
  return { x: r4((X(fr, at) - radiusUnits * fr.sx) / fr.w), y: r4((Y(fr, at) - radiusUnits * fr.sy) / fr.h), w: r4((2 * radiusUnits * fr.sx) / fr.w), h: r4((2 * radiusUnits * fr.sy) / fr.h) };
}

/** Maps design units onto the supplied JPG's pixels (the JPG spans the bounding box). */
function jpgFrame(d: NormalizedDesign, jpgW: number, jpgH: number) {
  const bb = d.boundingBox!;
  const sx = jpgW / (bb.maxX - bb.minX);
  const sy = jpgH / (bb.maxY - bb.minY);
  return { sx, px: (p: Point) => ({ x: (p.x - bb.minX) * sx, y: (bb.maxY - p.y) * sy }) };
}

/**
 * Zoomed crop of the supplied JPG around one probe, marked with a hollow ring and
 * ticks so the pixels at the point itself stay visible. Nothing from the parsed
 * model (shading, panel ids, line colours) is drawn, so the crop does not reveal
 * the oracle's answer.
 */
export function probeCropSvg(d: NormalizedDesign, jpgB64: string, jpgW: number, jpgH: number, at: Point, radiusUnits = PROBE_CROP_RADIUS): string {
  const { sx, px } = jpgFrame(d, jpgW, jpgH);
  const c = px(at);
  const r = radiusUnits * sx;
  const u = sx; // one design unit in JPG pixels
  const ticks = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ]
    .map(([dx, dy]) => `<line x1="${f2(c.x + dx! * 3.5 * u)}" y1="${f2(c.y + dy! * 3.5 * u)}" x2="${f2(c.x + dx! * 6 * u)}" y2="${f2(c.y + dy! * 6 * u)}"/>`)
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="260" height="260" viewBox="${f2(c.x - r)} ${f2(c.y - r)} ${f2(2 * r)} ${f2(2 * r)}">
<rect x="${f2(c.x - r)}" y="${f2(c.y - r)}" width="${f2(2 * r)}" height="${f2(2 * r)}" fill="#fff"/>
<image width="${jpgW}" height="${jpgH}" xlink:href="data:image/jpeg;base64,${jpgB64}" image-rendering="pixelated"/>
<g fill="none" stroke="#c026d3" stroke-width="${f2(0.35 * u)}"><circle cx="${f2(c.x)}" cy="${f2(c.y)}" r="${f2(2.2 * u)}"/>${ticks}</g>
</svg>`;
}

export function writeProbeCrop(d: NormalizedDesign, q: Probe, jpg: Buffer, w: number, h: number): string {
  const file = path.join(IMG, `${q.id}.png`);
  fs.mkdirSync(IMG, { recursive: true });
  fs.writeFileSync(file, renderPng(probeCropSvg(d, jpg.toString("base64"), w, h, q.point)));
  return file;
}

/** Zoomed JPG crop around a closed gap with both gap ends ringed. */
export function gapCropSvg(d: NormalizedDesign, jpgB64: string, jpgW: number, jpgH: number, from: Point, to: Point, radiusUnits = 12): string {
  const { sx, px } = jpgFrame(d, jpgW, jpgH);
  const a = px(from);
  const b = px(to);
  const c = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const r = radiusUnits * sx;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="320" height="320" viewBox="${f2(c.x - r)} ${f2(c.y - r)} ${f2(2 * r)} ${f2(2 * r)}">
<rect x="${f2(c.x - r)}" y="${f2(c.y - r)}" width="${f2(2 * r)}" height="${f2(2 * r)}" fill="#fff"/>
<image width="${jpgW}" height="${jpgH}" xlink:href="data:image/jpeg;base64,${jpgB64}" image-rendering="pixelated"/>
<line x1="${f2(a.x)}" y1="${f2(a.y)}" x2="${f2(b.x)}" y2="${f2(b.y)}" stroke="#dc2626" stroke-width="0.6" stroke-opacity="0.7"/>
<circle cx="${f2(a.x)}" cy="${f2(a.y)}" r="1.6" fill="none" stroke="#dc2626" stroke-width="0.4"/>
<circle cx="${f2(b.x)}" cy="${f2(b.y)}" r="1.6" fill="none" stroke="#2563eb" stroke-width="0.4"/>
</svg>`;
}

export interface PacketDesign {
  entry: PoolEntry;
  d: NormalizedDesign;
  m: OracleModel;
  check: CheckResult;
  probes: Probe[];
  gapCrops: { id: string; file: string; length: number; kind: string }[];
}

export function writeAnnotated(pd: PacketDesign): string {
  const file = path.join(IMG, `${pd.d.id}-annotated.png`);
  fs.mkdirSync(IMG, { recursive: true });
  fs.writeFileSync(file, renderPng(annotatedSvg(pd.d, pd.m, pd.probes), { fonts: true }));
  return file;
}

export function writeGapCrop(d: NormalizedDesign, id: string, jpg: Buffer, w: number, h: number, from: Point, to: Point): string {
  const file = path.join(IMG, `${d.id}-${id}.png`);
  fs.mkdirSync(IMG, { recursive: true });
  fs.writeFileSync(file, renderPng(gapCropSvg(d, jpg.toString("base64"), w, h, from, to)));
  return file;
}

const CSS = `body{font-family:Arial,Helvetica,sans-serif;margin:24px;max-width:1500px;color:#111}
img{max-width:100%;border:1px solid #ccc}table{border-collapse:collapse;margin:8px 0}td,th{border:1px solid #ccc;padding:4px 8px;text-align:left;vertical-align:top}
.row{display:flex;gap:16px;flex-wrap:wrap}.row>div{flex:1 1 600px}.note{color:#555}code{background:#f3f4f6;padding:1px 3px}`;

export function writeDesignPage(pd: PacketDesign): void {
  const { d, m, check, entry } = pd;
  const pageDir = PACKET_DIR;
  const jpgRel = rel(pageDir, path.join(PATHS.rawJpg, d.source.jpgFile!));
  const imgRel = rel(pageDir, path.join(IMG, `${d.id}-annotated.png`));
  const adj = m.adjacency.filter((a) => a.certainty === "definite");
  const contacts = m.adjacency.filter((a) => a.certainty === "contact");
  const checklist: [string, string][] = [
    ["Panel count", `${m.panels.length} (P01–P${String(m.panels.length).padStart(2, "0")}, numbered top-to-bottom, left-to-right)`],
    ["Piece count", `${m.pieces.length}: ${m.pieces.map((k) => `${k.id} = ${k.panels.join(", ")}`).join("; ")}`],
    ["Neighbours across a crease", adj.filter((a) => a.kind === "crease").map((a) => `${a.a}–${a.b}`).join(", ") || "none"],
    ["Neighbours across a cut", adj.filter((a) => a.kind === "cut").map((a) => `${a.a}–${a.b}`).join(", ") || "none"],
    ["Corner contacts (adjacency left ambiguous)", contacts.map((a) => `${a.a}–${a.b} (${a.sharedLength})`).join(", ") || "none"],
    ["Line semantics", `solid = cut (${d.cutPaths.length} paths), [3] dash = crease (${d.creasePaths.length} paths); no other line styles`],
    ["Closed drafting gaps", m.lines.filter((l) => l.kind.startsWith("gap")).map((l) => `${l.id} ${l.kind} ${l.length}`).join(", ") || "none"],
  ];
  const body = `<!doctype html><html><head><meta charset="utf-8"><title>${d.id} · Gate 1 review</title><style>${CSS}</style></head><body>
<p><a href="index.html">← all designs</a></p>
<h1>${d.id} <span class="note">(${esc(d.parser.header.title ?? "")})</span></h1>
<p><b>Intended roles:</b> ${entry.roles.join(", ")}. <span class="note">${esc(entry.why)}</span></p>
<p class="note">Local review material, rendered from the private source corpus. Do not publish or share.</p>
<div class="row"><div><h3>Supplied JPG</h3><img src="${jpgRel}"></div>
<div><h3>Parsed structure: panels (shaded by piece), fold lines F…, closed gaps (red), probes q… (magenta)</h3><img src="${imgRel}"></div></div>
<h2>1. Structure checklist</h2>
<p>Answer and sign off in the review utility (<code>pnpm gate1:review</code>), which writes <code>docs/manual-review/gate1-review.json</code>.</p>
<table><tr><th>Check</th><th>Parsed value</th></tr>${checklist.map(([a, b]) => `<tr><td>${a}</td><td>${esc(b)}</td></tr>`).join("")}</table>
${check.notes.length ? `<h3>Things the automated checks want a human to look at</h3><ul>${check.notes.map((n) => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}
<h2>2. Closed drafting gaps</h2>
${
  pd.gapCrops.length
    ? `<p>Each crop is the JPG around one gap the parser closed (red ring = free line end, blue ring = where it was joined). Is the join right, or is this an intentional nick or slit end?</p><div class="row">${pd.gapCrops
        .map((g) => `<div style="flex:0 0 330px"><b>${g.id}</b> (${g.kind}, ${g.length} units)<br><img src="${rel(pageDir, g.file)}"></div>`)
        .join("")}</div>`
    : "<p>No drafting gaps were closed in this design.</p>"
}
<h2>3. Precommitted probe points (4)</h2>
<p>These 4 probes were chosen by a fixed rule before any label existed. Label them in the review utility (it writes <code>docs/manual-review/gate1-probe-labels.json</code>): <b>panel</b> = the panel id it lies in, <code>outside</code>, <code>on-line</code> (on or right next to a line, so you cannot say) or <code>unsure</code>; <b>line</b> = <code>cut</code>, <code>crease</code>, <code>none</code> or <code>unsure</code> for what is drawn exactly there. The oracle's answers are deliberately not shown.</p>
<p>Each crop is the supplied JPG, 25 units around one probe: the point is the centre of the magenta ring (the ring is hollow so the point itself stays visible). Panel ids are on the full parsed drawing above.</p>
<div class="row">${pd.probes
  .map((q) => `<div style="flex:0 0 280px"><b>${q.id}</b> <span class="note">(${q.point.x}, ${q.point.y})</span><br><img src="img/${q.id}.png" width="260"></div>`)
  .join("")}</div>
</body></html>`;
  writeText(path.join(pageDir, `${d.id}.html`), body);
}

export function writeIndex(designs: readonly PacketDesign[]): void {
  const rows = designs
    .map(
      ({ d, m, entry, probes, gapCrops, check }) =>
        `<tr><td><a href="${d.id}.html">${d.id}</a></td><td>${entry.roles.join(", ")}</td><td>${m.panels.length}</td><td>${m.pieces.length}</td><td>${gapCrops.length}</td><td>${probes.length}</td><td>${check.notes.length}</td></tr>`,
    )
    .join("");
  writeText(
    path.join(PACKET_DIR, "index.html"),
    `<!doctype html><html><head><meta charset="utf-8"><title>Gate 1 review packet</title><style>${CSS}</style></head><body>
<h1>DielineBench Gate 1: human design review packet</h1>
<p>Reviewer: the project owner, acting as human designer reviewer (not a certified structural-packaging engineer). Local only: the pages embed renders of the private source corpus.</p>
<p><b>Use the review utility:</b> run <code>pnpm gate1:review</code> and open the address it prints. These static pages show the same material read-only. For each design: (1) answer the six-item structure checklist and sign off, (2) label the 4 precommitted probes. Then run <code>pnpm gate1</code> to score the labels.</p>
<table><tr><th>Design</th><th>Roles</th><th>Panels</th><th>Pieces</th><th>Gaps</th><th>Probes</th><th>Review notes</th></tr>${rows}</table>
</body></html>`,
  );
}
