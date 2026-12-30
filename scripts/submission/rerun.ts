/**
 * `pnpm submission:rerun --model <all|astra|anthropic|openai|google> [--trials n] [--out file]` — asks a model, or all
 * four, the eight questions again from evidence/, for a judge with their own API keys. Keys come from the environment
 * or a .env file in the working directory. It needs no corpus. The task images are in evidence/tasks/.
 *
 * It refuses without the frozen results, so it can never send a held-out task before the primary runs exist. It uses
 * the same request bodies, audit and grader, makes one request per task per trial, one trial by default, and writes
 * only its own output file. It never touches a recorded run, and a re-run is a new sample: it can differ from them.
 */
import fs from "node:fs";
import path from "node:path";
import { readJson, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { RETRY_DELAYS_MS, type TransportResponse } from "../gate3/evaluate";
import { httpsTransport } from "../gate3b/astra";
import { MODEL_KEYS, MODELS, requestBody, type ModelKey } from "../gate4b/evaluate";
import { auditRequest } from "../gate5/evaluate";
import type { FinalEnvelope } from "../gate5/final-set";
import { gradeDirection } from "../gate5/grade";
import { computeFinalMetrics, summariseTrials, type FinalKeyTask } from "../gate5/metrics";
import { EVIDENCE_DIR } from "./verify";

interface Manifest {
  tasks: { taskId: string; prompt: { sha256: string }; image: { sha256: string } }[];
}

/** The eight requests from an evidence folder, each file checked against the final benchmark manifest. */
export function evidenceEnvelopes(dir: string): FinalEnvelope[] {
  if (!fs.existsSync(path.join(dir, "final-results-freeze.json"))) throw new Error(`no frozen results in ${dir}; no task may be sent before the primary runs exist`);
  return readJson<Manifest>(path.join(dir, "final-benchmark-freeze.json")).tasks.map((t) => {
    const read = (name: string, want: string) => {
      const f = path.join(dir, "tasks", t.taskId, "model", name);
      if (!fs.existsSync(f)) throw new Error(`${t.taskId}: ${name} is not in this bundle`);
      const bytes = fs.readFileSync(f);
      if (sha256(bytes) !== want) throw new Error(`${t.taskId}: ${name} differs from the final benchmark manifest`);
      return bytes;
    };
    return { taskId: t.taskId, promptText: read("prompt.txt", t.prompt.sha256).toString("utf8"), promptSha256: t.prompt.sha256, image: read("image.png", t.image.sha256), imageSha256: t.image.sha256, imageMediaType: "image/png" };
  });
}

/** The variables in a .env file's text. Blank values are left out, so an unfilled copy of .env.example sets nothing. */
export function parseEnv(text: string): Record<string, string> {
  return Object.fromEntries(text.split(/\r?\n/).flatMap((l) => {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l);
    return m?.[2] ? [[m[1]!, m[2].replace(/^(["'])(.*)\1$/, "$2")]] : [];
  }));
}

async function main() {
  const arg = (name: string) => process.argv[process.argv.indexOf(name) + 1];
  const choice = arg("--model");
  if (!process.argv.includes("--model") || !["all", ...MODEL_KEYS].includes(choice!)) throw new Error(`--model must be all or one of ${MODEL_KEYS.join(", ")}`);
  const models = choice === "all" ? [...MODEL_KEYS] : [choice as ModelKey];
  if (fs.existsSync(".env")) for (const [k, v] of Object.entries(parseEnv(fs.readFileSync(".env", "utf8")))) process.env[k] ??= v;
  const missing = [...new Set(models.map((m) => MODELS[m].spec.envVar))].filter((v) => !process.env[v]);
  if (missing.length) throw new Error(`${missing.join(", ")} not set: put the key in .env or the environment`);
  if (process.argv.includes("--out") && models.length > 1) throw new Error("--out names one file, so it needs one model");
  const trials = process.argv.includes("--trials") ? Number(arg("--trials")) : 1;
  if (!Number.isInteger(trials) || trials < 1) throw new Error("--trials must be a whole number of at least 1");
  const envelopes = evidenceEnvelopes(EVIDENCE_DIR);
  const key = readJson<{ tasks: FinalKeyTask[] }>(path.join(EVIDENCE_DIR, "answer-key.json")).tasks;
  for (const model of models) await rerun(model, trials, envelopes, key, path.resolve(process.argv.includes("--out") ? arg("--out")! : `rerun-${model}.json`));
}

async function rerun(model: ModelKey, trials: number, envelopes: FinalEnvelope[], key: FinalKeyTask[], out: string) {
  const { spec } = MODELS[model];
  const apiKey = process.env[spec.envVar]!;
  const runs = [];
  for (let trial = 1; trial <= trials; trial++) {
    const rows = [];
    for (const e of envelopes) {
      const bodyText = JSON.stringify(requestBody(spec, e));
      const audit = auditRequest(JSON.parse(bodyText), e);
      if (!audit.ok) throw new Error(`request audit failed for ${e.taskId}: ${audit.problems.join("; ")}`);
      let res: TransportResponse | null = null;
      for (let attempt = 0; ; attempt++) {
        res = await httpsTransport(spec.endpoint, { method: "POST", headers: { ...spec.publicHeaders, ...spec.authHeaders(apiKey) }, body: bodyText }).catch(() => null);
        if (res?.status === 200) break;
        const transient = !res || res.status === 408 || res.status === 429 || res.status >= 500;
        if (!transient || attempt >= RETRY_DELAYS_MS.length) throw new Error(`${e.taskId}: no model response (${res ? `HTTP ${res.status}` : "network error"})`);
        await new Promise((r) => setTimeout(r, RETRY_DELAYS_MS[attempt]!));
      }
      const text = spec.parse(JSON.parse(res.body.toString("utf8"))).text;
      const g = gradeDirection(text, key.find((t) => t.taskId === e.taskId)!.gold);
      rows.push({ taskId: e.taskId, answer: g.answer, correct: g.correct, strictFormat: g.strictFormat, visibleText: text });
      console.log(`${model} trial ${trial} ${e.taskId}: ${g.answer ?? "invalid"} ${g.correct ? "correct" : "wrong"}`);
    }
    runs.push({ trial, metrics: computeFinalMetrics(key, rows), rows });
  }
  const summary = summariseTrials(key, runs.map((r) => r.metrics));
  fs.writeFileSync(out, stableJson({ model, requestedModel: spec.model, note: "A re-run, not a recorded trial", summary, runs }));
  console.log(`${model}: ${summary.passRate.correct}/${summary.passRate.total} correct; every trial on ${summary.passAll.correct}/${summary.passAll.total} tasks; wrote ${out}`);
}

if (process.argv[1] && /submission[\\/]rerun\.ts$/.test(process.argv[1])) {
  main().catch((e) => {
    console.error((e as Error).message);
    process.exitCode = 1;
  });
}
