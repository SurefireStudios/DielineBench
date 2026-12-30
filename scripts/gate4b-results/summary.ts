/**
 * `pnpm gate4b:results` — Gate 4B results across models, from the immutable primary runs. Reads only; never writes
 * a run. Writes benchmark/gate4b/gate4b-results.{json,md}.
 *
 * For every model with a complete primary run it reports:
 *  - the frozen metrics exactly as recorded in the run manifest (frozen grader, all 47 tasks);
 *  - the owner-approved first-line reading (defect D2, task-flags.json), regraded from the recorded visible text;
 *  - the D1-flagged tasks marked, and adjacency also shown with them set aside (secondary view).
 * Kept outside scripts/gate4b so the frozen Gate 4B code and its freeze are untouched.
 */
import fs from "node:fs";
import path from "node:path";
import { readJson, stableJson } from "@dielinebench/corpus-analyzer";
import { GATE4B_DIR, RESULTS_DIR } from "../gate4b/common";
import { MODEL_KEYS, MODELS, type ModelKey } from "../gate4b/evaluate";
import { loadAnswerKey } from "../gate4b/frozen-set";
import { normalise, parseAnswer, type Grade } from "../gate4b/grade";
import { computeMetrics, type AnswerKey, type ResultRow } from "../gate4b/metrics";

export const FLAGS_FILE = path.join(GATE4B_DIR, "task-flags.json");

/**
 * D2 first-line reading: the frozen parse when it found an answer; otherwise the first non-empty line if it is an
 * answer word and no other line is a different answer word.
 */
export function firstLineReading(text: string, choices: readonly string[]): { answer: string | null; rule: "frozen" | "first-line" | "unparsed" } {
  const frozen = parseAnswer(text, choices);
  if (frozen.answer) return { answer: frozen.answer, rule: "frozen" };
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map(normalise);
  const first = lines[0];
  if (!first || !choices.includes(first)) return { answer: null, rule: "unparsed" };
  if (lines.slice(1).some((l) => choices.includes(l) && l !== first)) return { answer: null, rule: "unparsed" };
  return { answer: first, rule: "first-line" };
}

interface Artifact {
  taskId: string;
  visibleText: string;
  grade: Grade;
  resolvedModel: string | null;
  usage: Record<string, unknown> | null;
  latencyMs: number;
}

/** Adjacency over the tasks not flagged D1. */
function adjacencyWithout(key: AnswerKey, rows: ResultRow[], flagged: string[]) {
  const adj = key.tasks.filter((t) => t.type === "emergent-adjacency" && !flagged.includes(t.taskId));
  const ok = (id: string) => rows.find((r) => r.taskId === id)?.correct === true;
  const part = (g: string) => {
    const ts = adj.filter((t) => t.gold === g);
    return { correct: ts.filter((t) => ok(t.taskId)).length, total: ts.length };
  };
  const yes = part("yes");
  const no = part("no");
  return { label: "secondary view: D1-flagged tasks set aside", accuracy: { correct: yes.correct + no.correct, total: yes.total + no.total }, yesRecall: yes, noRecall: no, balancedAccuracy: Math.round(((yes.correct / yes.total + no.correct / no.total) / 2) * 10000) / 10000 };
}

