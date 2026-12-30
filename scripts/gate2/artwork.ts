/**
 * Synthetic artwork for Pilot-5 cases: rectangles, dots, arrows and panel letters.
 * Placement is deterministic: every coordinate is computed from the frozen oracle
 * model and stored numerically (EPS units, y up, rounded to 0.001).
 * Labels are placed clear of every drawn line and of other artwork; if no clear
 * position exists the build fails instead of drawing an unreadable mark.
 */
import type { Point } from "@dielinebench/eps-parser";
import { pointInRegion, pointPolylineDistance, pointRingDistance, pointSegmentDistance, type OracleModel } from "@dielinebench/oracles";
import { textWidth } from "./font";

export const LABEL_H = 8;
export const DOT_R = 1.6;
export const PANEL_LABEL_R = 6;
const LABEL_GAP = 2;
/** Minimum distance between a label (or dot, arrow shaft, panel circle) and any drawn line. */
export const INK_CLEARANCE = 2.5;
const POINTER_LENGTH = 28;
const POINTER_HEAD_GAP = 4;

export const REGION_COLORS = ["#2563eb", "#ea580c", "#16a34a", "#9333ea", "#0d9488", "#be185d"];

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface RegionItem {
  kind: "region";
  id: string;
  label: string;
  shape: "rectangle";
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  labelAt: Point;
}
export interface DotItem {
  kind: "dot";
  id: string;
  label: string;
  x: number;
  y: number;
  labelAt: Point;
}
export interface PointerItem {
  kind: "pointer";
  id: string;
  label: string;
  /** The point on the line the arrow refers to (graded), and the line it lies on. */
  target: Point;
  targetLine: string;
  head: Point;
  tail: Point;
  labelAt: Point;
}
export interface PanelLabelItem {
  kind: "panelLabel";
  id: string;
  label: string;
  x: number;
  y: number;
}
export type Item = RegionItem | DotItem | PointerItem | PanelLabelItem;

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const rp = (p: Point): Point => ({ x: r3(p.x), y: r3(p.y) });

export const rectPolygon = (r: { x: number; y: number; width: number; height: number }): Point[] => [
  { x: r.x, y: r.y },
  { x: r.x + r.width, y: r.y },
  { x: r.x + r.width, y: r.y + r.height },
  { x: r.x, y: r.y + r.height },
];

export const labelBox = (label: string, at: Point): Box => ({ x: at.x, y: at.y, w: textWidth(label, LABEL_H), h: LABEL_H });

/** Distance between a segment and an axis-aligned box (0 if they meet). */
function segBoxDistance(a: Point, b: Point, bx: Box): number {
  const inside = (p: Point) => p.x >= bx.x && p.x <= bx.x + bx.w && p.y >= bx.y && p.y <= bx.y + bx.h;
  if (inside(a) || inside(b)) return 0;
  const c = [
    { x: bx.x, y: bx.y },
    { x: bx.x + bx.w, y: bx.y },
    { x: bx.x + bx.w, y: bx.y + bx.h },
    { x: bx.x, y: bx.y + bx.h },
  ];
  const cross = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const hits = (p: Point, q: Point) => cross(a, b, p) * cross(a, b, q) < 0 && cross(p, q, a) * cross(p, q, b) < 0;
  let d = Infinity;
  for (let i = 0; i < 4; i++) {
    const p = c[i]!;
    const q = c[(i + 1) % 4]!;
    if (hits(p, q)) return 0;
    d = Math.min(d, pointSegmentDistance(p, a, b), pointSegmentDistance(a, p, q), pointSegmentDistance(b, p, q));
  }
  return d;
}

export function boxLineDistance(m: OracleModel, bx: Box, skip?: string): number {
  let d = Infinity;
  for (const l of m.lines) {
    if (l.id === skip) continue;
    for (const pl of l.polylines) for (let i = 1; i < pl.length; i++) d = Math.min(d, segBoxDistance(pl[i - 1]!, pl[i]!, bx));
  }
  return d;
}

export const lineDistance = (m: OracleModel, p: Point, skip?: string) =>
  Math.min(...m.lines.filter((l) => l.id !== skip).flatMap((l) => l.polylines.map((pl) => pointPolylineDistance(p, pl))));

const boxesOverlap = (a: Box, b: Box, pad: number) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;

function lineById(m: OracleModel, id: string) {
  const l = m.lines.find((x) => x.id === id);
  if (!l) throw new Error(`${m.designId}: no line ${id}`);
  return l;
}

/** Closest point to `p` on line `id`. */
export function nearestOnLine(m: OracleModel, id: string, p: Point): Point {
  let best = { d: Infinity, q: p };
  for (const pl of lineById(m, id).polylines)
    for (let i = 1; i < pl.length; i++) {
      const a = pl[i - 1]!;
      const b = pl[i]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
      const q = { x: a.x + t * dx, y: a.y + t * dy };
      const d = Math.hypot(q.x - p.x, q.y - p.y);
      if (d < best.d) best = { d, q };
    }
  return rp(best.q);
}

