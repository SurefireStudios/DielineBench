/**
 * pnpm gate4a — builds the Gate 4A physical-review kits for the three development structures
 * (benchmark/physical-dev/<id>/). Verifies the Gate 1, Gate 2 and Gate 3 results freezes first.
 * Deterministic; never changes a kit under an annotation that has been started. No model is queried.
 */
import { checkGate4aFrozen, DEV_DESIGNS, loadDevDesigns, refuseIfGate4aFrozen } from "./common";
import { hingeGraph } from "./hinges";
import { writeKit } from "./kit";

function main() {
  const frozen = checkGate4aFrozen();
  refuseIfGate4aFrozen();
  for (const [name, f] of [["Gate 1", frozen.gate1], ["Gate 2", frozen.gate2], ["Gate 3 results", frozen.gate3]] as const) console.log(`${name} freeze ${f.file} sha256 ${f.sha256}: ${f.match}/${f.total} hashes match`);
  const designs = loadDevDesigns();
  for (const id of DEV_DESIGNS) {
    const d = designs.get(id)!;
    const w = writeKit(d);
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
