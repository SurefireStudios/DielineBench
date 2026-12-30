/**
 * `pnpm gate5:results` — the final results, written once the runs exist:
 *
 *   benchmark/heldout/final/final-results.json      every metric, per model and per trial
 *   benchmark/heldout/final/final-results.md        the same, for reading
 *   benchmark/heldout/final/final-transcripts.md    each task's prompt and, per model, a failing reply where there is one
 *
 * `pnpm gate5:results --freeze` then hashes every run file and the reports into
 * benchmark/heldout/final/final-results-freeze.json, once, and `--check` verifies it. The aggregate is never shown
 * without the per-task and per-structure results. Reads the frozen key and the runs; writes nothing else.
 */
import fs from "node:fs";
import path from "node:path";
import { readJson, stableJson } from "@dielinebench/corpus-analyzer";
import { hashFile, relPath } from "../gate2/common";
import { FIRST_MODEL, Gate4bStore, MODEL_KEYS, MODELS, type ModelKey } from "../gate4b/evaluate";
import { FINAL_DIR } from "./common";
import { finalMetricsFor, trialStore } from "./evaluate";
import { FINAL_RESULTS_DIR, loadFinalKey, verifyFinalFreeze } from "./final-set";
import type { Grade } from "./grade";
import { summariseTrials, TRIALS, type FinalKeyTask, type FinalMetrics } from "./metrics";

export const FINAL_RESULTS_JSON = path.join(FINAL_DIR, "final-results.json");
export const FINAL_RESULTS_MD = path.join(FINAL_DIR, "final-results.md");
export const FINAL_TRANSCRIPTS_MD = path.join(FINAL_DIR, "final-transcripts.md");
export const FINAL_RESULTS_FREEZE = path.join(FINAL_DIR, "final-results-freeze.json");
const DIRS = ["up", "right", "down", "left"] as const;
const ORDER: ModelKey[] = [FIRST_MODEL, ...MODEL_KEYS.filter((m) => m !== FIRST_MODEL)];

/**
 * List prices in USD per million tokens, noted on 2026-11-06, for the cost estimate only. Claude's is from Anthropic's
 * documentation. Astra's and Argon's come from secondary sources, and Argon's is the introductory rate to November 30.
 * No source stated Sol's price; it is inferred from a comparison with Astra. The provider's bill is the real figure.
 */
const LIST_PRICE: Record<ModelKey, { input: number; output: number }> = { astra: { input: 10, output: 50 }, anthropic: { input: 4, output: 20 }, openai: { input: 4, output: 20 }, google: { input: 2, output: 10 } };

/** What a model's runs cost and which failures were not the model's. Infrastructure failures never count as wrong answers. */
export interface RunRecord {
  resolvedModels: string[];
  requests: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  medianLatencyMs: number;
  totalLatencyMs: number;
  infrastructureFailures: number;
  firstRequest: string | null;
  lastRequest: string | null;
}
export interface TrialResult {
  trial: number;
  runId: string | null;
  complete: boolean;
  metrics: FinalMetrics | null;
}
export interface ModelResult {
  model: ModelKey;
  displayName: string;
  settings: string;
  /** Every trial is complete. */
  complete: boolean;
  trials: TrialResult[];
  /** Trial 1, the primary run. */
  primary: TrialResult;
  summary: ReturnType<typeof summariseTrials> | null;
  record: RunRecord | null;
}
/** What a task asks of the reader, from its task.json. */
export interface TaskNote {
  taskId: string;
  view: string;
  hingesFromAnchor: number;
}

const count = (v: unknown) => (typeof v === "number" ? v : 0);

export function runRecord(model: ModelKey, runs: readonly { store: Gate4bStore; id: string }[]): RunRecord {
  const rows = runs.flatMap(({ store, id }) => [...store.recorded(id).values()].map((f) => readJson<{ resolvedModel: string | null; latencyMs: number; requestTimestamp: string; usage: Record<string, unknown> | null }>(f)));
  const latencies = rows.map((r) => r.latencyMs).sort((a, b) => a - b);
  const times = rows.map((r) => r.requestTimestamp).sort();
  const inputTokens = rows.reduce((s, r) => s + count(r.usage?.input_tokens) + count(r.usage?.promptTokenCount), 0);
  const outputTokens = rows.reduce((s, r) => s + count(r.usage?.output_tokens) + count(r.usage?.candidatesTokenCount) + count(r.usage?.thoughtsTokenCount), 0);
  return {
    resolvedModels: [...new Set(rows.flatMap((r) => (r.resolvedModel ? [r.resolvedModel] : [])))],
    requests: rows.length,
    inputTokens,
    outputTokens,
    estimatedCostUsd: (inputTokens * LIST_PRICE[model].input + outputTokens * LIST_PRICE[model].output) / 1e6,
    medianLatencyMs: latencies[Math.floor(latencies.length / 2)] ?? 0,
    totalLatencyMs: latencies.reduce((s, l) => s + l, 0),
    infrastructureFailures: runs.reduce((s, { store, id }) => {
      const attempts = path.join(store.runDir(id), "attempts");
      return s + (fs.existsSync(attempts) ? fs.readdirSync(attempts).length : 0);
    }, 0),
    firstRequest: times[0] ?? null,
    lastRequest: times[times.length - 1] ?? null,
  };
}

