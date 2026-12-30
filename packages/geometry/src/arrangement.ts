import type { Point } from "@dielinebench/eps-parser";
import { dist, signedArea } from "./basic";
import { UnionFind } from "./unionFind";

export type EdgeKind = "cut" | "crease";

/** A straight piece of input geometry (curves are flattened before this). */
export interface InputPiece {
  a: Point;
  b: Point;
  kind: EdgeKind;
  pathId: string;
  /** Free-form tag carried to the edges (e.g. crease-line group id). */
  tag: number;
}

export interface ArrEdge {
  id: number;
  u: number;
  v: number;
  kinds: Set<EdgeKind>;
  pathIds: Set<string>;
  tags: Set<number>;
  length: number;
  /** Removed by dangling-edge pruning (a free end: slit, unterminated crease, overshoot). */
  dangling: boolean;
}

export interface Face {
  id: number;
  halfEdges: number[];
  ring: Point[];
  /** Signed area of the outer ring: > 0 bounded face, < 0 outer face of a component. */
  signedArea: number;
  perimeter: number;
  component: number;
  /** Outer rings of other components nested directly inside this face. */
  holes: number[];
  /** For an outer ring (signedArea < 0): the bounded face it is nested in, if any. */
  hostFace: number | null;
  /** Area of the region (ring area minus directly nested hole rings). */
  area: number;
  interiorPoint: Point | null;
}

export interface Arrangement {
  vertices: Point[];
  edges: ArrEdge[];
  /** Half-edge h belongs to edge h >> 1; even = u->v, odd = v->u. Only non-dangling edges. */
  halfEdgeFace: Map<number, number>;
  faces: Face[];
  componentCount: number;
  /** Connected components of the full graph before pruning dangling edges. */
  rawComponentCount: number;
  vertexComponentRaw: number[];
  stats: {
    inputPieces: number;
    splitPieces: number;
    maxSnapDistance: number;
    snappedEndpoints: number;
  };
}

interface SplitPiece {
  a: Point;
  b: Point;
  src: InputPiece;
}

function projectT(p: Point, a: Point, b: Point): { t: number; d: number } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return { t: 0, d: dist(p, a) };
  const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2;
  const tc = Math.max(0, Math.min(1, t));
  return { t, d: Math.hypot(p.x - (a.x + tc * dx), p.y - (a.y + tc * dy)) };
}

/** Proper intersection parameters (t on p1-p2, u on p3-p4), or null. */
function crossParams(p1: Point, p2: Point, p3: Point, p4: Point): { t: number; u: number } | null {
  const d1x = p2.x - p1.x;
  const d1y = p2.y - p1.y;
  const d2x = p4.x - p3.x;
  const d2y = p4.y - p3.y;
  const den = d1x * d2y - d1y * d2x;
  const l1 = Math.hypot(d1x, d1y);
  const l2 = Math.hypot(d2x, d2y);
  if (Math.abs(den) < 1e-9 * l1 * l2) return null; // parallel / collinear: handled by endpoint projection
  const t = ((p3.x - p1.x) * d2y - (p3.y - p1.y) * d2x) / den;
  const u = ((p3.x - p1.x) * d1y - (p3.y - p1.y) * d1x) / den;
  if (t < 0 || t > 1 || u < 0 || u > 1) return null;
  return { t, u };
}

/**
 * Build a planar arrangement from straight pieces:
 *  1. split pieces at crossings and where an end point lies within `tol` of another piece;
 *  2. snap end points closer than `tol` into shared vertices;
 *  3. merge coincident edges (keeping every kind / source path that produced them);
 *  4. prune dangling edges (degree-1 chains) — these cannot bound a face;
 *  5. trace faces with a half-edge walk and resolve nesting (holes) between components.
 */
