/**
 * corpus:analyze — structural features, panel candidates and complexity for
 * every parsed design; writes them back into corpus/normalized/<id>.json and
 * produces the classification summary, feature table and candidate rankings.
 */
import path from "node:path";
import {
  analyzeDesign,
  CLASSIFICATION_CATEGORIES,
  complexityScore,
  dashKey,
  detectAnomalies,
  loadInventory,
  loadNormalized,
  PATHS,
  readJson,
  requireStage,
  writeJson,
  writeText,
  type NormalizedDesign,
} from "@dielinebench/corpus-analyzer";

const parseSummaryFile = path.join(PATHS.reports, "parse-summary.json");
requireStage(parseSummaryFile, "corpus:parse");
const parseSummary = readJson<{ failures: { id: string; error: string }[] }>(parseSummaryFile);
const failed = new Set(parseSummary.failures.map((f) => f.id));

const designs: NormalizedDesign[] = [];
for (const r of loadInventory().records) {
  if (!r.epsFile || failed.has(r.id)) continue;
  const d = analyzeDesign(loadNormalized(r.id));
  writeJson(path.join(PATHS.normalized, `${r.id}.json`), d);
  designs.push(d);
}
const scores = new Map(designs.map((d) => [d.id, complexityScore(d)]));

// ---- Part 4: classification summary --------------------------------------
type Agg = { paths: number; files: Set<string>; byClass: Record<string, number> };
const dash = new Map<string, Agg>();
const widths = new Map<string, Agg>();
for (const d of designs) {
  for (const [cls, paths] of [
    ["cut", d.cutPaths],
    ["crease", d.creasePaths],
    ["unclassified", d.unclassifiedPaths],
    ["excluded", d.excludedPaths],
  ] as const) {
    for (const p of paths) {
      if (!p.paint.stroked) continue;
      for (const [map, key] of [
        [dash, dashKey(p.dashPattern)],
        [widths, String(p.strokeWidth)],
      ] as const) {
        const a = map.get(key) ?? { paths: 0, files: new Set<string>(), byClass: {} };
        a.paths++;
        a.files.add(d.id);
        a.byClass[cls] = (a.byClass[cls] ?? 0) + 1;
        map.set(key, a);
      }
    }
  }
}
const aggOut = (m: Map<string, Agg>) =>
  [...m]
    .sort((a, b) => b[1].files.size - a[1].files.size || a[0].localeCompare(b[0]))
    .map(([key, a]) => ({ key, files: a.files.size, paths: a.paths, byClass: a.byClass, fileIds: a.files.size <= 12 ? [...a.files].sort() : undefined }));

const anomalies = detectAnomalies(designs, { missing: [], parseFailures: [] });
const classificationAnomalies = anomalies.filter((a) => CLASSIFICATION_CATEGORIES.has(a.category));
const ids = (pred: (d: NormalizedDesign) => boolean) => designs.filter(pred).map((d) => d.id);
const classification = {
  generatedBy: "scripts/analyze.ts",
  designs: designs.length,
  totals: {
    cutPaths: designs.reduce((a, d) => a + d.cutPaths.length, 0),
    creasePaths: designs.reduce((a, d) => a + d.creasePaths.length, 0),
    unclassifiedPaths: designs.reduce((a, d) => a + d.unclassifiedPaths.length, 0),
    excludedPaths: designs.reduce((a, d) => a + d.excludedPaths.length, 0),
    guides: designs.reduce((a, d) => a + d.guides.count, 0),
    rasterImages: designs.reduce((a, d) => a + d.rasters.length, 0),
  },
  uniqueDashPatterns: aggOut(dash),
  strokeWidths: aggOut(widths),
  filesWithCurves: ids((d) => d.stats!.curveSegmentCount > 0),
  filesWithCurvedCreases: ids((d) => d.stats!.creaseCurveSegmentCount > 0),
  filesWithMultipleCutComponents: ids((d) => d.stats!.cutComponentCount > 1),
  filesWithMultiplePieces: ids((d) => d.stats!.pieceCount > 1),
  filesFullyConventional: ids((d) => d.unclassifiedPaths.length === 0 && d.creasePaths.every((p) => p.dashFamily === "dash-3") && d.creasePaths.length > 0 && d.cutPaths.length > 0),
  filesViolatingConvention: [...new Set(classificationAnomalies.filter((a) => a.category !== "hidden-or-excluded-content").map((a) => a.id))].sort(),
};
writeJson(path.join(PATHS.reports, "classification-summary.json"), classification);

// ---- feature table ---------------------------------------------------------
const table = designs.map((d) => ({
  id: d.id,
  complexity: scores.get(d.id)!.score,
  ...Object.fromEntries(
    Object.entries(d.stats!).filter(([, v]) => typeof v === "number"),
  ),
  asymmetry: d.stats!.symmetry.asymmetry,
  panelCandidateCount: d.panels!.panelCandidateCount,
  panelSegmentationConfidence: d.panels!.panelSegmentationConfidence,
  panelGraphDepth: d.panels!.panelGraphDepth,
}));
writeJson(path.join(PATHS.reports, "features.json"), { generatedBy: "scripts/analyze.ts", complexity: [...scores.values()][0]?.version, designs: table });

