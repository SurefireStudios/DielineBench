/**
 * The Gate 4B development freeze (benchmark/gate4b/gate4b-dev-freeze.json) and the only loaders that feed requests.
 *
 * The freeze hashes every prompt, image, task record, the answer key with its pairs, the contact sheets, the grader,
 * metrics, prompt wrapper, renderer and evaluation code, the plan with its metric definitions, the provider request
 * code it reuses from Gate 3/3B, and records the Gate 1–4A freeze references. It must exist before any request is
 * built: `loadEnvelopes` refuses without it and checks each model-facing file against it.
 * This file's name must not end in freeze.ts (the frozen Gate 3 freeze script claims such command lines).
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { hashFile, relPath } from "../gate2/common";
import { FrozenInputError } from "../gate3/frozen";
import { ANSWER_KEY_FILE, checkFrozenThrough4a, CONTACT_DIR, GATE4B_FREEZE_FILE, TASK_TYPES, TASKS_DIR } from "./common";
import { GRADER_VERSION } from "./grade";
import { METRICS_VERSION, type AnswerKey } from "./metrics";
import { ANSWER_LINE, NOTATION } from "./prompts";
import { RENDER_SCHEMA } from "./render";

export const GATE4B_FREEZE_SCHEMA = "dielinebench.gate4b.dev-freeze/1";
/** Code and documents outside scripts/gate4b that define the requests or the metrics. */
const DEPENDENCIES = ["docs/gate-4b-plan.md", "tests/gate4b.test.ts", "scripts/gate3/providers.ts", "scripts/gate3/evaluate.ts", "scripts/gate3/store.ts", "scripts/gate3b/astra.ts", "scripts/gate4a/font.ts", "scripts/gate2/artwork.ts"];

const listFiles = (dir: string): string[] =>
  fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? listFiles(path.join(dir, d.name)) : [path.join(dir, d.name)])).sort() : [];

export interface FrozenTask {
  taskId: string;
  designId: string;
  type: string;
  prompt: { path: string; sha256: string };
  image: { path: string; sha256: string };
}

export function buildGate4bFreeze(): string {
  const frozen = checkFrozenThrough4a();
  const key = readJson<AnswerKey>(ANSWER_KEY_FILE);
  const problems: string[] = [];
  if (key.tasks.length !== 47) problems.push(`expected 47 tasks, found ${key.tasks.length}`);
  const tasks: FrozenTask[] = key.tasks.map((t) => {
    const dir = path.join(TASKS_DIR, t.taskId);
    const rec = readJson<{ model: { prompt: { path: string; sha256: string }; image: { path: string; sha256: string } } }>(path.join(dir, "task.json"));
    for (const f of [rec.model.prompt, rec.model.image]) if (hashFile(path.join(PATHS.root, f.path)) !== f.sha256) problems.push(`${f.path} differs from its task record`);
    return { taskId: t.taskId, designId: t.designId, type: t.type, prompt: rec.model.prompt, image: rec.model.image };
  });
  if (problems.length) throw new Error(`Gate 4B task set is not ready to freeze:\n  ${problems.join("\n  ")}`);
  const files = [
    ...listFiles(TASKS_DIR),
    ANSWER_KEY_FILE,
    ...listFiles(CONTACT_DIR),
    ...listFiles(path.join(PATHS.root, "scripts/gate4b")),
    ...DEPENDENCIES.map((f) => path.join(PATHS.root, f)),
  ];
  return stableJson({
    schemaVersion: GATE4B_FREEZE_SCHEMA,
    status: "frozen",
    statement:
      "Development freeze of the Gate 4B task set, made before any model sees a Gate 4B task: the 47 frozen Gate 4A candidates as model-facing prompts and images, their gold answers, appearance pairs, grader, metric definitions and request wrapper. Development discovery only; no held-out or final benchmark task is selected.",
    timestamp: null,
    timestampNote: "No clock time is recorded so the freeze is deterministic.",
    frozenReferences: frozen,
    graderVersion: GRADER_VERSION,
    metricsVersion: METRICS_VERSION,
    renderSchema: RENDER_SCHEMA,
    promptWrapper: { notation: NOTATION, answerLines: ANSWER_LINE, layout: "notation, blank line, 'Question: ' + frozen candidate question verbatim, blank line, answer line" },
    distribution: Object.fromEntries(TASK_TYPES.map((ty) => [ty, key.tasks.filter((t) => t.type === ty).length])),
    pairs: key.pairs,
    tasks,
    files: [...new Set(files.map((f) => path.resolve(f)))].map((f) => ({ path: relPath(f), sha256: hashFile(f) })).sort((a, b) => a.path.localeCompare(b.path)),
  });
}

