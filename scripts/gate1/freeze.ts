/**
 * `pnpm gate1:freeze` writes corpus/pool/gate1-freeze.json after Gate 1 approval.
 * `pnpm gate1:freeze --check` only verifies the recorded hashes. `pnpm gate1` also verifies them.
 */
import { rel, PATHS } from "@dielinebench/corpus-analyzer";
import { FREEZE_FILE, verifyFreeze, writeFreeze } from "./freezeManifest";

if (process.argv.includes("--check")) {
  const v = verifyFreeze();
  if (!v) {
    console.error(`no freeze at ${rel(PATHS.root, FREEZE_FILE)}`);
    process.exit(1);
  }
  console.log(`${rel(PATHS.root, v.file)}: ${v.match}/${v.total} hashes match`);
  for (const m of v.mismatches) console.error(`  mismatch: ${m}`);
  process.exit(v.mismatches.length ? 1 : 0);
}
console.log(`wrote ${rel(PATHS.root, FREEZE_FILE)} · sha256 ${writeFreeze()}`);