/** The point at fraction t along the line's longest polyline, moved `offset` units along its left normal. */
export function alongLine(m: OracleModel, id: string, t: number, offset = 0): Point {
  const pl = [...lineById(m, id).polylines].sort((a, b) => len(b) - len(a))[0]!;
  let want = len(pl) * t;
  for (let i = 1; i < pl.length; i++) {
    const a = pl[i - 1]!;
    const b = pl[i]!;
    const s = Math.hypot(b.x - a.x, b.y - a.y);
    if (want <= s || i === pl.length - 1) {
      const u = { x: (b.x - a.x) / s, y: (b.y - a.y) / s };
      const f = Math.min(want, s);
      return rp({ x: a.x + u.x * f - u.y * offset, y: a.y + u.y * f + u.x * offset });
    }
    want -= s;
  }
  throw new Error("unreachable");
}
const len = (pl: readonly Point[]) => pl.slice(1).reduce((a, p, i) => a + Math.hypot(p.x - pl[i]!.x, p.y - pl[i]!.y), 0);

/** The point of a panel farthest from every line and boundary, on a 1-unit grid (deterministic). */
export function clearestPointInPanel(m: OracleModel, panelId: string): Point {
  const p = m.panels.find((q) => q.id === panelId);
  if (!p) throw new Error(`${m.designId}: no panel ${panelId}`);
  const xs = p.outer.map((q) => q.x);
  const ys = p.outer.map((q) => q.y);
  let best = { s: -1, q: p.interiorPoint };
  for (let y = Math.ceil(Math.min(...ys)); y <= Math.max(...ys); y++)
    for (let x = Math.ceil(Math.min(...xs)); x <= Math.max(...xs); x++) {
      const q = { x, y };
      if (!pointInRegion(q, p.outer, p.holes)) continue;
      const s = Math.min(lineDistance(m, q), ...[p.outer, ...p.holes].map((r) => pointRingDistance(q, r)));
      if (s > best.s) best = { s, q };
    }
  return best.q;
}

/** Collects artwork, then places every label clear of lines and other artwork. */
export class Layout {
  private pending: (Omit<RegionItem, "labelAt" | "color"> | Omit<DotItem, "labelAt"> | Omit<PointerItem, "labelAt"> | PanelLabelItem)[] = [];
  constructor(private readonly m: OracleModel) {}

  region(id: string, label: string, center: Point, width: number, height: number): this {
    this.pending.push({ kind: "region", id, label, shape: "rectangle", x: r3(center.x - width / 2), y: r3(center.y - height / 2), width, height });
    return this;
  }
  dot(id: string, label: string, p: Point): this {
    this.pending.push({ kind: "dot", id, label, x: r3(p.x), y: r3(p.y) });
    return this;
  }
  /** An arrow pointing at `target` on line `lineId`, arriving from direction `dir` (a vector from the target). */
  pointer(id: string, label: string, lineId: string, near: Point, dir: Point): this {
    const target = nearestOnLine(this.m, lineId, near);
    const n = Math.hypot(dir.x, dir.y);
    const u = { x: dir.x / n, y: dir.y / n };
    const at = (k: number) => rp({ x: target.x + u.x * k, y: target.y + u.y * k });
    this.pending.push({ kind: "pointer", id, label, target, targetLine: lineId, head: at(POINTER_HEAD_GAP), tail: at(POINTER_LENGTH) });
    return this;
  }
  panelLabel(id: string, label: string, panelId: string): this {
    const p = clearestPointInPanel(this.m, panelId);
    this.pending.push({ kind: "panelLabel", id, label, x: p.x, y: p.y });
    return this;
  }

