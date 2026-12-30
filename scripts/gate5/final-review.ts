/**
 * Gate 5 Step 9: data for the owner's review of the eight final tasks. For each task: the model-facing prompt and
 * image, the target, the artwork, the gold, the viewing rule, the proof, and the folded box seen from where the
 * question stands the viewer, with the task's artwork on the panel. There are no photos: no sample was made.
 *
 * An answer is tied to the hash of the task set, so a rebuilt set needs a new review. No model output exists here.
 */
import fs from "node:fs";
import path from "node:path";
import { readJson, stableJson } from "@dielinebench/corpus-analyzer";
import { dot, scale, sub, unit, apply, cross, type V3 } from "../gate4a/transform";
import { artworkMarks, type ArtworkSpec } from "../gate4b/render";
import { type HeldoutDesignId, HELDOUT_DIR } from "./common";
import { setSha256 } from "./build-tasks";
import { heldoutContext } from "./determinacy";
import { proposalFor } from "./proposals";
import { proposalScene } from "./proposal-view";
import { loadHeldoutDesigns } from "./common";

export const REVIEW_FILE = "review.json";

interface TaskFile {
  taskId: string;
  designId: HeldoutDesignId;
  type: string;
  panel: string;
  view: string;
  rotationDeg: number;
  gold: string;
  flatDirection: string;
  pair: string | null;
  hingesFromAnchor: number;
  assemblySentence: string;
  viewingFrame: unknown;
  artworkSpec: ArtworkSpec;
  artworkSpecSha256: string;
  determinacy: string;
  determinacyEvidence: { path: string[]; searched: { folds: string[]; combinations: number; survivors: number }; survivors: string[]; directions: Record<string, string[]> };
  model: { prompt: { path: string; sha256: string }; image: { path: string; sha256: string } };
}

const finalDir = (root = HELDOUT_DIR) => path.join(root, "final");
const taskFile = (id: string, root?: string) => readJson<TaskFile>(path.join(finalDir(root), "tasks", id, "task.json"));
const taskIds = (root?: string) => fs.readdirSync(path.join(finalDir(root), "tasks")).filter((d) => /^H\d{2}$/.test(d)).sort();

export function finalTasks(root?: string) {
  const tasks = taskIds(root).map((id) => taskFile(id, root));
  const set = setSha256(tasks);
  const reviewPath = path.join(finalDir(root), REVIEW_FILE);
  const review = fs.existsSync(reviewPath) ? readJson<{ setSha256: string; owner: string; answers: Record<string, string> }>(reviewPath) : null;
  return {
    setSha256: set,
    review: review && review.setSha256 === set ? review : null,
    tasks: tasks.map((t) => ({ ...t, prompt: fs.readFileSync(path.join(finalDir(root), "tasks", t.taskId, "model", "prompt.txt"), "utf8") })),
  };
}

/** The folded box for one task, with the artwork's arrow and the camera the question describes, in the object frame. */
export function taskScene(id: string, root?: string) {
  const t = taskFile(id, root);
  const d = loadHeldoutDesigns().get(t.designId)!;
  const proposal = proposalFor(t.designId, d.model);
  const yes = Object.fromEntries(proposal.statements.map((s) => [s.id, "yes" as const]));
  const scene = proposalScene(t.designId, yes, root);
  const ctx = heldoutContext(t.designId, root);
  const f = ctx.checks.frame.full!;
  const toFrame = (v: V3): V3 => [dot(v, f.right), dot(v, f.up), dot(v, f.forward)];
  const p = ctx.t.panels.find((x) => x.panel === t.panel)!;
  const n = p.normal!;
  const horizontal = Math.abs(dot(n, f.up)) >= Math.cos(Math.PI / 4);
  const ref = horizontal ? scale(f.forward, -1) : f.up;
  const viewUp = unit(sub(ref, scale(n, dot(ref, n))));
  const a = artworkMarks({ ...t.artworkSpec, kind: "arrow" });
  const at = (q: { x: number; y: number }) => toFrame(apply(p.transform!, [q.x, q.y, 0]));
  return {
    ...scene,
    target: t.panel,
    tucks: proposal.statements.flatMap((s) => s.steps ?? []).filter((s) => s.joinType === "tuck").map((s) => s.panels),
    artwork: { tail: at(a.tail!), tip: at(a.tip!), center: at(t.artworkSpec.center), kind: t.artworkSpec.kind },
    camera: { eye: toFrame(n), up: toFrame(viewUp), right: toFrame(cross(viewUp, n)) },
  };
}

export function saveFinalReview(root: string | undefined, body: { answers?: unknown; owner?: unknown; setSha256?: unknown }) {
  const owner = typeof body.owner === "string" ? body.owner.trim().slice(0, 120) : "";
  if (!owner) return { ok: false, error: "type your name first" };
  const ids = taskIds(root);
  const set = setSha256(ids.map((id) => taskFile(id, root)));
  if (body.setSha256 !== set) return { ok: false, error: "The tasks changed after this page was opened. Reload the page and review again." };
  const given = (body.answers && typeof body.answers === "object" ? body.answers : {}) as Record<string, unknown>;
  const answers = Object.fromEntries(ids.map((id) => [id, given[id]]).filter(([, a]) => a === "yes" || a === "no")) as Record<string, string>;
  const missing = ids.filter((id) => !answers[id]);
  if (missing.length) return { ok: false, error: `answer every task first (${missing.join(", ")})` };
  const at = new Date().toISOString();
  const review = { schemaVersion: "dielinebench.gate5.final-review/1", setSha256: set, owner, at, answers, note: "Reviewed from software pictures; no physical sample was made." };
  fs.writeFileSync(path.join(finalDir(root), REVIEW_FILE), stableJson(review));
  fs.appendFileSync(path.join(finalDir(root), "review.log"), `${JSON.stringify(review)}\n`);
  return { ok: true, setSha256: set, allYes: ids.every((id) => answers[id] === "yes") };
}