export function buildArrangement(input: readonly InputPiece[], tol: number): Arrangement {
  const pieces = input.filter((p) => dist(p.a, p.b) > 1e-9);
  const n = pieces.length;
  const splits: number[][] = pieces.map(() => []);
  const bb = pieces.map((p) => ({
    minX: Math.min(p.a.x, p.b.x) - tol,
    maxX: Math.max(p.a.x, p.b.x) + tol,
    minY: Math.min(p.a.y, p.b.y) - tol,
    maxY: Math.max(p.a.y, p.b.y) + tol,
  }));
  const order = pieces.map((_, i) => i).sort((i, j) => bb[i]!.minX - bb[j]!.minX);
  for (let oi = 0; oi < n; oi++) {
    const i = order[oi]!;
    const bi = bb[i]!;
    for (let oj = oi + 1; oj < n; oj++) {
      const j = order[oj]!;
      const bj = bb[j]!;
      if (bj.minX > bi.maxX) break;
      if (bj.minY > bi.maxY || bj.maxY < bi.minY) continue;
      const P = pieces[i]!;
      const Q = pieces[j]!;
      const x = crossParams(P.a, P.b, Q.a, Q.b);
      if (x) {
        splits[i]!.push(x.t);
        splits[j]!.push(x.u);
      }
      for (const [S, T, ti] of [
        [P, Q, j],
        [Q, P, i],
      ] as const) {
        const lenT = dist(T.a, T.b);
        for (const e of [S.a, S.b]) {
          const pr = projectT(e, T.a, T.b);
          if (pr.d <= tol && pr.t > 0 && pr.t < 1 && pr.t * lenT > tol && (1 - pr.t) * lenT > tol) {
            splits[ti]!.push(pr.t);
          }
        }
      }
    }
  }

  const split: SplitPiece[] = [];
  pieces.forEach((p, i) => {
    const ts = [0, ...splits[i]!.filter((t) => t > 0 && t < 1).sort((x, y) => x - y), 1];
    for (let k = 1; k < ts.length; k++) {
      const t0 = ts[k - 1]!;
      const t1 = ts[k]!;
      if (t1 - t0 < 1e-12) continue;
      split.push({
        a: { x: p.a.x + (p.b.x - p.a.x) * t0, y: p.a.y + (p.b.y - p.a.y) * t0 },
        b: { x: p.a.x + (p.b.x - p.a.x) * t1, y: p.a.y + (p.b.y - p.a.y) * t1 },
        src: p,
      });
    }
  });

  // Snap end points: union all points within tol (grid hashing), use cluster mean.
  const pts: Point[] = [];
  for (const s of split) pts.push(s.a, s.b);
  const uf = new UnionFind(pts.length);
  const cell = Math.max(tol, 1e-6);
  const grid = new Map<string, number[]>();
  pts.forEach((p, idx) => {
    const cx = Math.floor(p.x / cell);
    const cy = Math.floor(p.y / cell);
    for (let dx = -1; dx <= 1; dx++)
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = grid.get(`${cx + dx},${cy + dy}`);
        if (!bucket) continue;
        for (const o of bucket) if (dist(pts[o]!, p) <= tol) uf.union(o, idx);
      }
    const key = `${cx},${cy}`;
    const b = grid.get(key);
    if (b) b.push(idx);
    else grid.set(key, [idx]);
  });
  const rootToVertex = new Map<number, number>();
  const sums: { x: number; y: number; n: number }[] = [];
  const ptVertex = pts.map((_, idx) => {
    const r = uf.find(idx);
    let v = rootToVertex.get(r);
    if (v === undefined) {
      v = sums.length;
      rootToVertex.set(r, v);
      sums.push({ x: 0, y: 0, n: 0 });
    }
    const s = sums[v]!;
    s.x += pts[idx]!.x;
    s.y += pts[idx]!.y;
    s.n++;
    return v;
  });
  const vertices = sums.map((s) => ({ x: s.x / s.n, y: s.y / s.n }));
  let maxSnap = 0;
  let snapped = 0;
  pts.forEach((p, idx) => {
    const d = dist(p, vertices[ptVertex[idx]!]!);
    if (d > maxSnap) maxSnap = d;
    if (d > 1e-6) snapped++;
  });

  const edgeMap = new Map<string, ArrEdge>();
  split.forEach((s, k) => {
    const u = ptVertex[2 * k]!;
    const v = ptVertex[2 * k + 1]!;
    if (u === v) return;
    const key = u < v ? `${u},${v}` : `${v},${u}`;
    let e = edgeMap.get(key);
    if (!e) {
      e = {
        id: edgeMap.size,
        u: Math.min(u, v),
        v: Math.max(u, v),
        kinds: new Set(),
        pathIds: new Set(),
        tags: new Set(),
        length: dist(vertices[u]!, vertices[v]!),
        dangling: false,
      };
      edgeMap.set(key, e);
    }
    e.kinds.add(s.src.kind);
    e.pathIds.add(s.src.pathId);
    e.tags.add(s.src.tag);
  });
  const edges = [...edgeMap.values()];

  // Raw connectivity (before pruning).
  const rawUf = new UnionFind(vertices.length);
  for (const e of edges) rawUf.union(e.u, e.v);
  const usedVertices = new Set<number>();
  for (const e of edges) usedVertices.add(e.u).add(e.v);
  const rawRoots = new Set([...usedVertices].map((v) => rawUf.find(v)));
  const vertexComponentRaw = vertices.map((_, v) => rawUf.find(v));

  // Prune dangling chains.
  const adj: number[][] = vertices.map(() => []);
  for (const e of edges) {
    adj[e.u]!.push(e.id);
    adj[e.v]!.push(e.id);
  }
  const degree = adj.map((a) => a.length);
  const queue: number[] = [];
  degree.forEach((d, v) => d === 1 && queue.push(v));
  while (queue.length) {
    const v = queue.pop()!;
    if (degree[v] !== 1) continue;
    for (const eid of adj[v]!) {
      const e = edges[eid]!;
      if (e.dangling) continue;
      e.dangling = true;
      const w = e.u === v ? e.v : e.u;
      degree[v]!--;
      degree[w]!--;
      if (degree[w] === 1) queue.push(w);
      break;
    }
  }

  // Half-edge structure on the remaining edges.
  const live = edges.filter((e) => !e.dangling);
  const out: number[][] = vertices.map(() => []);
  const heFrom = (h: number) => (h & 1 ? edges[h >> 1]!.v : edges[h >> 1]!.u);
  const heTo = (h: number) => (h & 1 ? edges[h >> 1]!.u : edges[h >> 1]!.v);
  for (const e of live) {
    out[e.u]!.push(e.id * 2);
    out[e.v]!.push(e.id * 2 + 1);
  }
  const angle = (h: number) => {
    const a = vertices[heFrom(h)]!;
    const b = vertices[heTo(h)]!;
    return Math.atan2(b.y - a.y, b.x - a.x);
  };
  const posInOut = new Map<number, number>();
  out.forEach((list) => {
    list.sort((h1, h2) => angle(h1) - angle(h2));
    list.forEach((h, i) => posInOut.set(h, i));
  });
  const next = (h: number): number => {
    const v = heTo(h);
    const twin = h ^ 1;
    const list = out[v]!;
    const i = posInOut.get(twin)!;
    return list[(i - 1 + list.length) % list.length]!;
  };

  const liveUf = new UnionFind(vertices.length);
  for (const e of live) liveUf.union(e.u, e.v);
  const compIndex = new Map<number, number>();
  for (const e of live) {
    const r = liveUf.find(e.u);
    if (!compIndex.has(r)) compIndex.set(r, compIndex.size);
  }

  const halfEdgeFace = new Map<number, number>();
  const faces: Face[] = [];
  for (const e of live) {
    for (const start of [e.id * 2, e.id * 2 + 1]) {
      if (halfEdgeFace.has(start)) continue;
      const fid = faces.length;
      const hes: number[] = [];
      let h = start;
      let guard = 0;
      do {
        halfEdgeFace.set(h, fid);
        hes.push(h);
        h = next(h);
        if (++guard > 1_000_000) throw new Error("face walk did not terminate");
      } while (h !== start);
      const ring = hes.map((x) => vertices[heFrom(x)]!);
      const area = signedArea(ring);
      faces.push({
        id: fid,
        halfEdges: hes,
        ring,
        signedArea: area,
        perimeter: hes.reduce((acc, x) => acc + edges[x >> 1]!.length, 0),
        component: compIndex.get(liveUf.find(heFrom(start)))!,
        holes: [],
        hostFace: null,
        area: Math.max(0, area),
        interiorPoint: null,
      });
    }
  }

  resolveNesting(faces);
  for (const f of faces) {
    if (f.signedArea <= 0) continue;
    f.interiorPoint = interiorPoint([f.ring, ...f.holes.map((h) => faces[h]!.ring)]);
  }

  return {
    vertices,
    edges,
    halfEdgeFace,
    faces,
    componentCount: compIndex.size,
    rawComponentCount: rawRoots.size,
    vertexComponentRaw,
    stats: { inputPieces: n, splitPieces: split.length, maxSnapDistance: maxSnap, snappedEndpoints: snapped },
  };
}

