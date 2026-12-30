/**
 * `pnpm gate5:run` — credential-free dry run: verifies every freeze, builds each model's eight request bodies without
 * sending anything, audits them and writes benchmark/heldout/final/dry-run.json (hashes and sizes only).
 *
 * `pnpm gate5:run --live --model <astra|anthropic|openai|google> [--trial n]` — one trial of one model; trial 1, the
 * primary run, by default. It refuses until the final manifest exists and verifies, which needs the owner's review of
 * the eight tasks. Astra runs first in every trial. Keys come only from DIELINEBENCH_*_API_KEY environment variables
 * and are never printed or recorded.
 */
import fs from "node:fs";
import path from "node:path";
import { stableJson } from "@dielinebench/corpus-analyzer";
import { MODEL_KEYS, type ModelKey } from "../gate4b/evaluate";
import { FINAL_DIR } from "./common";
import { dryRun, runFinal } from "./evaluate";
import { TRIALS } from "./metrics";

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--live")) {
    const model = args[args.indexOf("--model") + 1] as ModelKey;
    if (!(MODEL_KEYS as readonly string[]).includes(model)) throw new Error(`--model must be one of ${MODEL_KEYS.join(", ")}`);
    const trial = args.includes("--trial") ? Number(args[args.indexOf("--trial") + 1]) : 1;
    const r = await runFinal({ model, trial });
    console.log(`${r.runId}: ${r.status}${r.reason ? ` (${r.reason})` : ""}`);
    if (r.status !== "complete") process.exitCode = 1;
    return;
  }
  const d = dryRun();
  for (const [g, f] of Object.entries(d.frozen)) console.log(`${g}: ${f.match}/${f.total} hashes match`);
  console.log(d.finalFreeze ? `final freeze ${d.finalFreeze.sha256}: ${d.finalFreeze.match}/${d.finalFreeze.total}` : "final benchmark NOT frozen yet: dry run only, on the unfrozen task files");
  console.log(`request inputs read: ${d.filesRead} files, only model/prompt.txt and model/image.png: ${d.onlyModelFiles}; forbidden markers: ${d.forbiddenMarkers.length}; prompts naming a structure: ${d.namesHeldout.length}`);
  for (const p of d.plans) {
    const bad = p.requests.filter((r) => !r.audit.ok);
    const sizes = p.requests.map((r) => r.bodyBytes);
    console.log(`${p.model}: ${p.spec.displayName} (${p.spec.model}) · ${p.requests.length} requests · audits ok ${p.requests.length - bad.length}/${p.requests.length} · body ${Math.min(...sizes)}–${Math.max(...sizes)} bytes · credential ${p.credentialSet ? "set" : "not set"} (${p.spec.envVar})`);
    for (const b of bad) console.log(`  ${b.taskId}: ${b.audit.problems.join("; ")}`);
  }
  console.log(`live runs send each of these requests ${TRIALS} times, one fresh request per trial`);
  const out = {
    schemaVersion: "dielinebench.gate5.dry-run/1",
    note: "Credential-free dry run: request bodies were built and audited but nothing was sent. No prompt text, image bytes or credential is stored here.",
    finalFreeze: d.finalFreeze,
    onlyModelFiles: d.onlyModelFiles,
    forbiddenMarkers: d.forbiddenMarkers,
    plans: d.plans.map((p) => ({ model: p.model, displayName: p.spec.displayName, requestedModel: p.spec.model, credentialVariable: p.spec.envVar, config: p.spec.config, requests: p.requests.map((r) => ({ n: r.n, taskId: r.taskId, promptSha256: r.promptSha256, imageSha256: r.imageSha256, bodySha256: r.bodySha256, bodyBytes: r.bodyBytes, auditOk: r.audit.ok, protocolStrings: r.audit.otherStrings, problems: r.audit.problems })) })),
  };
  fs.writeFileSync(path.join(FINAL_DIR, "dry-run.json"), stableJson(out));
  console.log("wrote benchmark/heldout/final/dry-run.json");
  if (!d.onlyModelFiles || d.forbiddenMarkers.length || d.namesHeldout.length || d.plans.some((p) => p.requests.some((r) => !r.audit.ok))) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`${(e as Error).name}: ${(e as Error).message}`);
  process.exitCode = 1;
});
