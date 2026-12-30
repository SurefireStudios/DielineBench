/**
 * Gate 1 geometry oracles: deterministic, pure functions of an OracleModel.
 *
 * Every oracle either gives one definite answer or says "ambiguous" (with the
 * answers that remain possible). A query inside the ambiguity band of a line
 * (model.tolerances.bandPt) never gets a single definite answer, so nothing a
 * human could not settle from the drawing is ever treated as ground truth.
 *
 * These grade geometry only. They say nothing about folding: no fold angle,
 * mountain/valley direction, print side, glue or assembly order.
 */
import type { Point } from "@dielinebench/eps-parser";
import { signedArea } from "@dielinebench/geometry";
import type { Adjacency, OracleLine, OracleModel, OraclePanel } from "./model";
import {
  convexCCW,
  offsetConvex,
  pointInRegion,
  pointPolylineDistance,
  pointRingDistance,
  regionClipArea,
  segmentLengthInConvex,
} from "./polygon";

const AREA_EPS = 1e-3;

export const panelCount = (m: OracleModel): number => m.panels.length;
export const pieceCount = (m: OracleModel): number => m.pieces.length;

function panelById(m: OracleModel, id: string): OraclePanel {
  const p = m.panels.find((q) => q.id === id);
  if (!p) throw new Error(`${m.designId}: unknown panel ${id}`);
  return p;
}

export function pieceOf(m: OracleModel, panel: string): string {
  return panelById(m, panel).piece;
}

export interface AdjacentPanels {
  panel: string;
  /** Neighbours across a crease: attached in the flat, the hinge of a fold. */
  acrossCrease: { panel: string; sharedLength: number; lines: string[] }[];
  /** Neighbours across a cut: touching in the flat, but separated when cut out. */
  acrossCut: { panel: string; sharedLength: number; lines: string[] }[];
  /** Panels touching over less than minSharedPt (e.g. corners meeting at a junction): adjacency not certified. */
  ambiguous: { panel: string; kind: "crease" | "cut"; sharedLength: number; lines: string[] }[];
  flags: string[];
}

export function adjacentPanels(m: OracleModel, panel: string): AdjacentPanels {
  panelById(m, panel);
  const side = (a: Adjacency) => ({ panel: a.a === panel ? a.b : a.a, sharedLength: a.sharedLength, lines: a.lineIds });
  const mine = m.adjacency.filter((a) => a.a === panel || a.b === panel);
  return {
    panel,
    acrossCrease: mine.filter((a) => a.kind === "crease" && a.certainty === "definite").map(side),
    acrossCut: mine.filter((a) => a.kind === "cut" && a.certainty === "definite").map(side),
    ambiguous: mine.filter((a) => a.certainty === "contact").map((a) => ({ ...side(a), kind: a.kind })),
    flags: [...new Set(mine.flatMap((a) => a.flags.map((f) => `${side(a).panel}: ${f}`)))],
  };
}

function nearestLines(m: OracleModel, p: Point, within: number): { line: OracleLine; distance: number }[] {
  const out: { line: OracleLine; distance: number }[] = [];
  for (const line of m.lines) {
    const d = Math.min(...line.polylines.map((pl) => pointPolylineDistance(p, pl)));
    if (d <= within) out.push({ line, distance: d });
  }
  return out.sort((a, b) => a.distance - b.distance || a.line.id.localeCompare(b.line.id));
}

function containingPanels(m: OracleModel, p: Point): OraclePanel[] {
  return m.panels.filter((q) => pointInRegion(p, q.outer, q.holes));
}

/** What a point could be taken to be, sampled on circles of radius band and band/2. */
function answersNear(m: OracleModel, p: Point, band: number): string[] {
  const seen = new Set<string>();
  const add = (q: Point) => {
    const c = containingPanels(m, q);
    if (c.length === 0) seen.add("outside");
    for (const x of c) seen.add(x.id);
  };
  add(p);
  for (const r of [band / 2, band])
    for (let k = 0; k < 24; k++) {
      const a = (2 * Math.PI * k) / 24;
      add({ x: p.x + r * Math.cos(a), y: p.y + r * Math.sin(a) });
    }
  return [...seen].sort();
}

