/**
 * `pnpm gate4b:build` — builds the 47 Gate 4B development tasks from the frozen Gate 4A candidates:
 *
 *   benchmark/gate4b/tasks/<task-id>/model/prompt.txt   model-facing prompt (the only text ever sent)
 *   benchmark/gate4b/tasks/<task-id>/model/image.png    model-facing image (the only image ever sent)
 *   benchmark/gate4b/tasks/<task-id>/task.json          provenance, artwork spec, gold, frozen oracle evidence (never sent)
 *   benchmark/gate4b/answer-key.json                    candidate -> gold mapping and appearance pairs (never sent)
 *   benchmark/gate4b/contact-sheets/<type>.png          owner review sheets (never sent)
 *
 * Every task is used: none is dropped or chosen for difficulty. Refuses once the Gate 4B freeze exists.
 * Deterministic. No model is queried.
 */
import fs from "node:fs";
import path from "node:path";
import { renderPng, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import type { OracleModel } from "@dielinebench/oracles";
import { relPath } from "../gate2/common";
import { FrozenInputError } from "../gate3/frozen";
import { kitDir, loadDevDesigns } from "../gate4a/common";
import { ANSWER_KEY_FILE, artworkOf, CANDIDATES_REL, checkFrozenThrough4a, CONTACT_DIR, FLAT_DIRECTION, frozen4aFile, GATE4A_FREEZE_SHA256, GATE4B_FREEZE_FILE, loadCandidates, namedPanels, TASK_TYPES, TASKS_DIR, type Candidate, type TaskType } from "./common";
import type { AnswerKey, KeyTask, PairDef } from "./metrics";
import { answerKind, promptFor } from "./prompts";
import { geometrySha256, layout, renderSvg, type RenderSpec } from "./render";

export const TASK_SCHEMA = "dielinebench.gate4b.task/1";
export const ANSWER_KEY_SCHEMA = "dielinebench.gate4b.answer-key/1";
const hashText = (s: string) => sha256(Buffer.from(s, "utf8"));

export interface BuiltTask {
  candidate: Candidate;
  prompt: string;
  image: Buffer;
  spec: RenderSpec;
  record: Record<string, unknown>;
  key: KeyTask;
}

export function buildTask(c: Candidate, model: OracleModel, sources: Record<string, { path: string; sha256: string }>): BuiltTask {
  const art = artworkOf(c);
  const spec = layout(model, { panels: namedPanels(c.question), artwork: art });
  const image = renderPng(renderSvg(model, spec));
  const prompt = promptFor(c);
  const dir = `benchmark/gate4b/tasks/${c.id}/model`;
  const key: KeyTask = { taskId: c.id, designId: c.designId, type: c.type, gold: c.gold, choices: [...c.choices].sort(), pair: c.pair ?? null, artwork: art, flatDirection: art ? FLAT_DIRECTION[art.rotationDeg] : null };
  const record = {
    schemaVersion: TASK_SCHEMA,
    taskId: c.id,
    candidateId: c.id,
    designId: c.designId,
    type: c.type,
    gate4aFreezeSha256: GATE4A_FREEZE_SHA256,
    sources,
    flatGeometrySha256: geometrySha256(model),
    artworkSpec: spec.artwork,
    artworkSpecSha256: hashText(stableJson(spec.artwork)),
    renderSpec: spec,
    renderSpecSha256: hashText(stableJson(spec)),
    model: { prompt: { path: `${dir}/prompt.txt`, sha256: hashText(prompt) }, image: { path: `${dir}/image.png`, sha256: sha256(image), widthPx: spec.page.widthPx, heightPx: spec.page.heightPx, mediaType: "image/png" } },
    answerKind: answerKind(c),
    presentedChoices: "none: the prompt asks for an exact answer word; no ordered choice list is shown",
    gold: c.gold,
    choicesUnordered: key.choices,
    pair: key.pair,
    flatDirection: key.flatDirection,
    oracleEvidence: c.oracle,
    frozenCandidate: c,
  };
  return { candidate: c, prompt, image, spec, record, key };
}

/** All 47 tasks in frozen candidate order, with the answer key. Pure: writes nothing. */
export function buildAll(): { tasks: BuiltTask[]; answerKey: AnswerKey } {
  checkFrozenThrough4a();
  const designs = loadDevDesigns();
  const cands = frozen4aFile(CANDIDATES_REL);
  const tasks = loadCandidates().map((c) => {
    const d = designs.get(c.designId)!;
    const rel = (f: string) => relPath(path.join(kitDir(c.designId), f));
    const sources = {
      taskCandidates: { path: CANDIDATES_REL, sha256: cands.sha256 },
      oracleModel: { path: d.modelFile, sha256: d.modelSha256 },
      kitManifest: { path: rel("kit-manifest.json"), sha256: frozen4aFile(rel("kit-manifest.json")).sha256 },
      oracleAnswers: { path: rel("oracle-answers.json"), sha256: frozen4aFile(rel("oracle-answers.json")).sha256 },
    };
    return buildTask(c, d.model, sources);
  });
  const pairs: PairDef[] = [];
  for (const t of tasks) {
    const c = t.candidate;
    if (c.type !== "appearance-bias" || !c.pair || pairs.some((p) => p.uprightOnSheet === c.id || p.correctedOnSheet === c.id)) continue;
    const other = tasks.find((x) => x.candidate.id === c.pair)!;
    const [a, b] = t.key.artwork!.rotationDeg === 0 ? [t, other] : [other, t];
    if (a.key.artwork!.rotationDeg !== 0 || b.key.gold !== "up" || a.key.artwork!.panel !== b.key.artwork!.panel) throw new FrozenInputError(`${c.id}/${c.pair} is not an upright/corrected pair on one panel`);
    pairs.push({ pairId: `${c.designId}-pair-${String(pairs.filter((p) => p.designId === c.designId).length + 1).padStart(2, "0")}`, designId: c.designId, panel: a.key.artwork!.panel, uprightOnSheet: a.candidate.id, correctedOnSheet: b.candidate.id });
  }
  return { tasks, answerKey: { schemaVersion: ANSWER_KEY_SCHEMA, gate4aFreezeSha256: GATE4A_FREEZE_SHA256, tasks: tasks.map((t) => t.key), pairs } };
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Owner review sheet for one task type: each model-facing image with its id, artwork and answer key. Never sent to a model. */
export function contactSheet(type: TaskType, tasks: BuiltTask[], answerKey: AnswerKey): Buffer {
  const list = tasks.filter((t) => t.candidate.type === type);
  const cols = type === "emergent-adjacency" ? 6 : 4;
  const tile = 440;
  const cap = 70;
  const head = 60;
  const rows = Math.ceil(list.length / cols);
  const W = cols * tile + (cols + 1) * 16;
  const H = head + rows * (tile + cap + 16) + 16;
  const out = [`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`, `<rect width="100%" height="100%" fill="#ffffff"/>`];
  out.push(`<text x="16" y="38" font-family="Arial" font-size="24" font-weight="bold" fill="#111">Gate 4B development tasks — ${type} (${list.length}). Owner review only; never sent to a model.</text>`);
  list.forEach((t, i) => {
    const x = 16 + (i % cols) * (tile + 16);
    const y = head + Math.floor(i / cols) * (tile + cap + 16);
    const s = Math.min(tile / t.spec.page.widthPx, tile / t.spec.page.heightPx);
    const w = t.spec.page.widthPx * s;
    const h = t.spec.page.heightPx * s;
    const a = t.key.artwork;
    const pair = answerKey.pairs.find((p) => p.uprightOnSheet === t.candidate.id || p.correctedOnSheet === t.candidate.id);
    const what = a ? `${a.kind} on ${a.panel}, ${a.rotationDeg}° cw on the sheet${pair ? ` · ${pair.pairId}` : ""}` : `panels ${namedPanels(t.candidate.question).join(" + ")}`;
    out.push(`<rect x="${x}" y="${y}" width="${tile}" height="${tile}" fill="#ffffff" stroke="#bbbbbb"/>`);
    out.push(`<image x="${x + (tile - w) / 2}" y="${y + (tile - h) / 2}" width="${w}" height="${h}" xlink:href="data:image/png;base64,${t.image.toString("base64")}"/>`);
    out.push(`<text x="${x}" y="${y + tile + 22}" font-family="Arial" font-size="17" font-weight="bold" fill="#111">${esc(t.candidate.id)}</text>`);
    out.push(`<text x="${x}" y="${y + tile + 44}" font-family="Arial" font-size="15" fill="#333">${esc(what)}</text>`);
    out.push(`<text x="${x}" y="${y + tile + 64}" font-family="Arial" font-size="15" fill="#333">answer key: ${esc(t.key.gold)}</text>`);
  });
  out.push("</svg>");
  return renderPng(out.join("\n"), { fonts: true });
}

function main() {
  if (fs.existsSync(GATE4B_FREEZE_FILE)) throw new FrozenInputError(`${relPath(GATE4B_FREEZE_FILE)} exists: the Gate 4B task set is frozen and is never rebuilt`);
  const { tasks, answerKey } = buildAll();
  fs.rmSync(TASKS_DIR, { recursive: true, force: true });
  for (const t of tasks) {
    const dir = path.join(TASKS_DIR, t.candidate.id);
    fs.mkdirSync(path.join(dir, "model"), { recursive: true });
    fs.writeFileSync(path.join(dir, "model", "prompt.txt"), t.prompt);
    fs.writeFileSync(path.join(dir, "model", "image.png"), t.image);
    fs.writeFileSync(path.join(dir, "task.json"), stableJson(t.record));
  }
  fs.writeFileSync(ANSWER_KEY_FILE, stableJson(answerKey));
  fs.mkdirSync(CONTACT_DIR, { recursive: true });
  for (const ty of TASK_TYPES) fs.writeFileSync(path.join(CONTACT_DIR, `${ty}.png`), contactSheet(ty, tasks, answerKey));
  const count = (f: (t: BuiltTask) => string) => Object.entries(tasks.reduce<Record<string, number>>((m, t) => ((m[f(t)] = (m[f(t)] ?? 0) + 1), m), {})).map(([k, v]) => `${k} ${v}`).join(", ");
  console.log(`built ${tasks.length} tasks → ${relPath(TASKS_DIR)}`);
  console.log(`  by type: ${count((t) => t.candidate.type)}`);
  console.log(`  by structure: ${count((t) => t.candidate.designId)}`);
  console.log(`  appearance pairs: ${answerKey.pairs.length}`);
}

if (process.argv[1] && /gate4b[\\/]build\.ts$/.test(process.argv[1])) {
  try {
    main();
  } catch (e) {
    console.error(`${(e as Error).name}: ${(e as Error).message}`);
    process.exitCode = 1;
  }
}
