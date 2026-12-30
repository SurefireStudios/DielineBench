/**
 * pnpm gate2 — builds the Pilot-5 cases from the frozen Gate 1 inputs and writes:
 *   benchmark/pilot5/cases/DB-P0n/{model,grader}/…   the five cases
 *   benchmark/pilot5/counterfactuals/…               diagnostic placement counterfactuals
 *   benchmark/pilot5/pilot5-manifest.json            provenance (deterministic)
 *   benchmark/pilot5/review-packet/                  local human sanity-review packet
 *   benchmark/feasibility-3d/SPD082/                 separate 3D feasibility kit
 *   docs/manual-review/gate2-review.json             created empty if missing; never overwritten
 * No model is queried. Once pilot5-freeze.json exists, frozen files are never rewritten.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson, writeJson } from "@dielinebench/corpus-analyzer";
import { buildPilot5 } from "./build";
import { BENCH_DIR, GATE2_FREEZE_FILE, GATE2_REVIEW_FILE, hashText, MANIFEST_FILE, relPath } from "./common";
import { writeFeasibilityPacket } from "./feasibility";
import { verifyGate2Freeze } from "./freezeFile";
import { buildManifest, manifestHash, variantFiles, withoutRasterHashes, writeVariant } from "./manifest";
import { writeReviewPacket } from "./packet";
import { caseAccepted, emptyReview, needsRecheck, validateGate2Review, type Gate2Review } from "./reviewFiles";

const { pilot5Ids, cases } = buildPilot5();
const manifest = buildManifest(pilot5Ids, cases);
const frozen = fs.existsSync(GATE2_FREEZE_FILE);

if (frozen) {
  const onDisk = fs.existsSync(MANIFEST_FILE) ? fs.readFileSync(MANIFEST_FILE, "utf8") : "";
  if (onDisk !== manifest) {
    // The frozen PNGs are canonical. A raster that differs only in pixels (another platform) is reported, not fatal.
    if (withoutRasterHashes(onDisk) !== withoutRasterHashes(manifest)) {
      console.error("Pilot-5 is frozen and a fresh build no longer matches pilot5-manifest.json. Nothing was written.");
      process.exit(1);
    }
    console.warn("Note: rasterising the frozen SVGs on this machine gives different PNG bytes; the frozen PNGs remain the canonical inputs.");
  }
} else {
  fs.mkdirSync(BENCH_DIR, { recursive: true });
  for (const c of cases) for (const v of [c.base, ...c.counterfactuals]) writeVariant(v);
  fs.writeFileSync(MANIFEST_FILE, manifest);
}

const review: Gate2Review = fs.existsSync(GATE2_REVIEW_FILE)
  ? (() => {
      const stored = readJson(GATE2_REVIEW_FILE);
      return validateGate2Review(stored, cases.map((c) => c.def.id), stored, Object.fromEntries(cases.map((c) => [c.def.id, hashText(c.base.prompt)])));
    })()
  : emptyReview(cases.map((c) => c.def.id), readJson<{ reviewer: string }>(path.join(PATHS.root, "docs/manual-review/gate1-review.json")).reviewer);
if (!fs.existsSync(GATE2_REVIEW_FILE)) writeJson(GATE2_REVIEW_FILE, review);

writeReviewPacket(cases, (v) => ({ image: path.relative(BENCH_DIR, variantFiles(v).image).split(path.sep).join("/") }));
const feas = writeFeasibilityPacket(cases.find((c) => c.design.id === "SPD082")!.design);

for (const c of cases) {
  const b = c.base;
  console.log(`${b.id} ${c.design.id} ${c.def.capability}: ${b.gold.requirements.length} graded units · image ${b.image.width}x${b.image.height} · placement counterfactuals ${c.counterfactuals.map((v) => `${v.id} (flips ${v.expectFlip!.join(",")})`).join(", ")}`);
}
const accepted = cases.filter((c) => caseAccepted(review, c.def.id, hashText(c.base.prompt))).length;
const pendingRechecks = cases.filter((c) => needsRecheck(c.def.id, hashText(c.base.prompt)) && !caseAccepted(review, c.def.id, hashText(c.base.prompt))).map((c) => c.def.id);
console.log(`\nmanifest ${relPath(MANIFEST_FILE)} sha256 ${manifestHash(manifest)}`);
console.log(`review packet: pnpm gate2:review · 3D feasibility kit: ${relPath(feas.dir)}`);
console.log(`human sanity review: ${accepted}/${cases.length} cases accepted${pendingRechecks.length ? ` (re-check of reworded prompt pending: ${pendingRechecks.join(", ")})` : ""} · Pilot-5 ${frozen ? "FROZEN" : accepted === cases.length ? "ready to freeze (pnpm gate2:freeze)" : "not frozen"}`);
const v = verifyGate2Freeze();
if (v) {
  console.log(`freeze ${relPath(GATE2_FREEZE_FILE)}: ${v.match}/${v.total} hashes match`);
  for (const m of v.mismatches) console.error(`  freeze mismatch: ${m}`);
  if (v.mismatches.length) process.exit(1);
}
