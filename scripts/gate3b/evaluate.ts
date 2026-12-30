/**
 * Gate 3B evaluation engine: the GPT-6 Astra supplemental run.
 *
 * The run loop follows scripts/gate3/evaluate.ts runLive step for step. It is restated here,
 * not shared, because the Gate 3 harness is frozen with the original results and may not change.
 * Everything that defines the task is imported unchanged from Gate 3: frozen inputs, request audit,
 * grading, metrics, response parsing, retry delays and write-once storage.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, sha256 } from "@dielinebench/corpus-analyzer";
import { hashFile } from "../gate2/common";
import { GRADER_VERSION } from "../gate2/grader";
import { auditBody, listArtifacts, metricsFor, MissingCredentialError, ModelMismatchError, planRequests, RETRY_DELAYS_MS, type LiveResult, type Transport, type TransportResponse } from "../gate3/evaluate";
import { GATE3_FREEZE_FILE, verifyGate3Freeze } from "../gate3/freeze";
import { checkFrozenInputs, FrozenInputError, loadEnvelopes, type FrozenCheck } from "../gate3/frozen";
import { gradeText } from "../gate3/grading";
import { modelMatches } from "../gate3/providers";
import { ImmutableRunError, RESULTS_DIR, RunStore, writeOnce } from "../gate3/store";
import { ASTRA, httpsTransport } from "./astra";

export const GATE3_FREEZE_SHA256 = "84f82c0dd353b2ed1accb267e897eb4d54ce812e19a3dc76c465251ad2133bd1";
export const GATE3B_RESULTS_DIR = path.join(RESULTS_DIR, "gate3b");

const HARNESS_FILES = [
  "docs/gate-3b-plan.md",
  "docs/gate-3-plan.md",
  ...["astra", "evaluate"].map((f) => `scripts/gate3b/${f}.ts`),
  ...["evaluate", "frozen", "grading", "metrics", "providers", "store", "freeze"].map((f) => `scripts/gate3/${f}.ts`),
];
const harnessHashes = () => Object.fromEntries(HARNESS_FILES.map((f) => [f, hashFile(path.join(PATHS.root, f))]));

export const gate3bRunId = (at: Date) => `RUN-gate3b-pilot5-openai-gpt-6-astra-${at.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}`;

export interface Gate3bFrozenCheck extends FrozenCheck {
  gate3: { file: string; sha256: string; total: number; match: number };
}

/** Gate 1 and Gate 2 freezes, plus the frozen original Gate 3 results. Throws on any mismatch. */
export function checkAllFrozen(): Gate3bFrozenCheck {
  const base = checkFrozenInputs();
  const sha = fs.existsSync(GATE3_FREEZE_FILE) ? hashFile(GATE3_FREEZE_FILE) : null;
  if (sha !== GATE3_FREEZE_SHA256) throw new FrozenInputError(`Gate 3 results freeze hash is ${sha}, expected ${GATE3_FREEZE_SHA256}`);
  const v = verifyGate3Freeze()!;
  if (v.mismatches.length) throw new FrozenInputError(`Gate 3 results freeze: ${v.mismatches.length} file(s) changed: ${v.mismatches.slice(0, 5).join(", ")}`);
  return { ...base, gate3: { file: "benchmark/results/gate3-freeze.json", sha256: sha, total: v.total, match: v.match } };
}

export function dryRun() {
  const frozen = checkAllFrozen();
  const filesRead: string[] = [];
  const envelopes = loadEnvelopes((rel) => filesRead.push(rel));
  return { frozen, filesRead, spec: ASTRA, credentialSet: !!process.env[ASTRA.envVar], requests: planRequests(ASTRA, envelopes) };
}

export interface Gate3bOptions {
  env?: Record<string, string | undefined>;
  transport?: Transport;
  store?: RunStore;
  now?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  log?: (line: string) => void;
  /** Tests only: skip the real frozen-input check. */
  frozenCheck?: () => Gate3bFrozenCheck;
}

