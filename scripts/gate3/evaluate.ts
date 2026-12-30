/**
 * Gate 3 evaluation engine: the dry-run plan and the live run of one provider.
 *
 * Policies (docs/gate-3-plan.md):
 *  - Frozen inputs are verified before every command.
 *  - One primary run per provider: the five cases first, then the six counterfactuals, one request each.
 *  - Every HTTP 200 is a model response: its raw bytes are kept, it is graded as-is, and it is never re-requested.
 *  - Transient failures with no model response (network error, 408, 429, 5xx) are retried a bounded
 *    number of times; every attempt is logged. Any other error stops the provider for a decision.
 *  - A run becomes the provider's primary run when its first model response is recorded.
 *  - A response from a model other than the one requested stops the provider; nothing is substituted.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson, sha256 } from "@dielinebench/corpus-analyzer";
import { GATE2_FREEZE_FILE, hashFile } from "../gate2/common";
import { GRADER_VERSION, type CaseGrade } from "../gate2/grader";
import { checkFrozenInputs, loadEnvelopes, type Envelope, type FrozenCheck } from "./frozen";
import { frozenPairs, gradeText } from "./grading";
import { canonicalMetrics, scorePair, summarizeCounterfactuals } from "./metrics";
import { modelMatches, PROVIDERS, type ProviderId, type ProviderSpec } from "./providers";
import { ImmutableRunError, RunStore, runId, writeOnce } from "./store";

export class MissingCredentialError extends Error {}
export class ModelMismatchError extends Error {}
export class ProviderStoppedError extends Error {}

export interface TransportResponse {
  status: number;
  headers: Record<string, string>;
  body: Buffer;
}
export type Transport = (url: string, init: { method: "POST"; headers: Record<string, string>; body: string }) => Promise<TransportResponse>;

const REQUEST_TIMEOUT_MS = 20 * 60 * 1000;
export const RETRY_DELAYS_MS = [15_000, 60_000, 180_000];

export const fetchTransport: Transport = async (url, init) => {
  const res = await fetch(url, { ...init, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const headers: Record<string, string> = {};
  res.headers.forEach((v, k) => (headers[k.toLowerCase()] = v));
  return { status: res.status, headers, body: Buffer.from(await res.arrayBuffer()) };
};

/** Files whose content defines the run: recorded in run.json so a resumed run must match them. */
const HARNESS_FILES = ["docs/gate-3-plan.md", ...["evaluate", "frozen", "grading", "metrics", "providers", "store"].map((f) => `scripts/gate3/${f}.ts`)];
const harnessHashes = () => Object.fromEntries(HARNESS_FILES.map((f) => [f, hashFile(path.join(PATHS.root, f))]));

// ---------------------------------------------------------------- request audit

const IMAGE_MARK = "<frozen image bytes>";
/** Words that would mean grading or provenance material had leaked into a request. */
const FORBIDDEN = /expectedResponse|requirements|evidence|\bgold\b|answersThatFlip|counterfactual|\bDB-P\d|\bSPD\d|oracle|regionCrossings|panelAt|lineKind|\bP\d{2}\b|\b[CFGK]\d{2}\b|\bK\d\b|sha256/i;

export interface BodyAudit {
  ok: boolean;
  problems: string[];
  promptMatches: boolean;
  imageMatches: boolean;
  otherStrings: string[];
}