export type PanelAtResult =
  | { status: "panel"; panel: string; piece: string }
  | { status: "outside" }
  | { status: "ambiguous"; reason: string; candidates: string[]; nearestLine?: { id: string; kind: string; distance: number } };

/** Which panel contains a point: a panel id, "outside" the material, or ambiguous within the band of a line. */
export function panelAt(m: OracleModel, p: Point): PanelAtResult {
  const band = m.tolerances.bandPt;
  const near = nearestLines(m, p, band);
  const ringDist = Math.min(...m.panels.flatMap((q) => [q.outer, ...q.holes].map((r) => pointRingDistance(p, r))));
  if (near.length || ringDist < band) {
    const n = near[0];
    return {
      status: "ambiguous",
      reason: n ? `within ${band} of ${n.line.kind} ${n.line.id}` : `within ${band} of a panel boundary`,
      candidates: answersNear(m, p, band),
      ...(n ? { nearestLine: { id: n.line.id, kind: n.line.kind, distance: Math.round(n.distance * 1000) / 1000 } } : {}),
    };
  }
  const c = containingPanels(m, p);
  if (c.length === 1) return { status: "panel", panel: c[0]!.id, piece: c[0]!.piece };
  if (c.length > 1) return { status: "ambiguous", reason: "point lies in more than one panel (inconsistent model)", candidates: c.map((x) => x.id).sort() };
  if (m.sliverFaceCount > 0) return { status: "ambiguous", reason: "design has unpanelled sliver faces; outside cannot be certified", candidates: ["outside"] };
  return { status: "outside" };
}

export type LineKindResult =
  | { status: "cut" | "crease"; lines: string[]; distance: number }
  | { status: "none" }
  | { status: "ambiguous"; reason: string; candidates: ("cut" | "crease" | "none")[]; lines: string[] };

/** Is there a cut, a crease or no line at a point? */
export function lineKind(m: OracleModel, p: Point): LineKindResult {
  const { bandPt: band, onLinePt: on } = m.tolerances;
  const near = nearestLines(m, p, band);
  if (!near.length) return { status: "none" };
  const ids = near.map((n) => n.line.id);
  const drawn = near.filter((n) => n.line.kind === "cut" || n.line.kind === "crease");
  const gaps = near.filter((n) => n.line.kind.startsWith("gap"));
  const kinds = [...new Set(drawn.map((n) => n.line.kind as "cut" | "crease"))].sort();
  const closest = drawn[0];
  if (!closest || closest.distance > on) {
    return { status: "ambiguous", reason: `within ${band} of a line but not within ${on} of one`, candidates: [...kinds, "none"], lines: ids };
  }
  if (kinds.length > 1) return { status: "ambiguous", reason: "cut and crease both within the band (junction or crease drawn on a cut)", candidates: kinds, lines: ids };
  if (gaps.length) return { status: "ambiguous", reason: `near closed drafting gap ${gaps[0]!.line.id}`, candidates: [...kinds, "none"], lines: ids };
  return { status: kinds[0]!, lines: drawn.map((n) => n.line.id), distance: Math.round(closest.distance * 1000) / 1000 };
}

export type Tri = true | false | "ambiguous";

export interface RegionCrossingsResult {
  status: "determinate" | "ambiguous";
  /** Lines with part of their length inside the region (beyond the band from its edge). */
  crosses: { cut: string[]; crease: string[] };
  crossesCut: Tri;
  crossesCrease: Tri;
  /** Lines (including closed drafting gaps) that only graze the region's edge band. */
  ambiguousLines: string[];
  panels: { overlaps: string[]; ambiguous: string[] };
  pieces: { overlaps: string[]; ambiguous: string[] };
  extendsOutsideMaterial: Tri;
  reasons: string[];
}

