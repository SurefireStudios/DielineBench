/**
 * corpus:report — corpus-wide anomaly report, candidate shortlist (with its
 * contact sheet), the machine-readable dataset index, and the Gate 0 summary.
 */
import fs from "node:fs";
import path from "node:path";
import {
  buildShortlist,
  contactSheetSvg,
  detectAnomalies,
  loadAllNormalized,
  loadInventory,
  PATHS,
  readJson,
  renderPng,
  requireStage,
  writeJson,
  writeText,
  type Anomaly,
  type CorrespondenceResult,
  type NormalizedDesign,
} from "@dielinebench/corpus-analyzer";

const R = (f: string) => path.join(PATHS.reports, f);
for (const [f, stage] of [
  ["parse-summary.json", "corpus:parse"],
  ["candidate-rankings.json", "corpus:analyze"],
  ["eps-jpg-correspondence.json", "corpus:validate"],
] as const)
  requireStage(R(f), stage);

const inventory = loadInventory();
const parseSummary = readJson<{ parsed: number; failed: number; failures: { id: string; error: string }[]; containers: Record<string, string[]>; warningsByCode: Record<string, { count: number }> }>(R("parse-summary.json"));
const classification = readJson<{
  totals: Record<string, number>;
  uniqueDashPatterns: { key: string; files: number; paths: number; byClass: Record<string, number> }[];
  strokeWidths: { key: string; files: number; paths: number; byClass: Record<string, number> }[];
  filesWithCurves: string[];
  filesWithMultipleCutComponents: string[];
  filesWithMultiplePieces: string[];
  filesFullyConventional: string[];
  filesViolatingConvention: string[];
}>(R("classification-summary.json"));
const rankings = readJson<{ complexityById: Record<string, { score: number }> }>(R("candidate-rankings.json"));
const corr = readJson<{ summary: { f1: Record<string, number>; bands: Record<string, number>; dimensionMismatches: string[] }; results: Record<string, CorrespondenceResult> }>(R("eps-jpg-correspondence.json"));
const validation = fs.existsSync(path.join(PATHS.manualValidation, "summary.json"))
  ? readJson<{ id: string; automatedPass: number; automatedTotal: number; manual: string }[]>(path.join(PATHS.manualValidation, "summary.json"))
  : [];

const failed = new Set(parseSummary.failures.map((f) => f.id));
const designs = loadAllNormalized().filter((d) => !failed.has(d.id));
const correspondence = new Map(Object.entries(corr.results));
const score = (d: NormalizedDesign) => rankings.complexityById[d.id]!.score;

// ---- anomalies -------------------------------------------------------------
const missing = inventory.records.filter((r) => !r.paired).map((r) => ({ id: r.id, message: `EPS ${r.epsFile ?? "missing"} / JPG ${r.jpgFile ?? "missing"}` }));
const anomalies = detectAnomalies(designs, { missing, parseFailures: parseSummary.failures, correspondence });
const byCat = new Map<string, Anomaly[]>();
for (const a of anomalies) (byCat.get(a.category) ?? byCat.set(a.category, []).get(a.category)!).push(a);
const sev = (s: string) => anomalies.filter((a) => a.severity === s).length;
const REQUIRED = [
  "missing-pair",
  "parser-failure",
  "unknown-operator",
  "unexpected-dash-convention",
  "unclassified-paths",
  "zero-crease",
  "zero-cut",
  "disconnected-structure",
  "suspicious-bbox",
  "duplicate-geometry-within-file",
  "duplicate-geometry-across-files",
  "eps-jpg-mismatch",
];
const categories = [...new Set([...REQUIRED, ...byCat.keys()])].map((c) => ({
  category: c,
  count: byCat.get(c)?.length ?? 0,
  files: [...new Set((byCat.get(c) ?? []).map((a) => a.id))].sort(),
  severities: Object.fromEntries(["blocker", "review", "info"].map((s) => [s, (byCat.get(c) ?? []).filter((a) => a.severity === s).length])),
}));
writeJson(R("anomalies.json"), {
  generatedBy: "scripts/report.ts",
  total: anomalies.length,
  filesAffected: new Set(anomalies.map((a) => a.id)).size,
  bySeverity: { blocker: sev("blocker"), review: sev("review"), info: sev("info") },
  categories,
  anomalies,
});
writeText(
  R("anomalies.md"),
  [
    "# Corpus-wide anomaly report",
    "",
    `${anomalies.length} anomalies across ${new Set(anomalies.map((a) => a.id)).size} files · blocker ${sev("blocker")} · review ${sev("review")} · info ${sev("info")}.`,
    "",
    "Severity: **blocker** = geometry cannot be trusted; **review** = a human should look before the file is used; **info** = recorded property, no action needed. Categories with a count of 0 were checked and not found.",
    "",
    "| Category | Count | Blocker / review / info | Files |",
    "|---|---:|---|---|",
    ...categories.map((c) => `| ${c.category} | ${c.count} | ${c.severities.blocker} / ${c.severities.review} / ${c.severities.info} | ${c.files.length > 14 ? `${c.files.length} files` : c.files.join(", ") || "—"} |`),
    "",
    ...[...byCat.entries()].flatMap(([c, list]) => [`## ${c} (${list.length})`, "", ...list.map((a) => `- **${a.id}** [${a.severity}] ${a.message}`), ""]),
  ].join("\n"),
);

