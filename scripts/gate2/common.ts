/**
 * Gate 2 (Pilot-5 construction): shared paths, frozen inputs and hashing.
 * Every input comes from the frozen Gate 1 files; nothing is rebuilt from the corpus.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson, sha256 } from "@dielinebench/corpus-analyzer";
import type { OracleModel } from "@dielinebench/oracles";
import { FREEZE_FILE } from "../gate1/freezeManifest";

export const BENCH_DIR = path.join(PATHS.root, "benchmark/pilot5");
export const CASES_DIR = path.join(BENCH_DIR, "cases");
export const REVIEW_PACKET_DIR = path.join(BENCH_DIR, "review-packet");
export const FEASIBILITY_DIR = path.join(PATHS.root, "benchmark/feasibility-3d");
export const MANIFEST_FILE = path.join(BENCH_DIR, "pilot5-manifest.json");
export const GATE2_FREEZE_FILE = path.join(BENCH_DIR, "pilot5-freeze.json");
export const GATE2_REVIEW_FILE = path.join(PATHS.root, "docs/manual-review/gate2-review.json");

/** The Gate 1 freeze this benchmark is built on. A different freeze file is refused. */
export const GATE1_FREEZE_SHA256 = "eb0faa4c1a2e76aaf076749bd675553ec8643533c5e0a34061651ab32f83c242";

/** Model-facing raster resolution: fixed pixels per EPS unit (1 unit = 1/72 inch, so 216 px per inch). */
export const PX_PER_UNIT = 3;
/** White margin around the drawing, in units. */
export const FRAME_MARGIN = 20;

export const hashText = (s: string) => sha256(Buffer.from(s, "utf8"));
export const hashFile = (file: string) => sha256(fs.readFileSync(file));
export const relPath = (file: string) => path.relative(PATHS.root, file).split(path.sep).join("/");

interface FrozenPool {
  status: string;
  designs: { id: string; inputs: { epsSha256: string; jpgSha256: string }; oracleModel: { file: string; sha256: string } }[];
  pilot5Recommendation: { id: string; slot: string; why: string }[];
}

export interface FrozenDesign {
  id: string;
  model: OracleModel;
  modelFile: string;
  modelSha256: string;
  epsSha256: string;
  jpgSha256: string;
}

/** Reads the frozen Gate 1 pool, refusing unless the Gate 1 freeze file is the approved one. */
export function loadFrozenGate1(): { pilot5: FrozenPool["pilot5Recommendation"]; designs: Map<string, FrozenDesign> } {
  const freezeHash = hashFile(FREEZE_FILE);
  if (freezeHash !== GATE1_FREEZE_SHA256) throw new Error(`Gate 1 freeze hash is ${freezeHash}, expected ${GATE1_FREEZE_SHA256}`);
  const freeze = readJson<{ files: { path: string; sha256: string }[]; pilot5Recommendation: string[] }>(FREEZE_FILE);
  for (const f of freeze.files) {
    const h = hashFile(path.join(PATHS.root, f.path));
    if (h !== f.sha256) throw new Error(`Gate 1 frozen file changed: ${f.path}`);
  }
  const pool = readJson<FrozenPool>(path.join(PATHS.root, "corpus/pool/gate1-pool.json"));
  if (pool.status !== "frozen") throw new Error("Gate 1 pool is not frozen");
  if (JSON.stringify(pool.pilot5Recommendation.map((p) => p.id)) !== JSON.stringify(freeze.pilot5Recommendation)) throw new Error("Pilot-5 ids differ from the Gate 1 freeze");
  const designs = new Map<string, FrozenDesign>();
  for (const id of freeze.pilot5Recommendation) {
    const d = pool.designs.find((x) => x.id === id)!;
    const file = path.join(PATHS.root, d.oracleModel.file);
    designs.set(id, { id, model: readJson<OracleModel>(file), modelFile: d.oracleModel.file, modelSha256: hashFile(file), epsSha256: d.inputs.epsSha256, jpgSha256: d.inputs.jpgSha256 });
  }
  return { pilot5: pool.pilot5Recommendation, designs };
}
