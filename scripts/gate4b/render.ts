/**
 * Gate 4B model-facing images: the flat structural dieline of the frozen Gate 4A kit, with only what a question
 * needs. The image draws:
 *  - the frozen dieline lines (oracle model polylines, the same ones the kit prints): cuts solid, creases dashed;
 *  - light grey shading and a stroked id label on each panel the question names;
 *  - for orientation tasks the question's arrow, for appearance tasks the shared logo, turned exactly as specified.
 * Nothing about fold direction, fold angle, the assembled shape, photos, physical records or oracle results is an
 * input here. Labels and artwork keep RENDER_CLEARANCE from every line, so no mark touches a structural feature.
 * Pure and deterministic: the same task always gives the same SVG and PNG bytes.
 */
import type { Point } from "@dielinebench/eps-parser";
import { renderPng, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { pointInRegion, pointSegmentDistance, type OracleModel } from "@dielinebench/oracles";
import type { Box } from "../gate2/artwork";
import { textStrokes, textWidth } from "../gate4a/font";
import type { Rotation } from "./common";

export const RENDER_SCHEMA = "dielinebench.gate4b.render/1";
export const RENDER_CLEARANCE = 3;
const ARTWORK_MAX_R = 16;
const ARTWORK_MIN_R = 6;
const LABEL_HEIGHTS = [9, 8, 7, 6, 5, 4];
const LABEL_GAP = 2;
const MARGIN = 18;
const TARGET_PX = 1568;
const STYLE = { cut: { color: "#000000", width: 0.8 }, crease: { color: "#000000", width: 0.7, dash: [4, 3] }, shade: "#e6e6e6", label: "#000000", artwork: "#333333" } as const;

export interface ArtworkSpec {
  kind: "arrow" | "logo";
  panel: string;
  /** Clockwise from upright, seen in the image (the printed side). Artwork "up" is the arrow tip / the top of the logo. */
  rotationDeg: Rotation;
  center: Point;
  radiusPt: number;
}
export interface LabelSpec {
  panel: string;
  heightPt: number;
  /** Lower-left corner and size, in sheet points (y up). */
  box: Box;
}
export interface RenderSpec {
  schemaVersion: typeof RENDER_SCHEMA;
  geometrySha256: string;
  shaded: string[];
  labels: LabelSpec[];
  artwork: ArtworkSpec | null;
  page: { minX: number; minY: number; widthPt: number; heightPt: number; marginPt: number; widthPx: number; heightPx: number };
  style: typeof STYLE;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;
const f3 = (n: number) => String(r3(n));

/** Hash of the flat structural geometry: every line's kind and polylines, and every panel's outline. */
export const geometrySha256 = (m: OracleModel) =>
  sha256(Buffer.from(stableJson({ lines: m.lines.map((l) => ({ id: l.id, kind: l.kind, polylines: l.polylines })), panels: m.panels.map((p) => ({ id: p.id, outer: p.outer, holes: p.holes })) })));

/** Clockwise rotation (y up): upright (0, 1) turned 90° becomes (1, 0). */
export const rotateCw = (p: Point, deg: number): Point => {
  const t = (deg * Math.PI) / 180;
  return { x: p.x * Math.cos(t) + p.y * Math.sin(t), y: -p.x * Math.sin(t) + p.y * Math.cos(t) };
};

/** Artwork strokes and fills in sheet points, built upright around the origin, then turned and moved into place. */
export function artworkMarks(a: ArtworkSpec): { strokes: Point[][]; fills: Point[][]; width: number; tip?: Point; tail?: Point } {
  const R = a.radiusPt;
  const place = (p: Point) => {
    const q = rotateCw(p, a.rotationDeg);
    return { x: r3(a.center.x + q.x), y: r3(a.center.y + q.y) };
  };
  if (a.kind === "arrow") {
    const tipY = 0.85 * R;
    const headL = 0.45 * R;
    const headW = 0.28 * R;
    return {
      strokes: [[place({ x: 0, y: -0.85 * R }), place({ x: 0, y: tipY - headL * 0.9 })]],
      fills: [[place({ x: 0, y: tipY }), place({ x: -headW, y: tipY - headL }), place({ x: headW, y: tipY - headL })]],
      width: Math.max(0.9, 0.09 * R),
      tip: place({ x: 0, y: tipY }),
      tail: place({ x: 0, y: -0.85 * R }),
    };
  }
  // The logo: a square badge holding a bold letter F, which has one clear top and no symmetry, so its orientation
  // stays readable on the smallest panels. The badge's half-diagonal (0.92 R) stays inside the circle.
  const s = 0.65 * R;
  const t = 0.17 * R;
  const rect = (x0: number, y0: number, x1: number, y1: number) => [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }].map(place);
  const fx = -0.3 * R;
  const fy = 0.45 * R;
  return {
    strokes: [[{ x: -s, y: -s }, { x: s, y: -s }, { x: s, y: s }, { x: -s, y: s }, { x: -s, y: -s }].map(place)],
    fills: [rect(fx, -fy, fx + t, fy), rect(fx, fy - t, -fx, fy), rect(fx, -0.06 * R, 0.15 * R, -0.06 * R + t)],
    width: Math.max(0.6, 0.07 * R),
  };
}

/** Distance from a point to the nearest line segment of the dieline. */
function lineDistanceFast(segs: readonly (readonly [Point, Point])[], p: Point): number {
  let d = Infinity;
  for (const [a, b] of segs) d = Math.min(d, pointSegmentDistance(p, a, b));
  return d;
}

/** Interior grid points of a panel (1 pt grid), each with its distance to the nearest line, most open first (ties in scan order). */
function openPoints(m: OracleModel, panel: string): { c: Point; open: number }[] {
  const p = m.panels.find((x) => x.id === panel);
  if (!p) throw new Error(`${m.designId}: no panel ${panel}`);
  const segs = m.lines.flatMap((l) => l.polylines.flatMap((pl) => pl.slice(1).map((b, i) => [pl[i]!, b] as const)));
  const xs = p.outer.map((q) => q.x);
  const ys = p.outer.map((q) => q.y);
  const out: { c: Point; open: number }[] = [];
  for (let y = Math.ceil(Math.min(...ys)); y <= Math.max(...ys); y++)
    for (let x = Math.ceil(Math.min(...xs)); x <= Math.max(...xs); x++) {
      const c = { x, y };
      if (pointInRegion(c, p.outer, p.holes)) out.push({ c, open: lineDistanceFast(segs, c) });
    }
  return out.sort((a, b) => b.open - a.open);
}

const boxCircleDistance = (b: Box, c: Point, r: number) => Math.hypot(Math.max(b.x - c.x, 0, c.x - (b.x + b.w)), Math.max(b.y - c.y, 0, c.y - (b.y + b.h))) - r;

/**
 * Label boxes of each height that fit the panel clear of every line, most open first. A box centred on a point
 * lies inside the circle of its half-diagonal, so `open - half >= RENDER_CLEARANCE` guarantees the clearance.
 */
function labelSlots(panel: string, pts: { c: Point; open: number }[]): { h: number; boxes: Box[] }[] {
  return LABEL_HEIGHTS.map((h) => {
    const w = textWidth(panel, h);
    const half = Math.hypot(w, h) / 2;
    const boxes: Box[] = [];
    for (const { c, open } of pts) {
      if (open - half < RENDER_CLEARANCE) break;
      boxes.push({ x: r3(c.x - w / 2), y: r3(c.y - h / 2), w: r3(w), h });
    }
    return { h, boxes };
  });
}

/** Largest label clear of every line (and LABEL_GAP clear of `avoid`), at the most open spot. */
function placeLabel(panel: string, slots: ReturnType<typeof labelSlots>, avoid?: { c: Point; r: number }): LabelSpec | null {
  for (const { h, boxes } of slots) {
    const box = boxes.find((b) => !avoid || boxCircleDistance(b, avoid.c, avoid.r) >= LABEL_GAP);
    if (box) return { panel, heightPt: h, box };
  }
  return null;
}

export interface LayoutInput {
  /** Panels the question names, in order of mention: each is shaded and labelled. */
  panels: string[];
  artwork: { kind: "arrow" | "logo"; panel: string; rotationDeg: Rotation } | null;
}

export function layout(m: OracleModel, input: LayoutInput): RenderSpec {
  const labels: LabelSpec[] = [];
  let artwork: ArtworkSpec | null = null;
  for (const panel of input.panels) {
    const pts = openPoints(m, panel);
    const slots = labelSlots(panel, pts);
    if (input.artwork?.panel !== panel) {
      const l = placeLabel(panel, slots);
      if (!l) throw new Error(`${m.designId} ${panel}: no room for a label clear of the lines`);
      labels.push(l);
      continue;
    }
    // Artwork as large as fits (any rotation stays inside its circle), at the most open centre that leaves room for
    // the label; it shrinks only when no centre does.
    const top = Math.min(ARTWORK_MAX_R, Math.floor(pts[0]!.open - RENDER_CLEARANCE));
    for (let R = top; R >= ARTWORK_MIN_R && !artwork; R--) {
      for (const { c, open } of pts) {
        if (open < R + RENDER_CLEARANCE) break;
        const l = placeLabel(panel, slots, { c, r: R });
        if (l) {
          labels.push(l);
          artwork = { ...input.artwork, center: c, radiusPt: R };
          break;
        }
      }
    }
    if (!artwork) throw new Error(`${m.designId} ${panel}: no room for the artwork and its label`);
  }
  const pts = m.lines.flatMap((l) => l.polylines.flat());
  const minX = Math.min(...pts.map((p) => p.x)) - MARGIN;
  const minY = Math.min(...pts.map((p) => p.y)) - MARGIN;
  const widthPt = r3(Math.max(...pts.map((p) => p.x)) + MARGIN - minX);
  const heightPt = r3(Math.max(...pts.map((p) => p.y)) + MARGIN - minY);
  const scale = TARGET_PX / Math.max(widthPt, heightPt);
  return {
    schemaVersion: RENDER_SCHEMA,
    geometrySha256: geometrySha256(m),
    shaded: input.panels,
    labels,
    artwork,
    page: { minX: r3(minX), minY: r3(minY), widthPt, heightPt, marginPt: MARGIN, widthPx: Math.round(widthPt * scale), heightPx: Math.round(heightPt * scale) },
    style: STYLE,
  };
}

export function renderSvg(m: OracleModel, s: RenderSpec): string {
  const { minX, minY, heightPt, widthPt, widthPx, heightPx } = s.page;
  const P = (p: Point) => `${f3(p.x - minX)},${f3(heightPt - (p.y - minY))}`;
  const poly = (pts: Point[]) => pts.map(P).join(" ");
  const ring = (pts: readonly Point[]) => `M${pts.map(P).join("L")}Z`;
  const out: string[] = [`<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${heightPx}" viewBox="0 0 ${f3(widthPt)} ${f3(heightPt)}">`, `<rect width="100%" height="100%" fill="#ffffff"/>`];
  for (const id of s.shaded) {
    const p = m.panels.find((x) => x.id === id)!;
    out.push(`<path d="${[p.outer, ...p.holes].map(ring).join("")}" fill="${STYLE.shade}" fill-rule="evenodd" stroke="none"/>`);
  }
  for (const l of m.lines) {
    if (l.kind !== "cut" && l.kind !== "crease") throw new Error(`${m.designId}: unexpected line kind ${l.kind}`);
    const st = l.kind === "cut" ? `stroke="${STYLE.cut.color}" stroke-width="${STYLE.cut.width}"` : `stroke="${STYLE.crease.color}" stroke-width="${STYLE.crease.width}" stroke-dasharray="${STYLE.crease.dash.join(" ")}"`;
    for (const pl of l.polylines) out.push(`<polyline points="${poly(pl)}" fill="none" ${st}/>`);
  }
  for (const lb of s.labels)
    for (const st of textStrokes(lb.panel, lb.box.x, lb.box.y, lb.heightPt)) out.push(`<polyline points="${poly(st)}" fill="none" stroke="${STYLE.label}" stroke-width="${f3(lb.heightPt * 0.11)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  if (s.artwork) {
    const a = artworkMarks(s.artwork);
    for (const st of a.strokes) out.push(`<polyline points="${poly(st)}" fill="none" stroke="${STYLE.artwork}" stroke-width="${f3(a.width)}" stroke-linecap="round" stroke-linejoin="round"/>`);
    for (const f of a.fills) out.push(`<polygon points="${poly(f)}" fill="${STYLE.artwork}" stroke="none"/>`);
  }
  out.push("</svg>");
  return out.join("\n");
}

export const renderTaskPng = (m: OracleModel, s: RenderSpec): Buffer => renderPng(renderSvg(m, s));
