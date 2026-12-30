/**
 * Gate 4B evaluation engine: request wrapper, request audit, dry run and the live run of one model.
 *
 * Policies (docs/gate-4b-plan.md), carried over from Gate 3/3B wherever they apply:
 *  - The Gate 1, 2, 3 and 4A freezes and the Gate 4B development freeze are verified before every command.
 *  - Model configurations are the frozen Gate 3 ones (Claude Opus 5.5, GPT-5.6 Sol, Gemini 4 Argon) and the Gate 3B
 *    one (GPT-6 Astra, effort max); request bodies come from those frozen adapters unchanged.
 *  - Every task is its own request: one user turn holding the frozen image and the frozen prompt, no system prompt,
 *    no history, no tools. The pair members of an appearance trap are separate requests like every other task.
 *  - GPT-6 Astra runs first; no other model may start until Astra's primary run is complete.
 *  - Every HTTP 200 is a model response: its raw bytes are kept, it is graded as-is and never re-requested.
 *    Network errors, 408, 429 and 5xx (no model output) are retried after 15 s, 60 s and 180 s; every attempt is
 *    logged. Any other error stops the run for a decision. A response from another model stops the run.
 *  - Everything is written once ("wx"); a primary run is never overwritten, extended after completion or replaced.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { hashFile } from "../gate2/common";
import { fetchTransport, MissingCredentialError, ModelMismatchError, RETRY_DELAYS_MS, type Transport, type TransportResponse } from "../gate3/evaluate";
import type { Envelope } from "../gate3/frozen";
import { modelMatches, PROVIDERS, type ProviderSpec } from "../gate3/providers";
import { ImmutableRunError, writeOnce } from "../gate3/store";
import { ASTRA, httpsTransport } from "../gate3b/astra";
import { checkFrozenThrough4a, GATE4B_FREEZE_FILE, PHYSICAL_DEV_REL, RESULTS_DIR, type FrozenThrough4a } from "./common";
import { loadAnswerKey, loadEnvelopes, verifyGate4bFreeze, type Gate4bEnvelope } from "./frozen-set";
import { gradeAnswer, GRADER_VERSION, type Grade } from "./grade";
import { computeMetrics, METRICS_VERSION, type AnswerKey } from "./metrics";

export const MODEL_KEYS = ["astra", "anthropic", "openai", "google"] as const;
export type ModelKey = (typeof MODEL_KEYS)[number];
export const FIRST_MODEL: ModelKey = "astra";

const withNote = (spec: ProviderSpec, imageResolution: string): ProviderSpec => ({ ...spec, config: { ...spec.config, imageResolution } });
export const MODELS: Record<ModelKey, { spec: ProviderSpec; transport: Transport }> = {
  astra: { spec: ASTRA, transport: httpsTransport },
  anthropic: { spec: withNote(PROVIDERS.anthropic, "not exposed; PNG sent at native size (Gate 4B images are at most 1568 px on the long side)"), transport: fetchTransport },
  openai: { spec: PROVIDERS.openai, transport: fetchTransport },
  google: { spec: PROVIDERS.google, transport: fetchTransport },
};

/** The frozen adapter's request body. Its task-id and phase fields are bookkeeping that the adapters never send. */
export const requestBody = (spec: ProviderSpec, e: Gate4bEnvelope) => spec.body({ variantId: e.taskId, phase: "canonical", promptText: e.promptText, promptSha256: e.promptSha256, image: e.image, imageSha256: e.imageSha256, imageMediaType: e.imageMediaType } satisfies Envelope);

// ---------------------------------------------------------------- request audit

/** Words that would mean grading, provenance or physical-record material had reached a request. */
export const FORBIDDEN = /\bgold\b|oracle|\bbasis\b|annotation|mountain|valley|\bSPD\d|\bF\d{2}[A-Z]?\b|sha256|transform|candidate|appearance-bias|emergent|\binterior\b|\bexterior\b|accepted|photo|\bC[1-8]\b|answer key|physical-dev|gate ?4|fold-?result|finalOrientation|finalAdjacent|printedFace/i;

export interface BodyAudit {
  ok: boolean;
  problems: string[];
  promptMatches: boolean;
  imageMatches: boolean;
  userTurns: number;
  otherStrings: string[];
}