export interface GapBridge {
  from: Point;
  to: Point;
  kind: EdgeKind;
  gap: number;
  /** "endpoint": joined to another free end; "extension": the free end points at the target. */
  mode: "endpoint" | "extension";
}

/**
 * Drafting-gap closer. Corpus drawings often stop a line 0.5-3 units short of
 * the line it visibly meets. For every free end (degree-1 vertex after
 * snapping at `tol`) find the nearest other edge within `gapTol` that is
 * either (a) another free end, or (b) ahead of the free end, within
 * `coneDeg` of its outward direction. Returns bridge pieces (same kind as the
 * free end) to add before rebuilding; the input geometry itself is unchanged.
 */
export function findGapBridges(arr: Arrangement, gapTol: number, coneDeg = 45): GapBridge[] {
  const deg = arr.vertices.map(() => 0);
  const incident: number[][] = arr.vertices.map(() => []);
  for (const e of arr.edges) {
    deg[e.u]!++;
    deg[e.v]!++;
    incident[e.u]!.push(e.id);
    incident[e.v]!.push(e.id);
  }
  const cosCone = Math.cos((coneDeg * Math.PI) / 180);
  const out: GapBridge[] = [];
  const seen = new Set<string>();
  arr.vertices.forEach((v, vi) => {
    if (deg[vi] !== 1) return;
    const own = arr.edges[incident[vi]![0]!]!;
    const w = arr.vertices[own.u === vi ? own.v : own.u]!;
    const len = dist(v, w) || 1;
    const dir = { x: (v.x - w.x) / len, y: (v.y - w.y) / len };
    let best: { to: Point; gap: number; mode: GapBridge["mode"]; key: string } | null = null;
    for (const e of arr.edges) {
      if (e === own || e.u === vi || e.v === vi) continue;
      const a = arr.vertices[e.u]!;
      const b = arr.vertices[e.v]!;
      for (const [endIdx, endPt] of [
        [e.u, a],
        [e.v, b],
      ] as const) {
        if (deg[endIdx] !== 1) continue;
        const g = dist(v, endPt);
        if (g <= gapTol && (!best || g < best.gap)) best = { to: endPt, gap: g, mode: "endpoint", key: [vi, endIdx].sort().join("-") };
      }
      const pr = projectT(v, a, b);
      if (pr.d > gapTol || (best && pr.d >= best.gap)) continue;
      const t = Math.max(0, Math.min(1, pr.t));
      const c = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
      const cl = dist(v, c);
      if (cl < 1e-9) continue;
      const cos = ((c.x - v.x) * dir.x + (c.y - v.y) * dir.y) / cl;
      if (cos >= cosCone) best = { to: c, gap: cl, mode: "extension", key: `${vi}->e${e.id}` };
    }
    if (best && !seen.has(best.key)) {
      seen.add(best.key);
      out.push({ from: v, to: best.to, kind: own.kinds.has("cut") ? "cut" : "crease", gap: best.gap, mode: best.mode });
    }
  });
  return out;
}

