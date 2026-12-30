/**
 * pnpm gate3b:report — writes benchmark/results/gate3b/gate3b-astra-report.md from the Gate 3B primary run.
 * Reads recorded artifacts only; makes no request. Reported separately from the frozen Gate 3 results.
 */
import fs from "node:fs";
import path from "node:path";
import { readJson } from "@dielinebench/corpus-analyzer";
import type { CaseGrade } from "../gate2/grader";
import { metricsFor } from "../gate3/evaluate";
import { RunStore } from "../gate3/store";
import { ASTRA } from "./astra";
import { checkAllFrozen, GATE3B_RESULTS_DIR } from "./evaluate";

const pct = (x: number | null) => (x === null ? "n/a" : `${(x * 100).toFixed(1)}%`);

export const SATURATION_STATEMENT =
  "Pilot-5 is saturated across all tested frontier models. It validates the evaluation pipeline and demonstrates that the tested 2D structural-reading tasks are within current frontier capability, but it does not expose a frontier failure.";

export function buildGate3bReport(store: RunStore, frozen: { gate2: string; gate3: string }): string {
  const md = [
    "# Gate 3B — GPT-6 Astra Supplemental Frontier Check",
    "",
    `**Chronology.** This check ran after the original three-model Gate 3 evaluation (Claude Opus 5.5, GPT-5.6 Sol, Gemini 4 Argon) was completed and frozen in \`benchmark/results/gate3-freeze.json\` (sha256 \`${frozen.gate3}\`). It is a separate, supplemental run. It is not part of the original primary experiment, and it is not merged into the original report.`,
    "",
    `**Inputs.** Frozen Pilot-5 (\`benchmark/pilot5/pilot5-freeze.json\`, sha256 \`${frozen.gate2}\`): the same five canonical prompts and images, then the same six counterfactuals, the same frozen grader and gold answers, and the same metric definitions (\`docs/gate-3-plan.md\`). Protocol and settings: \`docs/gate-3b-plan.md\`.`,
    "",
  ];
  const id = store.primaryRuns().openai;
  if (!id) return [...md, "No Gate 3B primary run has been recorded yet."].join("\n") + "\n";
  const arts = [...store.recorded(id).values()].map((f) => readJson<Record<string, unknown> & { grade: CaseGrade; caseId: string }>(f));
  const m = metricsFor(store, id);
  const c = m.canonical;
  const s = m.counterfactual;
  md.push(
    "## Model and configuration",
    "",
    `- Run: \`${id}\` (${store.isComplete(id) ? "complete" : "INCOMPLETE"}, ${arts.length}/11 responses)`,
    `- Requested model: \`${ASTRA.model}\`; resolved: ${[...new Set(arts.map((a) => `\`${a.resolvedModel}\``))].join(", ")}`,
    `- ${Object.entries(ASTRA.config).map(([k, v]) => `${k}: ${String(v)}`).join("; ")}`,
    "",
    "## Canonical Pilot-5",
    "",
    "| Metric | GPT-6 Astra |",
    "|---|---|",
    `| Complete Case Rate (5 cases, equal weight) | ${pct(c.completeCaseRate)} |`,
    `| Macro Requirement Accuracy | ${pct(c.macroRequirementAccuracy)} |`,
    `| Micro Requirement Accuracy (secondary) | ${pct(c.microRequirementAccuracy)} (${c.outcomes.correct}/${c.requirements}) |`,
    `| False Finding Rate | ${pct(c.falseFindingRate)} |`,
    `| Miss Rate | ${pct(c.missRate)} |`,
    `| Strict Format Compliance (diagnostic only) | ${pct(c.strictFormatComplianceRate)} |`,
    "",
    "| Case | Result |",
    "|---|---|",
    ...["DB-P01", "DB-P02", "DB-P03", "DB-P04", "DB-P05"].map((v) => {
      const g = arts.find((a) => a.caseId === v)?.grade;
      return `| ${v} | ${g ? `${g.counts.correct}/${g.requirements.length}${g.complete ? " ✓" : ""}` : "not run"} |`;
    }),
    "",
    "## Placement counterfactual sensitivity",
    "",
    `Pair consistency ${pct(s.pairConsistencyRate)}, mean followed ${pct(s.meanFollowed)}, mean correct flip ${pct(s.meanCorrectFlip)}, mean stability ${pct(s.meanStability)}; counterfactual cases: complete ${pct(s.counterfactualMetrics.completeCaseRate)}, macro accuracy ${pct(s.counterfactualMetrics.macroRequirementAccuracy)}.`,
    "",
    "| Pair | Changed units | Followed | Correct flip | Stability | Consistent | CF accuracy |",
    "|---|---|---|---|---|---|---|",
    ...s.pairs.map((p) => `| ${p.caseId} → ${p.counterfactualId} | ${p.changedUnits.join(", ")} | ${pct(p.followed)} | ${pct(p.correctFlip)} | ${pct(p.stability)} | ${p.pairConsistent ? "yes" : "no"} | ${pct(p.counterfactualAccuracy)} |`),
    "",
    "## Latency and tokens",
    "",
    "| Variant | Latency (ms) | Usage | Finish |",
    "|---|---|---|---|",
    ...arts.map((a) => `| ${a.caseId} | ${a.latencyMs} | \`${JSON.stringify(a.usage)}\` | ${a.finish} |`),
    "",
  );
  const attempts = path.join(store.runDir(id), "attempts");
  const failed = fs.existsSync(attempts) ? fs.readdirSync(attempts).length : 0;
  md.push(`Failed attempts logged before a model response (infrastructure, not scored): ${failed}.`, "");
  const fails = arts.flatMap((a) => a.grade.requirements.filter((q) => q.outcome !== "correct").map((q) => `| ${a.caseId} | \`${q.id}\` | ${q.outcome} | \`${JSON.stringify(q.given)}\` | \`${JSON.stringify(q.expected)}\` |`));
  md.push("## Every failed requirement", "", fails.length ? ["| Variant | Unit | Outcome | Given | Expected |", "|---|---|---|---|---|", ...fails].join("\n") : "None.", "");
  md.push("## Raw responses", "", ...arts.map((a) => `- ${a.caseId}: \`benchmark/results/gate3b/runs/${id}/${(a.rawResponse as { file: string }).file}\` (sha256 \`${(a.rawResponse as { sha256: string }).sha256}\`)`), "");
  const perfect = store.isComplete(id) && arts.length === 11 && arts.every((a) => a.grade.complete);
  md.push(
    "## Interpretation",
    "",
    perfect
      ? SATURATION_STATEMENT
      : "GPT-6 Astra did not answer every frozen requirement correctly; the failed units are listed above. This describes these frozen cases only.",
    "",
  );
  return md.join("\n") + "\n";
}

if (process.argv[1] && /gate3b[\\/]report\.ts$/.test(process.argv[1])) {
  const f = checkAllFrozen();
  fs.writeFileSync(path.join(GATE3B_RESULTS_DIR, "gate3b-astra-report.md"), buildGate3bReport(new RunStore(GATE3B_RESULTS_DIR), { gate2: f.gate2.sha256, gate3: f.gate3.sha256 }));
  console.log("wrote benchmark/results/gate3b/gate3b-astra-report.md");
}
