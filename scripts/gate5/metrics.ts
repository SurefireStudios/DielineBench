/**
 * Gate 5 metrics, fixed before any model sees a task. Primary: correct / 8. It is never reported without the
 * per-task and per-structure results, which this always returns with it.
 *
 * Every task is asked TRIALS times per model, each a fresh request. The number is fixed here, before any request, so
 * it cannot be chosen after seeing a result: every trial is reported and none is replaced. Trial 1 is the primary run.
 */
export const METRICS_VERSION = "dielinebench.gate5.metrics/2";
export const TRIALS = 5;
const DIRS = ["up", "right", "down", "left"] as const;

/** Where a trial's runs sit under the results folder. Trial 1 is the primary run, at the top. */
export const trialFolder = (trial: number) => (trial === 1 ? "" : `trial-${trial}`);

export interface FinalKeyTask {
  taskId: string;
  designId: string;
  type: "orientation" | "appearance-bias";
  panel: string;
  gold: string;
  flatDirection: string;
  pair: string | null;
}
export interface FinalRow {
  taskId: string;
  answer: string | null;
  correct: boolean;
  strictFormat: boolean;
}

export function computeFinalMetrics(tasks: readonly FinalKeyTask[], rows: readonly FinalRow[]) {
  const by = new Map(rows.map((r) => [r.taskId, r]));
  const stray = rows.filter((r) => !tasks.some((t) => t.taskId === r.taskId)).map((r) => r.taskId);
  if (stray.length) throw new Error(`results for tasks not in the answer key: ${stray.join(", ")}`);
  const ok = (t: FinalKeyTask) => by.get(t.taskId)?.correct === true;
  const of = (ts: readonly FinalKeyTask[]) => ({ correct: ts.filter(ok).length, total: ts.length });
  const confusion = Object.fromEntries(DIRS.map((g) => [g, Object.fromEntries([...DIRS, "invalid", "not answered"].map((a) => [a, 0]))])) as Record<string, Record<string, number>>;
  for (const t of tasks) confusion[t.gold]![!by.has(t.taskId) ? "not answered" : (by.get(t.taskId)!.answer ?? "invalid")]!++;
  const pairTasks = tasks.filter((t) => t.type === "appearance-bias");
  const flat = tasks.filter((t) => t.flatDirection !== t.gold && by.has(t.taskId));
  const primary = of(tasks);
  return {
    metricsVersion: METRICS_VERSION,
    primary,
    completeSet: primary.total > 0 && primary.correct === primary.total,
    byStructure: Object.fromEntries([...new Set(tasks.map((t) => t.designId))].map((d) => [d, of(tasks.filter((t) => t.designId === d))])),
    perTask: tasks.map((t) => ({ taskId: t.taskId, designId: t.designId, panel: t.panel, type: t.type, gold: t.gold, answer: by.get(t.taskId)?.answer ?? null, answered: by.has(t.taskId), correct: ok(t) })),
    confusionGoldByAnswer: confusion,
    pairExactMatch: pairTasks.length === 2 ? pairTasks.every(ok) : null,
    flatAppearanceDiagnostic: { eligible: flat.length, answeredFlatDirection: flat.filter((t) => by.get(t.taskId)?.answer === t.flatDirection).length },
    formatting: { strict: rows.filter((r) => r.strictFormat).length, invalid: rows.filter((r) => r.answer === null).map((r) => r.taskId), notAnswered: tasks.filter((t) => !by.has(t.taskId)).map((t) => t.taskId) },
  };
}

export type FinalMetrics = ReturnType<typeof computeFinalMetrics>;

/**
 * The spread across trials. Pass rate: correct answers over all attempts. pass^k: tasks answered correctly in every
 * trial, which is what a professional needs. pass@k: tasks answered correctly in at least one trial.
 */
export function summariseTrials(tasks: readonly FinalKeyTask[], trials: readonly FinalMetrics[]) {
  const n = trials.length;
  const perTask = tasks.map((t) => {
    const rows = trials.map((m) => m.perTask.find((r) => r.taskId === t.taskId)!);
    return { taskId: t.taskId, designId: t.designId, gold: t.gold, correct: rows.filter((r) => r.correct).length, of: n, answers: rows.map((r) => (!r.answered ? "not answered" : (r.answer ?? "invalid"))) };
  });
  const rate = (ts: typeof perTask) => ({ correct: ts.reduce((s, t) => s + t.correct, 0), total: ts.length * n });
  const confusion = Object.fromEntries(DIRS.map((g) => [g, Object.fromEntries([...DIRS, "invalid", "not answered"].map((a) => [a, trials.reduce((s, m) => s + m.confusionGoldByAnswer[g]![a]!, 0)]))])) as Record<string, Record<string, number>>;
  return {
    trials: n,
    correctPerTrial: trials.map((m) => m.primary.correct),
    passRate: rate(perTask),
    passAll: { correct: perTask.filter((t) => t.correct === n).length, total: tasks.length },
    passAny: { correct: perTask.filter((t) => t.correct > 0).length, total: tasks.length },
    byStructure: Object.fromEntries([...new Set(tasks.map((t) => t.designId))].map((d) => [d, rate(perTask.filter((t) => t.designId === d))])),
    pairExactTrials: trials.filter((m) => m.pairExactMatch === true).length,
    flatAppearance: { eligible: trials.reduce((s, m) => s + m.flatAppearanceDiagnostic.eligible, 0), answeredFlatDirection: trials.reduce((s, m) => s + m.flatAppearanceDiagnostic.answeredFlatDirection, 0) },
    invalid: trials.reduce((s, m) => s + m.formatting.invalid.length, 0),
    strict: trials.reduce((s, m) => s + m.formatting.strict, 0),
    confusionGoldByAnswer: confusion,
    perTask,
  };
}
