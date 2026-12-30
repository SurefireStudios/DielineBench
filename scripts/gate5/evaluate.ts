/**
 * Gate 5 evaluation: the request wrapper and the live run of one model, for one trial, on the eight final tasks.
 *
 * Policies carried over unchanged from Gate 4B:
 *  - Every earlier freeze and the final manifest are verified before any request is built.
 *  - The four model configurations are the Gate 4B ones; request bodies come from the same frozen adapters.
 *  - Every task is its own request: one user turn holding the frozen image and prompt, no system prompt, no history,
 *    no tools. The two halves of the appearance pair are separate requests like every other task.
 *  - GPT-6 Astra runs first; no other model may start until Astra's primary run is complete.
 *  - Every HTTP 200 is a model response: its raw bytes are kept, it is graded as-is and never re-requested. Network
 *    errors, 408, 429 and 5xx are retried after 15 s, 60 s and 180 s, and every attempt is logged. Any other error
 *    stops the run for a decision. A response from another model stops the run.
 *  - Everything is written once; a primary run is never overwritten, extended after completion or replaced.
 *
 * New in Gate 5: each task is asked TRIALS times, a number fixed in metrics.ts before any request. Each trial is its own
 * run under the same rules, kept in its own folder. Trial 1 is the primary run, trials run in order, and all are reported.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { hashFile } from "../gate2/common";
import { MissingCredentialError, ModelMismatchError, RETRY_DELAYS_MS, type Transport, type TransportResponse } from "../gate3/evaluate";
import { modelMatches, type ProviderSpec } from "../gate3/providers";
import { ImmutableRunError } from "../gate3/store";
import { auditBody, FIRST_MODEL, FORBIDDEN, Gate4bStore, listArtifacts, MODEL_KEYS, MODELS, requestBody, type ModelKey } from "../gate4b/evaluate";
import { checkFrozenThrough4b, FINAL_FREEZE_FILE, type FrozenThrough4b } from "./common";
import { FINAL_RESULTS_DIR, loadFinalEnvelopes, loadFinalKey, loadUnfrozenEnvelopes, verifyFinalFreeze, type FinalEnvelope } from "./final-set";
import { gradeDirection, GRADER_VERSION, type Grade } from "./grade";
import { computeFinalMetrics, METRICS_VERSION, trialFolder, TRIALS, type FinalKeyTask } from "./metrics";

/**
 * The Gate 4B request audit, with its task-id test moved outside the image. Gate 5's ids are three characters, so they
 * occur by chance in base64 image text, where they mean nothing; anywhere else in the request they are a leak.
 */
export function auditRequest(body: unknown, e: FinalEnvelope) {
  const a = auditBody(body, { ...e, taskId: "\u0000no-task-id" });
  const outside = JSON.stringify(body).split(e.image.toString("base64")).join("");
  return outside.includes(e.taskId) ? { ...a, ok: false, problems: [...a.problems, "the task id appears in the request"] } : a;
}

export const finalRunId = (model: ModelKey, trial: number, at: Date) => `RUN-final-${model}-t${trial}-${at.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}`;

/** One trial's store, under the results folder of `root`. */
export const trialStore = (root: Gate4bStore, trial: number) => (trial === 1 ? root : new Gate4bStore(path.join(root.resultsDir, trialFolder(trial))));

/** The final manifest and everything below it, or a refusal. */
function realFrozenCheck(): FrozenThrough4b & { final: string } {
  const frozen = checkFrozenThrough4b();
  const v = verifyFinalFreeze();
  if (!v) throw new ImmutableRunError("the final benchmark is not frozen; no final task may be sent");
  if (v.mismatches.length) throw new ImmutableRunError(`final freeze does not verify: ${v.mismatches.slice(0, 5).join(", ")}`);
  return { ...frozen, final: v.sha256 };
}

