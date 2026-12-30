/**
 * Append-only storage for Gate 3 evaluation runs.
 *
 *   <results>/runs/<RUN-ID>/run.json                       written once at the start
 *   <results>/runs/<RUN-ID>/raw/NN-<variant>.response.raw  raw HTTP response bytes, exactly as received
 *   <results>/runs/<RUN-ID>/requests/NN-<variant>.json     one artifact per API call (written once)
 *   <results>/runs/<RUN-ID>/run-manifest.json              written once when the run ends (complete or stopped)
 *   <results>/primary-runs.json                            provider -> primary run id; an entry is never replaced
 *
 * Every file is created exclusively ("wx"): nothing is ever overwritten.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import type { ProviderId } from "./providers";

export const RESULTS_DIR = path.join(PATHS.root, "benchmark/results");

export class ImmutableRunError extends Error {}

export function writeOnce(file: string, data: string | Buffer): string {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    fs.writeFileSync(file, data, { flag: "wx" });
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") throw new ImmutableRunError(`${file} already exists; run artifacts are never overwritten`);
    throw e;
  }
  return sha256(typeof data === "string" ? Buffer.from(data, "utf8") : data);
}

export const runId = (provider: ProviderId, at: Date) => `RUN-gate3-pilot5-${provider}-${at.toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z")}`;

export class RunStore {
  constructor(readonly resultsDir: string = RESULTS_DIR) {}

  runDir(id: string) {
    return path.join(this.resultsDir, "runs", id);
  }
  private primaryFile() {
    return path.join(this.resultsDir, "primary-runs.json");
  }
  primaryRuns(): Partial<Record<ProviderId, string>> {
    return fs.existsSync(this.primaryFile()) ? JSON.parse(fs.readFileSync(this.primaryFile(), "utf8")) : {};
  }
  /** Registers the primary run of a provider. Refuses if one is already registered. */
  registerPrimary(provider: ProviderId, id: string): void {
    const cur = this.primaryRuns();
    if (cur[provider]) throw new ImmutableRunError(`${provider} already has a primary run (${cur[provider]}); the primary run is immutable`);
    const next = stableJson({ ...cur, [provider]: id });
    const tmp = `${this.primaryFile()}.tmp`;
    fs.mkdirSync(this.resultsDir, { recursive: true });
    fs.writeFileSync(tmp, next, { flag: "wx" });
    fs.renameSync(tmp, this.primaryFile());
  }
  isComplete(id: string): boolean {
    return fs.existsSync(path.join(this.runDir(id), "run-manifest.json"));
  }
  /** Request artifacts already recorded in a run, by variant id. */
  recorded(id: string): Map<string, string> {
    const dir = path.join(this.runDir(id), "requests");
    if (!fs.existsSync(dir)) return new Map();
    return new Map(
      fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(".json"))
        .map((f) => [f.replace(/^\d\d-/, "").replace(/\.json$/, ""), path.join(dir, f)] as [string, string]),
    );
  }
  writeRun(id: string, run: unknown): string {
    return writeOnce(path.join(this.runDir(id), "run.json"), stableJson(run));
  }
  writeRaw(id: string, n: number, variantId: string, bytes: Buffer): { file: string; sha256: string } {
    const file = path.join(this.runDir(id), "raw", `${String(n).padStart(2, "0")}-${variantId}.response.raw`);
    return { file, sha256: writeOnce(file, bytes) };
  }
  writeArtifact(id: string, n: number, variantId: string, artifact: unknown): { file: string; sha256: string } {
    const file = path.join(this.runDir(id), "requests", `${String(n).padStart(2, "0")}-${variantId}.json`);
    return { file, sha256: writeOnce(file, stableJson(artifact)) };
  }
  writeManifest(id: string, manifest: unknown): string {
    return writeOnce(path.join(this.runDir(id), "run-manifest.json"), stableJson(manifest));
  }
}
