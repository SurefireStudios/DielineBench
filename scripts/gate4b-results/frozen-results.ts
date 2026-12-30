/**
 * The Gate 4B results freeze (benchmark/gate4b/gate4b-results-freeze.json): an immutable record of the completed
 * Gate 4B evaluation, made after all four primary runs and before any held-out work.
 *
 * It keeps two views side by side and changes neither:
 *  - frozen/raw: exactly what the pre-registered grader produced, as recorded in every run manifest and artifact;
 *  - clean reasoning interpretation (owner-approved 2026-11-05): the two D1 tasks set aside and the documented D2
 *    first-line reading, recomputed here from the recorded visible text and checked against the approved numbers.
 *
 * It hashes every file under benchmark/gate4b that the development freeze does not already cover (results, runs,
 * raw responses, attempt logs, flags, defects, reports), the grader, metric and results code, and records the
 * development-freeze reference. This file's name must not end in freeze.ts (the frozen Gate 3 freeze script claims
 * such command lines).
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson, stableJson } from "@dielinebench/corpus-analyzer";
import { hashFile, relPath } from "../gate2/common";
import { FrozenInputError } from "../gate3/frozen";
import { GATE4B_DIR, GATE4B_FREEZE_FILE, RESULTS_DIR } from "../gate4b/common";
import { MODEL_KEYS, MODELS, type ModelKey } from "../gate4b/evaluate";
import { loadAnswerKey, verifyGate4bFreeze } from "../gate4b/frozen-set";
import { GRADER_VERSION, type Grade } from "../gate4b/grade";
import { METRICS_VERSION } from "../gate4b/metrics";
import { FLAGS_FILE, firstLineReading } from "./summary";

export const GATE4B_DEV_FREEZE_SHA256 = "91369a9a9ea4741f204bf45ce9b77ee86173d0f4ab54c187fa02b303a5770b46";
export const RESULTS_FREEZE_FILE = path.join(GATE4B_DIR, "gate4b-results-freeze.json");
export const CLEAN_JSON = path.join(GATE4B_DIR, "clean-interpretation.json");
export const CLEAN_MD = path.join(GATE4B_DIR, "clean-interpretation.md");
export const RESULTS_FREEZE_SCHEMA = "dielinebench.gate4b.results-freeze/1";
export const CLEAN_SCHEMA = "dielinebench.gate4b.clean-interpretation/1";
export const isGate4bResultsFrozen = () => fs.existsSync(RESULTS_FREEZE_FILE);

/** The clean results the owner approved on 2026-11-05. The recomputation must reproduce them exactly. */
export const APPROVED_CLEAN: Record<ModelKey, { overall: number; orientationFamily: number; validAdjacency: number }> = {
  google: { overall: 45, orientationFamily: 29, validAdjacency: 16 },
  astra: { overall: 44, orientationFamily: 28, validAdjacency: 16 },
  openai: { overall: 41, orientationFamily: 25, validAdjacency: 16 },
  anthropic: { overall: 41, orientationFamily: 25, validAdjacency: 16 },
};

export const APPROVED_TEXT = {
  approval: "The “DielineBench First Results” Gate 4B interpretation section is approved as written (owner, 2026-11-05).",
  frozenView: "Frozen/raw results: exactly what the pre-registered grader produced.",
  cleanView: "Clean reasoning interpretation: exclude the two underdetermined SPD386B adjacency questions and use the documented first-line interpretation for Claude.",
  conclusion: "The only clean capability family separating the tested frontier models is predicting final directional-artwork orientation after physical folding.",
  scope: "This is a development finding only. No broad claim about multimodal models or packaging is made from these three development structures.",
};

/** Files under benchmark/gate4b that the development freeze already covers, or that are this freeze itself. */
const COVERED_BY_DEV = (rel: string) => /^benchmark\/gate4b\/(tasks\/|contact-sheets\/|answer-key\.json$|gate4b-dev-freeze\.json$|gate4b-results-freeze\.json$)/.test(rel);
/** Grader, metric, results code and documents that define how the results are read. */
const CODE = ["scripts/gate4b/grade.ts", "scripts/gate4b/metrics.ts", "scripts/gate4b/evaluate.ts", "tests/gate4b-results.test.ts", "docs/gate-4b-plan.md", "docs/gate-4b-closeout.md"];

const listFiles = (dir: string): string[] =>
  fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? listFiles(path.join(dir, d.name)) : [path.join(dir, d.name)])).sort() : [];

interface Artifact {
  taskId: string;
  visibleText: string;
  grade: Grade;
}

