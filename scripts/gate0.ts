/**
 * gate0 — run every non-destructive Gate 0 stage in order, stopping at the
 * first failure. Source archives are only read; outputs go to corpus/.
 */
import { spawnSync } from "node:child_process";

const STAGES = ["corpus:inventory", "corpus:parse", "corpus:analyze", "corpus:previews", "corpus:validate", "corpus:report"];

for (const stage of STAGES) {
  console.log(`\n=== pnpm ${stage} ===`);
  const t0 = Date.now();
  const r = spawnSync(`pnpm -s ${stage}`, { stdio: "inherit", shell: true });
  if (r.status !== 0) {
    console.error(`\n${stage} failed (exit ${r.status}); stopping.`);
    process.exit(r.status ?? 1);
  }
  console.log(`--- ${stage} ok (${((Date.now() - t0) / 1000).toFixed(1)}s)`);
}
console.log("\nGate 0 stages complete. Stop here: review corpus/reports/ before Gate 1.");
