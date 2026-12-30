/**
 * Gate 5 Step 10: the final benchmark manifest (benchmark/heldout/final-benchmark-freeze.json) and the only loaders
 * that feed requests.
 *
 * The manifest hashes the kits and records, the fold results and determinacy proofs, the selection, every prompt,
 * image, artwork spec and gold, the grader, metrics, render code and request wrapper, and records every earlier
 * freeze. It can only be made after the owner has reviewed this exact task set and confirmed all eight tasks, and
 * only while the exposure proof is clean. `loadFinalEnvelopes` refuses without it and checks every file it reads.
 *
 * This file's name must not end in freeze.ts (the frozen Gate 3 freeze script claims such command lines).
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { hashFile, relPath } from "../gate2/common";
import { FrozenInputError } from "../gate3/frozen";
import { RENDER_SCHEMA } from "../gate4b/render";
import { setSha256 } from "./build-tasks";
import { checkFrozenThrough4b, FINAL_DIR, FINAL_FREEZE_FILE, HELDOUT_DESIGNS, HELDOUT_DIR, HELDOUT_RECORD_FILE } from "./common";
import { exposureProof } from "./exposure";
import { GRADER_VERSION } from "./grade";
import { METRICS_VERSION, type FinalKeyTask } from "./metrics";
import { SELECTION_VERSION } from "./tasks";

export const FINAL_FREEZE_SCHEMA = "dielinebench.gate5.final-freeze/1";
export const FINAL_RESULTS_DIR = path.join(FINAL_DIR, "results");
const REVIEW_FILE = path.join(FINAL_DIR, "review.json");
/** Written after the freeze, or a by-product of a credential-free check: never part of the manifest. */
const NOT_FROZEN = /(^|\/)(results\/|dry-run\.json$|final-results|review\.log$)/;
/** Code and documents outside scripts/gate5 that define the record, the geometry, the requests or the metrics. */
const DEPENDENCIES = [
  "docs/gate-5-plan.md",
  "tests/gate5.test.ts",
  "tests/gate5-final.test.ts",
  "scripts/gate3/providers.ts",
  "scripts/gate3/evaluate.ts",
  "scripts/gate3/store.ts",
  "scripts/gate3b/astra.ts",
  "scripts/gate4a/annotation.ts",
  "scripts/gate4a/checks.ts",
  "scripts/gate4a/font.ts",
  "scripts/gate4a/hinges.ts",
  "scripts/gate4a/oracles.ts",
  "scripts/gate4a/transform.ts",
  "scripts/gate4b/evaluate.ts",
  "scripts/gate4b/grade.ts",
  "scripts/gate4b/prompts.ts",
  "scripts/gate4b/render.ts",
];

const listFiles = (dir: string): string[] =>
  fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? listFiles(path.join(dir, d.name)) : [path.join(dir, d.name)])).sort() : [];

export interface FinalTaskFile {
  taskId: string;
  designId: string;
  type: string;
  gold: string;
  artworkSpecSha256: string;
  model: { prompt: { path: string; sha256: string }; image: { path: string; sha256: string } };
}
export interface FinalReview {
  setSha256: string;
  owner: string;
  at: string;
  answers: Record<string, string>;
}

const taskIds = () => readJson<{ tasks: FinalKeyTask[] }>(path.join(FINAL_DIR, "answer-key.json")).tasks.map((t) => t.taskId);
const taskRecords = () => taskIds().map((id) => readJson<FinalTaskFile>(path.join(FINAL_DIR, "tasks", id, "task.json")));

/** Why this review cannot unlock the freeze; empty when it can. */
export function reviewProblems(review: FinalReview | null, set: string, ids: readonly string[]): string[] {
  if (!review) return ["the owner has not saved a review of the final tasks (http://127.0.0.1:4321/final)"];
  const out: string[] = [];
  if (review.setSha256 !== set) out.push(`the saved review is for task set ${review.setSha256.slice(0, 8)}, not the current ${set.slice(0, 8)}`);
  const notYes = ids.filter((id) => review.answers[id] !== "yes");
  if (notYes.length) out.push(`not confirmed by the owner: ${notYes.join(", ")}`);
  return out;
}

/**
 * The manifest text. `rehearsal` builds it without a review, for checking everything else; it is labelled as such,
 * and only the CLI's plain form ever writes a manifest, which always needs the review.
 */
