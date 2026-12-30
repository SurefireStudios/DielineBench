/**
 * Gold answers for Pilot-5, computed only by the frozen Gate 1 oracles from the
 * stored artwork coordinates. Nothing is typed by hand.
 *
 * Ambiguity policy (applies to every graded item):
 *  1. The frozen oracle (3-unit band) must give a definite answer.
 *  2. The same answer must hold under a stricter clarity band (CLARITY), so every
 *     graded mark is visibly clear of the lines that do not decide it, and every
 *     crossing line runs well inside the region.
 *  3. Anything else throws: an ambiguous item is never graded and never dropped silently.
 */
import type { Point } from "@dielinebench/eps-parser";
import { adjacentPanels, lineKind, panelAt, panelCount, pieceCount, pointRingDistance, regionCrossings, type OracleModel } from "@dielinebench/oracles";
import { lineDistance, rectPolygon, type DotItem, type Item, type PanelLabelItem, type PointerItem, type RegionItem } from "./artwork";

/** Stricter bands used only to check that a graded item is visually unambiguous. */
export const CLARITY = { pointBand: 8, regionBand: 8, panelLabelBand: 10, pointerOtherLines: 12, noneRingDistance: 10 } as const;

export type Requirement =
  | { id: string; key: string; type: "int"; expected: number }
  | { id: string; key: string; type: "enum"; options: string[]; expected: string; findings?: Record<string, string[]> }
  /** The listed labels must all be present (expected true) or all absent (expected false). Several labels form one unit only when they are logically dependent. */
  | { id: string; key: string; type: "set-contains"; options: string[]; members: string[]; expected: boolean; finding?: string };

export interface Evidence {
  object: string;
  oracle: string;
  input: unknown;
  result: unknown;
  clarity?: { band: number; result: unknown };
  explanation: string;
}

export interface Gold {
  requirements: Requirement[];
  expectedResponse: Record<string, unknown>;
  evidence: Evidence[];
  /** Labels graded as one unit because one implies the other for the same geometric fact. */
  dependencies?: { unit: string; labels: string[]; reason: string }[];
}

const withBand = (m: OracleModel, band: number): OracleModel => ({ ...m, tolerances: { ...m.tolerances, bandPt: band } });
const fail = (m: OracleModel, id: string, why: string): never => {
  throw new Error(`${m.designId} ${id}: ambiguous, refused (${why})`);
};

function regionAnswer(m: OracleModel, r: RegionItem) {
  const polygon = rectPolygon(r);
  const res = regionCrossings(m, polygon);
  if (res.status !== "determinate") fail(m, r.id, res.reasons.join("; "));
  const strict = regionCrossings(withBand(m, CLARITY.regionBand), polygon);
  const key = (x: typeof res) => JSON.stringify([x.crossesCut, x.crossesCrease, x.extendsOutsideMaterial, x.pieces.overlaps, x.crosses]);
  if (strict.status !== "determinate" || key(strict) !== key(res)) fail(m, r.id, `not stable under the ${CLARITY.regionBand}-unit clarity band: ${strict.reasons.join("; ")}`);
  return { polygon, res, strict };
}

function pointPanel(m: OracleModel, id: string, p: Point, band: number) {
  const res = panelAt(m, p);
  if (res.status === "ambiguous") fail(m, id, res.reason);
  const strict = panelAt(withBand(m, band), p);
  if (JSON.stringify(strict) !== JSON.stringify(res)) fail(m, id, `not stable under the ${band}-unit clarity band (${JSON.stringify(strict)})`);
  return { res, strict };
}

