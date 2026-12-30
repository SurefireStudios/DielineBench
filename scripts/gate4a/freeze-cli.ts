/**
 * `pnpm gate4a:freeze` — writes the Gate 4A freeze (see freeze.ts) and never overwrites one; `--check` only
 * verifies its hashes. This file's name must not end in freeze.ts: the frozen Gate 3 freeze script runs its own
 * command line in any process whose script name does.
 */
import fs from "node:fs";
import { sha256 } from "@dielinebench/corpus-analyzer";
import { relPath } from "../gate2/common";
import { GATE4A_FREEZE_FILE } from "./common";
import { buildGate4aFreeze, verifyGate4aFreeze } from "./freeze";

try {
  if (process.argv.includes("--check")) {
    const v = verifyGate4aFreeze();
    if (!v) throw new Error(`no freeze at ${relPath(GATE4A_FREEZE_FILE)}`);
    console.log(`${relPath(GATE4A_FREEZE_FILE)}: ${v.match}/${v.total} hashes match`);
    for (const m of v.mismatches) console.error(`  mismatch: ${m}`);
    process.exitCode = v.mismatches.length ? 1 : 0;
  } else {
    if (fs.existsSync(GATE4A_FREEZE_FILE)) throw new Error(`${relPath(GATE4A_FREEZE_FILE)} already exists; a freeze is never overwritten.`);
    const text = buildGate4aFreeze();
    fs.writeFileSync(GATE4A_FREEZE_FILE, text, { flag: "wx" });
    console.log(`wrote ${relPath(GATE4A_FREEZE_FILE)} · sha256 ${sha256(Buffer.from(text))}`);
  }
} catch (e) {
  console.error(`${(e as Error).name}: ${(e as Error).message}`);
  process.exitCode = 1;
}