// ---- shortlist ---------------------------------------------------------------
const shortlist = buildShortlist(designs, { score, anomalies, correspondence });
writeJson(R("candidate-shortlist.json"), { generatedBy: "scripts/report.ts", note: "Hypotheses for human review only. No benchmark tasks; no claims about model behaviour.", candidates: shortlist });
const byId = new Map(designs.map((d) => [d.id, d]));
const sheetSvg = contactSheetSvg(
  "Gate 0 candidate shortlist (hypotheses for human review)",
  shortlist.map((c) => ({ design: byId.get(c.id)!, caption: `${c.category} · cx ${c.complexity}` })),
);
fs.mkdirSync(PATHS.contactSheets, { recursive: true });
fs.writeFileSync(path.join(PATHS.contactSheets, "candidate-shortlist.svg"), sheetSvg);
fs.writeFileSync(path.join(PATHS.contactSheets, "candidate-shortlist.png"), renderPng(sheetSvg, { fonts: true }));
writeText(
  R("candidate-shortlist.md"),
  [
    "# Candidate shortlist (Gate 0)",
    "",
    `${shortlist.length} structures proposed for human review. Selection is deterministic (packages/corpus-analyzer/src/shortlist.ts). Categories are hypotheses about possible later use; nothing here claims how any model will perform.`,
    "",
    "Eligibility: no review/blocker anomaly, every visible path classified, pixel F1 ≥ 0.99 against the JPG, panel segmentation not low.",
    "",
    "Contact sheet: [contact-sheets/candidate-shortlist.png](contact-sheets/candidate-shortlist.png)",
    "",
    "| # | ID | Potential category | Complexity | Fold lines (crease paths) | Pieces / components | Curves | Panels (conf.) | Why it may be useful | Preview |",
    "|---:|---|---|---:|---|---|---:|---|---|---|",
    ...shortlist.map(
      (c, i) =>
        `| ${i + 1} | ${c.id} | ${c.category} | ${c.complexity} | ${c.creaseLines} (${c.creasePaths}) | ${c.pieces} / ${c.components} | ${c.curves} | ${c.panels} (${c.panelConfidence}) | ${c.why}${c.caveats.length ? `<br>_Caveats: ${c.caveats.join("; ")}_` : ""} | [png](../previews/${c.id}.png) |`,
    ),
  ].join("\n"),
);