/** Even-odd point-in-polygon. */
export function pointInRing(p: Point, ring: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!;
    const b = ring[j]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Attach each component's outer ring as a hole of the smallest bounded face (of another component) containing it. */
function resolveNesting(faces: Face[]): void {
  const outer = new Map<number, Face>();
  for (const f of faces) {
    if (f.signedArea >= 0) continue;
    const cur = outer.get(f.component);
    if (!cur || f.signedArea < cur.signedArea) outer.set(f.component, f);
  }
  const bounded = faces.filter((f) => f.signedArea > 0).sort((a, b) => a.signedArea - b.signedArea);
  for (const [comp, ring] of outer) {
    const probe = ring.ring[0]!;
    const host = bounded.find((f) => f.component !== comp && pointInRing(probe, f.ring));
    if (host) {
      host.holes.push(ring.id);
      ring.hostFace = host.id;
      host.area = Math.max(0, host.area + ring.signedArea);
    }
  }
}

/** A point strictly inside a polygon-with-holes (even-odd), chosen on the widest scanline interval. */
export function interiorPoint(rings: readonly (readonly Point[])[]): Point | null {
  const outer = rings[0]!;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const p of outer) {
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  let best: { p: Point; w: number } | null = null;
  for (const frac of [0.5, 0.3, 0.7, 0.15, 0.85, 0.41, 0.59, 0.05, 0.95]) {
    const y = minY + (maxY - minY) * frac + (maxY - minY) * 1.234567e-4;
    const xs: number[] = [];
    for (const ring of rings) {
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const a = ring[i]!;
        const b = ring[j]!;
        if (a.y > y !== b.y > y) xs.push(a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y));
      }
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const w = xs[k + 1]! - xs[k]!;
      if (!best || w > best.w) best = { p: { x: (xs[k]! + xs[k + 1]!) / 2, y }, w };
    }
    if (best && best.w > 1e-3) return best.p;
  }
  const fallback = best as { p: Point; w: number } | null;
  return fallback ? fallback.p : null;
}

