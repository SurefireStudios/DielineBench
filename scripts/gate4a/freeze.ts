/**
 * `pnpm gate4a:freeze` — Gate 4A Part 10: writes benchmark/physical-dev/gate4a-freeze.json, the freeze of the
 * physical ground truth for the three development structures. Refuses unless the Gate 1/2/3 freezes verify, every
 * record is valid, ready and marked complete by the owner, checks C1–C8 leave nothing unresolved (only
 * owner-accepted model limits), and the fold results and oracle answers on disk were built from the current
 * records. Deterministic (no clock). The command line is freeze-cli.ts. No model is queried.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { hashFile, relPath } from "../gate2/common";
import { validateAnnotation, type KitManifest, type PhysicalAnnotation } from "./annotation";
import { runChecks } from "./checks";
import { ACCEPTED_LIMITS_FILE, checkGate4aFrozen, DEV_DESIGNS, GATE4A_FREEZE_FILE, kitDir, loadAcceptedLimits, loadDevDesigns, PHYSICAL_DEV_DIR } from "./common";
import { hingesOf } from "./hinges";
import { oracleGate } from "./oracles";
import { taskCandidates } from "./tasks";
import { foldStructure } from "./transform";

export const GATE4A_FREEZE_SCHEMA = "dielinebench.gate4a.freeze/1";
/** The owner's explicit approval, recorded verbatim (Part 10 readiness). */
export const OWNER_APPROVAL = { by: "owner (human designer review)", date: "2026-11-04", statement: "Reviewed, freeze it" } as const;
/** Gate 4A code and documents, hashed alongside the data. */
const CODE_FILES = ["docs/gate-4a-plan.md", "tests/gate4a.test.ts"];

const listFiles = (dir: string): string[] =>
  fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? listFiles(path.join(dir, d.name)) : [path.join(dir, d.name)])) : [];

export function buildGate4aFreeze(): string {
  const frozen = checkGate4aFrozen();
  const designs = loadDevDesigns();
  const accepted = loadAcceptedLimits();
  const problems: string[] = [];
  const structures = DEV_DESIGNS.map((id) => {
    const d = designs.get(id)!;
    const dir = kitDir(id);
    const mBuf = fs.readFileSync(path.join(dir, "kit-manifest.json"));
    const recBuf = fs.readFileSync(path.join(dir, "annotation.json"));
    const a = JSON.parse(recBuf.toString("utf8")) as PhysicalAnnotation;
    const v = validateAnnotation(a, JSON.parse(mBuf.toString("utf8")) as KitManifest, sha256(mBuf), path.join(dir, "photos"));
    if (v.errors.length) problems.push(`${id}: record errors: ${v.errors.join("; ")}`);
    if (a.status !== "complete") problems.push(`${id}: the owner has not marked the record complete`);
    if (!v.completeness.ready) problems.push(`${id}: not ready: ${v.completeness.missing.join("; ")}`);
    const hinges = hingesOf(d.model);
    const t = foldStructure(d.model, hinges, a);
    const checks = runChecks(d.model, hinges, t, a);
    const gate = oracleGate({ designId: id, model: d.model, hinges, t, a, checks, accepted });
    for (const b of gate.blockers) problems.push(`${id}: unresolved: ${b}`);
    const recSha = sha256(recBuf);
    for (const f of ["fold-result.json", "oracle-answers.json"]) {
      const file = path.join(dir, f);
      const got = fs.existsSync(file) ? readJson<{ inputs?: { annotationSha256?: string } }>(file).inputs?.annotationSha256 : undefined;
      if (got !== recSha) problems.push(`${id}/${f} was not built from the current record (run pnpm gate4a:fold and pnpm gate4a:oracles)`);
    }
    const fr = fs.existsSync(path.join(dir, "fold-result.json")) ? readJson<{ checkSummary: unknown }>(path.join(dir, "fold-result.json")) : null;
    if (fr && stableJson(fr.checkSummary) !== stableJson(checks.summary)) problems.push(`${id}/fold-result.json check summary differs from a fresh run`);
    const photos = Object.fromEntries(Object.entries(a.photos).map(([slot, list]) => [slot, list.map((f) => ({ file: f, sha256: hashFile(path.join(dir, "photos", f)) }))]));
    return {
      designId: id,
      oracleModel: { path: d.modelFile, sha256: d.modelSha256 },
      kitManifestSha256: sha256(mBuf),
      annotation: { path: relPath(path.join(dir, "annotation.json")), sha256: recSha, status: a.status, ready: v.completeness.ready, counts: v.completeness.counts },
      referencePanel: t.referencePanel,
      checkSummary: checks.summary,
      acceptedModelLimits: gate.accepted,
      taskCandidates: taskCandidates({ designId: id, model: d.model, hinges, t, a, checks, accepted }).candidates.length,
      photos,
    };
  });
  if (problems.length) throw new Error(`Gate 4A is not ready to freeze:\n  ${problems.join("\n  ")}`);

  const files = [
    ...listFiles(PHYSICAL_DEV_DIR).filter((f) => path.resolve(f) !== path.resolve(GATE4A_FREEZE_FILE)),
    ...listFiles(path.join(PATHS.root, "scripts/gate4a")),
    ...CODE_FILES.map((f) => path.join(PATHS.root, f)),
    ...structures.map((s) => path.join(PATHS.root, s.oracleModel.path)),
  ];
  return stableJson({
    schemaVersion: GATE4A_FREEZE_SCHEMA,
    status: "frozen",
    statement:
      "Freeze of the Gate 4A physical ground truth for the development structures SPD082, SPD386B and SPD190: print kits, the owner's physical records and save logs, photos, fold results, consistency checks, development oracles and task candidates. Every fold and face value comes from the owner's physical samples; no value was read from photos or drawings by software, and no model was queried. Development-only: no task is selected for the benchmark.",
    timestamp: null,
    timestampNote: "No clock time is recorded so the freeze is deterministic; saves.log files carry the record times.",
    ownerApproval: OWNER_APPROVAL,
    frozenReferences: { gate1: frozen.gate1, gate2: frozen.gate2, gate3: frozen.gate3 },
    acceptedLimits: { path: relPath(ACCEPTED_LIMITS_FILE), entries: loadAcceptedLimits() },
    structures,
    files: [...new Set(files.map((f) => path.resolve(f)))].map((f) => ({ path: relPath(f), sha256: hashFile(f) })).sort((a, b) => a.path.localeCompare(b.path)),
  });
}

export function verifyGate4aFreeze(): { total: number; match: number; mismatches: string[] } | null {
  if (!fs.existsSync(GATE4A_FREEZE_FILE)) return null;
  const f = readJson<{ files: { path: string; sha256: string }[] }>(GATE4A_FREEZE_FILE);
  const mismatches = f.files.filter((e) => !fs.existsSync(path.join(PATHS.root, e.path)) || hashFile(path.join(PATHS.root, e.path)) !== e.sha256).map((e) => e.path);
  return { total: f.files.length, match: f.files.length - mismatches.length, mismatches };
}
