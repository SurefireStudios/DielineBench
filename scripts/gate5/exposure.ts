/**
 * Proof that no held-out structure was ever sent to an evaluated model.
 *
 * 1. Catalogue every model-facing input ever built for an evaluated model, with the design it was drawn from:
 *    Pilot-5 cases and counterfactuals (Gates 3 and 3B) and the 47 Gate 4B tasks.
 * 2. Find every request ever recorded: every request artifact and every failed-attempt record in every
 *    `requests/` and `attempts/` folder under benchmark/. A failed attempt still sent its request, so it counts.
 * 3. Resolve each one to exactly one catalogue entry by its id, and for request artifacts also by the image and
 *    prompt hashes that were sent. Anything unresolved, or in an unrecognised evaluation folder, fails the proof.
 * 4. Check that every file in the repository derived from a held-out structure (EPS, JPG, previews, renders,
 *    oracle models, templates) has a hash that no request and no model-facing input ever had, and that no
 *    model-facing prompt names a held-out structure.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson } from "@dielinebench/corpus-analyzer";
import { hashFile, relPath } from "../gate2/common";
import { HELDOUT_DESIGNS } from "./common";

interface Entry {
  evaluation: string;
  id: string;
  sourceDesign: string;
  image: { path: string; sha256: string };
  prompt: { path: string; sha256: string };
}

/** Folders holding evaluated-model runs, and the model-facing set each one drew from. */
const RUN_ROOTS = [
  { root: "benchmark/results/runs", evaluation: "Gate 3 (Pilot-5)", set: "pilot5" },
  { root: "benchmark/results/gate3b/runs", evaluation: "Gate 3B (Pilot-5, GPT-6 Astra)", set: "pilot5" },
  { root: "benchmark/gate4b/results/runs", evaluation: "Gate 4B (development)", set: "gate4b" },
] as const;

const SKIP_DIRS = new Set(["node_modules", ".git", ".pnpm-store"]);
const walk = (dir: string, keep: (p: string, isDir: boolean) => boolean, out: string[] = []): string[] => {
  if (!fs.existsSync(dir)) return out;
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(d.name)) continue;
    const p = path.join(dir, d.name);
    if (keep(p, d.isDirectory())) out.push(p);
    if (d.isDirectory()) walk(p, keep, out);
  }
  return out.sort();
};

function catalogue(root: string): Record<"pilot5" | "gate4b", Entry[]> {
  const m = readJson<{ cases: { id: string; sourceDesign: string; image: Entry["image"]; prompt: Entry["prompt"]; counterfactuals: { id: string; image: Entry["image"]; prompt: Entry["prompt"] }[] }[] }>(path.join(root, "benchmark/pilot5/pilot5-manifest.json"));
  const pilot5 = m.cases.flatMap((c) => [
    { evaluation: "Pilot-5", id: c.id, sourceDesign: c.sourceDesign, image: c.image, prompt: c.prompt },
    ...c.counterfactuals.map((cf) => ({ evaluation: "Pilot-5", id: cf.id, sourceDesign: c.sourceDesign, image: cf.image, prompt: cf.prompt })),
  ]);
  const key = readJson<{ tasks: { taskId: string }[] }>(path.join(root, "benchmark/gate4b/answer-key.json"));
  const gate4b = key.tasks.map((t) => {
    const rec = readJson<{ designId: string; model: { prompt: Entry["prompt"]; image: Entry["image"] } }>(path.join(root, "benchmark/gate4b/tasks", t.taskId, "task.json"));
    return { evaluation: "Gate 4B", id: t.taskId, sourceDesign: rec.designId, image: rec.model.image, prompt: rec.model.prompt };
  });
  return { pilot5, gate4b };
}

export interface ExposureProof {
  heldoutDesigns: string[];
  verdict: "clean" | "EXPOSED" | "UNPROVEN";
  scope: string;
  modelFacingInputs: { pilot5: number; gate4b: number; designs: string[]; filesMatchRecordedHashes: boolean };
  evaluations: { evaluation: string; runs: string[]; requestArtifacts: number; failedAttempts: number; distinctImages: number; designsSent: string[] }[];
  designsEverSent: string[];
  heldoutExposed: string[];
  derivedFiles: { checked: number; matchingAnySentOrModelFacingHash: string[] };
  promptsNamingHeldout: string[];
  problems: string[];
}

