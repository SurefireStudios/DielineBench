/**
 * `pnpm gate5:tasks` — Gate 5 Steps 5–7: proves determinacy, selects and balances the eight final tasks and writes
 *
 *   benchmark/heldout/final/tasks/<id>/model/prompt.txt   model-facing prompt (the only text a model will see)
 *   benchmark/heldout/final/tasks/<id>/model/image.png    model-facing image (the only image a model will see)
 *   benchmark/heldout/final/tasks/<id>/task.json          provenance, artwork, gold, proof (never sent)
 *   benchmark/heldout/final/answer-key.json               golds and the pair (never sent)
 *   benchmark/heldout/final/determinacy.json              the proof for every candidate panel (never sent)
 *   benchmark/heldout/final/selection.json                the rule and what it chose (never sent)
 *
 * Refuses after the final freeze. Deterministic. Nothing is sent anywhere and no model is queried.
 */
import fs from "node:fs";
import path from "node:path";
import { renderPng, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { FLAT_DIRECTION } from "../gate4b/common";
import { geometrySha256, renderSvg } from "../gate4b/render";
import { checkFrozenThrough4b, FINAL_DIR, HELDOUT_DESIGNS, loadHeldoutDesigns, refuseIfFinalFrozen, type HeldoutDesignId } from "./common";
import { DETERMINACY_SCHEMA, heldoutContext, type HeldoutContext } from "./determinacy";
import type { LoopFoldResult } from "./fold";
import { drawnModel, GOLD_SEQUENCE, hashText, promptFor, renderSpecFor, SELECTION_VERSION, selectTasks, specHash, type FinalSpec } from "./tasks";

export const FINAL_TASK_SCHEMA = "dielinebench.gate5.task/1";

export function buildFinal(root?: string) {
  const contexts = Object.fromEntries(HELDOUT_DESIGNS.map((id) => [id, heldoutContext(id, root)])) as Record<HeldoutDesignId, HeldoutContext>;
  const designs = loadHeldoutDesigns();
  const sel = selectTasks(contexts);
  const built = sel.tasks.map((s: FinalSpec) => {
    const ctx = contexts[s.designId];
    const prompt = promptFor(ctx, s);
    const spec = renderSpecFor(ctx, s);
    const image = renderPng(renderSvg(drawnModel(ctx.model), spec));
    const proof = sel.candidates[s.designId].find((c) => c.panel === s.panel)!;
    const dir = `benchmark/heldout/final/tasks/${s.taskId}/model`;
    const record = {
      schemaVersion: FINAL_TASK_SCHEMA,
      ...s,
      flatDirection: FLAT_DIRECTION[s.rotationDeg],
      capability: "Physical Orientation Reasoning",
      determinacy: proof.determinacy.status,
      determinacyEvidence: proof.determinacy,
      assemblySentence: ctx.rule.assembly,
      viewingFrame: ctx.rule.anchors,
      sources: { annotationSha256: ctx.recordSha256, kitManifestSha256: ctx.manifestSha256, oracleModelSha256: designs.get(s.designId)!.modelSha256 },
      flatGeometrySha256: geometrySha256(ctx.model),
      artworkSpec: spec.artwork,
      artworkSpecSha256: specHash(spec.artwork),
      renderSpec: spec,
      renderSpecSha256: specHash(spec),
      model: { prompt: { path: `${dir}/prompt.txt`, sha256: hashText(prompt) }, image: { path: `${dir}/image.png`, sha256: sha256(image), widthPx: spec.page.widthPx, heightPx: spec.page.heightPx, mediaType: "image/png" } },
    };
    return { spec: s, prompt, image, record };
  });
  const answerKey = { schemaVersion: "dielinebench.gate5.answer-key/1", tasks: built.map((b) => ({ taskId: b.spec.taskId, designId: b.spec.designId, type: b.spec.type, panel: b.spec.panel, gold: b.spec.gold, flatDirection: FLAT_DIRECTION[b.spec.rotationDeg], pair: b.spec.pair })) };
  const determinacy = { schemaVersion: DETERMINACY_SCHEMA, candidates: HELDOUT_DESIGNS.flatMap((id) => sel.candidates[id].map((c) => ({ ...c.determinacy, hingesFromAnchor: c.hinges, covering: c.covering, eligible: c.eligible }))) };
  const selection = {
    schemaVersion: SELECTION_VERSION,
    rule: "See scripts/gate5/tasks.ts: eligible panels rank by folds from the nearest anchor, then id; the pair goes on the best-ranked upright-viewed panel whose upright artwork does not end up; the six arrow tasks take their golds from goldSequence. No model output is an input.",
    goldSequence: GOLD_SEQUENCE,
    pairPanel: sel.pairPanel,
    tasks: sel.tasks,
  };
  // The transform results behind the golds, one file per structure.
  const r4 = (v: unknown): unknown => (typeof v === "number" ? Math.round(v * 1e4) / 1e4 : Array.isArray(v) ? v.map(r4) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, r4(x)])) : v);
  const foldResults = Object.fromEntries(
    HELDOUT_DESIGNS.map((id) => {
      const c = contexts[id];
      const t = c.t as LoopFoldResult;
      return [id, r4({ schemaVersion: "dielinebench.gate5.fold-result/1", designId: id, inputs: { annotationSha256: c.recordSha256, kitManifestSha256: c.manifestSha256 }, referencePanel: t.referencePanel, referenceRule: t.referenceRule, failures: t.failures, pointContacts: t.pointContacts, loops: t.loops, hinges: t.hinges, objectFrame: c.checks.frame.full ?? null, checkSummary: c.checks.summary, panels: t.panels.map(({ transform: _t, vertices: _v, ...p }) => p) })];
    }),
  );
  return { built, answerKey, determinacy, selection, foldResults };
}

