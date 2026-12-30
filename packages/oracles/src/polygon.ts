import type { Point } from "@dielinebench/eps-parser";
import { dist, pointInRing, signedArea } from "@dielinebench/geometry";

/** Distance from p to segment a-b. */
export function pointSegmentDistance(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Distance from p to an open polyline. */
export function pointPolylineDistance(p: Point, pts: readonly Point[]): number {
  let d = Infinity;
  for (let i = 1; i < pts.length; i++) d = Math.min(d, pointSegmentDistance(p, pts[i - 1]!, pts[i]!));
  return pts.length === 1 ? dist(p, pts[0]!) : d;
}

/** Distance from p to a closed ring's boundary. */
export function pointRingDistance(p: Point, ring: readonly Point[]): number {
  let d = Infinity;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) d = Math.min(d, pointSegmentDistance(p, ring[j]!, ring[i]!));
  return d;
}

/** Inside a polygon with holes (even-odd on the outer ring, minus holes). */
export function pointInRegion(p: Point, outer: readonly Point[], holes: readonly (readonly Point[])[]): boolean {
  return pointInRing(p, outer) && !holes.some((h) => pointInRing(p, h));
}

/** Drop repeated and collinear vertices of a closed ring. */
function simplifyRing(ring: readonly Point[]): Point[] {
  let pts = ring.filter((p, i) => dist(p, ring[(i + 1) % ring.length]!) > 1e-9);
  let changed = true;
  while (changed && pts.length > 3) {
    changed = false;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[(i + pts.length - 1) % pts.length]!;
      const b = pts[i]!;
      const c = pts[(i + 1) % pts.length]!;
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (Math.abs(cross) <= 1e-9 * dist(a, b) * dist(b, c)) {
        pts = pts.filter((_, k) => k !== i);
        changed = true;
        break;
      }
    }
  }
  return pts;
}

/**
 * Normalize a query polygon to a counter-clockwise, strictly convex ring.
 * Throws for fewer than three distinct vertices, zero area or a non-convex shape:
 * those are invalid queries, not ambiguous ones.
 */
export function convexCCW(poly: readonly Point[]): Point[] {
  let ring = simplifyRing(poly);
  if (ring.length < 3) throw new Error("regionCrossings: polygon needs at least 3 distinct, non-collinear vertices");
  const area = signedArea(ring);
  if (Math.abs(area) < 1e-9) throw new Error("regionCrossings: polygon has zero area");
  if (area < 0) ring = [...ring].reverse();
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const c = ring[(i + 2) % ring.length]!;
    if ((b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x) <= 0) throw new Error("regionCrossings: polygon must be convex");
  }
  return ring;
}

/**
 * Offset a convex CCW ring by d (d > 0 grows, d < 0 shrinks) with mitred corners.
 * Growing with mitres slightly over-covers corners (conservative for "clear" tests).
 * Returns null when a shrink collapses the polygon.
 */
export function offsetConvex(ring: readonly Point[], d: number): Point[] | null {
  const n = ring.length;
  const lines = ring.map((a, i) => {
    const b = ring[(i + 1) % n]!;
    const len = dist(a, b);
    const nx = (b.y - a.y) / len; // outward normal of a CCW ring
    const ny = -(b.x - a.x) / len;
    return { p: { x: a.x + nx * d, y: a.y + ny * d }, dir: { x: (b.x - a.x) / len, y: (b.y - a.y) / len } };
  });
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const L1 = lines[(i + n - 1) % n]!;
    const L2 = lines[i]!;
    const den = L1.dir.x * L2.dir.y - L1.dir.y * L2.dir.x;
    const t = ((L2.p.x - L1.p.x) * L2.dir.y - (L2.p.y - L1.p.y) * L2.dir.x) / den;
    out.push({ x: L1.p.x + t * L1.dir.x, y: L1.p.y + t * L1.dir.y });
  }
  for (let i = 0; i < n; i++) {
    const a = out[i]!;
    const b = out[(i + 1) % n]!;
    if ((b.x - a.x) * lines[i]!.dir.x + (b.y - a.y) * lines[i]!.dir.y <= 1e-9) return null;
  }
  return signedArea(out) > 1e-9 ? out : null;
}

/** Sutherland–Hodgman: subject (any simple ring) clipped by a convex CCW ring. */
export function clipByConvex(subject: readonly Point[], clip: readonly Point[]): Point[] {
  let out: Point[] = [...subject];
  for (let i = 0; i < clip.length && out.length; i++) {
    const a = clip[i]!;
    const b = clip[(i + 1) % clip.length]!;
    const side = (p: Point) => (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    const input = out;
    out = [];
    for (let k = 0; k < input.length; k++) {
      const cur = input[k]!;
      const prev = input[(k + input.length - 1) % input.length]!;
      const sc = side(cur);
      const sp = side(prev);
      if (sc >= 0) {
        if (sp < 0) out.push(intersect(prev, cur, sp, sc));
        out.push(cur);
      } else if (sp >= 0) out.push(intersect(prev, cur, sp, sc));
    }
  }
  return out;
}

const intersect = (p: Point, q: Point, sp: number, sq: number): Point => {
  const t = sp / (sp - sq);
  return { x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y) };
};

/** Area of (outer minus holes) ∩ convex clip ring. */
export function regionClipArea(outer: readonly Point[], holes: readonly (readonly Point[])[], clip: readonly Point[]): number {
  const a = Math.abs(signedArea(clipByConvex(outer, clip)));
  return Math.max(0, holes.reduce((acc, h) => acc - Math.abs(signedArea(clipByConvex(h, clip))), a));
}

/** Length of segment a-b lying inside a convex CCW ring (Cyrus–Beck). */
export function segmentLengthInConvex(a: Point, b: Point, ring: readonly Point[]): number {
  let t0 = 0;
  let t1 = 1;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    // inside: cross(q - p, x - p) >= 0
    const num = (q.x - p.x) * (a.y - p.y) - (q.y - p.y) * (a.x - p.x);
    const den = (q.x - p.x) * dy - (q.y - p.y) * dx;
    if (Math.abs(den) < 1e-15) {
      if (num < 0) return 0;
      continue;
    }
    const t = -num / den;
    if (den > 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 > t1) return 0;
  }
  return (t1 - t0) * Math.hypot(dx, dy);
}