const describeRegion = (r: RegionItem, res: ReturnType<typeof regionCrossings>) => {
  const parts = [
    res.crosses.cut.length ? `cut ${res.crosses.cut.join(", ")} runs through it` : "no cut line runs through it",
    res.crosses.crease.length ? `crease ${res.crosses.crease.join(", ")} runs through it` : "no crease line runs through it",
    res.extendsOutsideMaterial === true ? (res.panels.overlaps.length ? "part of it lies off the board" : "it lies entirely off the board") : "it lies entirely on the board",
  ];
  const on = res.panels.overlaps.length ? `; it covers panel(s) ${res.panels.overlaps.join(", ")} of piece(s) ${res.pieces.overlaps.join(", ")}` : "";
  return `Region ${r.label}: ${parts.join("; ")}${on}. Each crossing line runs at least ${CLARITY.regionBand} units inside the region, and every other line is more than ${CLARITY.regionBand} units away from it.`;
};

/** DB-P01: panel count, piece count, and the kind of the line each arrow points at. */
export function goldStructuralReading(m: OracleModel, items: Item[]): Gold {
  const pointers = items.filter((i): i is PointerItem => i.kind === "pointer");
  const ev: Evidence[] = [
    { object: "panels", oracle: "panelCount", input: null, result: panelCount(m), explanation: `The frozen model has ${panelCount(m)} panels.` },
    { object: "pieces", oracle: "pieceCount", input: null, result: pieceCount(m), explanation: `The frozen model has ${pieceCount(m)} piece(s).` },
  ];
  const req: Requirement[] = [
    { id: "panels", key: "panels", type: "int", expected: panelCount(m) },
    { id: "pieces", key: "pieces", type: "int", expected: pieceCount(m) },
  ];
  const expected: Record<string, unknown> = { panels: panelCount(m), pieces: pieceCount(m) };
  for (const p of pointers) {
    const res = lineKind(m, p.target);
    if (res.status !== "cut" && res.status !== "crease") return fail(m, p.id, JSON.stringify(res));
    if (!res.lines.includes(p.targetLine)) fail(m, p.id, `arrow target is not on ${p.targetLine}`);
    const other = lineDistance(m, p.target, p.targetLine);
    if (other < CLARITY.pointerOtherLines) fail(m, p.id, `another line is ${other.toFixed(1)} units from the arrow target`);
    ev.push({
      object: p.label,
      oracle: "lineKind",
      input: p.target,
      result: res,
      clarity: { band: CLARITY.pointerOtherLines, result: { nearestOtherLine: Math.round(other * 1000) / 1000 } },
      explanation: `Arrow ${p.label} points at ${p.targetLine}, a ${res.status} line; no other line is within ${CLARITY.pointerOtherLines} units of the point it aims at.`,
    });
    req.push({ id: p.label, key: p.label, type: "enum", options: ["cut", "crease"], expected: res.status });
    expected[p.label] = res.status;
  }
  return { requirements: req, expectedResponse: expected, evidence: ev };
}

export const CROSSING_LABELS = ["cut", "crease", "both", "neither"];

/** DB-P02: which kinds of line run through each region. */
export function goldRegionCrossings(m: OracleModel, items: Item[]): Gold {
  const req: Requirement[] = [];
  const ev: Evidence[] = [];
  const expected: Record<string, unknown> = {};
  for (const r of items.filter((i): i is RegionItem => i.kind === "region")) {
    const { polygon, res, strict } = regionAnswer(m, r);
    const label = res.crossesCut === true ? (res.crossesCrease === true ? "both" : "cut") : res.crossesCrease === true ? "crease" : "neither";
    req.push({ id: r.label, key: r.label, type: "enum", options: CROSSING_LABELS, expected: label, findings: { cut: ["cut", "both"], crease: ["crease", "both"] } });
    expected[r.label] = label;
    ev.push({ object: r.label, oracle: "regionCrossings", input: polygon, result: res, clarity: { band: CLARITY.regionBand, result: strict }, explanation: describeRegion(r, res) });
  }
  return { requirements: req, expectedResponse: expected, evidence: ev };
}