/** Files whose content defines a run; a resumed run must match them. */
const harnessHashes = () => {
  const files = [...fs.readdirSync(path.join(PATHS.root, "scripts/gate5")).filter((f) => f.endsWith(".ts")).sort().map((f) => `scripts/gate5/${f}`), "scripts/gate4b/evaluate.ts", "scripts/gate3/providers.ts", "scripts/gate3/evaluate.ts", "scripts/gate3/store.ts", "scripts/gate3b/astra.ts"];
  return Object.fromEntries(files.map((f) => [f, hashFile(path.join(PATHS.root, f))]));
};

/** Credential-free: builds and audits every model's eight request bodies. Nothing is sent. */
export function dryRun(keys: readonly ModelKey[] = MODEL_KEYS) {
  const frozen = checkFrozenThrough4b();
  const v = verifyFinalFreeze();
  const filesRead: string[] = [];
  const envelopes = v ? loadFinalEnvelopes({ onRead: (f) => filesRead.push(f) }) : loadUnfrozenEnvelopes((f) => filesRead.push(f));
  const badReads = filesRead.filter((f) => !/^benchmark\/heldout\/final\/tasks\/H\d{2}\/model\/(prompt\.txt|image\.png)$/.test(f));
  return {
    frozen,
    finalFreeze: v ? { sha256: v.sha256, match: v.match, total: v.total } : null,
    filesRead: filesRead.length,
    onlyModelFiles: badReads.length === 0,
    forbiddenMarkers: envelopes.flatMap((e) => (FORBIDDEN.test(e.promptText) ? [`${e.taskId}: ${FORBIDDEN.exec(e.promptText)![0]}`] : [])),
    namesHeldout: envelopes.filter((e) => /SPD\d/i.test(e.promptText)).map((e) => e.taskId),
    plans: keys.map((k) => ({
      model: k,
      spec: MODELS[k].spec,
      credentialSet: !!process.env[MODELS[k].spec.envVar],
      requests: envelopes.map((e, i) => {
        const body = requestBody(MODELS[k].spec, e);
        const text = JSON.stringify(body);
        return { n: i + 1, taskId: e.taskId, promptSha256: e.promptSha256, imageSha256: e.imageSha256, bodySha256: sha256(Buffer.from(text)), bodyBytes: text.length, audit: auditRequest(body, e) };
      }),
    })),
  };
}

export interface LiveOptions {
  model: ModelKey;
  /** Which of the TRIALS trials this is; 1, the primary run, by default. */
  trial?: number;
  env?: Record<string, string | undefined>;
  transport?: Transport;
  /** The results folder; a trial after the first keeps its runs in a folder inside it. */
  store?: Gate4bStore;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
  /** Tests only: replace the frozen-input checks and inputs. */
  frozenCheck?: () => { final: string } & Partial<FrozenThrough4b>;
  envelopes?: FinalEnvelope[];
  answerKey?: FinalKeyTask[];
}

export interface LiveResult {
  runId: string;
  status: "complete" | "stopped";
  reason?: string;
  manifestSha256?: string;
}

export function finalMetricsFor(store: Gate4bStore, id: string, key: readonly FinalKeyTask[]) {
  const rows = [...store.recorded(id).values()].map((f) => {
    const a = readJson<{ taskId: string; grade: Grade }>(f);
    return { taskId: a.taskId, answer: a.grade.answer, correct: a.grade.correct, strictFormat: a.grade.strictFormat };
  });
  return computeFinalMetrics(key, rows);
}