/** Bridges (edges whose removal disconnects the graph) among non-dangling edges. Iterative Tarjan. */
export function findBridges(arr: Arrangement): Set<number> {
  const live = arr.edges.filter((e) => !e.dangling);
  const adj: { to: number; eid: number }[][] = arr.vertices.map(() => []);
  for (const e of live) {
    adj[e.u]!.push({ to: e.v, eid: e.id });
    adj[e.v]!.push({ to: e.u, eid: e.id });
  }
  const disc = new Array<number>(arr.vertices.length).fill(-1);
  const low = new Array<number>(arr.vertices.length).fill(0);
  const bridges = new Set<number>();
  let time = 0;
  for (let s = 0; s < arr.vertices.length; s++) {
    if (disc[s] !== -1 || adj[s]!.length === 0) continue;
    const stack: { v: number; parentEdge: number; i: number }[] = [{ v: s, parentEdge: -1, i: 0 }];
    disc[s] = low[s] = time++;
    while (stack.length) {
      const top = stack[stack.length - 1]!;
      if (top.i < adj[top.v]!.length) {
        const { to, eid } = adj[top.v]![top.i++]!;
        if (eid === top.parentEdge) continue;
        if (disc[to] === -1) {
          disc[to] = low[to] = time++;
          stack.push({ v: to, parentEdge: eid, i: 0 });
        } else {
          low[top.v] = Math.min(low[top.v]!, disc[to]!);
        }
      } else {
        stack.pop();
        const parent = stack[stack.length - 1];
        if (parent) {
          low[parent.v] = Math.min(low[parent.v]!, low[top.v]!);
          if (low[top.v]! > disc[parent.v]!) bridges.add(top.parentEdge);
        }
      }
    }
  }
  return bridges;
}

/** Even-odd ray cast against a set of edges (+x direction). */
export function rayParity(p: Point, arr: Arrangement, edgeIds: Iterable<number>): boolean {
  let inside = false;
  for (const id of edgeIds) {
    const e = arr.edges[id]!;
    const a = arr.vertices[e.u]!;
    const b = arr.vertices[e.v]!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** The face on the other side of half-edge h, resolving outer rings to the face they are nested in. */
export function faceAcross(arr: Arrangement, h: number): number | undefined {
  const f = arr.halfEdgeFace.get(h ^ 1);
  if (f === undefined) return undefined;
  const face = arr.faces[f]!;
  return face.signedArea < 0 ? (face.hostFace ?? f) : f;
}

/** Half-edges bounding a face's region: its outer ring plus the outward rings of nested holes. */
export function regionHalfEdges(arr: Arrangement, f: Face): number[] {
  return [...f.halfEdges, ...f.holes.flatMap((h) => arr.faces[h]!.halfEdges)];
}