/** DB-P03: whether each pair of dots lies on the same panel. */
export function goldPanelPairs(m: OracleModel, items: Item[], pairs: [string, string][]): Gold {
  const dots = new Map(items.filter((i): i is DotItem => i.kind === "dot").map((d) => [d.label, d]));
  const req: Requirement[] = [];
  const ev: Evidence[] = [];
  const expected: Record<string, unknown> = {};
  const panelOf = new Map<string, string>();
  for (const d of dots.values()) {
    const { res, strict } = pointPanel(m, d.id, d, CLARITY.pointBand);
    if (res.status !== "panel") fail(m, d.id, "dot is not on the board");
    panelOf.set(d.label, (res as { panel: string }).panel);
    ev.push({
      object: d.label,
      oracle: "panelAt",
      input: { x: d.x, y: d.y },
      result: res,
      clarity: { band: CLARITY.pointBand, result: strict },
      explanation: `Dot ${d.label} lies on ${(res as { panel: string }).panel}, at least ${CLARITY.pointBand} units from every line (nearest ${lineDistance(m, d).toFixed(1)}).`,
    });
  }
  for (const [a, b] of pairs) {
    const key = `${a}-${b}`;
    const same = panelOf.get(a) === panelOf.get(b) ? "same" : "different";
    req.push({ id: key, key, type: "enum", options: ["same", "different"], expected: same });
    expected[key] = same;
  }
  return { requirements: req, expectedResponse: expected, evidence: ev };
}

const ringGap = (m: OracleModel, a: string, b: string) => {
  const pa = m.panels.find((p) => p.id === a)!;
  const pb = m.panels.find((p) => p.id === b)!;
  return Math.min(...pa.outer.map((q) => pointRingDistance(q, pb.outer)), ...pb.outer.map((q) => pointRingDistance(q, pa.outer)));
};

/** DB-P04: how each pair of labelled panels is joined in the flat layout. */
export function goldAdjacency(m: OracleModel, items: Item[], pairs: [string, string][]): Gold {
  const labels = new Map(items.filter((i): i is PanelLabelItem => i.kind === "panelLabel").map((d) => [d.label, d]));
  const ev: Evidence[] = [];
  const panelOf = new Map<string, string>();
  for (const l of labels.values()) {
    const { res, strict } = pointPanel(m, l.id, l, CLARITY.panelLabelBand);
    if (res.status !== "panel") fail(m, l.id, "label is not on the board");
    const panel = (res as { panel: string }).panel;
    panelOf.set(l.label, panel);
    ev.push({ object: l.label, oracle: "panelAt", input: { x: l.x, y: l.y }, result: res, clarity: { band: CLARITY.panelLabelBand, result: strict }, explanation: `Label ${l.label} sits on ${panel}.` });
  }
  const req: Requirement[] = [];
  const expected: Record<string, unknown> = {};
  for (const [a, b] of pairs) {
    const pa = panelOf.get(a)!;
    const pb = panelOf.get(b)!;
    const adj = adjacentPanels(m, pa);
    const key = `${a}-${b}`;
    if (adj.ambiguous.some((x) => x.panel === pb)) fail(m, key, `${pa} and ${pb} only touch at a point (contact)`);
    const fold = adj.acrossCrease.find((x) => x.panel === pb);
    const cut = adj.acrossCut.find((x) => x.panel === pb);
    if (fold && cut) fail(m, key, `${pa} and ${pb} share both a crease and a cut`);
    let rel: string;
    let why: string;
    if (fold) [rel, why] = ["fold", `${pa} and ${pb} share crease ${fold.lines.join(", ")} over ${fold.sharedLength} units.`];
    else if (cut) [rel, why] = ["cut", `${pa} and ${pb} touch only along cut ${cut.lines.join(", ")} over ${cut.sharedLength} units, so they separate when cut out.`];
    else {
      const gap = ringGap(m, pa, pb);
      if (gap < CLARITY.noneRingDistance) fail(m, key, `${pa} and ${pb} are not adjacent but come within ${gap.toFixed(1)} units`);
      [rel, why] = ["none", `${pa} and ${pb} do not touch; their outlines are at least ${gap.toFixed(1)} units apart.`];
    }
    ev.push({ object: key, oracle: "adjacentPanels", input: { panel: pa, other: pb }, result: { relation: rel, acrossCrease: adj.acrossCrease, acrossCut: adj.acrossCut, ambiguous: adj.ambiguous }, explanation: why });
    req.push({ id: key, key, type: "enum", options: ["fold", "cut", "none"], expected: rel });
    expected[key] = rel;
  }
  return { requirements: req, expectedResponse: expected, evidence: ev };
}