export function finalResults(root: Gate4bStore, key: readonly FinalKeyTask[]): ModelResult[] {
  return ORDER.map((model) => {
    const { spec } = MODELS[model];
    const stores = Array.from({ length: TRIALS }, (_, i) => trialStore(root, i + 1));
    const trials = stores.map((store, i): TrialResult => {
      const id = store.primaryRuns()[model] ?? null;
      return { trial: i + 1, runId: id, complete: !!id && store.isComplete(id), metrics: id ? finalMetricsFor(store, id, key) : null };
    });
    const started = trials.filter((t) => t.metrics);
    return {
      model,
      displayName: spec.displayName,
      settings: `${spec.model}, effort ${String(spec.config.effort)}, provider default sampling`,
      complete: trials.every((t) => t.complete),
      trials,
      primary: trials[0]!,
      summary: started.length ? summariseTrials(key, started.map((t) => t.metrics!)) : null,
      record: started.length ? runRecord(model, started.map((t) => ({ store: stores[t.trial - 1]!, id: t.runId! }))) : null,
    };
  });
}

const share = (c: { correct: number; total: number }) => `${Math.round((100 * c.correct) / c.total)}% (${c.correct}/${c.total})`;
const day = (t: string | null) => t?.slice(0, 10) ?? "n/a";

/** One sentence on what makes a task hard, written from its view and fold count, not from any result. */
function whyHard(t: FinalKeyTask, n: TaskNote): string {
  const folds = `${n.hingesFromAnchor} fold${n.hingesFromAnchor === 1 ? "" : "s"} from the panels the prompt fixes.`;
  const view = n.view === "below" ? "Seen from underneath, so the reader turns the view over as well as following the folds." : n.view === "inside" ? "The panel goes over a wall top and is read from inside the tray." : "Read from outside the box.";
  return `${folds} ${view}${t.pair ? ` Logo pair with ${t.pair}: the same panel, the logo turned the other way on the sheet.` : ""}`;
}

