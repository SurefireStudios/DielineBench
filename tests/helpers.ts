import fs from "node:fs";
import path from "node:path";
import { PATHS, sha256 } from "@dielinebench/corpus-analyzer";

/** Wrap Illustrator-style page operators in a minimal EPS with CR line endings, like the corpus. */
export function syntheticEps(body: string[], bbox = "0 0 200 100", hiRes = "0 0 200 100"): string {
  return [
    "%!PS-Adobe-3.0 EPSF-3.0",
    "%%Creator: Adobe Illustrator(R) 8.0",
    "%%Title: (synthetic.eps)",
    `%%BoundingBox: ${bbox}`,
    `%%HiResBoundingBox: ${hiRes}`,
    "%%EndComments",
    "%%BeginProlog",
    "%%EndProlog",
    "%%BeginSetup",
    "%%EndSetup",
    "%AI5_BeginLayer",
    "1 1 1 1 0 0 1 1 255 79 79 0 50 Lb",
    "(Layer 1) Ln",
    "0 A",
    "0 R",
    "0 0 0 1 K",
    ...body,
    "LB",
    "%AI5_EndLayer--",
    "%%PageTrailer",
    "%%Trailer",
    "%%EOF",
  ].join("\r");
}

export const bytes = (s: string): Uint8Array => new Uint8Array(Buffer.from(s, "latin1"));

export const corpusPresent = fs.existsSync(PATHS.rawEps) && fs.readdirSync(PATHS.rawEps).length > 0;

export function rawEpsFiles(): string[] {
  return fs.readdirSync(PATHS.rawEps).filter((f) => /\.eps$/i.test(f)).sort();
}

export function hashDir(dir: string): Map<string, string> {
  return new Map(fs.readdirSync(dir).sort().map((f) => [f, sha256(fs.readFileSync(path.join(dir, f)))]));
}