/** Recomputes the clean interpretation from the recorded runs; throws if it does not reproduce the approved numbers. */
export function cleanInterpretation() {
  const key = loadAnswerKey();
  const d1 = readJson<{ flags: { defect: string; taskIds: string[] }[] }>(FLAGS_FILE).flags.find((f) => f.defect === "D1")!.taskIds;
  const primary = readJson<Record<ModelKey, string>>(path.join(RESULTS_DIR, "primary-runs.json"));
  const problems: string[] = [];
  const models = MODEL_KEYS.map((m) => {
    const dir = path.join(RESULTS_DIR, "runs", primary[m]);
    const manifest = readJson<{ status: string }>(path.join(dir, "run-manifest.json"));
    if (manifest.status !== "complete") problems.push(`${m}: primary run ${primary[m]} is not complete`);
    const arts = fs.readdirSync(path.join(dir, "requests")).sort().map((f) => readJson<Artifact>(path.join(dir, "requests", f)));
    const rows = key.tasks.map((t) => {
      const a = arts.find((x) => x.taskId === t.taskId);
      if (!a) problems.push(`${m}: no response for ${t.taskId}`);
      const r = a ? firstLineReading(a.visibleText, t.choices) : { answer: null, rule: "unparsed" as const };
      return { taskId: t.taskId, type: t.type, gold: t.gold, d1: d1.includes(t.taskId), frozenAnswer: a?.grade.answer ?? null, frozenCorrect: a?.grade.correct === true, answer: r.answer, rule: r.rule, correct: r.answer === t.gold };
    });
    // The first-line reading only adds answers the frozen grader could not read; it never changes one it did read.
    const changed = rows.filter((r) => r.frozenAnswer !== null && r.answer !== r.frozenAnswer);
    if (changed.length) problems.push(`${m}: first-line reading changed a frozen answer on ${changed.map((r) => r.taskId).join(", ")}`);
    const clean = rows.filter((r) => !r.d1);
    const count = (rs: typeof rows) => ({ correct: rs.filter((r) => r.correct).length, total: rs.length });
    const result = {
      model: m,
      displayName: MODELS[m].spec.displayName,
      runId: primary[m],
      frozenRaw: { overall: { correct: rows.filter((r) => r.frozenCorrect).length, total: rows.length } },
      clean: {
        overall: count(clean),
        orientationFamily: count(clean.filter((r) => r.type === "orientation" || r.type === "appearance-bias")),
        validAdjacency: count(clean.filter((r) => r.type === "emergent-adjacency")),
      },
      readBy: Object.fromEntries(["frozen", "first-line", "unparsed"].map((k) => [k, rows.filter((r) => r.rule === k).length])),
      tasksSetAside: rows.filter((r) => r.d1).map((r) => ({ taskId: r.taskId, gold: r.gold, answer: r.answer })),
    };
    const want = APPROVED_CLEAN[m];
    for (const k of ["overall", "orientationFamily", "validAdjacency"] as const)
      if (result.clean[k].correct !== want[k]) problems.push(`${m}: clean ${k} recomputes to ${result.clean[k].correct}, approved ${want[k]}`);
    return result;
  });
  for (const m of models) {
    if (m.clean.overall.total !== 45 || m.clean.orientationFamily.total !== 29 || m.clean.validAdjacency.total !== 16) problems.push(`${m.model}: clean denominators are not 45 / 29 / 16`);
    if (m.model !== "anthropic" && m.readBy["first-line"] !== 0) problems.push(`${m.model}: the first-line reading was needed, but it is documented for Claude only`);
  }
  if (problems.length) throw new FrozenInputError(`factual inconsistency in the Gate 4B clean interpretation:\n  ${problems.join("\n  ")}`);
  return {
    schemaVersion: CLEAN_SCHEMA,
    ...APPROVED_TEXT,
    d1SetAside: d1,
    firstLineRule: readJson<{ secondaryReadings: { rule: string }[] }>(FLAGS_FILE).secondaryReadings[0]!.rule,
    readingNote: "The first-line reading is applied to all four models from the recorded visible text. It changes nothing for GPT-6 Astra, GPT-5.6 Sol or Gemini 4 Argon, whose every answer the frozen grader already read; it adds 42 answers for Claude Opus 5.5. No model was asked again.",
    denominators: { overall: 45, orientationFamily: "29 (13 orientation + 16 appearance-bias)", validAdjacency: "16 (18 minus the two D1 tasks)" },
    models,
  };
}

export function cleanMarkdown(c: ReturnType<typeof cleanInterpretation>): string {
  const L = [
    "# Gate 4B — clean reasoning interpretation",
    "",
    c.approval,
    "",
    `- ${c.frozenView}`,
    `- ${c.cleanView}`,
    "",
    "| Model | Frozen/raw /47 | Clean overall /45 | Physical-orientation family /29 | Valid adjacency /16 |",
    "|---|---|---|---|---|",
    ...c.models.map((m) => `| ${m.displayName} | ${m.frozenRaw.overall.correct}/47 | ${m.clean.overall.correct}/45 | ${m.clean.orientationFamily.correct}/29 | ${m.clean.validAdjacency.correct}/16 |`),
    "",
    c.readingNote,
    "",
    `**Development conclusion.** ${c.conclusion}`,
    "",
    c.scope,
    "",
  ];
  return L.join("\n");
}