// ---- dataset index -----------------------------------------------------------
const anomaliesById = new Map<string, Anomaly[]>();
for (const a of anomalies) (anomaliesById.get(a.id) ?? anomaliesById.set(a.id, []).get(a.id)!).push(a);
const shortlistIds = new Map(shortlist.map((c) => [c.id, c.category]));
writeJson(R("dataset-index.json"), {
  generatedBy: "scripts/report.ts",
  schema: "dielinebench.gate0.dataset-index/1",
  units: "PostScript points (1/72 in), source coordinates; physical scale not verified",
  designs: inventory.records.map((r) => {
    const d = byId.get(r.id);
    const c = correspondence.get(r.id);
    const as = anomaliesById.get(r.id) ?? [];
    return {
      id: r.id,
      epsFile: r.epsFile,
      jpgFile: r.jpgFile,
      epsSha256: r.epsSha256,
      jpgSha256: r.jpgSha256,
      parsed: Boolean(d),
      normalized: d ? `corpus/normalized/${r.id}.json` : null,
      preview: d ? { svg: `corpus/previews/${r.id}.svg`, png: `corpus/previews/${r.id}.png` } : null,
      title: d?.parser.header.title ?? null,
      counts: d
        ? {
            cutPaths: d.cutPaths.length,
            creasePaths: d.creasePaths.length,
            unclassifiedPaths: d.unclassifiedPaths.length,
            foldLines: d.stats!.creaseLineCount,
            pieces: d.stats!.pieceCount,
            components: d.stats!.connectedComponentCount,
            curves: d.stats!.curveSegmentCount,
            panels: d.panels!.panelCandidateCount,
          }
        : null,
      panelSegmentationConfidence: d?.panels!.panelSegmentationConfidence ?? null,
      complexity: d ? score(d) : null,
      jpgCorrespondenceF1: c?.f1 ?? null,
      anomalyCategories: [...new Set(as.map((a) => a.category))].sort(),
      worstSeverity: as.some((a) => a.severity === "blocker") ? "blocker" : as.some((a) => a.severity === "review") ? "review" : as.length ? "info" : "none",
      shortlistCategory: shortlistIds.get(r.id) ?? null,
    };
  }),
});

