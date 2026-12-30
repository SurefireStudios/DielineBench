/**
 * Gate 4B metrics, defined before any model response exists (docs/gate-4b-plan.md, "Metrics"). Type-level results
 * are always reported; there is no single headline number. A task with no recorded response counts as not answered
 * and is reported separately, never as correct.
 */
import { DIRECTIONS, TASK_TYPES, type Direction, type Rotation, type TaskType } from "./common";

export const METRICS_VERSION = "dielinebench.gate4b.metrics/1";

export interface KeyTask {
  taskId: string;
  designId: string;
  type: TaskType;
  gold: string;
  choices: string[];
  pair: string | null;
  artwork: { kind: "arrow" | "logo"; panel: string; rotationDeg: Rotation } | null;
  /** Where the artwork points on the flat sheet (orientation and appearance tasks). */
  flatDirection: Direction | null;
}
export interface PairDef {
  pairId: string;
  designId: string;
  panel: string;
  /** Artwork upright on the flat sheet (rotation 0); its gold is not "up". */
  uprightOnSheet: string;
  /** Artwork turned on the flat sheet so that it ends upright; its gold is "up". */
  correctedOnSheet: string;
}
export interface AnswerKey {
  schemaVersion: string;
  gate4aFreezeSha256: string;
  tasks: KeyTask[];
  pairs: PairDef[];
}
export interface ResultRow {
  taskId: string;
  answer: string | null;
  correct: boolean;
}

const frac = (n: number, d: number) => ({ correct: n, total: d, rate: d ? Math.round((n / d) * 10000) / 10000 : null });

export function computeMetrics(key: AnswerKey, rows: readonly ResultRow[]) {
  const byId = new Map(rows.map((r) => [r.taskId, r]));
  const unknown = rows.filter((r) => !key.tasks.some((t) => t.taskId === r.taskId)).map((r) => r.taskId);
  if (unknown.length) throw new Error(`results for tasks not in the answer key: ${unknown.join(", ")}`);
  const ok = (t: KeyTask) => byId.get(t.taskId)?.correct === true;
  const answer = (t: KeyTask) => byId.get(t.taskId)?.answer ?? null;
  const of = (ts: KeyTask[]) => frac(ts.filter(ok).length, ts.length);

  const types = Object.fromEntries(TASK_TYPES.map((ty) => [ty, of(key.tasks.filter((t) => t.type === ty))])) as Record<TaskType, ReturnType<typeof frac>>;
  const designs = [...new Set(key.tasks.map((t) => t.designId))];

  const orient = key.tasks.filter((t) => t.type === "orientation");
  const confusion = Object.fromEntries(DIRECTIONS.map((g) => [g, Object.fromEntries([...DIRECTIONS, "unparsed", "not answered"].map((a) => [a, 0]))])) as Record<string, Record<string, number>>;
  for (const t of orient) {
    const r = byId.get(t.taskId);
    const col = !r ? "not answered" : r.answer ?? "unparsed";
    confusion[t.gold]![col]!++;
  }

  const app = key.tasks.filter((t) => t.type === "appearance-bias");
  const pairs = key.pairs.map((p) => {
    const a = key.tasks.find((t) => t.taskId === p.uprightOnSheet)!;
    const b = key.tasks.find((t) => t.taskId === p.correctedOnSheet)!;
    return { pairId: p.pairId, designId: p.designId, panel: p.panel, uprightOnSheet: { taskId: a.taskId, gold: a.gold, answer: answer(a), correct: ok(a) }, correctedOnSheet: { taskId: b.taskId, gold: b.gold, answer: answer(b), correct: ok(b) }, pass: ok(a) && ok(b) };
  });

  // Diagnostic only (not a score): on tasks where the flat-sheet direction differs from the gold answer, how often
  // the answer was the flat-sheet direction, as if folding did not move the artwork.
  const flatDiag = (ts: KeyTask[]) => {
    const eligible = ts.filter((t) => t.flatDirection && t.flatDirection !== t.gold && byId.has(t.taskId));
    return { eligible: eligible.length, answeredFlatDirection: eligible.filter((t) => answer(t) === t.flatDirection).length, rate: eligible.length ? Math.round((eligible.filter((t) => answer(t) === t.flatDirection).length / eligible.length) * 10000) / 10000 : null };
  };

  const adj = key.tasks.filter((t) => t.type === "emergent-adjacency");
  const yes = adj.filter((t) => t.gold === "yes");
  const no = adj.filter((t) => t.gold === "no");
  const yesRecall = of(yes);
  const noRecall = of(no);

  return {
    metricsVersion: METRICS_VERSION,
    answered: rows.length,
    notAnswered: key.tasks.filter((t) => !byId.has(t.taskId)).map((t) => t.taskId),
    unparsed: rows.filter((r) => r.answer === null).map((r) => r.taskId),
    overall: of(key.tasks),
    byType: types,
    byStructure: Object.fromEntries(designs.map((d) => [d, { all: of(key.tasks.filter((t) => t.designId === d)), ...Object.fromEntries(TASK_TYPES.map((ty) => [ty, of(key.tasks.filter((t) => t.designId === d && t.type === ty))])) }])),
    orientation: { exact: of(orient), confusionGoldByAnswer: confusion, flatAppearanceDiagnostic: flatDiag(orient) },
    appearanceBias: { individual: of(app), pairExactMatch: frac(pairs.filter((p) => p.pass).length, pairs.length), pairs, flatAppearanceDiagnostic: flatDiag(app) },
    emergentAdjacency: { accuracy: of(adj), yesRecall, noRecall, balancedAccuracy: yesRecall.rate !== null && noRecall.rate !== null ? Math.round(((yesRecall.rate + noRecall.rate) / 2) * 10000) / 10000 : null },
  };
}
