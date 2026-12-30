/**
 * Gate 4A (physical ground-truth establishment): shared paths, frozen inputs and hashing.
 *
 * Gate 4A reads the three development structures from the frozen Gate 1 pool and refuses to run
 * unless the Gate 1, Gate 2 and Gate 3 results freezes all verify with their approved hashes.
 * Nothing in Gates 1–3 is written. No model is queried anywhere in Gate 4A.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson } from "@dielinebench/corpus-analyzer";
import type { OracleModel } from "@dielinebench/oracles";
import { GATE1_FREEZE_SHA256, hashFile, relPath } from "../gate2/common";
import { GATE3_FREEZE_FILE, verifyGate3Freeze } from "../gate3/freeze";
import { checkFrozenInputs, FrozenInputError, GATE2_FREEZE_SHA256 } from "../gate3/frozen";

export const PHYSICAL_DEV_DIR = path.join(PATHS.root, "benchmark/physical-dev");
export const GATE4A_FREEZE_FILE = path.join(PHYSICAL_DEV_DIR, "gate4a-freeze.json");
export const ACCEPTED_LIMITS_FILE = path.join(PHYSICAL_DEV_DIR, "accepted-limits.json");

/** After the Gate 4A freeze, nothing under benchmark/physical-dev is rewritten: kits, records, photos, results. */
export const isGate4aFrozen = () => fs.existsSync(GATE4A_FREEZE_FILE);
export function refuseIfGate4aFrozen(): void {
  if (isGate4aFrozen()) throw new FrozenInputError(`Gate 4A is frozen (${relPath(GATE4A_FREEZE_FILE)}); its kits, records and results are never rewritten. Verify with pnpm gate4a:freeze --check.`);
}

/** Check results the owner accepted as known limits of the rigid model (never a tolerance change). */
export function loadAcceptedLimits(): { designId: string; check: string; subject: string; reason: string; decision: string }[] {
  return fs.existsSync(ACCEPTED_LIMITS_FILE) ? readJson<{ accepted: ReturnType<typeof loadAcceptedLimits> }>(ACCEPTED_LIMITS_FILE).accepted : [];
}

/** Development structures only. Held-out structures are not selected in Gate 4A; SPD256 and SPD212 are not used. */
export const DEV_DESIGNS = ["SPD082", "SPD386B", "SPD190"] as const;
export type DevDesignId = (typeof DEV_DESIGNS)[number];
export const isDevDesign = (s: string): s is DevDesignId => (DEV_DESIGNS as readonly string[]).includes(s);

export const FROZEN_REFERENCES = {
  gate1: { file: "corpus/pool/gate1-freeze.json", sha256: GATE1_FREEZE_SHA256 },
  gate2: { file: "benchmark/pilot5/pilot5-freeze.json", sha256: GATE2_FREEZE_SHA256 },
  gate3: { file: "benchmark/results/gate3-freeze.json", sha256: "84f82c0dd353b2ed1accb267e897eb4d54ce812e19a3dc76c465251ad2133bd1" },
} as const;

export interface Gate4aFrozenCheck {
  gate1: { file: string; sha256: string; match: number; total: number };
  gate2: { file: string; sha256: string; match: number; total: number };
  gate3: { file: string; sha256: string; match: number; total: number };
}

/** Refuses (throws) unless the Gate 1, Gate 2 and Gate 3 results freezes verify in full with the approved hashes. */
export function checkGate4aFrozen(): Gate4aFrozenCheck {
  const base = checkFrozenInputs();
  const sha = fs.existsSync(GATE3_FREEZE_FILE) ? hashFile(GATE3_FREEZE_FILE) : null;
  if (sha !== FROZEN_REFERENCES.gate3.sha256) throw new FrozenInputError(`Gate 3 results freeze hash is ${sha}, expected ${FROZEN_REFERENCES.gate3.sha256}`);
  const v = verifyGate3Freeze();
  if (!v || v.mismatches.length) throw new FrozenInputError(`Gate 3 results freeze: file(s) changed: ${v?.mismatches.slice(0, 5).join(", ") ?? "freeze missing"}`);
  return { ...base, gate3: { file: relPath(GATE3_FREEZE_FILE), sha256: sha, total: v.total, match: v.match } };
}

export interface DevDesign {
  id: DevDesignId;
  model: OracleModel;
  modelFile: string;
  modelSha256: string;
  epsSha256: string;
}

interface FrozenPool {
  status: string;
  designs: { id: string; inputs: { epsSha256: string }; oracleModel: { file: string; sha256: string } }[];
}

/** The three development structures, read from the frozen Gate 1 pool. Each oracle model must match its frozen hash. */
export function loadDevDesigns(): Map<DevDesignId, DevDesign> {
  const pool = readJson<FrozenPool>(path.join(PATHS.root, "corpus/pool/gate1-pool.json"));
  if (pool.status !== "frozen") throw new FrozenInputError("Gate 1 pool is not frozen");
  const out = new Map<DevDesignId, DevDesign>();
  for (const id of DEV_DESIGNS) {
    const d = pool.designs.find((x) => x.id === id);
    if (!d) throw new FrozenInputError(`${id} is not in the frozen Gate 1 pool`);
    const file = path.join(PATHS.root, d.oracleModel.file);
    const sha = hashFile(file);
    if (sha !== d.oracleModel.sha256) throw new FrozenInputError(`${d.oracleModel.file} hash ${sha} differs from the frozen pool (${d.oracleModel.sha256})`);
    out.set(id, { id, model: readJson<OracleModel>(file), modelFile: d.oracleModel.file, modelSha256: sha, epsSha256: d.inputs.epsSha256 });
  }
  return out;
}

export const kitDir = (id: DevDesignId, root = PHYSICAL_DEV_DIR) => path.join(root, id);
