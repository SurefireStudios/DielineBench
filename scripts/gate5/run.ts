/**
 * pnpm gate5 — builds the physical-review kits for the two held-out structures (benchmark/heldout/<id>/).
 * Verifies every earlier freeze and re-runs the exposure proof first; refuses unless both structures are recorded
 * as held out and still clean. Deterministic; never changes a kit under a started record. No model is queried.
 */
import fs from "node:fs";
import { readJson, sha256 } from "@dielinebench/corpus-analyzer";
import { relPath } from "../gate2/common";
import { FrozenInputError } from "../gate3/frozen";
import { hingeGraph } from "../gate4a/hinges";
import { checkFrozenThrough4b, HELDOUT_DESIGNS, HELDOUT_RECORD_FILE, loadHeldoutDesigns, refuseIfFinalFrozen } from "./common";
import { exposureProof } from "./exposure";
import { writeHeldoutKit } from "./kit";

function main() {
  refuseIfFinalFrozen();
  const frozen = checkFrozenThrough4b();
  for (const [k, f] of Object.entries(frozen)) console.log(`${k} freeze ${f.file} sha256 ${f.sha256}: ${f.match}/${f.total} hashes match`);
  if (!fs.existsSync(HELDOUT_RECORD_FILE)) throw new FrozenInputError(`${relPath(HELDOUT_RECORD_FILE)} does not exist: run pnpm gate5:exposure first`);
  const rec = readJson<{ heldoutStructures: { id: string }[]; exposureProof: { verdict: string } }>(HELDOUT_RECORD_FILE);
  if (rec.heldoutStructures.map((s) => s.id).join(",") !== HELDOUT_DESIGNS.join(",") || rec.exposureProof.verdict !== "clean") throw new FrozenInputError(`${relPath(HELDOUT_RECORD_FILE)} does not record ${HELDOUT_DESIGNS.join(", ")} as clean`);
  const proof = exposureProof();
  if (proof.verdict !== "clean") throw new FrozenInputError(`exposure proof is now ${proof.verdict}: ${[...proof.heldoutExposed, ...proof.derivedFiles.matchingAnySentOrModelFacingHash, ...proof.problems].join("; ")}`);
  console.log(`exposure proof: clean (${proof.derivedFiles.checked} derived files checked)`);
  const recordSha = sha256(fs.readFileSync(HELDOUT_RECORD_FILE));
  const designs = loadHeldoutDesigns();
  for (const id of HELDOUT_DESIGNS) {
    const d = designs.get(id)!;
    const w = writeHeldoutKit(d, frozen, recordSha);
    const m = w.manifest as { panels: { panel: string; arrow: unknown }[]; folds: { foldId: string }[]; sheet: { widthPt: number; heightPt: number } };
    const g = hingeGraph(d.model, m.folds as never).pieces.map((p) => `${p.id}: ${p.panels} panels, ${p.hinges} hinges, ${p.connected ? "connected" : "NOT connected"}, ${p.loops} loop(s)`);
    const noArrow = m.panels.filter((p) => !p.arrow).map((p) => p.panel);
    console.log(`${id}: ${m.panels.length} panels, ${m.folds.length} fold ids; sheet ${(m.sheet.widthPt / 72).toFixed(2)} x ${(m.sheet.heightPt / 72).toFixed(2)} in; ${g.join("; ")}; arrows on ${m.panels.length - noArrow.length}/${m.panels.length}${noArrow.length ? ` (none on ${noArrow.join(", ")})` : ""}`);
    console.log(`   ${w.written.length ? `wrote ${w.written.join(", ")}` : "unchanged"}; kit-manifest sha256 ${w.manifestSha256}`);
  }
}

try {
  main();
} catch (e) {
  console.error(`${(e as Error).name}: ${(e as Error).message}`);
  process.exitCode = 1;
}
