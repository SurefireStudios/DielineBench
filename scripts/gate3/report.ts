/**
 * pnpm gate3:report — writes benchmark/results/gate3-pilot5-report.md from the primary runs.
 * Reads recorded artifacts only; makes no request. Interpretation stays at the level of
 * "on this frozen Pilot-5, model X got these frozen requirements right or wrong".
 */
import fs from "node:fs";
import path from "node:path";
import { readJson } from "@dielinebench/corpus-analyzer";
import type { CaseGrade } from "../gate2/grader";
import { metricsFor } from "./evaluate";
import { checkFrozenInputs } from "./frozen";
import { PROVIDERS, type ProviderId } from "./providers";
import { RESULTS_DIR, RunStore } from "./store";

const pct = (x: number | null) => (x === null ? "n/a" : `${(x * 100).toFixed(1)}%`);

export function buildReport(store: RunStore, gate2Sha: string): string {
  const primary = store.primaryRuns();
  const md: string[] = [
    "# Gate 3 · Pilot-5 frontier model evaluation",
    "",
    `Frozen benchmark: \`benchmark/pilot5/pilot5-freeze.json\`, sha256 \`${gate2Sha}\`. One primary request per model and variant; the canonical cases ran before any counterfactual. Metric definitions: \`docs/gate-3-plan.md\` (fixed before any model output).`,
    "",
    "These are results on five frozen cases and six placement counterfactuals. They describe which frozen structural requirements each model got right or wrong here; they do not establish general capabilities.",
    "",
  ];
  const runs = (Object.keys(PROVIDERS) as ProviderId[]).filter((p) => primary[p]).map((p) => ({ p, id: primary[p]!, complete: store.isComplete(primary[p]!) }));
  if (!runs.length) return [...md, "No primary run has been recorded yet."].join("\n") + "\n";

  md.push("## Models and configuration", "", "| Provider | Requested model | Resolved model(s) | Run | Status |", "|---|---|---|---|---|");
  const loaded = runs.map((r) => {
    const run = readJson<{ config: Record<string, unknown> }>(path.join(store.runDir(r.id), "run.json"));
    const arts = [...store.recorded(r.id).values()].map((f) => readJson<Record<string, unknown> & { grade: CaseGrade; caseId: string }>(f));
    return { ...r, run, arts, metrics: metricsFor(store, r.id) };
  });
  for (const r of loaded)
    md.push(`| ${PROVIDERS[r.p].displayName} | \`${PROVIDERS[r.p].model}\` | ${[...new Set(r.arts.map((a) => `\`${a.resolvedModel}\``))].join(", ")} | \`${r.id}\` | ${r.complete ? "complete" : "INCOMPLETE"} (${r.arts.length}/11) |`);
  md.push("");
  for (const r of loaded) md.push(`- **${PROVIDERS[r.p].displayName}:** ${Object.entries(r.run.config).map(([k, v]) => `${k}: ${String(v)}`).join("; ")}`);

  md.push("", "## Canonical Pilot-5", "", "| Metric | " + loaded.map((r) => PROVIDERS[r.p].displayName).join(" | ") + " |", "|---|" + loaded.map(() => "---|").join(""));
  const row = (name: string, f: (m: (typeof loaded)[number]["metrics"]["canonical"]) => string) => md.push(`| ${name} | ${loaded.map((r) => f(r.metrics.canonical)).join(" | ")} |`);
  row("Complete Case Rate (5 cases, equal weight)", (m) => pct(m.completeCaseRate));
  row("Macro Requirement Accuracy (per-case, then averaged)", (m) => pct(m.macroRequirementAccuracy));
  row("Micro Requirement Accuracy (secondary, 41 units)", (m) => `${pct(m.microRequirementAccuracy)} (${m.outcomes.correct}/${m.requirements})`);
  row("False Finding Rate", (m) => pct(m.falseFindingRate));
  row("Miss Rate", (m) => pct(m.missRate));
  row("Strict Format Compliance (diagnostic only)", (m) => pct(m.strictFormatComplianceRate));

  md.push("", "### Per case", "", "| Case | " + loaded.map((r) => PROVIDERS[r.p].displayName).join(" | ") + " |", "|---|" + loaded.map(() => "---|").join(""));
  for (const c of ["DB-P01", "DB-P02", "DB-P03", "DB-P04", "DB-P05"]) {
    md.push(
      `| ${c} | ${loaded
        .map((r) => {
          const g = r.arts.find((a) => a.caseId === c)?.grade;
          return g ? `${g.counts.correct}/${g.requirements.length}${g.complete ? " ✓" : ""}${g.responseStatus === "malformed" ? " (malformed)" : ""}` : "not run";
        })
        .join(" | ")} |`,
    );
  }

  md.push("", "## Placement counterfactual sensitivity", "", "Per pair: followed = share of changed units where the answer changed; correct flip = changed units right on both images; stability = unchanged units answered identically; consistent = correct flip 100% and stability 100%.", "");
  for (const r of loaded) {
    const s = r.metrics.counterfactual;
    md.push(`**${PROVIDERS[r.p].displayName}:** pair consistency ${pct(s.pairConsistencyRate)}, mean followed ${pct(s.meanFollowed)}, mean correct flip ${pct(s.meanCorrectFlip)}, mean stability ${pct(s.meanStability)}; counterfactual cases: complete ${pct(s.counterfactualMetrics.completeCaseRate)}, macro accuracy ${pct(s.counterfactualMetrics.macroRequirementAccuracy)}.`, "");
    md.push("| Pair | Changed units | Followed | Correct flip | Stability | Consistent | CF accuracy |", "|---|---|---|---|---|---|---|");
    for (const p of s.pairs) md.push(`| ${p.caseId} → ${p.counterfactualId} | ${p.changedUnits.join(", ")} | ${pct(p.followed)} | ${pct(p.correctFlip)} | ${pct(p.stability)} | ${p.pairConsistent ? "yes" : "no"} | ${pct(p.counterfactualAccuracy)} |`);
    md.push("");
  }

  md.push("## Latency and tokens", "", "| Provider | Variant | Latency (ms) | Usage | Finish |", "|---|---|---|---|---|");
  for (const r of loaded) for (const a of r.arts) md.push(`| ${r.p} | ${a.caseId} | ${a.latencyMs} | \`${JSON.stringify(a.usage)}\` | ${a.finish} |`);

  md.push("", "## Every failed requirement", "", "Exact frozen graded units that were not correct (missing and invalid answers included).", "");
  for (const r of loaded) {
    md.push(`### ${PROVIDERS[r.p].displayName}`, "");
    const fails = r.arts.flatMap((a) => a.grade.requirements.filter((q) => q.outcome !== "correct").map((q) => `| ${a.caseId} | \`${q.id}\` | ${q.outcome} | \`${JSON.stringify(q.given)}\` | \`${JSON.stringify(q.expected)}\` |`));
    md.push(fails.length ? ["| Variant | Unit | Outcome | Given | Expected |", "|---|---|---|---|---|", ...fails].join("\n") : "None.", "");
  }

  md.push("## Raw responses", "");
  for (const r of loaded) for (const a of r.arts) md.push(`- ${r.p} ${a.caseId}: \`benchmark/results/runs/${r.id}/${(a.rawResponse as { file: string }).file}\` (sha256 \`${(a.rawResponse as { sha256: string }).sha256}\`)`);
  return md.join("\n") + "\n";
}

if (process.argv[1] && /report\.ts$/.test(process.argv[1])) {
  const frozen = checkFrozenInputs();
  const text = buildReport(new RunStore(), frozen.gate2.sha256);
  fs.writeFileSync(path.join(RESULTS_DIR, "gate3-pilot5-report.md"), text);
  console.log(`wrote benchmark/results/gate3-pilot5-report.md`);
}
