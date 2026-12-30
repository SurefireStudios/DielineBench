import type { Point } from "@dielinebench/eps-parser";
import { dist } from "./basic";
import { UnionFind } from "./unionFind";

export interface StraightPiece {
  a: Point;
  b: Point;
}

/**
 * Group straight pieces into maximal collinear runs ("fold lines"): two pieces
 * join when they lie on the same infinite line (angle and offset within
 * tolerance) and touch or overlap along it (gap <= gapTol).
 *
 * Returns a group id per piece. Used so that a crease drawn as one polyline
 * and a crease drawn as several collinear dashes count the same way.
 */
export function groupCollinear(pieces: readonly StraightPiece[], angleTolDeg = 0.5, offsetTol = 0.5, gapTol = 1): number[] {
  const n = pieces.length;
  const uf = new UnionFind(n);
  const info = pieces.map((p) => {
    const len = dist(p.a, p.b);
    const ux = (p.b.x - p.a.x) / (len || 1);
    const uy = (p.b.y - p.a.y) / (len || 1);
    return { len, ux, uy };
  });
  const cosTol = Math.cos((angleTolDeg * Math.PI) / 180);
  for (let i = 0; i < n; i++) {
    const P = pieces[i]!;
    const pi = info[i]!;
    if (pi.len === 0) continue;
    for (let j = i + 1; j < n; j++) {
      const Q = pieces[j]!;
      const qi = info[j]!;
      if (qi.len === 0) continue;
      if (Math.abs(pi.ux * qi.ux + pi.uy * qi.uy) < cosTol) continue;
      // perpendicular offsets of Q's end points from P's line
      const off = (p: Point) => Math.abs((p.x - P.a.x) * -pi.uy + (p.y - P.a.y) * pi.ux);
      if (off(Q.a) > offsetTol || off(Q.b) > offsetTol) continue;
      const proj = (p: Point) => (p.x - P.a.x) * pi.ux + (p.y - P.a.y) * pi.uy;
      const q0 = Math.min(proj(Q.a), proj(Q.b));
      const q1 = Math.max(proj(Q.a), proj(Q.b));
      const gap = Math.max(q0 - pi.len, 0 - q1, 0);
      if (gap <= gapTol) uf.union(i, j);
    }
  }
  const ids = new Map<number, number>();
  return pieces.map((_, i) => {
    const r = uf.find(i);
    let id = ids.get(r);
    if (id === undefined) {
      id = ids.size;
      ids.set(r, id);
    }
    return id;
  });
}
