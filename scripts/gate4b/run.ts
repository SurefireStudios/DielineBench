/**
 * `pnpm gate4b` — credential-free dry run: verifies the Gate 1–4A freezes and the Gate 4B development freeze, loads
 * the 47 frozen request inputs, builds every model's 47 request bodies without sending anything, audits them and
 * writes benchmark/gate4b/dry-run.json (hashes, sizes, audits; no image or prompt text, no credential).
 *
 * `pnpm gate4b --live --model <astra|anthropic|openai|google>` — one model's primary run. Astra runs first.
 * Keys come only from DIELINEBENCH_*_API_KEY environment variables and are never printed or recorded.
 */
import fs from "node:fs";
import path from "node:path";
import { stableJson } from "@dielinebench/corpus-analyzer";
import { GATE4B_DIR } from "./common";
import { dryRun, MODEL_KEYS, runLive, type ModelKey } from "./evaluate";

async function main() {
  const args = process.argv.slice(2);
  if (args.includes("--live")) {
    const model = args[args.indexOf("--model") + 1] as ModelKey;
    if (!(MODEL_KEYS as readonly string[]).includes(model)) throw new Error(`--model must be one of ${MODEL_KEYS.join(", ")}`);
    const r = await runLive({ model });
    console.log(`${r.runId}: ${r.status}${r.reason ? ` (${r.reason})` : ""}`);
    if (r.status !== "complete") process.exitCode = 1;
    return;
  }
  const d = dryRun();
  for (const [g, f] of Object.entries(d.frozen)) console.log(`${g} freeze ${f.file}: ${f.match}/${f.total} hashes match (sha256 ${f.sha256})`);
  console.log(`gate4b dev freeze: ${d.gate4bFreeze.match}/${d.gate4bFreeze.total} hashes match (sha256 ${d.gate4bFreeze.sha256})`);
  console.log(`request inputs read: ${d.leakProof.filesRead} files, only model/prompt.txt and model/image.png: ${d.leakProof.onlyModelFiles}; identical to a physical-dev file: ${d.leakProof.identicalToPhysicalDevFile.length}; forbidden markers: ${d.leakProof.forbiddenMarkersInPrompts.length}`);
  for (const p of d.plans) {
    const bad = p.requests.filter((r) => !r.audit.ok);
    const sizes = p.requests.map((r) => r.bodyBytes);
    console.log(`${p.model}: ${p.spec.displayName} (${p.spec.model}) · ${p.requests.length} requests · audits ok ${p.requests.length - bad.length}/${p.requests.length} · body ${Math.min(...sizes)}–${Math.max(...sizes)} bytes · credential ${p.credentialSet ? "set" : "not set"} (${p.spec.envVar})`);
    for (const b of bad) console.log(`  ${b.taskId}: ${b.audit.problems.join("; ")}`);
  }
  const out = {
    schemaVersion: "dielinebench.gate4b.dry-run/1",
    note: "Credential-free dry run: request bodies were built and audited but nothing was sent. No prompt text, image bytes or credential is stored here.",
    frozen: d.frozen,
    gate4bFreeze: d.gate4bFreeze,
    leakProof: d.leakProof,
    plans: d.plans.map((p) => ({ model: p.model, displayName: p.spec.displayName, requestedModel: p.spec.model, endpoint: p.spec.endpoint, publicHeaders: p.spec.publicHeaders, credentialVariable: p.spec.envVar, config: p.spec.config, requests: p.requests.map((r) => ({ n: r.n, taskId: r.taskId, promptSha256: r.promptSha256, imageSha256: r.imageSha256, bodySha256: r.bodySha256, bodyBytes: r.bodyBytes, auditOk: r.audit.ok, userTurns: r.audit.userTurns, protocolStrings: r.audit.otherStrings, problems: r.audit.problems })) })),
  };
  fs.writeFileSync(path.join(GATE4B_DIR, "dry-run.json"), stableJson(out));
  console.log("wrote benchmark/gate4b/dry-run.json");
  if (!d.leakProof.ok || d.plans.some((p) => p.requests.some((r) => !r.audit.ok))) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`${(e as Error).name}: ${(e as Error).message}`);
  process.exitCode = 1;
});
