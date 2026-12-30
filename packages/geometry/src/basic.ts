import type { BBox, Point, Segment } from "@dielinebench/eps-parser";

export const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);

export function cubicAt(s: Extract<Segment, { kind: "cubic" }>, t: number): Point {
  const mt = 1 - t;
  const a = mt * mt * mt;
  const b = 3 * mt * mt * t;
  const c = 3 * mt * t * t;
  const d = t * t * t;
  return {
    x: a * s.from.x + b * s.c1.x + c * s.c2.x + d * s.to.x,
    y: a * s.from.y + b * s.c1.y + c * s.c2.y + d * s.to.y,
  };
}

/** Number of chords used to flatten a cubic, from its control-polygon length. */
function cubicSteps(s: Extract<Segment, { kind: "cubic" }>, maxChord: number): number {
  const poly = dist(s.from, s.c1) + dist(s.c1, s.c2) + dist(s.c2, s.to);
  return Math.min(256, Math.max(8, Math.ceil(poly / maxChord)));
}

/** Flatten a segment to a polyline (inclusive of both end points). */
export function flattenSegment(s: Segment, maxChord = 1): Point[] {
  if (s.kind === "line") return [s.from, s.to];
  const n = cubicSteps(s, maxChord);
  const pts: Point[] = [s.from];
  for (let i = 1; i < n; i++) pts.push(cubicAt(s, i / n));
  pts.push(s.to);
  return pts;
}

export function segmentLength(s: Segment): number {
  if (s.kind === "line") return dist(s.from, s.to);
  const pts = flattenSegment(s, 0.25);
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += dist(pts[i - 1]!, pts[i]!);
  return len;
}

export function segmentsLength(segs: readonly Segment[]): number {
  return segs.reduce((acc, s) => acc + segmentLength(s), 0);
}

export function emptyBBox(): BBox {
  return { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
}

export function extendBBox(b: BBox, p: Point): void {
  if (p.x < b.minX) b.minX = p.x;
  if (p.y < b.minY) b.minY = p.y;
  if (p.x > b.maxX) b.maxX = p.x;
  if (p.y > b.maxY) b.maxY = p.y;
}

/** Tight bbox of segments (cubics evaluated along the curve, not control points). */
export function segmentsBBox(segs: readonly Segment[]): BBox {
  const b = emptyBBox();
  for (const s of segs) for (const p of flattenSegment(s, 0.25)) extendBBox(b, p);
  return b;
}

export function unionBBox(a: BBox, b: BBox): BBox {
  return {
    minX: Math.min(a.minX, b.minX),
    minY: Math.min(a.minY, b.minY),
    maxX: Math.max(a.maxX, b.maxX),
    maxY: Math.max(a.maxY, b.maxY),
  };
}

export const bboxValid = (b: BBox): boolean => Number.isFinite(b.minX) && b.maxX >= b.minX && b.maxY >= b.minY;
export const bboxWidth = (b: BBox): number => b.maxX - b.minX;
export const bboxHeight = (b: BBox): number => b.maxY - b.minY;

/** Points spaced roughly `step` apart along the segments (end points included). */
export function samplePoints(segs: readonly Segment[], step: number): Point[] {
  const out: Point[] = [];
  for (const s of segs) {
    const pts = flattenSegment(s, Math.max(step / 2, 0.25));
    out.push(pts[0]!);
    let carry = 0;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!;
      const b = pts[i]!;
      const len = dist(a, b);
      let t = step - carry;
      while (t <= len) {
        out.push({ x: a.x + ((b.x - a.x) * t) / len, y: a.y + ((b.y - a.y) * t) / len });
        t += step;
      }
      carry = len - (t - step);
    }
    out.push(pts[pts.length - 1]!);
  }
  return out;
}

/** Signed area (shoelace), positive for counter-clockwise rings. */
export function signedArea(ring: readonly Point[]): number {
  let a = 0;
  for (let i = 0, n = ring.length; i < n; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % n]!;
    a += p.x * q.y - q.x * p.y;
  }
  return a / 2;
}

/** Round to a fixed number of decimals, normalizing -0 to 0 (for deterministic output). */
export function round(v: number, decimals = 4): number {
  const f = 10 ** decimals;
  const r = Math.round(v * f) / f;
  return Object.is(r, -0) ? 0 : r;
}
