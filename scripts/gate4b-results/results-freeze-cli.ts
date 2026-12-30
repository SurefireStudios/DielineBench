/**
 * pnpm gate4b:results-freeze — writes the clean interpretation and the immutable Gate 4B results freeze
 * (benchmark/gate4b/gate4b-results-freeze.json), then prints its SHA-256. Refuses if it already exists.
 * pnpm gate4b:results-freeze --check — verifies an existing results freeze. No model is queried.
 */
import fs from "node:fs";
import { sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { relPath } from "../gate2/common";
import { buildResultsFreeze, cleanInterpretation, cleanMarkdown, CLEAN_JSON, CLEAN_MD, isGate4bResultsFrozen, RESULTS_FREEZE_FILE, verifyResultsFreeze } from "./frozen-results";

function main() {
  if (process.argv.includes("--check")) {
    const v = verifyResultsFreeze();
    if (!v) throw new Error(`${relPath(RESULTS_FREEZE_FILE)} does not exist`);
    console.log(`${relPath(RESULTS_FREEZE_FILE)} sha256 ${sha256(fs.readFileSync(RESULTS_FREEZE_FILE))}: ${v.match}/${v.total} hashes match${v.unlisted.length ? `; ${v.unlisted.length} unlisted file(s) under results/` : ""}`);
    for (const p of v.mismatches) console.log(`  changed or missing: ${p}`);
    for (const p of v.unlisted) console.log(`  not in the freeze: ${p}`);
    if (v.mismatches.length || v.unlisted.length) process.exitCode = 1;
    return;
  }
  if (isGate4bResultsFrozen()) throw new Error(`${relPath(RESULTS_FREEZE_FILE)} already exists; the Gate 4B results are frozen. Verify with --check.`);
  const clean = cleanInterpretation();
  fs.writeFileSync(CLEAN_JSON, stableJson(clean));
  fs.writeFileSync(CLEAN_MD, cleanMarkdown(clean));
  const text = buildResultsFreeze();
  fs.writeFileSync(RESULTS_FREEZE_FILE, text, { flag: "wx" });
  const v = verifyResultsFreeze()!;
  console.log(`wrote ${relPath(RESULTS_FREEZE_FILE)}: ${v.total} files, sha256 ${sha256(Buffer.from(text, "utf8"))}`);
  for (const m of clean.models) console.log(`  ${m.displayName}: frozen/raw ${m.frozenRaw.overall.correct}/47; clean ${m.clean.overall.correct}/45, orientation family ${m.clean.orientationFamily.correct}/29, valid adjacency ${m.clean.validAdjacency.correct}/16`);
}

try {
  main();
} catch (e) {
  console.error(`${(e as Error).name}: ${(e as Error).message}`);
  process.exitCode = 1;
}