export function resultsMarkdown(results: readonly ModelResult[], key: readonly FinalKeyTask[], freezeSha256: string, notes: readonly TaskNote[] = []): string {
  const done = results.filter((r) => r.summary);
  const primaries = results.filter((r) => r.primary.metrics);
  const pending = results.filter((r) => !r.primary.complete).map((r) => r.displayName);
  const short = results.filter((r) => r.primary.complete && !r.complete).map((r) => r.displayName);
  const structures = [...new Set(key.map((t) => t.designId))];
  const out = ["# DielineBench — final held-out results", "", "Capability: Physical Orientation Reasoning. Generated by `pnpm gate5:results` from the recorded runs.", "", `Final benchmark freeze: \`${freezeSha256}\`.`, ""];
  out.push("The gold answers come from fold records the owner confirmed from software pictures. No physical sample of either held-out structure was made.", "");
  if (pending.length) out.push(`**Incomplete: no finished primary run yet for ${pending.join(", ")}.**`, "");
  if (short.length) out.push(`**Incomplete: not all ${TRIALS} trials are finished for ${short.join(", ")}.**`, "");
  out.push(`Primary metric: Held-Out Physical Orientation Accuracy, correct out of ${key.length} in trial 1. Each task was asked ${TRIALS} times per model, a number fixed before any request; every trial is reported and none was replaced.`, "");
  out.push(`| Model (version, settings) | Trials per task | Pass rate | pass^${TRIALS} | Correct / ${key.length} by trial | ${structures.join(" | ")} | Estimated cost, all trials |`, `|---|---|---|---|---|${structures.map(() => "---").join("|")}|---|`);
  for (const r of done) {
    const s = r.summary!;
    out.push(`| ${r.displayName}${r.complete ? "" : " (unfinished)"} (${r.settings}) | ${s.trials} | ${share(s.passRate)} | ${share(s.passAll)} | ${s.correctPerTrial.join(", ")} | ${structures.map((d) => share(s.byStructure[d]!)).join(" | ")} | about $${r.record!.estimatedCostUsd.toFixed(2)} |`);
  }
  out.push("", `Pass rate: correct answers over all attempts. pass^${TRIALS}: tasks answered correctly in every trial. Cost is estimated from recorded tokens at list prices.`);
  out.push("", "## Primary run (trial 1)", "", `| Run | Correct / ${key.length} | Complete held-out set | ${structures.join(" | ")} | Appearance pair exact | Flat-direction answers | Invalid | Strict format |`, `|---|---|---|${structures.map(() => "---").join("|")}|---|---|---|---|`);
  for (const r of primaries) {
    const m = r.primary.metrics!;
    out.push(`| ${r.displayName}${r.primary.complete ? "" : " (unfinished)"} | ${m.primary.correct}/${m.primary.total} | ${m.completeSet ? "yes" : "no"} | ${structures.map((s) => `${m.byStructure[s]!.correct}/${m.byStructure[s]!.total}`).join(" | ")} | ${m.pairExactMatch === null ? "n/a" : m.pairExactMatch ? "yes" : "no"} | ${m.flatAppearanceDiagnostic.answeredFlatDirection}/${m.flatAppearanceDiagnostic.eligible} | ${m.formatting.invalid.length} | ${m.formatting.strict}/${m.primary.total} |`);
  }
  out.push("", "Flat-direction answers: how often the answer was the way the artwork points on the flat sheet, as if folding did not move it. It is a diagnostic, not a score.");
  if (notes.length) {
    out.push("", "## Tasks", "", "| Task | Structure | Panel | Type | Flat direction | Correct answer | Why it is hard |", "|---|---|---|---|---|---|---|");
    for (const t of key) out.push(`| ${t.taskId} | ${t.designId} | ${t.panel} | ${t.type === "orientation" ? "arrow" : "logo pair"} | ${t.flatDirection} | ${t.gold} | ${whyHard(t, notes.find((n) => n.taskId === t.taskId)!)} |`);
  }
  out.push("", "## Per task", "", `Each cell: correct answers out of the trials run, then the answers given.`, "", `| Task | Structure | Panel | Type | Gold | ${done.map((r) => r.displayName).join(" | ")} |`, `|---|---|---|---|---|${done.map(() => "---").join("|")}|`);
  for (const t of key) {
    const cells = done.map((r) => {
      const row = r.summary!.perTask.find((x) => x.taskId === t.taskId)!;
      const tally = [...new Set(row.answers)].map((a) => `${a} ×${row.answers.filter((x) => x === a).length}`);
      return `${row.correct}/${row.of}: ${tally.join(", ")}`;
    });
    out.push(`| ${t.taskId} | ${t.designId} | ${t.panel} | ${t.type === "orientation" ? "arrow" : "logo pair"} | ${t.gold} | ${cells.join(" | ")} |`);
  }
  out.push("", "## Run record", "", "| Model | Resolved model | Run dates | Requests | Input tokens | Output tokens | Median latency | Total request time | Infrastructure failures | Appearance pair exact | Flat-direction answers | Invalid |", "|---|---|---|---|---|---|---|---|---|---|---|---|");
  for (const r of done) {
    const c = r.record!;
    const s = r.summary!;
    out.push(`| ${r.displayName} | ${c.resolvedModels.join(", ") || "not reported"} | ${day(c.firstRequest)} to ${day(c.lastRequest)} | ${c.requests} | ${c.inputTokens} | ${c.outputTokens} | ${(c.medianLatencyMs / 1000).toFixed(1)} s | ${(c.totalLatencyMs / 60000).toFixed(0)} min | ${c.infrastructureFailures} | ${s.pairExactTrials}/${s.trials} trials | ${s.flatAppearance.answeredFlatDirection}/${s.flatAppearance.eligible} | ${s.invalid} |`);
  }
  out.push("", "Infrastructure failures are failed HTTP attempts, such as 429 or 503. They are logged apart from answers and are never graded.");
  out.push("", "## Direction confusion, all trials (rows: gold; columns: answer)", "");
  for (const r of done) {
    const c = r.summary!.confusionGoldByAnswer;
    out.push(`**${r.displayName}**`, "", `| Gold | ${DIRS.join(" | ")} | invalid | not answered |`, `|---|${DIRS.map(() => "---").join("|")}|---|---|`);
    for (const g of DIRS) out.push(`| ${g} | ${DIRS.map((a) => c[g]![a]).join(" | ")} | ${c[g]!.invalid} | ${c[g]!["not answered"]} |`);
    out.push("");
  }
  return out.join("\n");
}