  build(): Item[] {
    const m = this.m;
    const fixed: Box[] = [];
    for (const it of this.pending) {
      if (it.kind === "region") fixed.push({ x: it.x, y: it.y, w: it.width, h: it.height });
      if (it.kind === "dot") fixed.push({ x: it.x - DOT_R, y: it.y - DOT_R, w: 2 * DOT_R, h: 2 * DOT_R });
      if (it.kind === "panelLabel") fixed.push({ x: it.x - PANEL_LABEL_R, y: it.y - PANEL_LABEL_R, w: 2 * PANEL_LABEL_R, h: 2 * PANEL_LABEL_R });
    }
    const shafts = this.pending.filter((it): it is Omit<PointerItem, "labelAt"> => it.kind === "pointer");
    const placed: Box[] = [];
    const free = (bx: Box) =>
      boxLineDistance(m, bx) >= INK_CLEARANCE &&
      !fixed.some((f) => boxesOverlap(bx, f, 1.5)) &&
      !placed.some((f) => boxesOverlap(bx, f, 1.5)) &&
      shafts.every((s) => segBoxDistance(s.head, s.tail, bx) >= 1.5);
    const place = (id: string, label: string, candidates: Point[]): Point => {
      for (const c of candidates) {
        const bx = labelBox(label, c);
        if (free(bx)) {
          placed.push(bx);
          return rp(c);
        }
      }
      throw new Error(`${m.designId} ${id}: no clear position for label "${label}"`);
    };

    let ci = 0;
    const out: Item[] = this.pending.map((it) => {
      const w = textWidth(it.label, LABEL_H);
      if (it.kind === "region") {
        const { x, y, width: rw, height: rh } = it;
        const at = place(it.id, it.label, [
          { x, y: y + rh + LABEL_GAP },
          { x: x + rw - w, y: y + rh + LABEL_GAP },
          { x, y: y - LABEL_GAP - LABEL_H },
          { x: x + rw - w, y: y - LABEL_GAP - LABEL_H },
          { x: x - LABEL_GAP - w, y: y + rh - LABEL_H },
          { x: x + rw + LABEL_GAP, y: y + rh - LABEL_H },
        ]);
        return { ...it, color: REGION_COLORS[ci++ % REGION_COLORS.length]!, labelAt: at };
      }
      if (it.kind === "dot") {
        const g = DOT_R + LABEL_GAP;
        const { x, y } = it;
        const at = place(it.id, it.label, [
          { x: x + g, y: y - LABEL_H / 2 },
          { x: x - g - w, y: y - LABEL_H / 2 },
          { x: x - w / 2, y: y + g },
          { x: x - w / 2, y: y - g - LABEL_H },
          { x: x + g * 0.7, y: y + g * 0.7 },
          { x: x - g * 0.7 - w, y: y + g * 0.7 },
          { x: x + g * 0.7, y: y - g * 0.7 - LABEL_H },
          { x: x - g * 0.7 - w, y: y - g * 0.7 - LABEL_H },
        ]);
        return { ...it, labelAt: at };
      }
      if (it.kind === "pointer") {
        const d = { x: it.tail.x - it.target.x, y: it.tail.y - it.target.y };
        const n = Math.hypot(d.x, d.y);
        const c = { x: it.tail.x + (d.x / n) * (LABEL_GAP + LABEL_H / 2), y: it.tail.y + (d.y / n) * (LABEL_GAP + LABEL_H / 2) };
        const at = place(it.id, it.label, [{ x: c.x - w / 2, y: c.y - LABEL_H / 2 }]);
        return { ...it, labelAt: at };
      }
      return it;
    });

    // Ink clearance: nothing but region rectangles may come near a drawn line.
    for (const it of out) {
      if (it.kind === "dot" && lineDistance(m, it) < INK_CLEARANCE + DOT_R) throw new Error(`${m.designId} ${it.id}: dot too close to a line`);
      if (it.kind === "panelLabel" && lineDistance(m, it) < INK_CLEARANCE + PANEL_LABEL_R) throw new Error(`${m.designId} ${it.id}: panel label too close to a line`);
      if (it.kind === "pointer") {
        for (const l of m.lines) {
          const d = Math.min(...l.polylines.flatMap((pl) => pl.slice(1).map((q, i) => segSegDistance(it.head, it.tail, pl[i]!, q))));
          if (d < (l.id === it.targetLine ? POINTER_HEAD_GAP - 0.01 : INK_CLEARANCE)) throw new Error(`${m.designId} ${it.id}: arrow too close to ${l.id}`);
        }
      }
    }
    return out;
  }
}

function segSegDistance(a: Point, b: Point, c: Point, d: Point): number {
  const cross = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return 0;
  return Math.min(pointSegmentDistance(a, c, d), pointSegmentDistance(b, c, d), pointSegmentDistance(c, a, b), pointSegmentDistance(d, a, b));
}

/** Bounding box of everything drawn for an item (used for the image frame). */
export function itemBounds(it: Item): Box[] {
  switch (it.kind) {
    case "region":
      return [{ x: it.x, y: it.y, w: it.width, h: it.height }, labelBox(it.label, it.labelAt)];
    case "dot":
      return [{ x: it.x - DOT_R, y: it.y - DOT_R, w: 2 * DOT_R, h: 2 * DOT_R }, labelBox(it.label, it.labelAt)];
    case "pointer":
      return [{ x: Math.min(it.head.x, it.tail.x), y: Math.min(it.head.y, it.tail.y), w: Math.abs(it.head.x - it.tail.x), h: Math.abs(it.head.y - it.tail.y) }, labelBox(it.label, it.labelAt)];
    case "panelLabel":
      return [{ x: it.x - PANEL_LABEL_R, y: it.y - PANEL_LABEL_R, w: 2 * PANEL_LABEL_R, h: 2 * PANEL_LABEL_R }];
  }
}