export function buildResultsFreeze(): string {
  const dev = verifyGate4bFreeze();
  const devSha = fs.existsSync(GATE4B_FREEZE_FILE) ? hashFile(GATE4B_FREEZE_FILE) : null;
  if (devSha !== GATE4B_DEV_FREEZE_SHA256 || !dev || dev.mismatches.length) throw new FrozenInputError(`the Gate 4B development freeze does not verify (sha ${devSha}; ${dev?.mismatches.slice(0, 5).join(", ") ?? "missing"})`);
  const clean = cleanInterpretation();
  for (const [f, body] of [[CLEAN_JSON, stableJson(clean)], [CLEAN_MD, cleanMarkdown(clean)]] as const)
    if (!fs.existsSync(f) || fs.readFileSync(f, "utf8") !== body) throw new FrozenInputError(`${relPath(f)} is missing or out of date; run pnpm gate4b:results-freeze`);
  const primary = readJson<Record<ModelKey, string>>(path.join(RESULTS_DIR, "primary-runs.json"));
  const files = [...listFiles(GATE4B_DIR).filter((f) => !COVERED_BY_DEV(relPath(f))), ...listFiles(path.join(PATHS.root, "scripts/gate4b-results")), ...CODE.map((f) => path.join(PATHS.root, f))];
  return stableJson({
    schemaVersion: RESULTS_FREEZE_SCHEMA,
    status: "frozen",
    statement:
      "Immutable record of the completed Gate 4B development evaluation: four complete primary runs with raw responses, parsed answers, frozen grader outputs and attempt logs; task flags; documented defects D1 and D2; the frozen/raw results; and the owner-approved clean reasoning interpretation. No Gate 4B result is changed. Made before any held-out task exists.",
    timestamp: null,
    timestampNote: "No clock time is recorded so the freeze is deterministic.",
    devFreeze: { file: relPath(GATE4B_FREEZE_FILE), sha256: devSha, match: dev.match, total: dev.total },
    graderVersion: GRADER_VERSION,
    metricsVersion: METRICS_VERSION,
    primaryRuns: primary,
    views: {
      frozenRaw: { source: "each run-manifest.json and request artifact, unchanged", overall: Object.fromEntries(clean.models.map((m) => [m.model, `${m.frozenRaw.overall.correct}/47`])) },
      cleanReasoning: {
        source: relPath(CLEAN_JSON),
        overall: Object.fromEntries(clean.models.map((m) => [m.model, `${m.clean.overall.correct}/45`])),
        orientationFamily: Object.fromEntries(clean.models.map((m) => [m.model, `${m.clean.orientationFamily.correct}/29`])),
        validAdjacency: Object.fromEntries(clean.models.map((m) => [m.model, `${m.clean.validAdjacency.correct}/16`])),
      },
    },
    developmentConclusion: APPROVED_TEXT.conclusion,
    files: [...new Set(files.map((f) => path.resolve(f)))].map((f) => ({ path: relPath(f), sha256: hashFile(f) })).sort((a, b) => a.path.localeCompare(b.path)),
  });
}

export function verifyResultsFreeze(root = PATHS.root, freezeFile = RESULTS_FREEZE_FILE): { total: number; match: number; mismatches: string[]; unlisted: string[] } | null {
  if (!fs.existsSync(freezeFile)) return null;
  const f = readJson<{ files: { path: string; sha256: string }[] }>(freezeFile);
  const mismatches = f.files.filter((e) => !fs.existsSync(path.join(root, e.path)) || hashFile(path.join(root, e.path)) !== e.sha256).map((e) => e.path);
  // A new file under results/ (for example another run) would also be a change to the frozen record.
  const listed = new Set(f.files.map((e) => e.path));
  const unlisted = listFiles(path.join(root, "benchmark/gate4b/results")).map((p) => path.relative(root, p).split(path.sep).join("/")).filter((p) => !listed.has(p));
  return { total: f.files.length, match: f.files.length - mismatches.length, mismatches, unlisted };
}

/** Refuses (throws) unless the Gate 4B results freeze exists, has the given hash and verifies in full. */
export function checkResultsFrozen(expectedSha256: string): { file: string; sha256: string; match: number; total: number } {
  const sha = isGate4bResultsFrozen() ? hashFile(RESULTS_FREEZE_FILE) : null;
  if (sha !== expectedSha256) throw new FrozenInputError(`Gate 4B results freeze hash is ${sha}, expected ${expectedSha256}`);
  const v = verifyResultsFreeze()!;
  if (v.mismatches.length || v.unlisted.length) throw new FrozenInputError(`Gate 4B results freeze: changed ${v.mismatches.slice(0, 5).join(", ")}; unlisted ${v.unlisted.slice(0, 5).join(", ")}`);
  return { file: relPath(RESULTS_FREEZE_FILE), sha256: sha, match: v.match, total: v.total };
}
