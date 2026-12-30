import type { Point } from "@dielinebench/eps-parser";
import { buildStructureArrangements, type NormalizedDesign } from "@dielinebench/corpus-analyzer";
import { flattenSegment, round, UnionFind } from "@dielinebench/geometry";
import { pointSegmentDistance } from "./polygon";

export const ORACLE_SCHEMA_VERSION = "dielinebench.gate1.oracle-model/1";

/**
 * Default tolerances, in source units (1 unit = 1/72 inch; ≈ 2.78 px in the 200 dpi JPGs).
 * A query closer than `bandPt` to any line is never given a single definite answer.
 */
export const DEFAULT_TOLERANCES = {
  /** Ambiguity band around every cut, crease, closed drafting gap and panel boundary. */
  bandPt: 3,
  /** lineKind: a point this close to exactly one kind of line is "on" it. */
  onLinePt: 1.5,
  /** Shared panel edges are attributed to a drawn line within this distance (≥ max snap distance). */
  edgeMatchPt: 1,
  /** Shared boundary shorter than this is only a "contact" (ambiguous adjacency, e.g. corners meeting at a junction). */
  minSharedPt: 3,
} as const;

export type Tolerances = { -readonly [K in keyof typeof DEFAULT_TOLERANCES]: number };

export type LineKind = "cut" | "crease" | "gap-cut" | "gap-crease";

export interface OracleLine {
  /** C01… cut paths, F01… fold lines (collinear crease runs), G01… closed drafting gaps. */
  id: string;
  kind: LineKind;
  /** Source path ids (`gap-bridge` for inferred gap closures). */
  pathIds: string[];
  polylines: Point[][];
  length: number;
}

export interface OraclePanel {
  id: string;
  piece: string;
  outer: Point[];
  holes: Point[][];
  area: number;
  interiorPoint: Point;
}

export type AdjacencyKind = "crease" | "cut";

export interface Adjacency {
  a: string;
  b: string;
  kind: AdjacencyKind;
  sharedLength: number;
  /** "contact": shared boundary shorter than minSharedPt, so adjacency is ambiguous. */
  certainty: "definite" | "contact";
  /** Lines the shared boundary was attributed to. */
  lineIds: string[];
  flags: string[];
}

export interface OracleModel {
  schemaVersion: string;
  designId: string;
  units: string;
  tolerances: Tolerances;
  panels: OraclePanel[];
  lines: OracleLine[];
  adjacency: Adjacency[];
  pieces: { id: string; panels: string[] }[];
  /** Shared panel boundary that could not be attributed to any drawn or gap line (should be 0). */
  unattributedSharedLength: number;
  /** Material faces too small/thin to be panels (outside answers there are downgraded to ambiguous). */
  sliverFaceCount: number;
  source: { epsSha256: string; gate0PanelCount: number; gate0PieceCount: number };
}

const byPosition = (a: { c: Point }, b: { c: Point }) => b.c.y - a.c.y || a.c.x - b.c.x;

function center(polys: readonly Point[][]): Point {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const pl of polys)
    for (const p of pl) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
}

const polyLength = (pl: readonly Point[]) => pl.slice(1).reduce((a, p, i) => a + Math.hypot(p.x - pl[i]!.x, p.y - pl[i]!.y), 0);
const r3 = (p: Point): Point => ({ x: round(p.x, 3), y: round(p.y, 3) });

/**
 * Build the oracle model of a design from its Gate 0 normalized record.
 * Panels come from Gate 0 (faces of the gap-bridged cut + crease arrangement);
 * lines are the drawn cut and crease geometry plus the closed drafting gaps;
 * adjacency and pieces are re-derived here from shared panel boundaries.
 */
