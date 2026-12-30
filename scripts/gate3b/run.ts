/**
 * pnpm gate3b          dry run of the GPT-6 Astra supplemental check (default; no network, no credential use)
 * pnpm gate3b --live   the Gate 3B primary run
 *
 * Every invocation first verifies the Gate 1, Gate 2 and Gate 3 results freezes and refuses on any mismatch.
 */
import fs from "node:fs";
import path from "node:path";
import { stableJson } from "@dielinebench/corpus-analyzer";
import { dryRun, GATE3B_RESULTS_DIR, runGate3b } from "./evaluate";

async function main() {
  if (process.argv.includes("--live")) {
    const r = await runGate3b();
    console.log(JSON.stringify(r, null, 2));
    if (r.status !== "complete") process.exitCode = 1;
    return;
  }
  const d = dryRun();
  const s = d.spec;
  const out: string[] = [];
  const p = (x = "") => out.push(x);
  p("Gate 3B DRY RUN: no network request is made and no credential is used.");
  for (const [name, f] of [["Gate 1", d.frozen.gate1], ["Gate 2", d.frozen.gate2], ["Gate 3 results", d.frozen.gate3]] as const) p(`${name} freeze ${f.file} sha256 ${f.sha256}: ${f.match}/${f.total} hashes match`);
  p(`Benchmark files read to build requests (${d.filesRead.length}, each checked against its Gate 2 freeze hash)`);
  p(`== ${s.displayName}: model "${s.model}" · ${s.endpoint}`);
  p(`   credential variable ${s.envVar}: ${d.credentialSet ? "set" : "not set"} (only presence checked)`);
  p(`   config: ${JSON.stringify(s.config)}`);
  p("   #  variant      phase           prompt sha256 (12)  image sha256 (12)  body sha256 (12)  audit");
  for (const r of d.requests) p(`   ${String(r.n).padStart(2)} ${r.variantId.padEnd(12)} ${r.phase.padEnd(15)} ${r.promptSha256.slice(0, 12).padEnd(19)} ${r.imageSha256.slice(0, 12).padEnd(18)} ${r.bodySha256.slice(0, 12).padEnd(17)} ${r.audit.ok ? "ok" : "FAIL: " + r.audit.problems.join("; ")}`);
  p(`   protocol strings besides the frozen prompt and image: ${[...new Set(d.requests.flatMap((r) => r.audit.otherStrings))].join(", ")}`);
  const allOk = d.requests.every((r) => r.audit.ok);
  p(`Planned requests: ${d.requests.length} (5 canonical cases, then 6 counterfactuals). Request audit: ${allOk ? "all passed" : "FAILED"}.`);
  console.log(out.join("\n"));
  fs.mkdirSync(GATE3B_RESULTS_DIR, { recursive: true });
  fs.writeFileSync(path.join(GATE3B_RESULTS_DIR, "gate3b-dry-run.json"), stableJson({ note: "Dry run only: no network request, no credential used.", frozen: d.frozen, filesRead: d.filesRead, model: s.model, endpoint: s.endpoint, config: s.config, requests: d.requests }));
  if (!allOk) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`${(e as Error).name}: ${(e as Error).message}`);
  process.exitCode = 1;
});
