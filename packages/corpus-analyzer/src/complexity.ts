import type { NormalizedDesign } from "./design";

/**
 * Structural complexity score, 0-100. See docs/complexity-score.md.
 *
 * Each component maps a measured feature to [0, 1] with a fixed cap, so a
 * design's score never depends on which other designs are in the corpus:
 *   count features:  min(1, ln(1 + v) / ln(1 + cap))
 *   ratio features:  min(1, v / cap)
 * score = 100 * Σ weight_i * term_i   (weights sum to 1)
 *
 * Caps were frozen at Gate 0 from the corpus 95th percentile of each feature,
 * rounded up (creaseLines p95 22 -> 25, cutSegments 85 -> 90, curves 29 -> 30,
 * extra components 4, junctions 46 -> 50, panels 26 -> 30, asymmetry 0.634 -> 0.65,
 * graph depth 6). Changing a cap changes the version string.
 */
export const COMPLEXITY_VERSION = "gate0-v1";

interface Component {
  key: string;
  label: string;
  weight: number;
  cap: number;
  scale: "log" | "linear";
  value: (d: NormalizedDesign) => number;
}

export const COMPLEXITY_COMPONENTS: readonly Component[] = [
  { key: "creaseLines", label: "fold lines (collinear crease runs)", weight: 0.2, cap: 25, scale: "log", value: (d) => d.stats!.creaseLineCount },
  { key: "cutSegments", label: "cut segments", weight: 0.15, cap: 90, scale: "log", value: (d) => d.stats!.cutSegmentCount },
  { key: "curves", label: "curve segments (cut + crease)", weight: 0.1, cap: 30, scale: "log", value: (d) => d.stats!.curveSegmentCount },
  {
    key: "components",
    label: "extra connected components",
    weight: 0.1,
    cap: 4,
    scale: "log",
    value: (d) => Math.max(0, d.stats!.connectedComponentCount - 1),
  },
  {
    key: "intersections",
    label: "crease junctions + cut/crease junctions",
    weight: 0.15,
    cap: 50,
    scale: "log",
    value: (d) => d.stats!.creaseIntersectionCount + d.stats!.cutCreaseIntersectionCount,
  },
  { key: "panels", label: "panel candidates", weight: 0.15, cap: 30, scale: "log", value: (d) => d.panels!.panelCandidateCount },
  { key: "asymmetry", label: "asymmetry proxy", weight: 0.1, cap: 0.65, scale: "linear", value: (d) => d.stats!.symmetry.asymmetry },
  { key: "graphDepth", label: "panel graph depth", weight: 0.05, cap: 6, scale: "log", value: (d) => d.panels!.panelGraphDepth },
];

export interface ComplexityBreakdown {
  version: string;
  score: number;
  components: { key: string; value: number; term: number; contribution: number }[];
}

export function complexityScore(d: NormalizedDesign): ComplexityBreakdown {
  if (!d.stats || !d.panels) throw new Error(`${d.id}: run the analyze stage before scoring`);
  const components = COMPLEXITY_COMPONENTS.map((c) => {
    const v = c.value(d);
    const term = c.scale === "log" ? Math.min(1, Math.log1p(Math.max(0, v)) / Math.log1p(c.cap)) : Math.min(1, Math.max(0, v) / c.cap);
    return { key: c.key, value: v, term: round(term, 4), contribution: round(100 * c.weight * term, 2) };
  });
  const score = round(
    components.reduce((a, c, i) => a + 100 * COMPLEXITY_COMPONENTS[i]!.weight * c.term, 0),
    1,
  );
  return { version: COMPLEXITY_VERSION, score, components };
}

const round = (v: number, dp: number) => Math.round(v * 10 ** dp) / 10 ** dp;