/** One hash over everything the owner reviews: each task's prompt, image, gold and artwork. */
export const setSha256 = (tasks: { taskId: string; gold: string; model: { prompt: { sha256: string }; image: { sha256: string } }; artworkSpecSha256: string }[]) =>
  specHash(tasks.map((t) => [t.taskId, t.gold, t.model.prompt.sha256, t.model.image.sha256, t.artworkSpecSha256]));

function main() {
  const frozen = checkFrozenThrough4b();
  refuseIfFinalFrozen();
  const { built, answerKey, determinacy, selection, foldResults } = buildFinal();
  fs.rmSync(path.join(FINAL_DIR, "tasks"), { recursive: true, force: true });
  for (const b of built) {
    const dir = path.join(FINAL_DIR, "tasks", b.spec.taskId);
    fs.mkdirSync(path.join(dir, "model"), { recursive: true });
    fs.writeFileSync(path.join(dir, "model", "prompt.txt"), b.prompt);
    fs.writeFileSync(path.join(dir, "model", "image.png"), b.image);
    fs.writeFileSync(path.join(dir, "task.json"), stableJson(b.record));
  }
  fs.writeFileSync(path.join(FINAL_DIR, "answer-key.json"), stableJson(answerKey));
  fs.writeFileSync(path.join(FINAL_DIR, "determinacy.json"), stableJson(determinacy));
  fs.writeFileSync(path.join(FINAL_DIR, "selection.json"), stableJson(selection));
  for (const [id, r] of Object.entries(foldResults)) fs.writeFileSync(path.join(FINAL_DIR, `fold-result-${id}.json`), stableJson(r));
  console.log(`earlier freezes verified: ${Object.values(frozen).map((f) => `${f.match}/${f.total}`).join(", ")}`);
  for (const b of built) console.log(`${b.spec.taskId} ${b.spec.designId} ${b.spec.panel} ${b.spec.type} rotated ${b.spec.rotationDeg}° gold ${b.spec.gold}`);
  console.log(`task set sha256 ${setSha256(built.map((b) => b.record))}`);
}

if (process.argv[1] && /gate5[\\/]build-tasks\.ts$/.test(process.argv[1])) {
  try {
    main();
  } catch (e) {
    console.error(`${(e as Error).name}: ${(e as Error).message}`);
    process.exitCode = 1;
  }
}
