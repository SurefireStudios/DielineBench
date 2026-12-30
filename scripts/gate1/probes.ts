/**
 * Deterministic probe points for human review of the oracles. Categories cover
 * clear interiors, near-crease, near-cut, outside, multi-piece and tricky geometry.
 * The review packet shows only probe numbers, never the oracle's answers.
 */
import type { Point } from "@dielinebench/eps-parser";
import { lineKind, panelAt, type LineKindResult, type OracleModel, type PanelAtResult } from "@dielinebench/oracles";
import type { CheckResult } from "./checks";

export type ProbeCategory = "interior" | "near-crease" | "near-cut" | "outside" | "multi-piece" | "tricky";

export interface Probe {
  id: string;
  design: string;
  category: ProbeCategory;
  /** Why this point was chosen (not shown to the reviewer). */
  note: string;
  point: Point;
  oracle: { panelAt: PanelAtResult; lineKind: LineKindResult };
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

/** Longest straight piece of a line, with its midpoint and unit normal. */
function longestPiece(pls: Point[][]): { mid: Point; n: Point; len: number } | null {
  let best: { mid: Point; n: Point; len: number } | null = null;
  for (const pl of pls)
    for (let i = 1; i < pl.length; i++) {
      const a = pl[i - 1]!;
      const b = pl[i]!;
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (!best || len > best.len) best = { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, n: { x: -(b.y - a.y) / len, y: (b.x - a.x) / len }, len };
    }
  return best;
}

export function makeProbes(m: OracleModel, check: CheckResult): Probe[] {
  const raw: { category: ProbeCategory; note: string; point: Point }[] = [];
  const add = (category: ProbeCategory, note: string, p: Point) => raw.push({ category, note, point: { x: r3(p.x), y: r3(p.y) } });
  const band = m.tolerances.bandPt;
  const off = band + 3;

  // Clear interiors: largest, smallest and median-area panel.
  const byArea = [...m.panels].sort((a, b) => b.area - a.area || a.id.localeCompare(b.id));
  const picks = [...new Set([byArea[0]!, byArea[byArea.length - 1]!, byArea[byArea.length >> 1]!])];
  for (const p of picks) add("interior", `interior point of ${p.id} (area ${p.area})`, p.interiorPoint);

  // Multi-piece: one interior point per piece not yet probed.
  if (m.pieces.length > 1)
    for (const k of m.pieces) {
      if (picks.some((p) => p.piece === k.id)) continue;
      const p = m.panels.find((q) => q.id === k.panels[0])!;
      add("multi-piece", `interior of ${p.id}, piece ${k.id}`, p.interiorPoint);
    }

  // Near a crease: the longest fold line, 1 unit off (inside the band) and band+3 off on both sides.
  const folds = m.lines.filter((l) => l.kind === "crease").sort((a, b) => b.length - a.length || a.id.localeCompare(b.id));
  if (folds[0]) {
    const lp = longestPiece(folds[0].polylines)!;
    add("near-crease", `1 unit from ${folds[0].id}`, { x: lp.mid.x + lp.n.x, y: lp.mid.y + lp.n.y });
    add("near-crease", `${off} units from ${folds[0].id} (side +)`, { x: lp.mid.x + lp.n.x * off, y: lp.mid.y + lp.n.y * off });
    add("near-crease", `${off} units from ${folds[0].id} (side -)`, { x: lp.mid.x - lp.n.x * off, y: lp.mid.y - lp.n.y * off });
  }
  if (folds.length > 1) {
    const f = folds[folds.length - 1]!;
    const lp = longestPiece(f.polylines)!;
    add("near-crease", `on the shortest fold line ${f.id}`, lp.mid);
  }

  // Near a cut: the longest cut path's longest piece, 1 unit off, then band+3 off on both sides.
  const cuts = m.lines.filter((l) => l.kind === "cut").sort((a, b) => b.length - a.length || a.id.localeCompare(b.id));
  if (cuts[0]) {
    const lp = longestPiece(cuts[0].polylines)!;
    add("near-cut", `1 unit from ${cuts[0].id}`, { x: lp.mid.x + lp.n.x, y: lp.mid.y + lp.n.y });
    add("near-cut", `${off} units from ${cuts[0].id} (side +)`, { x: lp.mid.x + lp.n.x * off, y: lp.mid.y + lp.n.y * off });
    add("near-cut", `${off} units from ${cuts[0].id} (side -)`, { x: lp.mid.x - lp.n.x * off, y: lp.mid.y - lp.n.y * off });
  }

  // Outside: beyond the geometry's lower-left corner, and inside each enclosed hole/slot (first two).
  const xs = m.panels.flatMap((p) => p.outer.map((q) => q.x));
  const ys = m.panels.flatMap((p) => p.outer.map((q) => q.y));
  add("outside", "10 units beyond the lower-left corner of the geometry", { x: Math.min(...xs) - 10, y: Math.min(...ys) - 10 });
  for (const h of check.panelCount.rasterUnmatched.filter((u) => u.oracle === "outside").slice(0, 2)) add("outside", "inside an enclosed hole or slot", h.sample);

  // Tricky: raster fragments (narrow material bridges), closed gaps, and an ambiguous corner contact.
  for (const f of check.panelCount.rasterUnmatched.filter((u) => /^P\d+$/.test(u.oracle)).slice(0, 2)) add("tricky", `beyond a narrow material bridge, still ${f.oracle}`, f.sample);
  for (const g of m.lines.filter((l) => l.kind.startsWith("gap")).sort((a, b) => b.length - a.length).slice(0, 2)) {
    const pl = g.polylines[0]!;
    add("tricky", `middle of closed drafting gap ${g.id} (${g.length} long)`, { x: (pl[0]!.x + pl.at(-1)!.x) / 2, y: (pl[0]!.y + pl.at(-1)!.y) / 2 });
  }
  const contact = m.adjacency.find((a) => a.certainty === "contact");
  if (contact) {
    const pa = m.panels.find((p) => p.id === contact.a)!;
    const pb = m.panels.find((p) => p.id === contact.b)!;
    const kb = new Set(pb.outer.map((q) => `${q.x},${q.y}`));
    const v = pa.outer.find((q) => kb.has(`${q.x},${q.y}`));
    if (v) add("tricky", `corner where ${contact.a} and ${contact.b} only touch (${contact.sharedLength} shared)`, v);
  }

  return raw.map((p, i) => ({
    id: `${m.designId}-q${String(i + 1).padStart(2, "0")}`,
    design: m.designId,
    ...p,
    oracle: { panelAt: panelAt(m, p.point), lineKind: lineKind(m, p.point) },
  }));
}

export type PanelLabel = string | "outside" | "on-line" | "unsure";
export type LineLabel = "cut" | "crease" | "none" | "unsure";

/** Does a human label agree with an oracle answer? Ambiguous answers accept "on-line"/"unsure" or any candidate. */
export function panelLabelAgrees(o: PanelAtResult, label: PanelLabel): boolean {
  if (o.status === "panel") return label === o.panel;
  if (o.status === "outside") return label === "outside";
  return label === "on-line" || label === "unsure" || o.candidates.includes(label);
}

export function lineLabelAgrees(o: LineKindResult, label: LineLabel): boolean {
  if (o.status === "ambiguous") return label === "unsure" || (o.candidates as string[]).includes(label);
  return label === o.status;
}