export function buildResults() {
  const key = loadAnswerKey();
  const flags = readJson<{ flags: { defect: string; taskIds: string[] }[] }>(FLAGS_FILE);
  const d1 = flags.flags.find((f) => f.defect === "D1")!.taskIds;
  const primary = fs.existsSync(path.join(RESULTS_DIR, "primary-runs.json")) ? readJson<Partial<Record<ModelKey, string>>>(path.join(RESULTS_DIR, "primary-runs.json")) : {};
  const models = MODEL_KEYS.filter((m) => primary[m] && fs.existsSync(path.join(RESULTS_DIR, "runs", primary[m]!, "run-manifest.json"))).map((m) => {
    const dir = path.join(RESULTS_DIR, "runs", primary[m]!);
    const manifest = readJson<{ status: string; metrics: ReturnType<typeof computeMetrics> }>(path.join(dir, "run-manifest.json"));
    const arts = fs.readdirSync(path.join(dir, "requests")).sort().map((f) => readJson<Artifact>(path.join(dir, "requests", f)));
    const secondary = arts.map((a) => {
      const t = key.tasks.find((x) => x.taskId === a.taskId)!;
      const r = firstLineReading(a.visibleText, t.choices);
      return { taskId: a.taskId, answer: r.answer, correct: r.answer === t.gold, rule: r.rule };
    });
    const frozenRows: ResultRow[] = arts.map((a) => ({ taskId: a.taskId, answer: a.grade.answer, correct: a.grade.correct }));
    return {
      model: m,
      displayName: MODELS[m].spec.displayName,
      runId: primary[m]!,
      status: manifest.status,
      responses: arts.length,
      strictFormat: arts.filter((a) => a.grade.strictFormat).length,
      frozen: manifest.metrics,
      firstLine: { ...computeMetrics(key, secondary), readBy: Object.fromEntries(["frozen", "first-line", "unparsed"].map((k) => [k, secondary.filter((s) => s.rule === k).length])) },
      adjacencyWithoutD1: { frozen: adjacencyWithout(key, frozenRows, d1), firstLine: adjacencyWithout(key, secondary, d1) },
      tasks: key.tasks.map((t) => {
        const a = arts.find((x) => x.taskId === t.taskId);
        const s = secondary.find((x) => x.taskId === t.taskId);
        return { taskId: t.taskId, gold: t.gold, frozenAnswer: a?.grade.answer ?? null, frozenCorrect: a?.grade.correct ?? false, firstLineAnswer: s?.answer ?? null, firstLineCorrect: s?.correct ?? false, flag: d1.includes(t.taskId) ? "D1 underdetermined" : null };
      }),
    };
  });
  return { key, d1, models };
}

const pct = (x: { correct: number; total: number }) => `${x.correct}/${x.total}`;