export const PREFLIGHT_FLAGS = ["crease", "cut", "off_material"];
export const OTHER_PIECE_KEY = "different_piece_from_A";

/** DB-P05: every structural finding for every region, plus which regions are on another piece than A. */
export function goldPreflight(m: OracleModel, items: Item[]): Gold {
  const regions = items.filter((i): i is RegionItem => i.kind === "region");
  const req: Requirement[] = [];
  const ev: Evidence[] = [];
  const expected: Record<string, unknown> = {};
  const piecesOf = new Map<string, string[]>();
  const dependencies: NonNullable<Gold["dependencies"]> = [];
  for (const r of regions) {
    const { polygon, res, strict } = regionAnswer(m, r);
    const flags = { crease: res.crossesCrease === true, cut: res.crossesCut === true, off_material: res.extendsOutsideMaterial === true };
    const unit = (labels: string[], expectedValue: boolean) =>
      req.push({ id: `${r.label}.${labels.join("+")}`, key: r.label, type: "set-contains", options: PREFLIGHT_FLAGS, members: labels, expected: expectedValue, finding: labels.join("+") });
    unit(["crease"], flags.crease);
    // A region that is partly on and partly off the board necessarily crosses the board's
    // outer cut line: "cut" and "off_material" then describe one geometric fact, graded once.
    if (flags.off_material && res.panels.overlaps.length > 0) {
      if (!flags.cut) throw new Error(`${m.designId} ${r.id}: partly off the board but crosses no cut (inconsistent model)`);
      unit(["cut", "off_material"], true);
      dependencies.push({
        unit: `${r.label}.cut+off_material`,
        labels: ["cut", "off_material"],
        reason: `Region ${r.label} is partly on and partly off the board, so it must cross the board's outer cut line (${res.crosses.cut.join(", ")}). Both labels are expected and they are graded as one unit: correct only if both are given.`,
      });
    } else {
      unit(["cut"], flags.cut);
      unit(["off_material"], flags.off_material);
    }
    expected[r.label] = PREFLIGHT_FLAGS.filter((f) => flags[f as keyof typeof flags]);
    piecesOf.set(r.label, res.pieces.overlaps);
    ev.push({ object: r.label, oracle: "regionCrossings", input: polygon, result: res, clarity: { band: CLARITY.regionBand, result: strict }, explanation: describeRegion(r, res) });
  }
  const a = piecesOf.get("A");
  if (!a || a.length !== 1) throw new Error(`${m.designId}: region A must lie on exactly one piece`);
  const others = regions.filter((r) => r.label !== "A").map((r) => r.label);
  const different = others.filter((l) => piecesOf.get(l)!.length > 0 && !piecesOf.get(l)!.includes(a[0]!));
  for (const l of others) req.push({ id: `${OTHER_PIECE_KEY}.${l}`, key: OTHER_PIECE_KEY, type: "set-contains", options: others, members: [l], expected: different.includes(l) });
  expected[OTHER_PIECE_KEY] = different;
  ev.push({
    object: OTHER_PIECE_KEY,
    oracle: "regionCrossings.pieces",
    input: Object.fromEntries(piecesOf),
    result: different,
    explanation: `Region A is on piece ${a[0]}. Regions on board of another piece only: ${different.join(", ") || "none"}. A region on no board is not listed.`,
  });
  return { requirements: req, expectedResponse: expected, evidence: ev, dependencies };
}
