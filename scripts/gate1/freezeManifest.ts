/**
 * Gate 1 freeze manifest: SHA-256 of every file the frozen Gate 1 evidence depends on.
 * Deterministic: built only from the hashed files and the recorded approval date, no clock.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson, sha256, stableJson } from "@dielinebench/corpus-analyzer";

export const FREEZE_SCHEMA_VERSION = "dielinebench.gate1.freeze/1";
export const FREEZE_FILE = path.join(PATHS.root, "corpus/pool/gate1-freeze.json");

const POOL_FILE = "corpus/pool/gate1-pool.json";
const VALIDATION_FILE = "corpus/reports/gate1/oracle-validation.json";
const FIXED_FILES = [
  POOL_FILE,
  "docs/manual-review/gate1-review.json",
  "docs/manual-review/gate1-human-probe-selection.json",
  "docs/manual-review/gate1-probe-labels.json",
  VALIDATION_FILE,
  "corpus/reports/gate-1-report.md",
];

interface Pool {
  status: string;
  approval: { approvedOn: string; by: string } | null;
  designs: { id: string; oracleModel: { file: string } }[];
  pilot5Recommendation: { id: string }[];
}
interface Validation {
  human: { precommitted: number; labelled: number; disagreements: number; unresolved: number };
  gate1Exit: { ready: boolean };
}

const fileHash = (rel: string) => sha256(fs.readFileSync(path.join(PATHS.root, rel)));

/** Builds the manifest from the files on disk; throws unless Gate 1 is approved, frozen and ready. */
export function buildFreeze(): object {
  const pool = readJson<Pool>(path.join(PATHS.root, POOL_FILE));
  const v = readJson<Validation>(path.join(PATHS.root, VALIDATION_FILE));
  if (pool.status !== "frozen" || !pool.approval) throw new Error(`${POOL_FILE} is not frozen (status "${pool.status}")`);
  if (!v.gate1Exit.ready || v.human.unresolved !== 0) throw new Error("Gate 1 exit is not ready; refusing to freeze");
  const files = [...FIXED_FILES, ...pool.designs.map((d) => d.oracleModel.file)].sort();
  return {
    schemaVersion: FREEZE_SCHEMA_VERSION,
    gate: 1,
    status: "frozen",
    approval: pool.approval,
    timestamp: null,
    timestampNote: "No clock time is recorded so the manifest is deterministic; the approval date above is the recorded date.",
    designs: pool.designs.map((d) => d.id),
    pilot5Recommendation: pool.pilot5Recommendation.map((p) => p.id),
    humanProbes: { precommitted: v.human.precommitted, labelled: v.human.labelled, disagreements: v.human.disagreements, unresolvedDisagreements: v.human.unresolved },
    modelResults: "none: no frontier or other model had been queried, and no model results existed, when this freeze was created",
    files: files.map((f) => ({ path: f, sha256: fileHash(f) })),
  };
}

export function writeFreeze(): string {
  const text = stableJson(buildFreeze());
  fs.writeFileSync(FREEZE_FILE, text);
  return sha256(Buffer.from(text));
}

/** Compares the recorded hashes with the files on disk; null when no freeze exists yet. */
export function verifyFreeze(): { file: string; total: number; match: number; mismatches: string[] } | null {
  if (!fs.existsSync(FREEZE_FILE)) return null;
  const f = readJson<{ files: { path: string; sha256: string }[] }>(FREEZE_FILE);
  const mismatches = f.files.filter((e) => !fs.existsSync(path.join(PATHS.root, e.path)) || fileHash(e.path) !== e.sha256).map((e) => e.path);
  return { file: FREEZE_FILE, total: f.files.length, match: f.files.length - mismatches.length, mismatches };
}