/** Proves a request body carries only the frozen prompt, the frozen image and short protocol identifiers. */
export function auditBody(body: unknown, e: Envelope): BodyAudit {
  const problems: string[] = [];
  let promptHits = 0;
  let imageHits = 0;
  const other = new Set<string>();
  const b64 = e.image.toString("base64");
  const walk = (v: unknown, at: string) => {
    if (typeof v === "string") {
      if (v === e.promptText) promptHits++;
      else if (v === b64 || v === `data:${e.imageMediaType};base64,${b64}`) imageHits++;
      else if (v.length <= 48 && /^[A-Za-z0-9_.\-/: ]+$/.test(v)) other.add(v);
      else problems.push(`unexpected free text at ${at}: ${v.slice(0, 60)}`);
    } else if (Array.isArray(v)) v.forEach((x, i) => walk(x, `${at}[${i}]`));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`);
  };
  walk(body, "body");
  if (promptHits !== 1) problems.push(`frozen prompt text appears ${promptHits} times (expected exactly 1)`);
  if (imageHits !== 1) problems.push(`frozen image appears ${imageHits} times (expected exactly 1)`);
  const text = JSON.stringify(body).split(b64).join(IMAGE_MARK);
  const promptless = text.split(JSON.stringify(e.promptText).slice(1, -1)).join("<frozen prompt>");
  const leak = FORBIDDEN.exec(promptless);
  if (leak) problems.push(`forbidden marker in request: ${leak[0]}`);
  if (FORBIDDEN.test(e.promptText)) problems.push("frozen prompt itself contains a forbidden marker");
  return { ok: problems.length === 0, problems, promptMatches: promptHits === 1, imageMatches: imageHits === 1, otherStrings: [...other].sort() };
}

// ---------------------------------------------------------------- dry run

export interface PlannedRequest {
  n: number;
  variantId: string;
  phase: string;
  promptSha256: string;
  imageSha256: string;
  bodySha256: string;
  bodyBytes: number;
  audit: BodyAudit;
}

export function planRequests(spec: ProviderSpec, envelopes: Envelope[]): PlannedRequest[] {
  return envelopes.map((e, i) => {
    const body = spec.body(e);
    const text = JSON.stringify(body);
    return { n: i + 1, variantId: e.variantId, phase: e.phase, promptSha256: e.promptSha256, imageSha256: e.imageSha256, bodySha256: sha256(Buffer.from(text)), bodyBytes: text.length, audit: auditBody(body, e) };
  });
}

export function dryRun(providers: ProviderId[]): { frozen: FrozenCheck; filesRead: string[]; plans: { spec: ProviderSpec; credentialSet: boolean; requests: PlannedRequest[] }[] } {
  const frozen = checkFrozenInputs();
  const filesRead: string[] = [];
  const envelopes = loadEnvelopes((rel) => filesRead.push(rel));
  return {
    frozen,
    filesRead,
    plans: providers.map((p) => ({ spec: PROVIDERS[p], credentialSet: !!process.env[PROVIDERS[p].envVar], requests: planRequests(PROVIDERS[p], envelopes) })),
  };
}

// ---------------------------------------------------------------- live run

export interface LiveOptions {
  provider: ProviderId;
  env?: Record<string, string | undefined>;
  transport?: Transport;
  store?: RunStore;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
  /** Tests only: skip the real frozen-input check. */
  frozenCheck?: () => FrozenCheck;
}

export interface LiveResult {
  runId: string;
  status: "complete" | "stopped";
  reason?: string;
  manifestSha256?: string;
}

export async function runLive(o: LiveOptions): Promise<LiveResult> {
  const spec = PROVIDERS[o.provider];
  const log = o.log ?? console.log;
  const now = o.now ?? (() => new Date());
  const sleep = o.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const store = o.store ?? new RunStore();
  const transport = o.transport ?? fetchTransport;

  const frozen = (o.frozenCheck ?? checkFrozenInputs)();
  const key = (o.env ?? process.env)[spec.envVar];
  if (!key) throw new MissingCredentialError(`${spec.envVar} is not set; no request was made for ${spec.displayName}`);

  const envelopes = loadEnvelopes();
  const harness = harnessHashes();
  const run = {
    schemaVersion: "dielinebench.gate3.run/1",
    benchmark: "DielineBench Pilot-5",
    gate1FreezeSha256: frozen.gate1.sha256,
    gate2FreezeSha256: frozen.gate2.sha256,
    provider: spec.id,
    displayName: spec.displayName,
    requestedModel: spec.model,
    endpoint: spec.endpoint,
    publicHeaders: spec.publicHeaders,
    credential: `${spec.envVar} (value never recorded)`,
    config: spec.config,
    graderVersion: GRADER_VERSION,
    harness,
    order: envelopes.map((e) => ({ variantId: e.variantId, phase: e.phase, promptSha256: e.promptSha256, imageSha256: e.imageSha256 })),
    repetitions: "one primary request per variant",
  };

  // Resume an unfinished primary run only if nothing about the run definition changed.
  let id = store.primaryRuns()[spec.id];
  let isPrimary = !!id;
  if (id) {
    if (store.isComplete(id)) throw new ImmutableRunError(`${spec.id} primary run ${id} is complete; it cannot be re-run or extended`);
    const stored = JSON.parse(fs.readFileSync(path.join(store.runDir(id), "run.json"), "utf8")) as typeof run & { runId: string; startedAt: string };
    const { runId: _r, startedAt: _s, ...rest } = stored;
    if (JSON.stringify(rest) !== JSON.stringify(JSON.parse(JSON.stringify(run)))) throw new ImmutableRunError(`${id} was started with a different configuration, harness or frozen input; it cannot be resumed`);
    log(`resuming unfinished primary run ${id}`);
  } else {
    id = runId(spec.id, now());
    store.writeRun(id, { runId: id, startedAt: now().toISOString(), ...run });
    log(`started ${id}`);
  }

  const done = store.recorded(id);
  const attemptsDir = path.join(store.runDir(id), "attempts");
  const stop = (reason: string): LiveResult => {
    log(`STOPPED ${spec.id}: ${reason}`);
    return { runId: id!, status: "stopped", reason };
  };

  for (const [i, e] of envelopes.entries()) {
    const n = i + 1;
    if (done.has(e.variantId)) continue;
    const bodyText = JSON.stringify(spec.body(e));
    const audit = auditBody(JSON.parse(bodyText), e);
    if (!audit.ok) return stop(`request audit failed for ${e.variantId}: ${audit.problems.join("; ")}`);

    let res: TransportResponse | null = null;
    let requestedAt = now();
    let latencyMs = 0;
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
      writeOnce(path.join(attemptsDir, `${String(n).padStart(2, "0")}-${e.variantId}-attempt${attempt}.json`), JSON.stringify({ variantId: e.variantId, attempt, requestedAt: requestedAt.toISOString(), latencyMs, transient, detail }, null, 2));
      if (!transient) return stop(`${e.variantId}: ${detail.slice(0, 300)} (no model response; request not retried)`);
      if (attempt > RETRY_DELAYS_MS.length) return stop(`${e.variantId}: still failing after ${attempt} attempts: ${detail.slice(0, 300)}`);
      log(`  ${e.variantId}: transient failure (${detail.slice(0, 120)}); retry ${attempt} in ${RETRY_DELAYS_MS[attempt - 1]! / 1000}s`);
      await sleep(RETRY_DELAYS_MS[attempt - 1]!);
    }
    const respondedAt = now();
    const raw = store.writeRaw(id, n, e.variantId, res!.body);

    let json: unknown = null;
    try {
      json = JSON.parse(res!.body.toString("utf8"));
    } catch {
      /* graded below as an empty (malformed) answer */
    }
    const parsed = spec.parse(json);
    // null: the body could not be read, so the model's identity is unverifiable (recorded, not a substitution).
    const matches: boolean | null = parsed.resolvedModel === null ? null : modelMatches(spec.model, parsed.resolvedModel);
    const { grade, parsedAnswer } = gradeText(e.variantId, parsed.text);
    const artifact = {
      runId: id,
      n,
      caseId: e.variantId,
      counterfactual: e.phase === "counterfactual",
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
      parsedAnswer,
      grade,
      strictFormatCompliance: grade.strictFormatCompliance,
    };
    store.writeArtifact(id, n, e.variantId, artifact);
    if (!isPrimary) {
      store.registerPrimary(spec.id, id);
      isPrimary = true;
      log(`${id} is now the primary run for ${spec.id}`);
    }
    log(`  ${e.variantId}: ${grade.responseStatus}, ${grade.counts.correct}/${grade.requirements.length} correct, ${latencyMs} ms, model ${parsed.resolvedModel}`);
    if (matches === false) {
      const reason = `${e.variantId}: response came from "${parsed.resolvedModel}", not the requested "${spec.model}"; the run is stopped and no other model is substituted`;
      store.writeManifest(id, { runId: id, status: "stopped", reason, artifacts: listArtifacts(store, id) });
      throw new ModelMismatchError(reason);
    }
  }

  const artifacts = listArtifacts(store, id);
  const metrics = metricsFor(store, id);
  const manifestSha256 = store.writeManifest(id, { runId: id, status: "complete", provider: spec.id, requestedModel: spec.model, gate2FreezeSha256: frozen.gate2.sha256, artifacts, metrics });
  log(`completed ${id}`);
  return { runId: id, status: "complete", manifestSha256 };
}

export function listArtifacts(store: RunStore, id: string) {
  return [...store.recorded(id).entries()].map(([variantId, file]) => {
    const a = JSON.parse(fs.readFileSync(file, "utf8")) as { rawResponse: { file: string; sha256: string } };
    return { variantId, file: path.relative(store.runDir(id), file).split(path.sep).join("/"), sha256: sha256(fs.readFileSync(file)), rawFile: a.rawResponse.file, rawSha256: a.rawResponse.sha256 };
  });
}

/** Metrics of a run from its recorded artifacts (canonical cases and counterfactual pairs). */
export function metricsFor(store: RunStore, id: string) {
  const grades = new Map([...store.recorded(id).entries()].map(([v, f]) => [v, (JSON.parse(fs.readFileSync(f, "utf8")) as { grade: CaseGrade }).grade]));
  const pairs = frozenPairs();
  const canonical = readJson<{ cases: string[] }>(GATE2_FREEZE_FILE).cases.filter((c) => grades.has(c)).map((c) => grades.get(c)!);
  const scored = pairs.filter((p) => grades.has(p.caseId) && grades.has(p.counterfactualId)).map((p) => scorePair(grades.get(p.caseId)!, grades.get(p.counterfactualId)!, p.changedUnits));
  return { canonical: canonicalMetrics(canonical), counterfactual: summarizeCounterfactuals(scored, pairs.filter((p) => grades.has(p.counterfactualId)).map((p) => grades.get(p.counterfactualId)!)) };
}
