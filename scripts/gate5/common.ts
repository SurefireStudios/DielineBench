/**
 * Gate 5 (final held-out benchmark): shared paths, frozen-input checks and the two held-out structures.
 *
 * Gate 5 reads Gates 1–4B only through their freezes, each verified with its approved hash, and never writes
 * anything under them. Its own files live in benchmark/heldout and scripts/gate5. Gate 4A code is imported
 * read-only. No model is queried before the final benchmark freeze.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson } from "@dielinebench/corpus-analyzer";
import type { OracleModel } from "@dielinebench/oracles";
import { hashFile, relPath } from "../gate2/common";
import { FrozenInputError } from "../gate3/frozen";
import type { DevDesign } from "../gate4a/common";
import { checkFrozenThrough4a, GATE4B_FREEZE_FILE, type FrozenThrough4a } from "../gate4b/common";
import { verifyGate4bFreeze } from "../gate4b/frozen-set";
import { checkResultsFrozen, GATE4B_DEV_FREEZE_SHA256 } from "../gate4b-results/frozen-results";

export const HELDOUT_DIR = path.join(PATHS.root, "benchmark/heldout");
/** Permanent record of the held-out structures and the proof that no evaluated model has seen them. */
export const HELDOUT_RECORD_FILE = path.join(HELDOUT_DIR, "heldout-structures.json");
/** The final benchmark freeze. Once it exists, the kits, records and photos are never rewritten. */
export const FINAL_FREEZE_FILE = path.join(HELDOUT_DIR, "final-benchmark-freeze.json");
/** The eight final tasks, their answer key and proofs. */
export const FINAL_DIR = path.join(HELDOUT_DIR, "final");
export const GATE4B_RESULTS_FREEZE_SHA256 = "d339a1ecdb5f7093ce50ebc147813234b86717aea40552346baf3261604430f4";

/** Owner's instruction, 2026-11-05: exactly these two structures. No substitution if either is exposed. */
export const HELDOUT_DESIGNS = ["SPD134", "SPD256"] as const;
export type HeldoutDesignId = (typeof HELDOUT_DESIGNS)[number];
export const isHeldoutDesign = (s: string): s is HeldoutDesignId => (HELDOUT_DESIGNS as readonly string[]).includes(s);

export const isFinalFrozen = () => fs.existsSync(FINAL_FREEZE_FILE);
export function refuseIfFinalFrozen(): void {
  if (isFinalFrozen()) throw new FrozenInputError(`the final held-out benchmark is frozen (${relPath(FINAL_FREEZE_FILE)}); its kits, records and photos are never rewritten`);
}

type Ref = { file: string; sha256: string; match: number; total: number };
export interface FrozenThrough4b extends FrozenThrough4a {
  gate4bDev: Ref;
  gate4bResults: Ref;
}

/** Refuses (throws) unless every earlier freeze (Gates 1, 2, 3, 4A, 4B development, 4B results) verifies in full. */
export function checkFrozenThrough4b(): FrozenThrough4b {
  const base = checkFrozenThrough4a();
  const sha = fs.existsSync(GATE4B_FREEZE_FILE) ? hashFile(GATE4B_FREEZE_FILE) : null;
  const v = verifyGate4bFreeze();
  if (sha !== GATE4B_DEV_FREEZE_SHA256 || !v || v.mismatches.length) throw new FrozenInputError(`Gate 4B development freeze does not verify (sha ${sha}; ${v?.mismatches.slice(0, 5).join(", ") ?? "missing"})`);
  return { ...base, gate4bDev: { file: relPath(GATE4B_FREEZE_FILE), sha256: sha, match: v.match, total: v.total }, gate4bResults: checkResultsFrozen(GATE4B_RESULTS_FREEZE_SHA256) };
}

interface FrozenPool {
  status: string;
  designs: { id: string; inputs: { epsSha256: string }; oracleModel: { file: string; sha256: string } }[];
}

/** The two held-out structures, read from the frozen Gate 1 pool. Each oracle model must match its frozen hash. */
export function loadHeldoutDesigns(): Map<HeldoutDesignId, DevDesign> {
  const pool = readJson<FrozenPool>(path.join(PATHS.root, "corpus/pool/gate1-pool.json"));
  if (pool.status !== "frozen") throw new FrozenInputError("Gate 1 pool is not frozen");
  const out = new Map<HeldoutDesignId, DevDesign>();
  for (const id of HELDOUT_DESIGNS) {
    const d = pool.designs.find((x) => x.id === id);
    if (!d) throw new FrozenInputError(`${id} is not in the frozen Gate 1 pool`);
    const file = path.join(PATHS.root, d.oracleModel.file);
    const sha = hashFile(file);
    if (sha !== d.oracleModel.sha256) throw new FrozenInputError(`${d.oracleModel.file} hash ${sha} differs from the frozen pool (${d.oracleModel.sha256})`);
    // The Gate 4A kit code types its designs as development ids; the held-out ids are used with it read-only.
    out.set(id, { id: id as unknown as DevDesign["id"], model: readJson<OracleModel>(file), modelFile: d.oracleModel.file, modelSha256: sha, epsSha256: d.inputs.epsSha256 });
  }
  return out;
}

export const heldoutKitDir = (id: HeldoutDesignId, root = HELDOUT_DIR) => path.join(root, id);
