import type { Anomaly } from "./anomalies";
import type { CorrespondenceResult } from "./correspondence";
import type { NormalizedDesign } from "./design";

/**
 * Candidate shortlist for human review. Categories are hypotheses about what
 * a structure *might* be useful for in a later gate; nothing here claims any
 * model behaviour. Selection rules are deterministic and documented inline.
 */
export type EvalCategory =
  | "control/simple"
  | "panel-membership"
  | "cut-vs-crease"
  | "multi-component"
  | "asymmetric"
  | "orientation candidate"
  | "occlusion/flap candidate"
  | "complex fold candidate"
  | "full-preflight candidate";

export interface Candidate {
  id: string;
  category: EvalCategory;
  preview: string;
  complexity: number;
  creaseLines: number;
  creasePaths: number;
  components: number;
  pieces: number;
  curves: number;
  panels: number;
  panelConfidence: string;
  why: string;
  caveats: string[];
}

interface Ctx {
  score: (d: NormalizedDesign) => number;
  anomalies: readonly Anomaly[];
  correspondence: ReadonlyMap<string, CorrespondenceResult>;
}

/** Leaf flaps: panels with exactly one crease neighbour and under 35% of the largest panel's area. */
export function leafFlapCount(d: NormalizedDesign): number {
  const ps = d.panels!.panelCandidates;
  const max = Math.max(0, ...ps.map((p) => p.area));
  return ps.filter((p) => p.neighbors.length === 1 && p.area < 0.35 * max).length;
}