export function buildOracleModel(d: NormalizedDesign, tol: Partial<Tolerances> = {}): OracleModel {
  if (!d.panels || !d.stats) throw new Error(`${d.id}: not analyzed (run pnpm corpus:analyze)`);
  const t: Tolerances = { ...DEFAULT_TOLERANCES, ...tol };
  const s = buildStructureArrangements(d);
  const flat = (segs: NormalizedDesign["cutPaths"][number]["segments"]) => {
    const out: Point[] = [];
    for (const seg of segs) {
      const pts = flattenSegment(seg, 0.25);
      out.push(...(out.length && pts[0]!.x === out.at(-1)!.x && pts[0]!.y === out.at(-1)!.y ? pts.slice(1) : pts));
    }
    return out;
  };
  // Polylines of each path, split where consecutive segments do not join (subpath breaks).
  const pathPolylines = (segs: NormalizedDesign["cutPaths"][number]["segments"]) => {
    const runs: (typeof segs)[] = [];
    for (const seg of segs) {
      const last = runs.at(-1)?.at(-1);
      if (last && last.to.x === seg.from.x && last.to.y === seg.from.y) runs.at(-1)!.push(seg);
      else runs.push([seg]);
    }
    return runs.map(flat);
  };

  const cuts = d.cutPaths.map((p) => ({ pathIds: [p.id], polylines: pathPolylines(p.segments) }));
  const foldGroups = new Map<number, { pathIds: Set<string>; polylines: Point[][] }>();
  for (const p of d.creasePaths)
    p.segments.forEach((seg, si) => {
      const g = s.creaseTag(p, si);
      if (!foldGroups.has(g)) foldGroups.set(g, { pathIds: new Set(), polylines: [] });
      const fg = foldGroups.get(g)!;
      fg.pathIds.add(p.id);
      fg.polylines.push(flattenSegment(seg, 0.25));
    });

  const named = <T extends { polylines: Point[][] }>(items: T[], prefix: string) =>
    items
      .map((it) => ({ it, c: center(it.polylines) }))
      .sort(byPosition)
      .map(({ it }, i) => ({ ...it, id: `${prefix}${String(i + 1).padStart(2, "0")}` }));
  const lines: OracleLine[] = [
    ...named(cuts, "C").map((l) => ({ id: l.id, kind: "cut" as const, pathIds: l.pathIds, polylines: l.polylines.map((pl) => pl.map(r3)) })),
    ...named([...foldGroups.values()].map((g) => ({ pathIds: [...g.pathIds].sort(), polylines: g.polylines })), "F").map((l) => ({
      id: l.id,
      kind: "crease" as const,
      pathIds: l.pathIds,
      polylines: l.polylines.map((pl) => pl.map(r3)),
    })),
    ...named(
      s.gaps.map((g) => ({ kind: g.kind, polylines: [[g.from, g.to]] })),
      "G",
    ).map((l) => ({ id: l.id, kind: `gap-${l.kind}` as LineKind, pathIds: ["gap-bridge"], polylines: l.polylines.map((pl) => pl.map(r3)) })),
  ].map((l) => ({ ...l, length: round(l.polylines.reduce((a, pl) => a + polyLength(pl), 0), 3) }));

  const panelsIn = d.panels.panelCandidates.map((p) => ({
    id: p.id,
    outer: p.boundary,
    holes: p.holes,
    area: p.area,
    interiorPoint: p.interiorPoint!,
  }));
  const { adjacency, unattributed } = computeAdjacency(panelsIn, lines, t);

  // Pieces: panels connected through crease adjacency.
  const idx = new Map(panelsIn.map((p, i) => [p.id, i]));
  const uf = new UnionFind(panelsIn.length);
  for (const a of adjacency) if (a.kind === "crease" && a.certainty === "definite") uf.union(idx.get(a.a)!, idx.get(a.b)!);
  const groups = new Map<number, string[]>();
  panelsIn.forEach((p, i) => {
    const r = uf.find(i);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(p.id);
  });
  const pieces = [...groups.values()]
    .map((ids) => ids.sort())
    .sort((a, b) => a[0]!.localeCompare(b[0]!))
    .map((ids, i) => ({ id: `K${i + 1}`, panels: ids }));
  const pieceOfPanel = new Map(pieces.flatMap((k) => k.panels.map((p) => [p, k.id] as const)));

  return {
    schemaVersion: ORACLE_SCHEMA_VERSION,
    designId: d.id,
    units: "EPS source units (1/72 inch), y up, exactly as in the normalized record; no millimetre scale is claimed",
    tolerances: t,
    panels: panelsIn.map((p) => ({ ...p, piece: pieceOfPanel.get(p.id)! })),
    lines,
    adjacency,
    pieces,
    unattributedSharedLength: round(unattributed, 3),
    sliverFaceCount: d.panels.sliverFaceCount,
    source: { epsSha256: d.source.epsSha256, gate0PanelCount: d.panels.panelCandidateCount, gate0PieceCount: d.stats.pieceCount },
  };
}

