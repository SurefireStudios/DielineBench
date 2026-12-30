/**
 * Tests against the real corpus working copies (corpus/raw). Skipped when the
 * licensed corpus is not present locally (run `pnpm corpus:inventory` first).
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildNormalizedDesign, computeCorrespondence, idFromName, PATHS, readJson, sha256, type NormalizedDesign } from "@dielinebench/corpus-analyzer";
import { corpusPresent, hashDir, rawEpsFiles } from "./helpers";

const load = (file: string): NormalizedDesign => {
  const b = fs.readFileSync(path.join(PATHS.rawEps, file));
  return buildNormalizedDesign({ id: idFromName(file), epsFile: file, epsBytes: b, epsSha256: sha256(b), jpgFile: null, jpgSha256: null });
};

describe.skipIf(!corpusPresent)("corpus", () => {
  it("parses all 196 EPS files without an unhandled exception", () => {
    const files = rawEpsFiles();
    expect(files).toHaveLength(196);
    const failures: string[] = [];
    for (const f of files) {
      try {
        const d = load(f);
        expect(d.cutPaths.length).toBeGreaterThan(0);
      } catch (e) {
        failures.push(`${f}: ${(e as Error).message}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it("leaves source hashes unchanged after analysis", () => {
    const before = hashDir(PATHS.rawEps);
    const jpgBefore = hashDir(PATHS.rawJpg);
    for (const f of rawEpsFiles().slice(0, 25)) load(f);
    expect(hashDir(PATHS.rawEps)).toEqual(before);
    expect(hashDir(PATHS.rawJpg)).toEqual(jpgBefore);
    const invFile = path.join(PATHS.reports, "corpus-inventory.json");
    if (fs.existsSync(invFile)) {
      const inv = readJson<{ records: { epsFile: string; epsSha256: string }[] }>(invFile);
      for (const r of inv.records) expect(before.get(r.epsFile)).toBe(r.epsSha256);
    }
  });

  // Counts made by eye from the supplied JPGs (see docs/manual-review/notes.json), not from parser output.
  const VISUAL = {
    SPD074: { panels: 13, foldLines: 6, pieces: 1 },
    SPD076: { panels: 13, foldLines: 6, pieces: 1 },
    SPD078: { panels: 13, foldLines: 6, pieces: 1 },
    SPD080: { panels: 18, foldLines: 10, pieces: 2 },
    SPD082: { panels: 13, foldLines: 8, pieces: 1 },
  } as const;
  for (const [id, want] of Object.entries(VISUAL)) {
    it(`${id} matches the independently counted structure`, () => {
      const d = load(`${id}.EPS`);
      expect(d.panels!.panelCandidateCount).toBe(want.panels);
      expect(d.stats!.creaseLineCount).toBe(want.foldLines);
      expect(d.stats!.pieceCount).toBe(want.pieces);
      expect(d.unclassifiedPaths).toHaveLength(0);
      expect(d.panels!.panelAreaRatio).toBeCloseTo(1, 2);
    });
  }

  it("ignores SPD082's two stroked construction guides, which the JPG and bbox also exclude", () => {
    const d = load("SPD082.EPS");
    expect(d.guides.byPaint["S"]).toBe(2);
    const bb = d.boundingBox!;
    const gb = d.geometryBoundingBox;
    expect(gb.minX).toBeGreaterThanOrEqual(bb.minX);
    expect(gb.minY).toBeGreaterThanOrEqual(bb.minY);
  });

  it("pixel correspondence detects a missing crease and a shifted cut", () => {
    const d = load("SPD082.EPS");
    const d2 = { ...d, boundingBox: d.boundingBox };
    const jpg = fs.readFileSync(path.join(PATHS.rawJpg, "SPD082.jpg"));
    expect(computeCorrespondence(d2, jpg).f1).toBeGreaterThan(0.99);
    expect(computeCorrespondence({ ...d2, creasePaths: d2.creasePaths.slice(1) }, jpg).recall).toBeLessThan(0.95);
    const shift = (p: { x: number; y: number }) => ({ x: p.x + 3, y: p.y });
    const shifted = {
      ...d2,
      cutPaths: d2.cutPaths.map((p) => ({
        ...p,
        segments: p.segments.map((s) => (s.kind === "line" ? { ...s, from: shift(s.from), to: shift(s.to) } : { ...s, from: shift(s.from), c1: shift(s.c1), c2: shift(s.c2), to: shift(s.to) })),
      })),
    };
    expect(computeCorrespondence(shifted, jpg).f1).toBeLessThan(0.9);
  });
});
