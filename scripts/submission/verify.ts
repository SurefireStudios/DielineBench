/**
 * `pnpm submission:verify` — checks the published scores from the recorded replies, with no corpus, keys or network.
 *
 * It reads evidence/, which mirrors benchmark/heldout/final/. Every prompt and the answer key are checked against the
 * final benchmark manifest, and every run file against the results manifest. Each raw provider reply is then parsed
 * and graded again, ignoring the recorded grades, and the scores rebuilt from those grades must equal the published
 * ones, trial by trial. Each task's reference answer must be the one its proof gives, and the grader must accept every
 * reference answer and refuse every wrong or hedged one.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { MODELS, type ModelKey } from "../gate4b/evaluate";
import { gradeDirection } from "../gate5/grade";
import { graderCheck } from "../gate5/grader-check";
import { computeFinalMetrics, summariseTrials, trialFolder, TRIALS, type FinalKeyTask, type FinalMetrics } from "../gate5/metrics";

export const EVIDENCE_DIR = path.join(PATHS.root, "evidence");
const FINAL_PREFIX = "benchmark/heldout/final/";

interface Manifest {
  files: { path: string; sha256: string }[];
}
interface BenchmarkManifest extends Manifest {
  tasks: { taskId: string; prompt: { path: string; sha256: string } }[];
}
interface ResultsFile {
  results: { model: ModelKey; trials: { trial: number; runId: string | null; metrics: FinalMetrics | null }[]; summary: ReturnType<typeof summariseTrials> | null }[];
}
interface TaskFile {
  gold: string;
  rotationDeg: number;
  determinacy: string;
  determinacyEvidence: { directions: Record<string, string[]> };
}
interface RequestRecord {
  taskId: string;
  rawResponse: { file: string; sha256: string };
}

const inEvidence = (dir: string, rel: string) => path.join(dir, rel.startsWith(FINAL_PREFIX) ? rel.slice(FINAL_PREFIX.length) : rel);
const fileHash = (f: string) => sha256(fs.readFileSync(f));

export function verifyEvidence(dir: string): { problems: string[]; scores: { model: string; correct: number; total: number }[]; grader: ReturnType<typeof graderCheck> | null } {
  const problems: string[] = [];
  const need = (rel: string, want: string | undefined) => {
    const f = inEvidence(dir, rel);
    if (!fs.existsSync(f)) problems.push(`${rel} is missing`);
    else if (fileHash(f) !== want) problems.push(`${rel} differs from its manifest`);
  };
  const benchmark = readJson<BenchmarkManifest>(path.join(dir, "final-benchmark-freeze.json"));
  const results = readJson<Manifest>(path.join(dir, "final-results-freeze.json"));
  const keyRel = `${FINAL_PREFIX}answer-key.json`;
  need(keyRel, benchmark.files.find((f) => f.path === keyRel)?.sha256);
  for (const t of benchmark.tasks) need(t.prompt.path, t.prompt.sha256);
  for (const f of benchmark.files) if (/\/tasks\/H\d\d\/task\.json$/.test(f.path)) need(f.path, f.sha256);
  for (const f of results.files) need(f.path, f.sha256);
  if (problems.length) return { problems, scores: [], grader: null };

  const key = readJson<{ tasks: FinalKeyTask[] }>(inEvidence(dir, keyRel)).tasks;
  for (const t of key) {
    const f = path.join(dir, "tasks", t.taskId, "task.json");
    if (!fs.existsSync(f)) continue;
    const task = readJson<TaskFile>(f);
    if (task.determinacy !== "proven" || task.gold !== t.gold || stableJson(task.determinacyEvidence.directions[String(task.rotationDeg)]) !== stableJson([t.gold])) problems.push(`${t.taskId}: the reference answer is not the single one its proof gives`);
  }
  const grader = graderCheck(key);
  problems.push(...grader.failures);

  const rebuild = (model: ModelKey, run: string) => {
    const requests = path.join(run, "requests");
    const rows = fs.readdirSync(requests).sort().map((f) => {
      const a = readJson<RequestRecord>(path.join(requests, f));
      const raw = fs.readFileSync(path.join(run, a.rawResponse.file));
      if (sha256(raw) !== a.rawResponse.sha256) problems.push(`${model} ${a.taskId}: raw reply differs from its record`);
      const gold = key.find((t) => t.taskId === a.taskId)?.gold;
      if (gold === undefined) throw new Error(`${a.taskId} is not in the answer key`);
      let json: unknown = null;
      try {
        json = JSON.parse(raw.toString("utf8"));
      } catch {
        /* graded as an empty (invalid) answer, as in the run */
      }
      const g = gradeDirection(MODELS[model].spec.parse(json).text, gold);
      return { taskId: a.taskId, answer: g.answer, correct: g.correct, strictFormat: g.strictFormat };
    });
    return computeFinalMetrics(key, rows);
  };
  const published = readJson<ResultsFile>(path.join(dir, "final-results.json")).results;
  const scores = published.flatMap((r) => {
    if (r.trials.length !== TRIALS || r.trials.some((t) => !t.runId || !t.metrics)) {
      problems.push(`${r.model} does not have all ${TRIALS} published trials`);
      return [];
    }
    const again = r.trials.map((t) => {
      const m = rebuild(r.model, path.join(dir, "results", trialFolder(t.trial), "runs", t.runId!));
      if (stableJson(m) !== stableJson(t.metrics)) problems.push(`${r.model} trial ${t.trial}: the scores rebuilt from raw replies differ from the published scores`);
      return m;
    });
    const summary = summariseTrials(key, again);
    if (stableJson(summary) !== stableJson(r.summary)) problems.push(`${r.model}: the summary rebuilt from raw replies differs from the published scores`);
    return [{ model: r.model, ...summary.passRate }];
  });
  return { problems, scores, grader };
}

function main() {
  const dir = path.resolve(process.argv[2] ?? EVIDENCE_DIR);
  if (!fs.existsSync(path.join(dir, "final-results-freeze.json"))) throw new Error(`no evidence in ${dir}`);
  const { problems, scores, grader } = verifyEvidence(dir);
  if (grader) console.log(`grader: accepts ${grader.accepted}/${grader.right} right answers, refuses ${grader.refused}/${grader.wrong} wrong or hedged ones`);
  for (const s of scores) console.log(`${s.model}: ${s.correct}/${s.total} correct across all trials, rebuilt from raw replies`);
  if (problems.length) throw new Error(`evidence does not verify:\n  ${problems.join("\n  ")}`);
  console.log("evidence verifies: every hash matches and every published score was rebuilt");
}

if (process.argv[1] && /submission[\\/]verify\.ts$/.test(process.argv[1])) {
  try {
    main();
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  }
}