export function exposureProof(root = PATHS.root): ExposureProof {
  const cat = catalogue(root);
  const problems: string[] = [];
  const all = [...cat.pilot5, ...cat.gate4b];
  const filesOk = all.every((e) => [e.image, e.prompt].every((f) => fs.existsSync(path.join(root, f.path)) && hashFile(path.join(root, f.path)) === f.sha256));
  if (!filesOk) problems.push("a model-facing file no longer matches its recorded hash");

  // Every requests/ or attempts/ folder anywhere under benchmark/ must belong to a known evaluation.
  const folders = walk(path.join(root, "benchmark"), (p, isDir) => isDir && ["requests", "attempts"].includes(path.basename(p)));
  for (const f of folders) {
    const rel = relPath(f);
    // The final evaluation itself sends these structures, by design. The proof covers everything before it.
    if (rel.startsWith("benchmark/heldout/final/results/")) continue;
    if (!RUN_ROOTS.some((r) => rel.startsWith(`${r.root}/`))) problems.push(`unrecognised evaluation folder ${rel}`);
  }

  const sentHashes = new Set<string>();
  const evaluations = RUN_ROOTS.map((r) => {
    const entries = cat[r.set];
    const runsDir = path.join(root, r.root);
    const runs = fs.existsSync(runsDir) ? fs.readdirSync(runsDir).filter((d) => fs.statSync(path.join(runsDir, d)).isDirectory()).sort() : [];
    let requestArtifacts = 0;
    let failedAttempts = 0;
    const images = new Set<string>();
    const designs = new Set<string>();
    for (const run of runs) {
      for (const kind of ["requests", "attempts"] as const) {
        const dir = path.join(runsDir, run, kind);
        if (!fs.existsSync(dir)) continue;
        for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".json")).sort()) {
          const a = readJson<{ taskId?: string; caseId?: string; variantId?: string; imageSha256?: string; promptSha256?: string }>(path.join(dir, f));
          const id = a.taskId ?? a.caseId ?? a.variantId;
          const where = `${r.root}/${run}/${kind}/${f}`;
          const hits = entries.filter((e) => e.id === id);
          if (hits.length !== 1) {
            problems.push(`${where}: id ${id} matches ${hits.length} model-facing inputs`);
            continue;
          }
          const e = hits[0]!;
          if (kind === "requests") {
            requestArtifacts++;
            if (a.imageSha256 !== e.image.sha256 || a.promptSha256 !== e.prompt.sha256) problems.push(`${where}: sent image/prompt hashes differ from ${e.id}'s model-facing files`);
            if (a.imageSha256) sentHashes.add(a.imageSha256), images.add(a.imageSha256);
            if (a.promptSha256) sentHashes.add(a.promptSha256);
          } else failedAttempts++;
          sentHashes.add(e.image.sha256);
          sentHashes.add(e.prompt.sha256);
          designs.add(e.sourceDesign);
        }
      }
    }
    return { evaluation: r.evaluation, runs, requestArtifacts, failedAttempts, distinctImages: images.size, designsSent: [...designs].sort() };
  });

  const designsEverSent = [...new Set(evaluations.flatMap((e) => e.designsSent))].sort();
  const heldoutExposed = HELDOUT_DESIGNS.filter((d) => designsEverSent.includes(d) || all.some((e) => e.sourceDesign === d));
  const modelFacing = new Set(all.flatMap((e) => [e.image.sha256, e.prompt.sha256]));
  const pattern = new RegExp(HELDOUT_DESIGNS.join("|"), "i");
  const derived = walk(root, (p, isDir) => !isDir && pattern.test(relPath(p)));
  const matching = derived.filter((f) => {
    const h = hashFile(f);
    return sentHashes.has(h) || modelFacing.has(h);
  });
  const promptsNamingHeldout = all.filter((e) => pattern.test(fs.readFileSync(path.join(root, e.prompt.path), "utf8"))).map((e) => e.id);
  if (!derived.length) problems.push("no files derived from the held-out structures were found to check");

  const exposed = heldoutExposed.length > 0 || matching.length > 0 || promptsNamingHeldout.length > 0;
  return {
    heldoutDesigns: [...HELDOUT_DESIGNS],
    verdict: exposed ? "EXPOSED" : problems.length ? "UNPROVEN" : "clean",
    scope:
      "Every request recorded for an evaluated model in Gate 3, Gate 3B and Gate 4B (request artifacts and failed attempts), every requests/ or attempts/ folder under benchmark/, every Pilot-5 and Gate 4B model-facing image and prompt, and every repository file whose path names a held-out structure.",
    modelFacingInputs: { pilot5: cat.pilot5.length, gate4b: cat.gate4b.length, designs: [...new Set(all.map((e) => e.sourceDesign))].sort(), filesMatchRecordedHashes: filesOk },
    evaluations,
    designsEverSent,
    heldoutExposed: [...heldoutExposed],
    derivedFiles: { checked: derived.length, matchingAnySentOrModelFacingHash: matching.map(relPath) },
    promptsNamingHeldout,
    problems,
  };
}
