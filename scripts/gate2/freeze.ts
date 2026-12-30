/**
 * pnpm gate2:freeze — writes benchmark/pilot5/pilot5-freeze.json once the human
 * sanity review has accepted all five cases. Refuses otherwise, and never
 * overwrites an existing freeze. `--check` only verifies the recorded hashes.
 */
import fs from "node:fs";
import { sha256 } from "@dielinebench/corpus-analyzer";
import { GATE2_FREEZE_FILE, relPath } from "./common";
import { buildGate2Freeze, verifyGate2Freeze } from "./freezeFile";

if (process.argv.includes("--check")) {
  const v = verifyGate2Freeze();
  if (!v) {
    console.error(`no freeze at ${relPath(GATE2_FREEZE_FILE)}`);
    process.exit(1);
  }
  console.log(`${relPath(GATE2_FREEZE_FILE)}: ${v.match}/${v.total} hashes match`);
  for (const m of v.mismatches) console.error(`  mismatch: ${m}`);
  process.exit(v.mismatches.length ? 1 : 0);
}
if (fs.existsSync(GATE2_FREEZE_FILE)) {
  console.error(`${relPath(GATE2_FREEZE_FILE)} already exists; a freeze is never overwritten.`);
  process.exit(1);
}
const text = buildGate2Freeze();
fs.writeFileSync(GATE2_FREEZE_FILE, text);
console.log(`wrote ${relPath(GATE2_FREEZE_FILE)} · sha256 ${sha256(Buffer.from(text))}`);
