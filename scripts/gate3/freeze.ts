/**
 * pnpm gate3:freeze — writes benchmark/results/gate3-freeze.json, the freeze of the original
 * three-model Gate 3 results. Refuses unless every primary run is complete, every recorded hash
 * still matches, and every harness file still matches the hash its run recorded. Never overwrites
 * an existing freeze. Deterministic (no clock). `--check` only verifies the recorded hashes.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { GATE1_FREEZE_SHA256, GATE2_FREEZE_FILE, hashFile, relPath } from "../gate2/common";
import { FREEZE_FILE as GATE1_FREEZE_FILE } from "../gate1/freezeManifest";
import { GRADER_VERSION } from "../gate2/grader";
import { GATE2_FREEZE_SHA256 } from "./frozen";
import { RESULTS_DIR, RunStore } from "./store";

export const GATE3_FREEZE_FILE = path.join(RESULTS_DIR, "gate3-freeze.json");
export const GATE3_FREEZE_SCHEMA = "dielinebench.gate3.results-freeze/1";

/** Gate 3 code and documents beyond each run's recorded harness (runner, report, tests). */
const EXTRA_FILES = ["scripts/gate3/run.ts", "scripts/gate3/report.ts", "tests/gate3.test.ts"];
const RESULT_FILES = ["gate3-pilot5-report.md", "primary-runs.json", "gate3-gemini-infrastructure-note.md", "gate3-dry-run.json", "gate3-dry-run-verification.md"];

const listFiles = (dir: string): string[] =>
  fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? listFiles(path.join(dir, d.name)) : [path.join(dir, d.name)])) : [];

/** HTTP status counts of every logged failed attempt in a run. */
function attemptAccounting(dir: string) {
  const byStatus: Record<string, number> = {};
  for (const f of listFiles(path.join(dir, "attempts"))) {
    const detail = readJson<{ detail: string }>(f).detail;
    const k = /^HTTP (\d+)/.exec(detail)?.[1] ?? "network";
    byStatus[k] = (byStatus[k] ?? 0) + 1;
  }
  return byStatus;
}

export function buildGate3Freeze(store = new RunStore()): string {
  if (hashFile(GATE1_FREEZE_FILE) !== GATE1_FREEZE_SHA256) throw new Error("Gate 1 freeze hash mismatch");
  if (hashFile(GATE2_FREEZE_FILE) !== GATE2_FREEZE_SHA256) throw new Error("Gate 2 freeze hash mismatch");
  const primary = store.primaryRuns();
  const providers = ["anthropic", "openai", "google"] as const;
  const runDirs = fs.readdirSync(path.join(RESULTS_DIR, "runs")).sort();
  const harness = new Map<string, string>();

  const runs = runDirs.map((id) => {
    const dir = store.runDir(id);
    const run = readJson<{ provider: string; requestedModel: string; harness: Record<string, string> }>(path.join(dir, "run.json"));
    const isPrimary = primary[run.provider as (typeof providers)[number]] === id;
    if (isPrimary) {
      if (!store.isComplete(id)) throw new Error(`primary run ${id} is not complete`);
      const m = readJson<{ status: string; artifacts: { file: string; sha256: string; rawFile: string; rawSha256: string }[] }>(path.join(dir, "run-manifest.json"));
      if (m.status !== "complete" || m.artifacts.length !== 11) throw new Error(`primary run ${id} does not hold 11 scored responses`);
      for (const a of m.artifacts)
        for (const [f, want] of [[a.file, a.sha256], [a.rawFile, a.rawSha256]])
          if (hashFile(path.join(dir, f)) !== want) throw new Error(`${id}/${f} no longer matches its run manifest`);
    }
    for (const [f, want] of Object.entries(run.harness)) {
      if (hashFile(path.join(PATHS.root, f)) !== want) throw new Error(`${f} differs from the version ${id} was run with`);
      harness.set(f, want);
    }
    const responses = listFiles(path.join(dir, "raw")).length;
    return {
      runId: id,
      provider: run.provider,
      requestedModel: run.requestedModel,
      role: isPrimary ? "primary (scored)" : "not primary: no model response; excluded from scoring",
      modelResponses: responses,
      failedAttemptsByHttpStatus: attemptAccounting(dir),
      manifestSha256: store.isComplete(id) ? hashFile(path.join(dir, "run-manifest.json")) : null,
    };
  });
  for (const p of providers) if (!primary[p]) throw new Error(`no primary run for ${p}`);

  const files = [
    ...RESULT_FILES.map((f) => path.join(RESULTS_DIR, f)),
    ...runDirs.flatMap((id) => listFiles(store.runDir(id))),
    ...[...harness.keys(), ...EXTRA_FILES].map((f) => path.join(PATHS.root, f)),
  ];
  return stableJson({
    schemaVersion: GATE3_FREEZE_SCHEMA,
    status: "frozen",
    statement: "Freeze of the original three-model Gate 3 Pilot-5 evaluation. Raw responses are hashed exactly as received; no response was altered or regenerated. Any later supplemental run (Gate 3B) is recorded separately.",
    timestamp: null,
    timestampNote: "No clock time is recorded so the freeze is deterministic; run ids and run.json carry the run times.",
    gate1Freeze: { path: relPath(GATE1_FREEZE_FILE), sha256: GATE1_FREEZE_SHA256 },
    gate2Freeze: { path: relPath(GATE2_FREEZE_FILE), sha256: GATE2_FREEZE_SHA256 },
    graderVersion: GRADER_VERSION,
    graderNote: "The grader code and gold answers are frozen in the Gate 2 freeze; each run's grader outputs are the grade field of its requests/*.json artifacts.",
    metricDefinitions: { path: "docs/gate-3-plan.md", sha256: harness.get("docs/gate-3-plan.md") },
    primaryRuns: primary,
    runs,
    files: [...new Set(files)].map((f) => ({ path: relPath(f), sha256: hashFile(f) })).sort((a, b) => a.path.localeCompare(b.path)),
  });
}

export function verifyGate3Freeze(): { total: number; match: number; mismatches: string[] } | null {
  if (!fs.existsSync(GATE3_FREEZE_FILE)) return null;
  const f = readJson<{ files: { path: string; sha256: string }[] }>(GATE3_FREEZE_FILE);
  const mismatches = f.files.filter((e) => !fs.existsSync(path.join(PATHS.root, e.path)) || hashFile(path.join(PATHS.root, e.path)) !== e.sha256).map((e) => e.path);
  return { total: f.files.length, match: f.files.length - mismatches.length, mismatches };
}

if (process.argv[1] && /freeze\.ts$/.test(process.argv[1])) {
  if (process.argv.includes("--check")) {
    const v = verifyGate3Freeze();
    if (!v) {
      console.error(`no freeze at ${relPath(GATE3_FREEZE_FILE)}`);
      process.exit(1);
    }
    console.log(`${relPath(GATE3_FREEZE_FILE)}: ${v.match}/${v.total} hashes match`);
    for (const m of v.mismatches) console.error(`  mismatch: ${m}`);
    process.exit(v.mismatches.length ? 1 : 0);
  }
  if (fs.existsSync(GATE3_FREEZE_FILE)) {
    console.error(`${relPath(GATE3_FREEZE_FILE)} already exists; a freeze is never overwritten.`);
    process.exit(1);
  }
  const text = buildGate3Freeze();
  fs.writeFileSync(GATE3_FREEZE_FILE, text, { flag: "wx" });
  console.log(`wrote ${relPath(GATE3_FREEZE_FILE)} · sha256 ${sha256(Buffer.from(text))}`);
}
