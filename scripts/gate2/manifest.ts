/**
 * Pilot-5 provenance: where each case's files live and the hashes that tie them
 * to the frozen Gate 1 inputs. Deterministic (no clock), so a rebuild must match.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { PLACEMENT_COUNTERFACTUAL, variantHashes, type BuiltCase, type BuiltVariant } from "./build";
import { BENCH_DIR, CASES_DIR, GATE1_FREEZE_SHA256, hashFile, PX_PER_UNIT, relPath, FRAME_MARGIN } from "./common";
import { FREEZE_FILE } from "../gate1/freezeManifest";
import { CLARITY } from "./gold";
import { GRADER_VERSION } from "./grader";
import { STYLE } from "./render";

export const MANIFEST_SCHEMA = "dielinebench.pilot5.manifest/1";
export const RASTER_NOTE =
  "Byte-identical PNG regeneration from the SVG has been verified only on the build machine (Windows 11 x64, resvg 2.6.2). Other platforms or renderer versions may differ in anti-aliasing, so cross-platform pixel identity is not claimed. Gold answers, oracles and grading never read pixels and are platform-independent.";
const COUNTERFACTUAL_DIR = path.join(BENCH_DIR, "counterfactuals");

/** Model-facing files go in model/, grading files in grader/; only model/ is ever shown to a model. */
export function variantFiles(v: BuiltVariant) {
  const dir = path.join(v.counterfactual ? COUNTERFACTUAL_DIR : CASES_DIR, v.id);
  return {
    dir,
    image: path.join(dir, "model/image.png"),
    prompt: path.join(dir, "model/prompt.txt"),
    renderSpec: path.join(dir, "grader/render-spec.svg"),
    artwork: path.join(dir, "grader/artwork.json"),
    gold: path.join(dir, "grader/gold.json"),
  };
}

export function writeVariant(v: BuiltVariant): void {
  const f = variantFiles(v);
  fs.rmSync(f.dir, { recursive: true, force: true });
  for (const d of [path.dirname(f.image), path.dirname(f.gold)]) fs.mkdirSync(d, { recursive: true });
  fs.writeFileSync(f.image, v.png);
  fs.writeFileSync(f.prompt, v.prompt);
  fs.writeFileSync(f.renderSpec, v.svg);
  fs.writeFileSync(f.artwork, v.artworkJson);
  fs.writeFileSync(f.gold, v.goldJson);
}

/** Source files whose behaviour the gold answers, images and grading depend on. */
export const CODE_FILES = [
  ...["artwork", "build", "common", "font", "gold", "grader", "render", "spec"].map((f) => `scripts/gate2/${f}.ts`),
  ...["index", "model", "oracles", "polygon"].map((f) => `packages/oracles/src/${f}.ts`),
  "packages/corpus-analyzer/src/render.ts",
];

function resvgVersion(): string {
  const pkg = JSON.parse(fs.readFileSync(path.join(PATHS.root, "packages/corpus-analyzer/package.json"), "utf8")) as { dependencies: Record<string, string> };
  return pkg.dependencies["@resvg/resvg-js"]!;
}

const variantEntry = (v: BuiltVariant) => {
  const f = variantFiles(v);
  const h = variantHashes(v);
  return {
    id: v.id,
    ...(v.counterfactual ? { counterfactualKind: PLACEMENT_COUNTERFACTUAL, change: v.change, answersThatFlip: v.expectFlip } : {}),
    image: { path: relPath(f.image), sha256: h.imageSha256, width: v.image.width, height: v.image.height, role: "canonical model-facing input" },
    renderSpec: { path: relPath(f.renderSpec), sha256: h.renderSpecSha256, role: "canonical render specification (the PNG is rasterised from it)" },
    prompt: { path: relPath(f.prompt), sha256: h.promptSha256 },
    artwork: { path: relPath(f.artwork), sha256: h.artworkSha256 },
    gold: { path: relPath(f.gold), sha256: h.goldSha256, requirements: v.gold.requirements.length },
  };
};

export function buildManifest(pilot5Ids: string[], cases: BuiltCase[]): string {
  return stableJson({
    schemaVersion: MANIFEST_SCHEMA,
    status: "built; not frozen until the human sanity review is signed off and pnpm gate2:freeze is run",
    gate1Freeze: { path: relPath(FREEZE_FILE), sha256: GATE1_FREEZE_SHA256 },
    pilot5Designs: pilot5Ids,
    graderVersion: GRADER_VERSION,
    rendering: {
      pxPerUnit: PX_PER_UNIT,
      dpi: PX_PER_UNIT * 72,
      marginUnits: FRAME_MARGIN,
      style: STYLE,
      renderer: `@resvg/resvg-js ${resvgVersion()}`,
      systemFonts: false,
      canonical: "The frozen PNG files are the canonical model-facing inputs. Each SVG is the canonical render specification they were rasterised from.",
      rasterReproducibility: RASTER_NOTE,
    },
    ambiguityPolicy: {
      oracleBand: "frozen Gate 1 tolerances (3 units); every graded item must be definite",
      clarityBands: CLARITY,
      rule: "every graded answer must be identical under the stricter clarity bands; otherwise the build fails",
    },
    code: CODE_FILES.map((f) => ({ path: f, sha256: hashFile(path.join(PATHS.root, f)) })),
    cases: cases.map((c) => ({
      caseId: c.def.id,
      capability: c.def.capability,
      title: c.def.title,
      sourceDesign: c.design.id,
      sourceGeometry: { epsSha256: c.design.epsSha256, jpgSha256: c.design.jpgSha256 },
      oracleModel: { path: c.design.modelFile, sha256: c.design.modelSha256 },
      ...variantEntry(c.base),
      counterfactuals: c.counterfactuals.map(variantEntry),
    })),
    modelResults: "none: no frontier or other evaluated model has been queried, and no model has seen any Pilot-5 image or prompt",
  });
}

export const manifestHash = (text: string) => sha256(Buffer.from(text, "utf8"));

/** The manifest with every PNG hash blanked, to tell a pixel-only difference from a real one. */
export function withoutRasterHashes(text: string): string {
  if (!text) return "";
  const m = JSON.parse(text) as { cases: { image: { sha256: string }; counterfactuals: { image: { sha256: string } }[] }[] };
  for (const c of m.cases) for (const v of [c, ...c.counterfactuals]) v.image.sha256 = "";
  return JSON.stringify(m);
}
