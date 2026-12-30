import type { BBox, Point } from "@dielinebench/eps-parser";

export interface KindedPoint extends Point {
  kind: number;
}

export interface SymmetryScores {
  /** Mirror about the vertical axis through the bbox centre (left/right). */
  mirrorLeftRight: number;
  /** Mirror about the horizontal axis through the bbox centre (top/bottom). */
  mirrorTopBottom: number;
  /** 180° rotation about the bbox centre. */
  rotation180: number;
  /** 1 - max(scores): 0 = perfectly symmetric under one of the tested maps. */
  asymmetry: number;
}

/**
 * Symmetry proxy: fraction of sampled points whose image under a map has a
 * sample of the same kind (cut / crease) within `tol`. Purely geometric and
 * approximate; it does not know about panels or artwork.
 */
export function symmetryScores(samples: readonly KindedPoint[], bbox: BBox, tol: number): SymmetryScores {
  if (samples.length === 0) return { mirrorLeftRight: 0, mirrorTopBottom: 0, rotation180: 0, asymmetry: 1 };
  const cx = (bbox.minX + bbox.maxX) / 2;
  const cy = (bbox.minY + bbox.maxY) / 2;
  const cell = tol;
  const grid = new Map<string, KindedPoint[]>();
  for (const p of samples) {
    const k = `${Math.floor(p.x / cell)},${Math.floor(p.y / cell)}`;
    const b = grid.get(k);
    if (b) b.push(p);
    else grid.set(k, [p]);
  }
  const has = (x: number, y: number, kind: number): boolean => {
    const gx = Math.floor(x / cell);
    const gy = Math.floor(y / cell);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const b = grid.get(`${gx + dx},${gy + dy}`);
        if (!b) continue;
        for (const q of b) if (q.kind === kind && Math.hypot(q.x - x, q.y - y) <= tol) return true;
      }
    return false;
  };
  const score = (map: (p: Point) => Point) => {
    let hit = 0;
    for (const p of samples) {
      const m = map(p);
      if (has(m.x, m.y, p.kind)) hit++;
    }
    return hit / samples.length;
  };
  const mirrorLeftRight = score((p) => ({ x: 2 * cx - p.x, y: p.y }));
  const mirrorTopBottom = score((p) => ({ x: p.x, y: 2 * cy - p.y }));
  const rotation180 = score((p) => ({ x: 2 * cx - p.x, y: 2 * cy - p.y }));
  return {
    mirrorLeftRight,
    mirrorTopBottom,
    rotation180,
    asymmetry: 1 - Math.max(mirrorLeftRight, mirrorTopBottom, rotation180),
  };
}