export async function runGate3b(o: Gate3bOptions = {}): Promise<LiveResult> {
  const spec = ASTRA;
  const log = o.log ?? console.log;
  const now = o.now ?? (() => new Date());
  const sleep = o.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
  const store = o.store ?? new RunStore(GATE3B_RESULTS_DIR);
  const transport = o.transport ?? httpsTransport;

  const frozen = (o.frozenCheck ?? checkAllFrozen)();
  const key = (o.env ?? process.env)[spec.envVar];
  if (!key) throw new MissingCredentialError(`${spec.envVar} is not set; no request was made for ${spec.displayName}`);

  const envelopes = loadEnvelopes();
  const run = {
    schemaVersion: "dielinebench.gate3b.run/1",
    benchmark: "DielineBench Pilot-5",
    experiment: "Gate 3B — GPT-6 Astra Supplemental Frontier Check (after, and separate from, the frozen Gate 3 results)",
    gate1FreezeSha256: frozen.gate1.sha256,
    gate2FreezeSha256: frozen.gate2.sha256,
    gate3FreezeSha256: frozen.gate3.sha256,
    provider: spec.id,
    displayName: spec.displayName,
    requestedModel: spec.model,
    endpoint: spec.endpoint,
    publicHeaders: spec.publicHeaders,
    credential: `${spec.envVar} (value never recorded)`,
    config: spec.config,
    graderVersion: GRADER_VERSION,
    harness: harnessHashes(),
    order: envelopes.map((e) => ({ variantId: e.variantId, phase: e.phase, promptSha256: e.promptSha256, imageSha256: e.imageSha256 })),
    repetitions: "one primary request per variant",
  };

  // Resume an unfinished primary run only if nothing about the run definition changed.
  let id = store.primaryRuns()[spec.id];
  let isPrimary = !!id;
  if (id) {
    if (store.isComplete(id)) throw new ImmutableRunError(`Gate 3B primary run ${id} is complete; it cannot be re-run or extended`);
    const stored = JSON.parse(fs.readFileSync(path.join(store.runDir(id), "run.json"), "utf8")) as typeof run & { runId: string; startedAt: string };
    const { runId: _r, startedAt: _s, ...rest } = stored;
    if (JSON.stringify(rest) !== JSON.stringify(JSON.parse(JSON.stringify(run)))) throw new ImmutableRunError(`${id} was started with a different configuration, harness or frozen input; it cannot be resumed`);
    log(`resuming unfinished primary run ${id}`);
  } else {
    id = gate3bRunId(now());
    store.writeRun(id, { runId: id, startedAt: now().toISOString(), ...run });
    log(`started ${id}`);
  }

  const done = store.recorded(id);
  const attemptsDir = path.join(store.runDir(id), "attempts");
  const stop = (reason: string): LiveResult => {
    log(`STOPPED gate3b: ${reason}`);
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
    const matches: boolean | null = parsed.resolvedModel === null ? null : modelMatches(spec.model, parsed.resolvedModel);
    const { grade, parsedAnswer } = gradeText(e.variantId, parsed.text);
    store.writeArtifact(id, n, e.variantId, {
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
    });
    if (!isPrimary) {
      store.registerPrimary(spec.id, id);
      isPrimary = true;
      log(`${id} is now the Gate 3B primary run`);
    }
    log(`  ${e.variantId}: ${grade.responseStatus}, ${grade.counts.correct}/${grade.requirements.length} correct, ${latencyMs} ms, model ${parsed.resolvedModel}`);
    if (matches === false) {
      const reason = `${e.variantId}: response came from "${parsed.resolvedModel}", not the requested "${spec.model}"; the run is stopped and no other model is substituted`;
      store.writeManifest(id, { runId: id, status: "stopped", reason, artifacts: listArtifacts(store, id) });
      throw new ModelMismatchError(reason);
    }
  }

  const manifestSha256 = store.writeManifest(id, {
    runId: id,
    status: "complete",
    experiment: run.experiment,
    provider: spec.id,
    requestedModel: spec.model,
    gate2FreezeSha256: frozen.gate2.sha256,
    gate3FreezeSha256: frozen.gate3.sha256,
    artifacts: listArtifacts(store, id),
    metrics: metricsFor(store, id),
  });
  log(`completed ${id}`);
  return { runId: id, status: "complete", manifestSha256 };
}