/** Each task's prompt and, per model, the first failing reply, or the first reply if the model never failed that task. */
export function transcriptsMarkdown(root: Gate4bStore, results: readonly ModelResult[], key: readonly FinalKeyTask[], promptOf: (taskId: string) => string): string {
  const out = ["# DielineBench — representative transcripts", "", "Generated by `pnpm gate5:results`. Every request and raw reply is in `results/`. Hidden reasoning is never requested, so this is all the text each model returned.", ""];
  for (const t of key) {
    out.push(`## ${t.taskId}: ${t.designId}, panel ${t.panel}`, "", `Correct answer: **${t.gold}**. On the flat sheet the artwork points ${t.flatDirection}.`, "", "Prompt, sent with the image in `tasks/" + t.taskId + "/model/image.png`:", "", "````text", promptOf(t.taskId).trim(), "````", "");
    for (const r of results) {
      const replies = r.trials.flatMap((tr) => {
        if (!tr.runId) return [];
        const f = trialStore(root, tr.trial).recorded(tr.runId).get(t.taskId);
        return f ? [{ trial: tr.trial, a: readJson<{ visibleText: string; grade: Grade }>(f) }] : [];
      });
      if (!replies.length) continue;
      const shown = replies.find((x) => !x.a.grade.correct) ?? replies[0]!;
      out.push(`### ${r.displayName}: ${replies.filter((x) => x.a.grade.correct).length}/${replies.length} correct (${replies.map((x) => x.a.grade.answer ?? "invalid").join(", ")})`, "", `Trial ${shown.trial}, read as **${shown.a.grade.answer ?? "invalid"}** by the \`${shown.a.grade.rule}\` rule, ${shown.a.grade.correct ? "correct" : "wrong"}:`, "", "````text", shown.a.visibleText.trim(), "````", "");
    }
  }
  return out.join("\n");
}

const listFiles = (dir: string): string[] => (fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? listFiles(path.join(dir, d.name)) : [path.join(dir, d.name)])).sort() : []);

function main() {
  const v = verifyFinalFreeze();
  if (!v || v.mismatches.length) throw new Error("the final freeze does not exist or does not verify");
  if (process.argv.includes("--check")) {
    const f = readJson<{ files: { path: string; sha256: string }[] }>(FINAL_RESULTS_FREEZE);
    const bad = f.files.filter((e) => hashFile(path.resolve(e.path)) !== e.sha256).map((e) => e.path);
    console.log(`final results freeze sha256 ${hashFile(FINAL_RESULTS_FREEZE)}: ${f.files.length - bad.length}/${f.files.length} files match`);
    if (bad.length) process.exitCode = 1;
    return;
  }
  if (fs.existsSync(FINAL_RESULTS_FREEZE)) throw new Error(`${relPath(FINAL_RESULTS_FREEZE)} exists: the final results are frozen and are never rewritten`);
  const key = loadFinalKey();
  const root = new Gate4bStore(FINAL_RESULTS_DIR);
  const results = finalResults(root, key);
  if (process.argv.includes("--freeze")) {
    const open = results.filter((r) => !r.complete).map((r) => r.model);
    if (open.length) throw new Error(`not all ${TRIALS} trials are complete for ${open.join(", ")}`);
    const files = [...listFiles(FINAL_RESULTS_DIR), FINAL_RESULTS_JSON, FINAL_RESULTS_MD, FINAL_TRANSCRIPTS_MD].map((f) => ({ path: relPath(f), sha256: hashFile(f) }));
    fs.writeFileSync(FINAL_RESULTS_FREEZE, stableJson({ schemaVersion: "dielinebench.gate5.results-freeze/2", status: "frozen", finalFreezeSha256: v.sha256, trials: TRIALS, runs: Object.fromEntries(results.map((r) => [r.model, r.trials.map((t) => t.runId)])), files }), { flag: "wx" });
    console.log(`wrote ${relPath(FINAL_RESULTS_FREEZE)}, sha256 ${hashFile(FINAL_RESULTS_FREEZE)}`);
    return;
  }
  const taskFile = (id: string) => path.join(FINAL_DIR, "tasks", id);
  const notes = key.map((t) => ({ taskId: t.taskId, ...readJson<Omit<TaskNote, "taskId">>(path.join(taskFile(t.taskId), "task.json")) }));
  fs.writeFileSync(FINAL_RESULTS_JSON, stableJson({ schemaVersion: "dielinebench.gate5.results/2", finalFreezeSha256: v.sha256, trials: TRIALS, results }));
  fs.writeFileSync(FINAL_RESULTS_MD, resultsMarkdown(results, key, v.sha256, notes));
  fs.writeFileSync(FINAL_TRANSCRIPTS_MD, transcriptsMarkdown(root, results, key, (id) => fs.readFileSync(path.join(taskFile(id), "model/prompt.txt"), "utf8")));
  for (const r of results) console.log(`${r.displayName}: ${r.summary ? `${r.summary.passRate.correct}/${r.summary.passRate.total} across ${r.summary.trials} trials${r.complete ? "" : " (unfinished)"}` : "no run"}`);
  console.log(`wrote ${relPath(FINAL_RESULTS_MD)}`);
}

if (process.argv[1] && /gate5[\\/]results\.ts$/.test(process.argv[1])) {
  try {
    main();
  } catch (e) {
    console.error(`${(e as Error).name}: ${(e as Error).message}`);
    process.exitCode = 1;
  }
}