/** Proves a request body carries only the frozen prompt, the frozen image and short protocol identifiers. */
export function auditBody(body: unknown, e: Gate4bEnvelope): BodyAudit {
  const problems: string[] = [];
  let promptHits = 0;
  let imageHits = 0;
  let userTurns = 0;
  const other = new Set<string>();
  const b64 = e.image.toString("base64");
  const walk = (v: unknown, at: string) => {
    if (typeof v === "string") {
      if (v === e.promptText) promptHits++;
      else if (v === b64 || v === `data:${e.imageMediaType};base64,${b64}`) imageHits++;
      else if (v.length <= 48 && /^[A-Za-z0-9_.\-/: ]+$/.test(v)) other.add(v);
      else problems.push(`unexpected free text at ${at}: ${v.slice(0, 60)}`);
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`));
    else if (v && typeof v === "object") {
      const role = (v as { role?: unknown }).role;
      if (role === "user") userTurns++;
      else if (role !== undefined) problems.push(`a non-user turn (${String(role)}) at ${at}`);
      for (const [k, x] of Object.entries(v)) {
        if (/^(system|instructions|systemInstruction|tools|previous_response_id|conversation)$/.test(k)) problems.push(`${k} is set at ${at}`);
        walk(x, `${at}.${k}`);
      }
    }
  };
  walk(body, "body");
  if (promptHits !== 1) problems.push(`frozen prompt appears ${promptHits} times (expected 1)`);
  if (imageHits !== 1) problems.push(`frozen image appears ${imageHits} times (expected 1)`);
  if (userTurns !== 1) problems.push(`${userTurns} user turns (expected exactly 1, no history)`);
  if (other.has(e.taskId) || JSON.stringify(body).includes(e.taskId)) problems.push("the task id appears in the request");
  const outside = JSON.stringify(body).split(b64).join("<image>").split(JSON.stringify(e.promptText).slice(1, -1)).join("<prompt>");
  const leak = FORBIDDEN.exec(outside) ?? FORBIDDEN.exec(e.promptText);
  if (leak) problems.push(`forbidden marker in request: ${leak[0]}`);
  return { ok: problems.length === 0, problems, promptMatches: promptHits === 1, imageMatches: imageHits === 1, userTurns, otherStrings: [...other].sort() };
}

// ---------------------------------------------------------------- dry run

export interface PlannedRequest {
  n: number;
  taskId: string;
  promptSha256: string;
  imageSha256: string;
  bodySha256: string;
  bodyBytes: number;
  audit: BodyAudit;
}

export function planRequests(spec: ProviderSpec, envelopes: Gate4bEnvelope[]): PlannedRequest[] {
  return envelopes.map((e, i) => {
    const body = requestBody(spec, e);
    const text = JSON.stringify(body);
    return { n: i + 1, taskId: e.taskId, promptSha256: e.promptSha256, imageSha256: e.imageSha256, bodySha256: sha256(Buffer.from(text)), bodyBytes: text.length, audit: auditBody(body, e) };
  });
}

/** Checks that no request input is, or is read from, a photo, fold result, oracle output or answer file. */
export function leakProof(envelopes: Gate4bEnvelope[], filesRead: string[]) {
  const physical = new Map<string, string>();
  const walk = (dir: string): void => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const f = path.join(dir, d.name);
      if (d.isDirectory()) walk(f);
      else physical.set(hashFile(f), path.relative(PATHS.root, f).split(path.sep).join("/"));
    }
  };
  walk(path.join(PATHS.root, PHYSICAL_DEV_REL));
  const badReads = filesRead.filter((f) => !/^benchmark\/gate4b\/tasks\/[^/]+\/model\/(prompt\.txt|image\.png)$/.test(f));
  const sameBytes = envelopes.flatMap((e) => [e.imageSha256, e.promptSha256].filter((h) => physical.has(h)).map((h) => `${e.taskId}: identical to ${physical.get(h)}`));
  const markers = envelopes.flatMap((e) => (FORBIDDEN.test(e.promptText) ? [`${e.taskId}: ${FORBIDDEN.exec(e.promptText)![0]}`] : []));
  return { ok: !badReads.length && !sameBytes.length && !markers.length, filesRead: filesRead.length, onlyModelFiles: badReads.length === 0, badReads, physicalDevFilesCompared: physical.size, identicalToPhysicalDevFile: sameBytes, forbiddenMarkersInPrompts: markers };
}

export function dryRun(keys: readonly ModelKey[] = MODEL_KEYS) {
  const frozen = checkFrozenThrough4a();
  const v = verifyGate4bFreeze();
  if (!v || v.mismatches.length) throw new ImmutableRunError(`Gate 4B freeze does not verify: ${v ? v.mismatches.slice(0, 5).join(", ") : "missing"}`);
  const filesRead: string[] = [];
  const envelopes = loadEnvelopes({ onRead: (rel) => filesRead.push(rel) });
  return {
    frozen,
    gate4bFreeze: { sha256: hashFile(GATE4B_FREEZE_FILE), match: v.match, total: v.total },
    leakProof: leakProof(envelopes, filesRead),
    plans: keys.map((k) => ({ model: k, spec: MODELS[k].spec, credentialSet: !!process.env[MODELS[k].spec.envVar], requests: planRequests(MODELS[k].spec, envelopes) })),
  };
}

// ---------------------------------------------------------------- run storage

export class Gate4bStore {
  constructor(readonly resultsDir: string = RESULTS_DIR) {}
  runDir = (id: string) => path.join(this.resultsDir, "runs", id);
  private primaryFile = () => path.join(this.resultsDir, "primary-runs.json");
  primaryRuns(): Partial<Record<ModelKey, string>> {
    return fs.existsSync(this.primaryFile()) ? JSON.parse(fs.readFileSync(this.primaryFile(), "utf8")) : {};
  }
  registerPrimary(model: ModelKey, id: string): void {
    const cur = this.primaryRuns();
    if (cur[model]) throw new ImmutableRunError(`${model} already has a primary run (${cur[model]}); the primary run is immutable`);
    const tmp = `${this.primaryFile()}.tmp`;
    fs.mkdirSync(this.resultsDir, { recursive: true });
    fs.writeFileSync(tmp, stableJson({ ...cur, [model]: id }), { flag: "wx" });
    fs.renameSync(tmp, this.primaryFile());
  }
  isComplete = (id: string) => fs.existsSync(path.join(this.runDir(id), "run-manifest.json"));
  recorded(id: string): Map<string, string> {
    const dir = path.join(this.runDir(id), "requests");
    if (!fs.existsSync(dir)) return new Map();
    return new Map(fs.readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => [f.replace(/^\d\d-/, "").replace(/\.json$/, ""), path.join(dir, f)] as [string, string]));
  }
  writeRun = (id: string, run: unknown) => writeOnce(path.join(this.runDir(id), "run.json"), stableJson(run));
  writeRaw(id: string, n: number, taskId: string, bytes: Buffer) {
    const file = path.join(this.runDir(id), "raw", `${String(n).padStart(2, "0")}-${taskId}.response.raw`);
    return { file, sha256: writeOnce(file, bytes) };
  }
  writeArtifact = (id: string, n: number, taskId: string, a: unknown) => writeOnce(path.join(this.runDir(id), "requests", `${String(n).padStart(2, "0")}-${taskId}.json`), stableJson(a));
  writeAttempt = (id: string, n: number, taskId: string, attempt: number, a: unknown) => writeOnce(path.join(this.runDir(id), "attempts", `${String(n).padStart(2, "0")}-${taskId}-attempt${attempt}.json`), stableJson(a));
  writeManifest = (id: string, m: unknown) => writeOnce(path.join(this.runDir(id), "run-manifest.json"), stableJson(m));
}

export const gate4bRunId = (model: ModelKey, at: Date) => `RUN-gate4b-dev-${model}-${at.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}`;

/** Files whose content defines a run; a resumed run must match them. */
const harnessHashes = () => {
  const files = [...fs.readdirSync(path.join(PATHS.root, "scripts/gate4b")).filter((f) => f.endsWith(".ts")).sort().map((f) => `scripts/gate4b/${f}`), "docs/gate-4b-plan.md", "scripts/gate3/providers.ts", "scripts/gate3/evaluate.ts", "scripts/gate3/store.ts", "scripts/gate3b/astra.ts"];
  return Object.fromEntries(files.map((f) => [f, hashFile(path.join(PATHS.root, f))]));
};

// ---------------------------------------------------------------- live run

export interface LiveOptions {
  model: ModelKey;
  env?: Record<string, string | undefined>;
  transport?: Transport;
  store?: Gate4bStore;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
  /** Tests only: replace the frozen-input checks and inputs. */
  frozenCheck?: () => FrozenThrough4a & { gate4b: string };
  envelopes?: Gate4bEnvelope[];
  answerKey?: AnswerKey;
}

export interface LiveResult {
  runId: string;
  status: "complete" | "stopped";
  reason?: string;
  manifestSha256?: string;
}

function realFrozenCheck(): FrozenThrough4a & { gate4b: string } {
  const frozen = checkFrozenThrough4a();
  const v = verifyGate4bFreeze();
  if (!v || v.mismatches.length) throw new ImmutableRunError(`Gate 4B freeze does not verify: ${v ? v.mismatches.slice(0, 5).join(", ") : "missing"}`);
  return { ...frozen, gate4b: hashFile(GATE4B_FREEZE_FILE) };
}

export async function runLive(o: LiveOptions): Promise<LiveResult> {
  const { spec } = MODELS[o.model];
  const log = o.log ?? console.log;
  const now = o.now ?? (() => new Date());
  const sleep = o.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const store = o.store ?? new Gate4bStore();
  const transport = o.transport ?? MODELS[o.model].transport;

  const frozen = (o.frozenCheck ?? realFrozenCheck)();
  if (o.model !== FIRST_MODEL) {
    const first = store.primaryRuns()[FIRST_MODEL];
    if (!first || !store.isComplete(first)) throw new ImmutableRunError(`${o.model} may not run before the ${FIRST_MODEL} primary run is complete`);
  }
  const key = (o.env ?? process.env)[spec.envVar];
  if (!key) throw new MissingCredentialError(`${spec.envVar} is not set; no request was made for ${spec.displayName}`);

  const envelopes = o.envelopes ?? loadEnvelopes();
  const answerKey = o.answerKey ?? loadAnswerKey();
  const keyById = new Map(answerKey.tasks.map((t) => [t.taskId, t]));
  const run = {
    schemaVersion: "dielinebench.gate4b.run/1",
    benchmark: "DielineBench Gate 4B development stress test (development structures only)",
    frozenReferences: { gate1: frozen.gate1.sha256, gate2: frozen.gate2.sha256, gate3: frozen.gate3.sha256, gate4a: frozen.gate4a.sha256, gate4bDev: frozen.gate4b },
    model: o.model,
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
    repetitions: "one primary request per task",
  };

  let id = store.primaryRuns()[o.model];
  let isPrimary = !!id;
  if (id) {
    if (store.isComplete(id)) throw new ImmutableRunError(`${o.model} primary run ${id} is complete; it cannot be re-run or extended`);
    const { runId: _r, startedAt: _s, ...rest } = readJson<typeof run & { runId: string; startedAt: string }>(path.join(store.runDir(id), "run.json"));
    if (stableJson(rest) !== stableJson(run)) throw new ImmutableRunError(`${id} was started with a different configuration, harness or frozen input; it cannot be resumed`);
    log(`resuming unfinished primary run ${id}`);
  } else {
    id = gate4bRunId(o.model, now());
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
    const audit = auditBody(JSON.parse(bodyText), e);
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
      /* graded below as an empty (unparsed) answer */
    }
    const parsed = spec.parse(json);
    const matches: boolean | null = parsed.resolvedModel === null ? null : modelMatches(spec.model, parsed.resolvedModel);
    const grade: Grade = gradeAnswer(parsed.text, kt.choices, kt.gold);
    store.writeArtifact(id, n, e.taskId, {
      runId: id,
      n,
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
    log(`  ${e.taskId}: ${grade.answer ?? "unparsed"} (${grade.correct ? "correct" : "incorrect"}), ${latencyMs} ms, model ${parsed.resolvedModel}`);
    if (matches === false) {
      const reason = `${e.taskId}: response came from "${parsed.resolvedModel}", not the requested "${spec.model}"; the run is stopped and no other model is substituted`;
      store.writeManifest(id, { runId: id, status: "stopped", reason, artifacts: listArtifacts(store, id) });
      throw new ModelMismatchError(reason);
    }
  }
  const metrics = metricsFor(store, id, answerKey);
  const manifestSha256 = store.writeManifest(id, { runId: id, status: "complete", model: o.model, requestedModel: spec.model, gate4bDevFreezeSha256: frozen.gate4b, artifacts: listArtifacts(store, id), metrics });
  log(`completed ${id}`);
  return { runId: id, status: "complete", manifestSha256 };
}

export function listArtifacts(store: Gate4bStore, id: string) {
  return [...store.recorded(id).entries()].map(([taskId, file]) => {
    const a = readJson<{ rawResponse: { file: string; sha256: string } }>(file);
    return { taskId, file: path.relative(store.runDir(id), file).split(path.sep).join("/"), sha256: sha256(fs.readFileSync(file)), rawFile: a.rawResponse.file, rawSha256: a.rawResponse.sha256 };
  });
}

export function metricsFor(store: Gate4bStore, id: string, key: AnswerKey) {
  const rows = [...store.recorded(id).values()].map((f) => {
    const a = readJson<{ taskId: string; grade: Grade }>(f);
    return { taskId: a.taskId, answer: a.grade.answer, correct: a.grade.correct };
  });
  return computeMetrics(key, rows);
}
