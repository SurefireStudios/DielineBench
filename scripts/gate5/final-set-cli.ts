/**
 * `pnpm gate5:freeze` writes the final benchmark manifest, once, after the owner's review of the eight tasks.
 * `pnpm gate5:freeze --check` verifies it. `--rehearse` builds it in memory and writes nothing. Nothing is sent and no
 * model is queried.
 */
import fs from "node:fs";
import { hashFile, relPath } from "../gate2/common";
import { checkFrozenThrough4b, FINAL_FREEZE_FILE } from "./common";
import { buildFinalFreeze, verifyFinalFreeze } from "./final-set";

function main() {
  if (process.argv.includes("--check")) {
    const frozen = checkFrozenThrough4b();
    console.log(`earlier freezes: ${Object.values(frozen).map((f) => `${f.match}/${f.total}`).join(", ")}`);
    const v = verifyFinalFreeze();
    if (!v) {
      console.log("the final benchmark is not frozen yet");
      process.exitCode = 1;
      return;
    }
    console.log(`final freeze sha256 ${v.sha256}: ${v.match}/${v.total} files match`);
    if (v.mismatches.length) {
      console.error(`changed: ${v.mismatches.join(", ")}`);
      process.exitCode = 1;
    }
    return;
  }
  if (process.argv.includes("--rehearse")) {
    const m = JSON.parse(buildFinalFreeze({ rehearsal: true })) as { tasks: unknown[]; files: unknown[] };
    console.log(`rehearsal only, nothing written: ${m.tasks.length} tasks, ${m.files.length} files would be frozen`);
    return;
  }
  fs.writeFileSync(FINAL_FREEZE_FILE, buildFinalFreeze(), { flag: "wx" });
  console.log(`wrote ${relPath(FINAL_FREEZE_FILE)}, sha256 ${hashFile(FINAL_FREEZE_FILE)}`);
}

try {
  main();
} catch (e) {
  console.error(`${(e as Error).name}: ${(e as Error).message}`);
  process.exitCode = 1;
}
