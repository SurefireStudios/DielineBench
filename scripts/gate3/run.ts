/**
 * pnpm gate3                         dry run for all three providers (default; no network, no credentials)
 * pnpm gate3 --live --provider <id>  the frozen primary evaluation of one provider (anthropic | openai | google)
 *
 * Every invocation first verifies the Gate 1 and Gate 2 freezes and refuses to continue on any mismatch.
 */
import fs from "node:fs";
import path from "node:path";
import { stableJson } from "@dielinebench/corpus-analyzer";
import { dryRun, runLive } from "./evaluate";
import { PROVIDERS, type ProviderId } from "./providers";
import { RESULTS_DIR } from "./store";

const args = process.argv.slice(2);
const live = args.includes("--live");
const pi = args.indexOf("--provider");
const provider = pi >= 0 ? (args[pi + 1] as ProviderId) : undefined;
const ids = Object.keys(PROVIDERS) as ProviderId[];

async function main() {
  if (live) {
    if (!provider || !ids.includes(provider)) throw new Error(`--live needs --provider ${ids.join("|")}`);
    const r = await runLive({ provider });
    console.log(JSON.stringify(r, null, 2));
    if (r.status !== "complete") process.exitCode = 1;
    return;
  }

  const d = dryRun(provider ? [provider] : ids);
  const out: string[] = [];
  const p = (s = "") => out.push(s);
  p("Gate 3 DRY RUN: no network request is made and no credential is used.");
  p(`Gate 1 freeze ${d.frozen.gate1.file} sha256 ${d.frozen.gate1.sha256}: ${d.frozen.gate1.match}/${d.frozen.gate1.total} hashes match`);
  p(`Gate 2 freeze ${d.frozen.gate2.file} sha256 ${d.frozen.gate2.sha256}: ${d.frozen.gate2.match}/${d.frozen.gate2.total} hashes match`);
  p(`Benchmark files read to build requests (${d.filesRead.length}, each checked against its Gate 2 freeze hash):`);
  for (const f of d.filesRead) p(`  ${f}`);
  for (const plan of d.plans) {
    const s = plan.spec;
    p();
    p(`== ${s.displayName}: model "${s.model}" · ${s.endpoint}`);
    p(`   credential variable ${s.envVar}: ${plan.credentialSet ? "set" : "not set"} (only presence checked; the value is not used or shown)`);
    p(`   config: ${JSON.stringify(s.config)}`);
    p("   #  variant      phase           prompt sha256 (12)  image sha256 (12)  body sha256 (12)  body bytes  audit");
    for (const r of plan.requests)
      p(
        `   ${String(r.n).padStart(2)} ${r.variantId.padEnd(12)} ${r.phase.padEnd(15)} ${r.promptSha256.slice(0, 12).padEnd(19)} ${r.imageSha256.slice(0, 12).padEnd(18)} ${r.bodySha256.slice(0, 12).padEnd(17)} ${String(r.bodyBytes).padStart(10)}  ${r.audit.ok ? "ok" : "FAIL: " + r.audit.problems.join("; ")}`,
      );
    p(`   protocol strings in every body besides the frozen prompt and image: ${[...new Set(plan.requests.flatMap((r) => r.audit.otherStrings))].join(", ")}`);
  }
  const planned = d.plans.reduce((a, x) => a + x.requests.length, 0);
  const allOk = d.plans.every((x) => x.requests.every((r) => r.audit.ok));
  p();
  p(`Planned requests: ${planned} (${d.plans.length} provider(s) x 11: 5 canonical cases, then 6 counterfactuals). Request audit: ${allOk ? "all passed" : "FAILED"}.`);
  console.log(out.join("\n"));
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  fs.writeFileSync(
    path.join(RESULTS_DIR, "gate3-dry-run.json"),
    stableJson({
      note: "Dry run only: no network request, no credential used.",
      frozen: d.frozen,
      filesRead: d.filesRead,
      providers: d.plans.map((x) => ({ provider: x.spec.id, model: x.spec.model, endpoint: x.spec.endpoint, envVar: x.spec.envVar, config: x.spec.config, requests: x.requests })),
    }),
  );
  if (!allOk) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`${(e as Error).name}: ${(e as Error).message}`);
  process.exitCode = 1;
});
