/**
 * Gate 4B (3D physical-transformation development stress test): shared paths, frozen-input checks and the frozen
 * Gate 4A task candidates.
 *
 * Gate 4B reads Gate 4A only through files recorded in the Gate 4A freeze, each checked against its frozen hash,
 * and never writes anything under benchmark/physical-dev or scripts/gate4a. Its own files live in benchmark/gate4b
 * and scripts/gate4b. Development only: no held-out structure is selected here.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson } from "@dielinebench/corpus-analyzer";
import { hashFile, relPath } from "../gate2/common";
import { FrozenInputError } from "../gate3/frozen";
import { checkGate4aFrozen, DEV_DESIGNS, GATE4A_FREEZE_FILE, type DevDesignId } from "../gate4a/common";
import { verifyGate4aFreeze } from "../gate4a/freeze";

export const GATE4A_FREEZE_SHA256 = "4cfef51faf980e6d9c677c6fad96526990a288a3f4da640bf20ab511caac7d9f";
export const GATE4B_DIR = path.join(PATHS.root, "benchmark/gate4b");
export const TASKS_DIR = path.join(GATE4B_DIR, "tasks");
export const ANSWER_KEY_FILE = path.join(GATE4B_DIR, "answer-key.json");
export const CONTACT_DIR = path.join(GATE4B_DIR, "contact-sheets");
export const GATE4B_FREEZE_FILE = path.join(GATE4B_DIR, "gate4b-dev-freeze.json");
export const RESULTS_DIR = path.join(GATE4B_DIR, "results");
export const PHYSICAL_DEV_REL = "benchmark/physical-dev";
export const CANDIDATES_REL = `${PHYSICAL_DEV_REL}/task-candidates.json`;

export const TASK_TYPES = ["orientation", "appearance-bias", "emergent-adjacency"] as const;
export type TaskType = (typeof TASK_TYPES)[number];
export const DIRECTIONS = ["up", "right", "down", "left"] as const;
export type Direction = (typeof DIRECTIONS)[number];
export type Rotation = 0 | 90 | 180 | 270;
/** Where artwork turned `r` clockwise from upright points on the flat sheet (as drawn in the image). */
export const FLAT_DIRECTION: Record<Rotation, Direction> = { 0: "up", 90: "right", 180: "down", 270: "left" };

/** A frozen Gate 4A task candidate, exactly as recorded in task-candidates.json. */
export interface Candidate {
  id: string;
  designId: DevDesignId;
  type: TaskType;
  question: string;
  choices: string[];
  gold: string;
  oracle: { call: string; basis: string }[];
  pair?: string;
}

export interface FrozenThrough4a {
  gate1: { file: string; sha256: string; match: number; total: number };
  gate2: { file: string; sha256: string; match: number; total: number };
  gate3: { file: string; sha256: string; match: number; total: number };
  gate4a: { file: string; sha256: string; match: number; total: number };
}

/** Refuses (throws) unless the Gate 1, 2, 3 and 4A freezes all verify in full with their approved hashes. */
export function checkFrozenThrough4a(): FrozenThrough4a {
  const base = checkGate4aFrozen();
  const sha = fs.existsSync(GATE4A_FREEZE_FILE) ? hashFile(GATE4A_FREEZE_FILE) : null;
  if (sha !== GATE4A_FREEZE_SHA256) throw new FrozenInputError(`Gate 4A freeze hash is ${sha}, expected ${GATE4A_FREEZE_SHA256}`);
  const v = verifyGate4aFreeze();
  if (!v || v.mismatches.length) throw new FrozenInputError(`Gate 4A freeze: file(s) changed: ${v?.mismatches.slice(0, 5).join(", ") ?? "freeze missing"}`);
  return { ...base, gate4a: { file: relPath(GATE4A_FREEZE_FILE), sha256: sha, match: v.match, total: v.total } };
}

/** The hash the Gate 4A freeze recorded for a file; throws if the file is not frozen there or has changed. */
export function frozen4aFile(rel: string): { file: string; sha256: string } {
  const entry = readJson<{ files: { path: string; sha256: string }[] }>(GATE4A_FREEZE_FILE).files.find((f) => f.path === rel);
  if (!entry) throw new FrozenInputError(`${rel} is not in the Gate 4A freeze`);
  const file = path.join(PATHS.root, rel);
  const got = fs.existsSync(file) ? hashFile(file) : null;
  if (got !== entry.sha256) throw new FrozenInputError(`${rel} hash ${got} differs from the Gate 4A freeze (${entry.sha256})`);
  return { file, sha256: entry.sha256 };
}

/** All frozen Gate 4A task candidates, in their frozen order. */
export function loadCandidates(): Candidate[] {
  const { file } = frozen4aFile(CANDIDATES_REL);
  const c = readJson<{ candidates: Candidate[] }>(file).candidates;
  for (const x of c) {
    if (!(DEV_DESIGNS as readonly string[]).includes(x.designId)) throw new FrozenInputError(`${x.id}: ${x.designId} is not a development structure`);
    if (!(TASK_TYPES as readonly string[]).includes(x.type)) throw new FrozenInputError(`${x.id}: unexpected type ${x.type}`);
  }
  return c;
}

/** Panel ids named in a question, in order of first mention. */
export const namedPanels = (question: string): string[] => [...new Set(question.match(/\bP\d{2}\b/g) ?? [])];

/** The oracle call behind a candidate's gold answer, parsed: function name and arguments. */
export function oracleCall(c: Candidate): { fn: string; args: string[] } {
  const m = /^(\w+)\(([^)]*)\)$/.exec(c.oracle[0]?.call ?? "");
  if (!m) throw new FrozenInputError(`${c.id}: unreadable oracle call ${c.oracle[0]?.call}`);
  return { fn: m[1]!, args: m[2]!.split(",").map((s) => s.trim()) };
}

/** The artwork a candidate's question describes (orientation and appearance tasks), from its frozen oracle call. */
export function artworkOf(c: Candidate): { kind: "arrow" | "logo"; panel: string; rotationDeg: Rotation } | null {
  if (c.type === "emergent-adjacency") return null;
  const { fn, args } = oracleCall(c);
  const r = Number(args[1]);
  if (fn !== "finalOrientation" || ![0, 90, 180, 270].includes(r)) throw new FrozenInputError(`${c.id}: expected finalOrientation(panel, rotation), got ${c.oracle[0]!.call}`);
  return { kind: c.type === "orientation" ? "arrow" : "logo", panel: args[0]!, rotationDeg: r as Rotation };
}