export function verifyGate4bFreeze(root = PATHS.root, freezeFile = GATE4B_FREEZE_FILE): { total: number; match: number; mismatches: string[] } | null {
  if (!fs.existsSync(freezeFile)) return null;
  const f = readJson<{ files: { path: string; sha256: string }[] }>(freezeFile);
  const mismatches = f.files.filter((e) => !fs.existsSync(path.join(root, e.path)) || hashFile(path.join(root, e.path)) !== e.sha256).map((e) => e.path);
  return { total: f.files.length, match: f.files.length - mismatches.length, mismatches };
}

/** Everything a request may contain. The task id is local bookkeeping and is never sent. */
export interface Gate4bEnvelope {
  taskId: string;
  promptText: string;
  promptSha256: string;
  image: Buffer;
  imageSha256: string;
  imageMediaType: "image/png";
}

/**
 * The 47 request inputs in frozen order. Reads only each task's model/prompt.txt and model/image.png, each checked
 * against the Gate 4B freeze. Refuses if the freeze is missing or any file differs.
 */
export function loadEnvelopes(opts: { root?: string; freezeFile?: string; onRead?: (rel: string) => void } = {}): Gate4bEnvelope[] {
  const root = opts.root ?? PATHS.root;
  const freezeFile = opts.freezeFile ?? GATE4B_FREEZE_FILE;
  if (!fs.existsSync(freezeFile)) throw new FrozenInputError("the Gate 4B development freeze does not exist; no Gate 4B task may be sent before it");
  const f = readJson<{ tasks: FrozenTask[] }>(freezeFile);
  const read = (e: { path: string; sha256: string }) => {
    opts.onRead?.(e.path);
    const file = path.join(root, e.path);
    if (!fs.existsSync(file)) throw new FrozenInputError(`${e.path} is missing`);
    const bytes = fs.readFileSync(file);
    if (sha256(bytes) !== e.sha256) throw new FrozenInputError(`${e.path} differs from the Gate 4B freeze`);
    return bytes;
  };
  return f.tasks.map((t) => {
    if (t.prompt.path !== `benchmark/gate4b/tasks/${t.taskId}/model/prompt.txt` || t.image.path !== `benchmark/gate4b/tasks/${t.taskId}/model/image.png`) throw new FrozenInputError(`${t.taskId}: request files must be its model/ files`);
    return { taskId: t.taskId, promptText: read(t.prompt).toString("utf8"), promptSha256: t.prompt.sha256, image: read(t.image), imageSha256: t.image.sha256, imageMediaType: "image/png" };
  });
}

/** The frozen answer key, checked against the freeze (grading side only; never read for a request). */
export function loadAnswerKey(root = PATHS.root, freezeFile = GATE4B_FREEZE_FILE): AnswerKey {
  if (!fs.existsSync(freezeFile)) throw new FrozenInputError("the Gate 4B development freeze does not exist");
  const rel = relPath(ANSWER_KEY_FILE);
  const want = readJson<{ files: { path: string; sha256: string }[] }>(freezeFile).files.find((f) => f.path === rel)?.sha256;
  const file = path.join(root, rel);
  if (!want || !fs.existsSync(file) || hashFile(file) !== want) throw new FrozenInputError(`${rel} differs from the Gate 4B freeze`);
  return readJson<AnswerKey>(file);
}

export const isGate4bFrozen = () => fs.existsSync(GATE4B_FREEZE_FILE);
