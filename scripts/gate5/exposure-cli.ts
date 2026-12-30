/**
 * pnpm gate5:exposure — proves SPD134 and SPD256 were never sent to an evaluated model and, only if both are clean,
 * records them permanently as the held-out physical structures (benchmark/heldout/heldout-structures.json, written
 * once). If either was exposed it stops: no other structure is substituted.
 * pnpm gate5:exposure --check — re-runs the proof against the current repository and the existing record.
 */
import fs from "node:fs";
import { readJson, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { relPath } from "../gate2/common";
import { checkFrozenThrough4b, HELDOUT_DESIGNS, HELDOUT_DIR, HELDOUT_RECORD_FILE, loadHeldoutDesigns } from "./common";
import { exposureProof } from "./exposure";

export const HELDOUT_RECORD_SCHEMA = "dielinebench.gate5.heldout-structures/1";

function main() {
  const frozen = checkFrozenThrough4b();
  for (const [k, f] of Object.entries(frozen)) console.log(`${k} freeze ${f.file} sha256 ${f.sha256}: ${f.match}/${f.total} hashes match`);
  const proof = exposureProof();
  for (const e of proof.evaluations) console.log(`${e.evaluation}: ${e.runs.length} run(s), ${e.requestArtifacts} request artifacts, ${e.failedAttempts} failed attempts, ${e.distinctImages} distinct images; designs sent: ${e.designsSent.join(", ")}`);
  console.log(`designs ever sent to an evaluated model: ${proof.designsEverSent.join(", ")}`);
  console.log(`files derived from ${HELDOUT_DESIGNS.join("/")} checked: ${proof.derivedFiles.checked}; matching any sent or model-facing hash: ${proof.derivedFiles.matchingAnySentOrModelFacingHash.length}`);
  for (const p of proof.problems) console.log(`  problem: ${p}`);
  if (proof.verdict !== "clean") {
    console.error(`STOP: verdict ${proof.verdict}. Exposed: ${proof.heldoutExposed.join(", ") || "none"}; derived matches: ${proof.derivedFiles.matchingAnySentOrModelFacingHash.join(", ") || "none"}; prompts naming them: ${proof.promptsNamingHeldout.join(", ") || "none"}. No structure is substituted.`);
    process.exitCode = 1;
    return;
  }
  console.log(`verdict: clean. Neither ${HELDOUT_DESIGNS.join(" nor ")}, nor any image derived from them, was in any request to an evaluated model.`);

  if (process.argv.includes("--check")) {
    if (!fs.existsSync(HELDOUT_RECORD_FILE)) throw new Error(`${relPath(HELDOUT_RECORD_FILE)} does not exist`);
    const rec = readJson<{ heldoutStructures: { id: string }[]; exposureProof: { verdict: string } }>(HELDOUT_RECORD_FILE);
    const ids = rec.heldoutStructures.map((s) => s.id).join(",");
    if (ids !== HELDOUT_DESIGNS.join(",") || rec.exposureProof.verdict !== "clean") throw new Error(`${relPath(HELDOUT_RECORD_FILE)} does not record ${HELDOUT_DESIGNS.join(", ")} as clean`);
    console.log(`${relPath(HELDOUT_RECORD_FILE)} sha256 ${sha256(fs.readFileSync(HELDOUT_RECORD_FILE))}: records ${ids} as held out`);
    return;
  }
  const designs = loadHeldoutDesigns();
  const record = {
    schemaVersion: HELDOUT_RECORD_SCHEMA,
    status: "held-out",
    decision: { by: "owner", date: "2026-11-05", statement: "Use exactly SPD134 and SPD256. If either structure was exposed, stop; do not substitute another structure." },
    role: "Final held-out physical structures for the Gate 5 benchmark. They are never development structures, and no evaluated model may see them before the final benchmark freeze.",
    heldoutStructures: HELDOUT_DESIGNS.map((id) => {
      const d = designs.get(id)!;
      return { id, oracleModel: { file: d.modelFile, sha256: d.modelSha256 }, epsSha256: d.epsSha256 };
    }),
    frozenReferences: frozen,
    exposureProof: proof,
  };
  fs.mkdirSync(HELDOUT_DIR, { recursive: true });
  const text = stableJson(record);
  fs.writeFileSync(HELDOUT_RECORD_FILE, text, { flag: "wx" });
  console.log(`recorded ${HELDOUT_DESIGNS.join(", ")} as held out: ${relPath(HELDOUT_RECORD_FILE)} sha256 ${sha256(Buffer.from(text, "utf8"))}`);
}

try {
  main();
} catch (e) {
  console.error(`${(e as Error).name}: ${(e as Error).message}`);
  process.exitCode = 1;
}