/**
 * Adjacency from shared panel boundary edges (rings share exact vertices because they
 * come from one arrangement). Each shared edge is attributed, at its midpoint, to the
 * nearest drawn line: a cut wins over a crease drawn on top of it (as in Gate 0).
 */
export function computeAdjacency(
  panels: readonly { id: string; outer: Point[]; holes: Point[][] }[],
  lines: readonly OracleLine[],
  t: Tolerances,
): { adjacency: Adjacency[]; unattributed: number } {
  const key = (p: Point) => `${p.x},${p.y}`;
  const owners = new Map<string, { a: Point; b: Point; panels: Set<string> }>();
  for (const p of panels)
    for (const ring of [p.outer, ...p.holes])
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]!;
        const ka = key(a);
        const kb = key(b);
        if (ka === kb) return;
        const k = ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
        if (!owners.has(k)) owners.set(k, { a, b, panels: new Set() });
        owners.get(k)!.panels.add(p.id);
      });

  const pair = new Map<string, { a: string; b: string; kind: AdjacencyKind; len: number; lineIds: Set<string>; flags: Set<string> }>();
  let unattributed = 0;
  for (const { a, b, panels: ps } of owners.values()) {
    if (ps.size < 2) continue;
    const [p1, p2] = [...ps].sort();
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
    const near = (kinds: LineKind[]) => lines.filter((l) => kinds.includes(l.kind) && runsAlong(mid, dir, l, t.edgeMatchPt));
    const cut = near(["cut"]);
    const crease = near(["crease"]);
    const gap = near(["gap-cut", "gap-crease"]);
    let kind: AdjacencyKind;
    let hit: OracleLine[];
    const flags: string[] = [];
    if (cut.length) {
      kind = "cut";
      hit = cut;
      if (crease.length) flags.push("crease drawn on top of cut (cut takes precedence)");
    } else if (crease.length) {
      kind = "crease";
      hit = crease;
    } else if (gap.length) {
      kind = gap[0]!.kind === "gap-cut" ? "cut" : "crease";
      hit = gap;
      flags.push("boundary includes a closed drafting gap");
    } else {
      unattributed += len;
      continue;
    }
    const k = `${p1}|${p2}|${kind}`;
    if (!pair.has(k)) pair.set(k, { a: p1!, b: p2!, kind, len: 0, lineIds: new Set(), flags: new Set() });
    const e = pair.get(k)!;
    e.len += len;
    for (const l of hit) e.lineIds.add(l.id);
    for (const f of flags) e.flags.add(f);
  }
  const adjacency = [...pair.values()]
    .map((e) => ({
      a: e.a,
      b: e.b,
      kind: e.kind,
      sharedLength: round(e.len, 3),
      certainty: e.len >= t.minSharedPt ? ("definite" as const) : ("contact" as const),
      lineIds: [...e.lineIds].sort(), flags: [...e.flags].sort() }))
    .sort((x, y) => x.a.localeCompare(y.a) || x.b.localeCompare(y.b) || x.kind.localeCompare(y.kind));
  return { adjacency, unattributed };
}

/** True if a segment of `line` passes within `tol` of `mid` running (nearly) parallel to `dir`. */
function runsAlong(mid: Point, dir: Point, line: OracleLine, tol: number): boolean {
  for (const pl of line.polylines)
    for (let i = 1; i < pl.length; i++) {
      const p = pl[i - 1]!;
      const q = pl[i]!;
      const l = Math.hypot(q.x - p.x, q.y - p.y);
      if (l < 1e-9 || pointSegmentDistance(mid, p, q) > tol) continue;
      if (Math.abs((dir.x * (q.y - p.y) - dir.y * (q.x - p.x)) / l) <= 0.3) return true;
    }
  return false;
}