// ---- Part 7: rankings ------------------------------------------------------
const row = (d: NormalizedDesign) => ({
  id: d.id,
  complexity: scores.get(d.id)!.score,
  creaseLines: d.stats!.creaseLineCount,
  creasePaths: d.creasePaths.length,
  pieces: d.stats!.pieceCount,
  components: d.stats!.connectedComponentCount,
  curves: d.stats!.curveSegmentCount,
  panels: d.panels!.panelCandidateCount,
  panelConfidence: d.panels!.panelSegmentationConfidence,
  asymmetry: d.stats!.symmetry.asymmetry,
});
const byScore = [...designs].sort((a, b) => scores.get(a.id)!.score - scores.get(b.id)!.score || a.id.localeCompare(b.id));
const anomalyIds = [...new Set(classificationAnomalies.map((a) => a.id))].sort();
const rankings = {
  generatedBy: "scripts/analyze.ts",
  complexityVersion: [...scores.values()][0]?.version,
  simplest10: byScore.slice(0, 10).map(row),
  mostComplex10: [...byScore].reverse().slice(0, 10).map(row),
  highestCreaseCount10: [...designs].sort((a, b) => b.stats!.creaseLineCount - a.stats!.creaseLineCount || a.id.localeCompare(b.id)).slice(0, 10).map(row),
  mostAsymmetric10: [...designs].sort((a, b) => b.stats!.symmetry.asymmetry - a.stats!.symmetry.asymmetry || a.id.localeCompare(b.id)).slice(0, 10).map(row),
  multiComponent: designs.filter((d) => d.stats!.connectedComponentCount > 1).map(row),
  withCurves: designs.filter((d) => d.stats!.curveSegmentCount > 0).map(row),
  classificationAnomalies: anomalyIds.map((id) => ({
    ...row(designs.find((d) => d.id === id)!),
    anomalies: classificationAnomalies.filter((a) => a.id === id).map((a) => `${a.category}: ${a.message}`),
  })),
  complexityById: Object.fromEntries([...scores].map(([id, s]) => [id, s])),
};
writeJson(path.join(PATHS.reports, "candidate-rankings.json"), rankings);

const tbl = (rows: ReturnType<typeof row>[]) => [
  "| ID | Complexity | Fold lines | Pieces | Components | Curves | Panels (conf.) | Asymmetry |",
  "|---|---:|---:|---:|---:|---:|---|---:|",
  ...rows.map((r) => `| ${r.id} | ${r.complexity} | ${r.creaseLines} | ${r.pieces} | ${r.components} | ${r.curves} | ${r.panels} (${r.panelConfidence}) | ${r.asymmetry} |`),
];
writeText(
  path.join(PATHS.reports, "candidate-rankings.md"),
  [
    "# Candidate rankings (Gate 0)",
    "",
    `Complexity score \`${rankings.complexityVersion}\` (0–100, see docs/complexity-score.md). "Fold lines" = maximal collinear crease runs. Rankings are structural only; they make no claim about model behaviour.`,
    "",
    "## 10 simplest",
    "",
    ...tbl(rankings.simplest10),
    "",
    "## 10 most complex",
    "",
    ...tbl(rankings.mostComplex10),
    "",
    "## 10 highest crease (fold-line) count",
    "",
    ...tbl(rankings.highestCreaseCount10),
    "",
    "## 10 most asymmetric (1 − best of mirror L/R, mirror T/B, 180° rotation)",
    "",
    ...tbl(rankings.mostAsymmetric10),
    "",
    `## All multi-component structures (${rankings.multiComponent.length})`,
    "",
    "Connected components of cut + crease geometry > 1 (separate pieces, holes, or loose lines).",
    "",
    ...tbl(rankings.multiComponent),
    "",
    `## All files with curves (${rankings.withCurves.length})`,
    "",
    ...tbl(rankings.withCurves),
    "",
    `## All classification anomalies (${rankings.classificationAnomalies.length} files)`,
    "",
    "| ID | Complexity | Anomalies |",
    "|---|---:|---|",
    ...rankings.classificationAnomalies.map((r) => `| ${r.id} | ${r.complexity} | ${r.anomalies.join("<br>")} |`),
  ].join("\n"),
);

const dist = [...scores.values()].map((s) => s.score).sort((a, b) => a - b);
const pct = (p: number) => dist[Math.min(dist.length - 1, Math.floor((p / 100) * dist.length))];
console.log(`analyzed ${designs.length} designs`);
console.log(`complexity: min ${dist[0]} p25 ${pct(25)} median ${pct(50)} p75 ${pct(75)} max ${dist.at(-1)}`);
console.log(`dash patterns: ${classification.uniqueDashPatterns.map((x) => `${x.key}=${x.files} files`).join(" ")}`);
console.log(`panel confidence: ${["high", "medium", "low", "unavailable"].map((k) => `${k}=${designs.filter((d) => d.panels!.panelSegmentationConfidence === k).length}`).join(" ")}`);
console.log(`classification anomalies: ${anomalyIds.length} files`);