export async function runFinal(o: LiveOptions): Promise<LiveResult> {
  const { spec }: { spec: ProviderSpec } = MODELS[o.model];
  const log = o.log ?? console.log;
  const now = o.now ?? (() => new Date());
  const sleep = o.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const trial = o.trial ?? 1;
  if (!Number.isInteger(trial) || trial < 1 || trial > TRIALS) throw new ImmutableRunError(`trial must be 1 to ${TRIALS}, a number fixed before any request`);
  const root = o.store ?? new Gate4bStore(FINAL_RESULTS_DIR);
  const store = trialStore(root, trial);
  const transport = o.transport ?? MODELS[o.model].transport;

  const frozen = (o.frozenCheck ?? realFrozenCheck)();
  if (o.model !== FIRST_MODEL) {
    const first = store.primaryRuns()[FIRST_MODEL];
    if (!first || !store.isComplete(first)) throw new ImmutableRunError(`${o.model} may not run before the ${FIRST_MODEL} primary run is complete`);
  }
  if (trial > 1) {
    const before = trialStore(root, trial - 1);
    const id = before.primaryRuns()[o.model];
    if (!id || !before.isComplete(id)) throw new ImmutableRunError(`${o.model} trial ${trial} may not start before trial ${trial - 1} is complete`);
  }
  const key = (o.env ?? process.env)[spec.envVar];
  if (!key) throw new MissingCredentialError(`${spec.envVar} is not set; no request was made for ${spec.displayName}`);

  const envelopes = o.envelopes ?? loadFinalEnvelopes();
  const answerKey = o.answerKey ?? loadFinalKey();
  const keyById = new Map(answerKey.map((t) => [t.taskId, t]));
  const run = {
    schemaVersion: "dielinebench.gate5.run/1",
    benchmark: "DielineBench final held-out benchmark: Physical Orientation Reasoning",
    finalFreezeSha256: frozen.final,
    model: o.model,
    trial,
    provider: spec.id,
    displayName: spec.displayName,
    requestedModel: spec.model,
    endpoint: spec.endpoint,
    publicHeaders: spec.publicHeaders,
    credential: `${spec.envVar} (value never recorded)`,
    config: spec.config,
    graderVersion: GRADER_VERSION,
    metricsVersion: METRICS_VERSION,
    harness: o.frozenCheck ? {} : harnessHashes(),
    order: envelopes.map((e) => ({ taskId: e.taskId, promptSha256: e.promptSha256, imageSha256: e.imageSha256 })),
    requests: "one fresh request per task: one user turn (frozen image + frozen prompt), no system prompt, no history, no tools",
    repetitions: `${TRIALS} trials per task, fixed before any request; every trial is reported and none is replaced`,
  };

  let id = store.primaryRuns()[o.model];
  let isPrimary = !!id;
  if (id) {
    if (store.isComplete(id)) throw new ImmutableRunError(`${o.model} trial ${trial} run ${id} is complete; it cannot be re-run or extended`);
    const { runId: _r, startedAt: _s, ...rest } = readJson<typeof run & { runId: string; startedAt: string }>(path.join(store.runDir(id), "run.json"));
    if (stableJson(rest) !== stableJson(run)) throw new ImmutableRunError(`${id} was started with a different configuration, harness or frozen input; it cannot be resumed`);
    log(`resuming unfinished primary run ${id}`);
  } else {
    id = finalRunId(o.model, trial, now());
    store.writeRun(id, { runId: id, startedAt: now().toISOString(), ...run });
    log(`started ${id}`);
  }
  const done = store.recorded(id);
  const stop = (reason: string): LiveResult => {
    log(`STOPPED ${o.model}: ${reason}`);
    return { runId: id!, status: "stopped", reason };
  };

  for (const [i, e] of envelopes.entries()) {
    const n = i + 1;
    if (done.has(e.taskId)) continue;
    const kt = keyById.get(e.taskId);
    if (!kt) return stop(`${e.taskId} is not in the answer key`);
    const bodyText = JSON.stringify(requestBody(spec, e));
    const audit = auditRequest(JSON.parse(bodyText), e);
    if (!audit.ok) return stop(`request audit failed for ${e.taskId}: ${audit.problems.join("; ")}`);

    let res: TransportResponse | null = null;
    let requestedAt = now();
    let latencyMs = 0;
    const retryHistory: { attempt: number; requestedAt: string; latencyMs: number; transient: boolean; detail: string }[] = [];
    for (let attempt = 1; ; attempt++) {
      requestedAt = now();
      const t0 = Date.now();
      let failure: string | null = null;
      try {
        res = await transport(spec.endpoint, { method: "POST", headers: { ...spec.publicHeaders, ...spec.authHeaders(key) }, body: bodyText });
      } catch (err) {
        res = null;
        failure = `network error: ${(err as Error).name}: ${(err as Error).message}`;
      }
      latencyMs = Date.now() - t0;
      if (res && res.status === 200) break;
      const transient = !res || res.status === 408 || res.status === 429 || res.status >= 500;
      const detail = failure ?? `HTTP ${res!.status}: ${res!.body.toString("utf8").slice(0, 2000)}`;
      const rec = { attempt, requestedAt: requestedAt.toISOString(), latencyMs, transient, detail };
      retryHistory.push(rec);
      store.writeAttempt(id, n, e.taskId, attempt, { taskId: e.taskId, ...rec });
      if (!transient) return stop(`${e.taskId}: ${detail.slice(0, 300)} (no model response; request not retried)`);
      if (attempt > RETRY_DELAYS_MS.length) return stop(`${e.taskId}: still failing after ${attempt} attempts: ${detail.slice(0, 300)}`);
      log(`  ${e.taskId}: transient failure (${detail.slice(0, 120)}); retry ${attempt} in ${RETRY_DELAYS_MS[attempt - 1]! / 1000}s`);
      await sleep(RETRY_DELAYS_MS[attempt - 1]!);
    }
    const respondedAt = now();
    const raw = store.writeRaw(id, n, e.taskId, res!.body);
    let json: unknown = null;
    try {
      json = JSON.parse(res!.body.toString("utf8"));
    } catch {
      /* graded below as an empty (invalid) answer */
    }
    const parsed = spec.parse(json);
    const matches: boolean | null = parsed.resolvedModel === null ? null : modelMatches(spec.model, parsed.resolvedModel);
    const grade: Grade = gradeDirection(parsed.text, kt.gold);
    store.writeArtifact(id, n, e.taskId, {
      runId: id,
      n,
      trial,
      taskId: e.taskId,
      model: o.model,
      provider: spec.id,
      requestedModel: spec.model,
      resolvedModel: parsed.resolvedModel,
      modelMatchesRequest: matches,
      config: spec.config,
      promptSha256: e.promptSha256,
      imageSha256: e.imageSha256,
      requestBodySha256: sha256(Buffer.from(bodyText)),
      requestAudit: { ok: audit.ok, otherStrings: audit.otherStrings },
      requestTimestamp: requestedAt.toISOString(),
      responseTimestamp: respondedAt.toISOString(),
      latencyMs,
      httpStatus: res!.status,
      providerRequestId: Object.fromEntries(spec.requestIdHeaders.filter((h) => res!.headers[h]).map((h) => [h, res!.headers[h]])),
      providerResponseId: parsed.responseId,
      finish: parsed.finish,
      usage: parsed.usage,
      rawResponse: { file: path.relative(store.runDir(id), raw.file).split(path.sep).join("/"), sha256: raw.sha256, bytes: res!.body.length, json: json !== null },
      visibleText: parsed.text,
      parsedAnswer: grade.answer,
      grade,
      retryHistory,
    });
    if (!isPrimary) {
      store.registerPrimary(o.model, id);
      isPrimary = true;
      log(`${id} is now the primary run for ${o.model}`);
    }
    log(`  ${e.taskId}: ${grade.valid ? "answered" : "invalid"}, ${latencyMs} ms, model ${parsed.resolvedModel}`);
    if (matches === false) {
      const reason = `${e.taskId}: response came from "${parsed.resolvedModel}", not the requested "${spec.model}"; the run is stopped and no other model is substituted`;
      store.writeManifest(id, { runId: id, status: "stopped", reason, artifacts: listArtifacts(store, id) });
      throw new ModelMismatchError(reason);
    }
  }
  const metrics = finalMetricsFor(store, id, answerKey);
  const manifestSha256 = store.writeManifest(id, { runId: id, status: "complete", model: o.model, trial, requestedModel: spec.model, finalFreezeSha256: frozen.final, artifacts: listArtifacts(store, id), metrics });
  log(`completed ${id}`);
  return { runId: id, status: "complete", manifestSha256 };
}

export { FINAL_FREEZE_FILE };
