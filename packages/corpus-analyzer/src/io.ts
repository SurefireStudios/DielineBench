import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

export const PATHS = {
  root: REPO_ROOT,
  raw: path.join(REPO_ROOT, "corpus/raw"),
  rawEps: path.join(REPO_ROOT, "corpus/raw/eps"),
  rawJpg: path.join(REPO_ROOT, "corpus/raw/jpg"),
  normalized: path.join(REPO_ROOT, "corpus/normalized"),
  previews: path.join(REPO_ROOT, "corpus/previews"),
  reports: path.join(REPO_ROOT, "corpus/reports"),
  contactSheets: path.join(REPO_ROOT, "corpus/reports/contact-sheets"),
  manualValidation: path.join(REPO_ROOT, "corpus/reports/manual-validation"),
  /** Default location of the read-only source archives (outside the repo). */
  defaultEpsZip: path.resolve(REPO_ROOT, "../Structural Package Designs/EPS.zip"),
  defaultJpgZip: path.resolve(REPO_ROOT, "../Structural Package Designs/200dpi JPG.zip"),
};

export const sha256 = (buf: Uint8Array): string => createHash("sha256").update(buf).digest("hex");

/** JSON with stable two-space formatting and a trailing newline. */
export function stableJson(value: unknown): string {
  return JSON.stringify(value, (_k, v) => (v instanceof Set ? [...v].sort() : v), 2) + "\n";
}

export function writeJson(file: string, value: unknown): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, stableJson(value));
}

export function writeText(file: string, text: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text.endsWith("\n") ? text : text + "\n");
}

export function readJson<T>(file: string): T {
  return JSON.parse(fs.readFileSync(file, "utf8")) as T;
}

export const rel = (from: string, to: string): string => path.relative(from, to).split(path.sep).join("/");