export function resultsMarkdown(r: ReturnType<typeof buildResults>): string {
  const M = r.models;
  const row = (label: string, f: (m: (typeof M)[number]) => string) => `| ${label} | ${M.map(f).join(" | ")} |`;
  const both = (a: { correct: number; total: number }, b: { correct: number; total: number }) => (a.correct === b.correct ? pct(a) : `${pct(a)} → ${pct(b)}`);
  const L = [
    "# Gate 4B — development results by model",
    "",
    "Generated by `pnpm gate4b:results` from each model's immutable primary run. Development set only (three structures); no general claim follows.",
    "",
    "Each cell shows **frozen grader → first-line reading** where they differ (defect D2, owner-approved secondary reading; frozen scores stay the record). Tasks flagged D1 (two SPD386B adjacency questions the flat dieline does not determine) are included in every frozen number.",
    "",
    `| Metric | ${M.map((m) => m.displayName).join(" | ")} |`,
    `|---|${M.map(() => "---").join("|")}|`,
    row("Responses (bare-word format)", (m) => `${m.responses} (${m.strictFormat})`),
    row("**Overall / 47**", (m) => both(m.frozen.overall, m.firstLine.overall)),
    row("Orientation / 13", (m) => both(m.frozen.byType.orientation, m.firstLine.byType.orientation)),
    row("Appearance bias / 16", (m) => both(m.frozen.byType["appearance-bias"], m.firstLine.byType["appearance-bias"])),
    row("**Appearance pairs / 8**", (m) => both(m.frozen.appearanceBias.pairExactMatch, m.firstLine.appearanceBias.pairExactMatch)),
    row("Adjacency / 18", (m) => both(m.frozen.emergentAdjacency.accuracy, m.firstLine.emergentAdjacency.accuracy)),
    row("Adjacency yes / no recall", (m) => `${pct(m.frozen.emergentAdjacency.yesRecall)}, ${pct(m.frozen.emergentAdjacency.noRecall)} → ${pct(m.firstLine.emergentAdjacency.yesRecall)}, ${pct(m.firstLine.emergentAdjacency.noRecall)}`),
    row("Adjacency without D1 / 16 (secondary)", (m) => both(m.adjacencyWithoutD1.frozen.accuracy, m.adjacencyWithoutD1.firstLine.accuracy)),
    row("SPD082 / 21", (m) => both(m.frozen.byStructure.SPD082!.all, m.firstLine.byStructure.SPD082!.all)),
    row("SPD386B / 2 (both D1)", (m) => both(m.frozen.byStructure.SPD386B!.all, m.firstLine.byStructure.SPD386B!.all)),
    row("SPD190 / 24", (m) => both(m.frozen.byStructure.SPD190!.all, m.firstLine.byStructure.SPD190!.all)),
    row("Flat-direction diagnostic, orientation", (m) => `${m.firstLine.orientation.flatAppearanceDiagnostic.answeredFlatDirection}/${m.firstLine.orientation.flatAppearanceDiagnostic.eligible}`),
    row("Flat-direction diagnostic, appearance", (m) => `${m.firstLine.appearanceBias.flatAppearanceDiagnostic.answeredFlatDirection}/${m.firstLine.appearanceBias.flatAppearanceDiagnostic.eligible}`),
    "",
    "Diagnostics use the first-line reading; they are not scores.",
    "",
    "## Appearance pairs (first-line reading)",
    "",
    `| Pair | ${M.map((m) => m.displayName).join(" | ")} |`,
    `|---|${M.map(() => "---").join("|")}|`,
    ...r.key.pairs.map((p) => `| ${p.pairId} (${p.panel}) | ${M.map((m) => { const x = m.firstLine.appearanceBias.pairs.find((q) => q.pairId === p.pairId)!; return x.pass ? "pass" : `**fail** (${x.uprightOnSheet.answer ?? "–"}/${x.correctedOnSheet.answer ?? "–"} vs ${x.uprightOnSheet.gold}/${x.correctedOnSheet.gold})`; }).join(" | ")} |`),
    "",
    "## Every task (first-line reading; ✗ = wrong, – = no answer)",
    "",
    `| Task | Gold | ${M.map((m) => m.displayName).join(" | ")} |`,
    `|---|---|${M.map(() => "---").join("|")}|`,
    ...r.key.tasks.map((t) => `| ${t.taskId}${r.d1.includes(t.taskId) ? " (D1)" : ""} | ${t.gold} | ${M.map((m) => { const x = m.tasks.find((y) => y.taskId === t.taskId)!; return x.firstLineAnswer === null ? "–" : x.firstLineCorrect ? x.firstLineAnswer : `✗ ${x.firstLineAnswer}`; }).join(" | ")} |`),
    "",
  ];
  return L.join("\n");
}

if (process.argv[1] && /gate4b-results[\\/]summary\.ts$/.test(process.argv[1])) {
  // After the results freeze these reports are part of the frozen record and are never rewritten.
  if (fs.existsSync(path.join(GATE4B_DIR, "gate4b-results-freeze.json"))) throw new Error("the Gate 4B results are frozen (benchmark/gate4b/gate4b-results-freeze.json); gate4b-results.{json,md} are not rewritten");
  const r = buildResults();
  fs.writeFileSync(path.join(GATE4B_DIR, "gate4b-results.json"), stableJson({ schemaVersion: "dielinebench.gate4b.results/1", d1Flagged: r.d1, models: r.models }));
  fs.writeFileSync(path.join(GATE4B_DIR, "gate4b-results.md"), resultsMarkdown(r));
  console.log(`wrote benchmark/gate4b/gate4b-results.{json,md} for ${r.models.map((m) => m.model).join(", ") || "no complete runs"}`);
}