export function buildFinalFreeze(opts: { rehearsal?: boolean } = {}): string {
  const frozen = checkFrozenThrough4b();
  const tasks = taskRecords();
  const set = setSha256(tasks);
  const review = fs.existsSync(REVIEW_FILE) ? readJson<FinalReview>(REVIEW_FILE) : null;
  const problems = opts.rehearsal ? [] : reviewProblems(review, set, tasks.map((t) => t.taskId));
  if (tasks.length !== 8) problems.push(`expected 8 tasks, found ${tasks.length}`);
  for (const t of tasks) for (const f of [t.model.prompt, t.model.image]) if (hashFile(path.join(PATHS.root, f.path)) !== f.sha256) problems.push(`${f.path} differs from its task record`);
  const proof = exposureProof();
  if (proof.verdict !== "clean") problems.push(`exposure proof is ${proof.verdict}`);
  if (problems.length) throw new FrozenInputError(`the final benchmark cannot be frozen:\n  ${problems.join("\n  ")}`);
  const files = [...listFiles(HELDOUT_DIR).filter((f) => f !== FINAL_FREEZE_FILE && !NOT_FROZEN.test(relPath(f))), ...listFiles(path.join(PATHS.root, "scripts/gate5")), ...DEPENDENCIES.map((f) => path.join(PATHS.root, f))];
  return stableJson({
    schemaVersion: FINAL_FREEZE_SCHEMA,
    status: opts.rehearsal ? "rehearsal: not a freeze" : "frozen",
    statement:
      "Final held-out benchmark, frozen before any model sees a task. Capability: Physical Orientation Reasoning. The golds are computed from fold records that the owner confirmed from software pictures; no physical sample of either held-out structure was made, and no record is marked physically established.",
    timestamp: null,
    timestampNote: "No clock time is recorded so the freeze is deterministic.",
    frozenReferences: frozen,
    heldoutRecord: { file: relPath(HELDOUT_RECORD_FILE), sha256: hashFile(HELDOUT_RECORD_FILE) },
    exposureAtFreeze: { verdict: proof.verdict, designsEverSent: proof.designsEverSent, derivedFilesChecked: proof.derivedFiles.checked },
    records: Object.fromEntries(HELDOUT_DESIGNS.map((id) => [id, { file: `benchmark/heldout/${id}/annotation.json`, sha256: hashFile(path.join(HELDOUT_DIR, id, "annotation.json")) }])),
    review: review ? { owner: review.owner, at: review.at, setSha256: set } : null,
    selectionVersion: SELECTION_VERSION,
    graderVersion: GRADER_VERSION,
    metricsVersion: METRICS_VERSION,
    renderSchema: RENDER_SCHEMA,
    tasks: tasks.map((t) => ({ taskId: t.taskId, designId: t.designId, type: t.type, gold: t.gold, artworkSpecSha256: t.artworkSpecSha256, prompt: t.model.prompt, image: t.model.image })),
    files: [...new Set(files.map((f) => path.resolve(f)))].map((f) => ({ path: relPath(f), sha256: hashFile(f) })).sort((a, b) => a.path.localeCompare(b.path)),
  });
}

export function verifyFinalFreeze(root = PATHS.root, freezeFile = FINAL_FREEZE_FILE): { total: number; match: number; mismatches: string[]; sha256: string } | null {
  if (!fs.existsSync(freezeFile)) return null;
  const f = readJson<{ files: { path: string; sha256: string }[] }>(freezeFile);
  const mismatches = f.files.filter((e) => !fs.existsSync(path.join(root, e.path)) || hashFile(path.join(root, e.path)) !== e.sha256).map((e) => e.path);
  return { total: f.files.length, match: f.files.length - mismatches.length, mismatches, sha256: hashFile(freezeFile) };
}

/** Everything a request may contain. The task id is local bookkeeping and is never sent. */
export interface FinalEnvelope {
  taskId: string;
  promptText: string;
  promptSha256: string;
  image: Buffer;
  imageSha256: string;
  imageMediaType: "image/png";
}

const envelope = (t: { taskId: string; prompt: { path: string; sha256: string }; image: { path: string; sha256: string } }, root: string, onRead?: (rel: string) => void): FinalEnvelope => {
  const read = (e: { path: string; sha256: string }) => {
    onRead?.(e.path);
    const file = path.join(root, e.path);
    if (!fs.existsSync(file)) throw new FrozenInputError(`${e.path} is missing`);
    const bytes = fs.readFileSync(file);
    if (sha256(bytes) !== e.sha256) throw new FrozenInputError(`${e.path} differs from its recorded hash`);
    return bytes;
  };
  if (t.prompt.path !== `benchmark/heldout/final/tasks/${t.taskId}/model/prompt.txt` || t.image.path !== `benchmark/heldout/final/tasks/${t.taskId}/model/image.png`) throw new FrozenInputError(`${t.taskId}: request files must be its model/ files`);
  return { taskId: t.taskId, promptText: read(t.prompt).toString("utf8"), promptSha256: t.prompt.sha256, image: read(t.image), imageSha256: t.image.sha256, imageMediaType: "image/png" };
};

/** The eight request inputs in frozen order: only model/prompt.txt and model/image.png, checked against the manifest. */
export function loadFinalEnvelopes(opts: { root?: string; freezeFile?: string; onRead?: (rel: string) => void } = {}): FinalEnvelope[] {
  const freezeFile = opts.freezeFile ?? FINAL_FREEZE_FILE;
  if (!fs.existsSync(freezeFile)) throw new FrozenInputError("the final benchmark is not frozen; no final task may be sent before it");
  return readJson<{ tasks: { taskId: string; prompt: { path: string; sha256: string }; image: { path: string; sha256: string } }[] }>(freezeFile).tasks.map((t) => envelope(t, opts.root ?? PATHS.root, opts.onRead));
}

/** Dry run only: the same inputs before the freeze, checked against their task records. Nothing is sent from these. */
export const loadUnfrozenEnvelopes = (onRead?: (rel: string) => void): FinalEnvelope[] => taskRecords().map((t) => envelope({ taskId: t.taskId, prompt: t.model.prompt, image: t.model.image }, PATHS.root, onRead));

/** The frozen answer key, checked against the manifest (grading side only; never read for a request). */
export function loadFinalKey(root = PATHS.root, freezeFile = FINAL_FREEZE_FILE): FinalKeyTask[] {
  if (!fs.existsSync(freezeFile)) throw new FrozenInputError("the final benchmark is not frozen");
  const rel = "benchmark/heldout/final/answer-key.json";
  const want = readJson<{ files: { path: string; sha256: string }[] }>(freezeFile).files.find((f) => f.path === rel)?.sha256;
  const file = path.join(root, rel);
  if (!want || !fs.existsSync(file) || hashFile(file) !== want) throw new FrozenInputError(`${rel} differs from the final freeze`);
  return readJson<{ tasks: FinalKeyTask[] }>(file).tasks;
}
