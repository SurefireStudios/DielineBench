/**
 * Gate 2 freeze: written only after the human sanity review accepts all five cases,
 * and only if a fresh rebuild matches every file on disk. Deterministic (no clock).
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson, stableJson } from "@dielinebench/corpus-analyzer";
import { buildPilot5, PLACEMENT_COUNTERFACTUAL } from "./build";
import { GATE1_FREEZE_SHA256, GATE2_FREEZE_FILE, GATE2_REVIEW_FILE, hashFile, hashText, MANIFEST_FILE, relPath } from "./common";
import { FREEZE_FILE } from "../gate1/freezeManifest";
import { GRADER_VERSION } from "./grader";
import { buildManifest, CODE_FILES, RASTER_NOTE, variantFiles } from "./manifest";
import { BLIND_REVIEW_PROMPT_SHA256, caseAccepted, type Gate2Review } from "./reviewFiles";

/** Methodology record of the Gate 2 review, frozen with it when present. */
export const REVIEW_NOTE_FILES = ["docs/manual-review/gate2-review-methodology.md", "docs/manual-review/gate2-DB-P05-prompt-at-blind-review.txt"];

export const GATE2_FREEZE_SCHEMA = "dielinebench.pilot5.freeze/1";

export function buildGate2Freeze(): string {
  const { pilot5Ids, cases } = buildPilot5();
  const manifest = buildManifest(pilot5Ids, cases);
  if (!fs.existsSync(MANIFEST_FILE) || fs.readFileSync(MANIFEST_FILE, "utf8") !== manifest) throw new Error("pilot5-manifest.json does not match a fresh build: run pnpm gate2 first");
  const files: string[] = [];
  for (const c of cases)
    for (const v of [c.base, ...c.counterfactuals]) {
      const f = variantFiles(v);
      for (const [file, want] of [
        [f.image, v.png],
        [f.renderSpec, Buffer.from(v.svg)],
        [f.prompt, Buffer.from(v.prompt)],
        [f.artwork, Buffer.from(v.artworkJson)],
        [f.gold, Buffer.from(v.goldJson)],
      ] as const) {
        if (!fs.existsSync(file) || !fs.readFileSync(file).equals(want)) throw new Error(`${relPath(file)} does not match a fresh build`);
        files.push(file);
      }
    }
  const review = readJson<Gate2Review>(GATE2_REVIEW_FILE);
  const rejected = cases.filter((c) => !caseAccepted(review, c.def.id, hashText(c.base.prompt))).map((c) => c.def.id);
  if (rejected.length) throw new Error(`human sanity review not complete for ${rejected.join(", ")}`);
  const reviewNotes = REVIEW_NOTE_FILES.map((f) => path.join(PATHS.root, f)).filter((f) => fs.existsSync(f));
  const deps = [FREEZE_FILE, ...cases.map((c) => path.join(PATHS.root, c.design.modelFile)), ...CODE_FILES.map((f) => path.join(PATHS.root, f)), ...reviewNotes];
  return stableJson({
    schemaVersion: GATE2_FREEZE_SCHEMA,
    status: "frozen",
    statement: "Frozen before any evaluated frontier model saw any Pilot-5 image or prompt. No model results existed when this freeze was created.",
    timestamp: null,
    timestampNote: "No clock time is recorded so the freeze is deterministic; the review record carries the review date.",
    gate1FreezeSha256: GATE1_FREEZE_SHA256,
    graderVersion: GRADER_VERSION,
    cases: cases.map((c) => c.def.id),
    counterfactuals: cases.flatMap((c) => c.counterfactuals.map((v) => v.id)),
    counterfactualKind: PLACEMENT_COUNTERFACTUAL,
    modelFacingInputs: "The PNG files hashed here are the canonical model-facing inputs; each render-spec.svg is the canonical render specification.",
    rasterReproducibility: RASTER_NOTE,
    manifest: { path: relPath(MANIFEST_FILE), sha256: hashFile(MANIFEST_FILE) },
    humanReview: {
      path: relPath(GATE2_REVIEW_FILE),
      sha256: hashFile(GATE2_REVIEW_FILE),
      reviewer: review.reviewer,
      role: review.role,
      date: review.date,
      blindPromptSha256: BLIND_REVIEW_PROMPT_SHA256,
      nonBlindRechecks: Object.keys(review.rechecks ?? {}).sort(),
      methodologyNotes: reviewNotes.map(relPath),
    },
    files: [...files, ...deps, GATE2_REVIEW_FILE, MANIFEST_FILE].map((f) => ({ path: relPath(f), sha256: hashFile(f) })).sort((a, b) => a.path.localeCompare(b.path)),
  });
}

export function verifyGate2Freeze(): { total: number; match: number; mismatches: string[] } | null {
  if (!fs.existsSync(GATE2_FREEZE_FILE)) return null;
  const f = readJson<{ files: { path: string; sha256: string }[] }>(GATE2_FREEZE_FILE);
  const mismatches = f.files.filter((e) => !fs.existsSync(path.join(PATHS.root, e.path)) || hashFile(path.join(PATHS.root, e.path)) !== e.sha256).map((e) => e.path);
  return { total: f.files.length, match: f.files.length - mismatches.length, mismatches };
}