// ---- Gate 0 summary --------------------------------------------------------------
const scores = designs.map(score).sort((a, b) => a - b);
const pct = (p: number) => scores[Math.min(scores.length - 1, Math.floor(p * scores.length))]!;
const hist = Array.from({ length: 10 }, (_, i) => ({ lo: i * 10, n: scores.filter((v) => v >= i * 10 && (i === 9 ? v <= 100 : v < i * 10 + 10)).length }));
const conf = ["high", "medium", "low", "unavailable"].map((k) => [k, designs.filter((d) => d.panels!.panelSegmentationConfidence === k).length] as const);
const worst = (s: string) => new Set(inventory.records.filter((r) => (anomaliesById.get(r.id) ?? []).some((a) => a.severity === s)).map((r) => r.id)).size;
const usable = inventory.records.filter((r) => !(anomaliesById.get(r.id) ?? []).some((a) => a.severity !== "info")).length;
writeText(
  R("gate-0-report.md"),
  [
    "# Gate 0 report — generated summary",
    "",
    "Generated by `pnpm corpus:report` from the stage outputs. The narrative findings, assumptions and recommendation are in `docs/corpus-notes.md` and `docs/gate-0-method.md`.",
    "",
    "## Corpus",
    "",
    `- EPS files: ${inventory.records.filter((r) => r.epsFile).length} · JPG files: ${inventory.records.filter((r) => r.jpgFile).length} · one-to-one pairs: ${inventory.records.filter((r) => r.paired).length} · inventory ${inventory.passed ? "PASS" : "FAIL"}`,
    `- Parsed: ${parseSummary.parsed} · failed: ${parseSummary.failed} · containers: ${Object.entries(parseSummary.containers).map(([k, v]) => `${k} ${v.length}`).join(", ")}`,
    "",
    "## Line conventions",
    "",
    "| Dash pattern | Files | Paths | By class |",
    "|---|---:|---:|---|",
    ...classification.uniqueDashPatterns.map((d) => `| \`${d.key}\` | ${d.files} | ${d.paths} | ${Object.entries(d.byClass).map(([k, v]) => `${k} ${v}`).join(", ")} |`),
    "",
    "| Stroke width | Files | Paths | By class |",
    "|---|---:|---:|---|",
    ...classification.strokeWidths.map((d) => `| ${d.key} | ${d.files} | ${d.paths} | ${Object.entries(d.byClass).map(([k, v]) => `${k} ${v}`).join(", ")} |`),
    "",
    `- Totals: ${Object.entries(classification.totals).map(([k, v]) => `${k} ${v}`).join(" · ")}`,
    `- Files fully on the solid=cut / [3]=crease convention with no unclassified paths: ${classification.filesFullyConventional.length}`,
    `- Files with a convention or classification flag: ${classification.filesViolatingConvention.length} (${classification.filesViolatingConvention.join(", ")})`,
    `- Files with curves: ${classification.filesWithCurves.length} · multiple cut components: ${classification.filesWithMultipleCutComponents.length} · multiple pieces: ${classification.filesWithMultiplePieces.length}`,
    "",
    "## Panel segmentation confidence",
    "",
    conf.map(([k, v]) => `${k}: ${v}`).join(" · "),
    "",
    "## Complexity distribution (0–100)",
    "",
    `min ${scores[0]} · p10 ${pct(0.1)} · p25 ${pct(0.25)} · median ${pct(0.5)} · p75 ${pct(0.75)} · p90 ${pct(0.9)} · max ${scores.at(-1)}`,
    "",
    "| Band | Designs |",
    "|---|---:|",
    ...hist.map((h) => `| ${h.lo}–${h.lo + 10} | ${h.n} ${"█".repeat(h.n)} |`),
    "",
    "## EPS ↔ JPG correspondence",
    "",
    `F1 ${Object.entries(corr.summary.f1).map(([k, v]) => `${k} ${v}`).join(" · ")} · bands ${Object.entries(corr.summary.bands).map(([k, v]) => `${k}: ${v}`).join(", ")} · size mismatches: ${corr.summary.dimensionMismatches.length}`,
    "",
    "## Anomalies",
    "",
    `${anomalies.length} anomalies in ${new Set(anomalies.map((a) => a.id)).size} files. Files whose worst anomaly is blocker: ${worst("blocker")} · review (no blocker): ${[...new Set(inventory.records.filter((r) => (anomaliesById.get(r.id) ?? []).some((a) => a.severity === "review") && !(anomaliesById.get(r.id) ?? []).some((a) => a.severity === "blocker")).map((r) => r.id))].length} · files with no review/blocker anomaly: ${usable}.`,
    "",
    ...categories.map((c) => `- ${c.category}: ${c.count}`),
    "",
    "## Manual validation sample",
    "",
    ...validation.map((v) => `- ${v.id}: automated invariants ${v.automatedPass}/${v.automatedTotal}, manual checklist ${v.manual} — [report](manual-validation/${v.id}.md)`),
    "",
    "## Contact sheets",
    "",
    ...fs
      .readdirSync(PATHS.contactSheets)
      .filter((f) => f.endsWith(".png"))
      .sort()
      .map((f) => `- [${f}](contact-sheets/${f})`),
    "",
    `## Candidate shortlist (${shortlist.length})`,
    "",
    ...shortlist.map((c) => `- ${c.id} — ${c.category} (complexity ${c.complexity})`),
  ].join("\n"),
);

console.log(`anomalies: ${anomalies.length} in ${new Set(anomalies.map((a) => a.id)).size} files (blocker ${sev("blocker")}, review ${sev("review")}, info ${sev("info")})`);
for (const c of categories) console.log(`  ${c.category}: ${c.count}`);
console.log(`files with no review/blocker anomaly: ${usable}`);
console.log(`shortlist: ${shortlist.length} candidates`);
for (const c of shortlist) console.log(`  ${c.id.padEnd(8)} ${c.category.padEnd(26)} cx ${c.complexity}`);