/**
 * Which cuts and creases a placed convex region (e.g. an artwork rectangle) crosses,
 * which panels and pieces it covers, and whether it runs off the material.
 * Definite answers use the region shrunk by the band; "clear" answers use it grown by the band.
 */
export function regionCrossings(m: OracleModel, polygon: readonly Point[]): RegionCrossingsResult {
  const band = m.tolerances.bandPt;
  const ring = convexCCW(polygon);
  const inner = offsetConvex(ring, -band);
  const outer = offsetConvex(ring, band)!;
  const reasons: string[] = [];
  if (!inner) reasons.push(`region is narrower than twice the band (${2 * band}); nothing inside it is definite`);

  const lenIn = (line: OracleLine, clip: Point[] | null) =>
    clip ? line.polylines.reduce((acc, pl) => acc + pl.slice(1).reduce((a, q, i) => a + segmentLengthInConvex(pl[i]!, q, clip), 0), 0) : 0;
  const crosses = { cut: [] as string[], crease: [] as string[] };
  const ambiguousLines: string[] = [];
  for (const line of m.lines) {
    const definite = lenIn(line, inner) > 1e-6;
    const touches = lenIn(line, outer) > 1e-6;
    const isGap = line.kind.startsWith("gap");
    if (definite && !isGap) crosses[line.kind as "cut" | "crease"].push(line.id);
    else if (touches) ambiguousLines.push(line.id);
  }
  const amb = (kind: string) => ambiguousLines.some((id) => m.lines.find((l) => l.id === id)!.kind.endsWith(kind));
  const tri = (hit: boolean, kind: string): Tri => (hit ? true : amb(kind) ? "ambiguous" : false);

  const overlaps: string[] = [];
  const ambiguousPanels: string[] = [];
  let innerCovered = 0;
  let outerCovered = 0;
  for (const p of m.panels) {
    const ai = inner ? regionClipArea(p.outer, p.holes, inner) : 0;
    const ao = regionClipArea(p.outer, p.holes, outer);
    innerCovered += ai;
    outerCovered += ao;
    if (ai > AREA_EPS) overlaps.push(p.id);
    else if (ao > AREA_EPS) ambiguousPanels.push(p.id);
  }
  const piecesOf = (ids: string[]) => [...new Set(ids.map((id) => panelById(m, id).piece))].sort();
  const pOver = piecesOf(overlaps);
  const pAmb = piecesOf(ambiguousPanels).filter((k) => !pOver.includes(k));

  const innerArea = inner ? Math.abs(signedArea(inner)) : 0;
  const outerArea = Math.abs(signedArea(outer));
  let outside: Tri;
  if (inner && innerArea - innerCovered > AREA_EPS * Math.max(1, innerArea / 1000)) outside = true;
  else if (outerArea - outerCovered <= AREA_EPS * Math.max(1, outerArea / 1000)) outside = false;
  else outside = "ambiguous";
  if (m.sliverFaceCount > 0 && outside === true) {
    outside = "ambiguous";
    reasons.push("design has unpanelled sliver faces");
  }

  const crossesCut = tri(crosses.cut.length > 0, "cut");
  const crossesCrease = tri(crosses.crease.length > 0, "crease");
  if (ambiguousLines.length) reasons.push(`lines within the band of the region edge: ${ambiguousLines.join(", ")}`);
  if (ambiguousPanels.length) reasons.push(`panels within the band of the region edge: ${ambiguousPanels.join(", ")}`);
  const determinate = !ambiguousLines.length && !ambiguousPanels.length && outside !== "ambiguous" && inner !== null;
  return {
    status: determinate ? "determinate" : "ambiguous",
    crosses: { cut: crosses.cut.sort(), crease: crosses.crease.sort() },
    crossesCut,
    crossesCrease,
    ambiguousLines: ambiguousLines.sort(),
    panels: { overlaps: overlaps.sort(), ambiguous: ambiguousPanels.sort() },
    pieces: { overlaps: pOver, ambiguous: pAmb },
    extendsOutsideMaterial: outside,
    reasons,
  };
}