export function buildShortlist(designs: readonly NormalizedDesign[], ctx: Ctx): Candidate[] {
  const reviewIds = new Set(ctx.anomalies.filter((a) => a.severity !== "info").map((a) => a.id));
  // Eligible = geometry fully explained: no review/blocker anomaly, every visible path classified,
  // pixel F1 ≥ 0.99 against the JPG, panel segmentation not low.
  const clean = designs.filter(
    (d) =>
      !reviewIds.has(d.id) &&
      d.unclassifiedPaths.length === 0 &&
      (ctx.correspondence.get(d.id)?.f1 ?? 0) >= 0.99 &&
      d.panels!.panelSegmentationConfidence !== "low",
  );
  const high = clean.filter((d) => d.panels!.panelSegmentationConfidence === "high");
  const s = ctx.score;
  const taken = new Set<string>();
  const out: Candidate[] = [];
  const pick = (category: EvalCategory, pool: NormalizedDesign[], n: number, why: (d: NormalizedDesign) => string) => {
    let k = 0;
    for (const d of pool) {
      if (k >= n) break;
      if (taken.has(d.id)) continue;
      taken.add(d.id);
      k++;
      const st = d.stats!;
      const caveats: string[] = [];
      if (d.panels!.panelSegmentationConfidence !== "high") caveats.push(`panel segmentation ${d.panels!.panelSegmentationConfidence}: ${d.panels!.confidenceIssues.join("; ")}`);
      if (st.arrangement.closedGaps.maxGap > 0) caveats.push(`drafting gaps closed (max ${st.arrangement.closedGaps.maxGap} units)`);
      for (const a of ctx.anomalies.filter((x) => x.id === d.id && x.severity === "info" && x.category !== "panel-segmentation-low-confidence")) caveats.push(`${a.category}: ${a.message}`);
      out.push({
        id: d.id,
        category,
        preview: `corpus/previews/${d.id}.png`,
        complexity: s(d),
        creaseLines: st.creaseLineCount,
        creasePaths: d.creasePaths.length,
        components: st.connectedComponentCount,
        pieces: st.pieceCount,
        curves: st.curveSegmentCount,
        panels: d.panels!.panelCandidateCount,
        panelConfidence: d.panels!.panelSegmentationConfidence,
        why: why(d),
        caveats,
      });
    }
  };
  const asc = (f: (d: NormalizedDesign) => number) => (a: NormalizedDesign, b: NormalizedDesign) => f(a) - f(b) || a.id.localeCompare(b.id);
  const desc = (f: (d: NormalizedDesign) => number) => (a: NormalizedDesign, b: NormalizedDesign) => f(b) - f(a) || a.id.localeCompare(b.id);
  const onePiece = (d: NormalizedDesign) => d.stats!.pieceCount === 1 && d.stats!.connectedComponentCount === 1;

  // Rarer categories first so they are not consumed by broader ones.
  pick(
    "multi-component",
    clean.filter((d) => d.stats!.pieceCount >= 2).sort(desc((d) => d.stats!.pieceCount * 100 + (d.panels!.panelSegmentationConfidence === "high" ? 50 : 0) - s(d) / 10)),
    3,
    (d) => `${d.stats!.pieceCount} separate pieces (${d.panels!.panelCandidateCount} panels in total); tests whether a description keeps parts apart and assigns panels to the right piece.`,
  );
  pick(
    "asymmetric",
    high.filter((d) => onePiece(d) && d.stats!.symmetry.asymmetry >= 0.4).sort(desc((d) => d.stats!.symmetry.asymmetry)),
    3,
    (d) => `asymmetry proxy ${d.stats!.symmetry.asymmetry} (best symmetry score ${(1 - d.stats!.symmetry.asymmetry).toFixed(2)}); no mirror shortcut for locating panels or flaps.`,
  );
  pick(
    "orientation candidate",
    high.filter((d) => onePiece(d) && d.panels!.panelGraphDepth >= 4 && d.stats!.elongation >= 2).sort(desc((d) => d.panels!.panelGraphDepth * 10 + d.stats!.elongation)),
    3,
    (d) =>
      `elongated (${d.stats!.elongation}:1) with a crease-adjacency chain of depth ${d.panels!.panelGraphDepth}; successive panels rotate relative to each other when folded, so artwork orientation is non-trivial.`,
  );
  pick(
    "occlusion/flap candidate",
    high.filter((d) => onePiece(d) && leafFlapCount(d) >= 6).sort(desc((d) => leafFlapCount(d) * 10 - s(d) / 10)),
    3,
    (d) => `${leafFlapCount(d)} small leaf flaps (single-crease panels < 35% of the largest panel); flaps fold over or under body panels, so placed artwork may end up hidden.`,
  );
  pick(
    "complex fold candidate",
    clean.filter((d) => s(d) >= 70).sort(desc((d) => d.stats!.creaseIntersectionCount * 2 + d.stats!.creaseLineCount)),
    3,
    (d) => `complexity ${s(d)}; ${d.stats!.creaseLineCount} fold lines meeting at ${d.stats!.creaseIntersectionCount} crease junctions; folded state is hard to infer from the flat view.`,
  );
  pick(
    "cut-vs-crease",
    clean
      .filter((d) => d.creasePaths.length > 0 && d.stats!.totalCutLength > 0 && d.stats!.danglingCutLength / d.stats!.totalCutLength >= 0.04)
      .sort(desc((d) => d.stats!.danglingCutLength / d.stats!.totalCutLength)),
    3,
    (d) =>
      `${((100 * d.stats!.danglingCutLength) / d.stats!.totalCutLength).toFixed(0)}% of cut length is internal slits/free cut ends next to creases; distinguishing a slit from a fold changes which panels stay attached.`,
  );
  pick(
    "full-preflight candidate",
    high.filter((d) => onePiece(d) && s(d) >= 55 && s(d) <= 75 && d.stats!.curveSegmentCount > 0).sort(asc((d) => Math.abs(s(d) - 65))),
    2,
    (d) => `mid-high complexity (${s(d)}) with curves (${d.stats!.curveSegmentCount}), ${d.panels!.panelCandidateCount} panels and clean geometry; a realistic whole-layout check.`,
  );
  pick(
    "panel-membership",
    high.filter((d) => onePiece(d) && d.panels!.panelCandidateCount >= 6 && d.panels!.panelCandidateCount <= 14 && s(d) >= 40 && s(d) <= 60).sort(asc((d) => s(d))),
    4,
    (d) => `${d.panels!.panelCandidateCount} well-separated panels (high-confidence segmentation, area check ${d.panels!.panelAreaRatio}); a point can be assigned to exactly one panel from geometry.`,
  );
  pick(
    "control/simple",
    high.filter((d) => onePiece(d) && d.creasePaths.length > 0).sort(asc((d) => s(d))),
    3,
    (d) => `lowest-complexity clean structure (${s(d)}; ${d.panels!.panelCandidateCount} panels, ${d.stats!.creaseLineCount} fold lines); baseline where a correct answer should be easy.`,
  );
  return out;
}
