/**
 * Gate 1 geometry oracles. Synthetic designs have answers known by construction;
 * the pool tests check invariants and agreement with independent methods
 * (brute-force sampling, the JPG raster), never a snapshot of oracle output.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildNormalizedDesign, loadNormalized, PATHS, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import type { Point } from "@dielinebench/eps-parser";
import {
  adjacentPanels,
  buildOracleModel,
  computeAdjacency,
  DEFAULT_TOLERANCES,
  lineKind,
  panelAt,
  panelCount,
  pieceCount,
  pieceOf,
  pointInRegion,
  regionCrossings,
  type OracleModel,
} from "@dielinebench/oracles";
import { checkDesign } from "../scripts/gate1/checks";
import { POOL } from "../scripts/gate1/pool";
import { lineLabelAgrees, makeProbes, panelLabelAgrees } from "../scripts/gate1/probes";
import { CHECKLIST, SELECTION_FILE, validateLabels, validateReview } from "../scripts/gate1/reviewFiles";
import { selectHumanProbes } from "../scripts/gate1/selection";
import { bytes, corpusPresent, syntheticEps } from "./helpers";

const model = (body: string[], bbox = "0 0 200 100"): OracleModel => {
  const src = syntheticEps(body, bbox, bbox);
  const d = buildNormalizedDesign({ id: "SYN", epsFile: "SYN.EPS", epsBytes: bytes(src), epsSha256: sha256(bytes(src)), jpgFile: null, jpgSha256: null });
  return buildOracleModel(d);
};
const rect = (x0: number, y0: number, x1: number, y1: number): Point[] => [
  { x: x0, y: y0 },
  { x: x1, y: y0 },
  { x: x1, y: y1 },
  { x: x0, y: y1 },
];
const CUT = "1 w []0 d";
const CREASE = "0.5 w [3 ]0 d";
const box = (x0: number, y0: number, x1: number, y1: number) => [CUT, `${x0} ${y0} m`, `${x1} ${y0} L`, `${x1} ${y1} L`, `${x0} ${y1} L`, "s"];
const line = (style: string, x0: number, y0: number, x1: number, y1: number) => [style, `${x0} ${y0} m`, `${x1} ${y1} L`, "S"];

// 200x100 card with one crease at x = 100: P01 left, P02 right.
const CARD = [...box(0, 0, 200, 100), ...line(CREASE, 100, 0, 100, 100)];

describe("panelAt", () => {
  const m = model(CARD);
  it("answers clear interiors and outside points", () => {
    expect(panelCount(m)).toBe(2);
    expect(panelAt(m, { x: 50, y: 50 })).toEqual({ status: "panel", panel: "P01", piece: "K1" });
    expect(panelAt(m, { x: 150, y: 50 })).toEqual({ status: "panel", panel: "P02", piece: "K1" });
    expect(panelAt(m, { x: 250, y: 50 })).toEqual({ status: "outside" });
  });
  it("refuses a single answer inside the band and lists what remains possible", () => {
    const near = panelAt(m, { x: 101, y: 50 });
    expect(near.status).toBe("ambiguous");
    if (near.status === "ambiguous") expect(near.candidates).toEqual(["P01", "P02"]);
    const edge = panelAt(m, { x: 198.5, y: 50 });
    expect(edge.status).toBe("ambiguous");
    if (edge.status === "ambiguous") expect(edge.candidates).toEqual(["P02", "outside"]);
    // Exactly at the band edge is still ambiguous; just beyond it is definite.
    expect(panelAt(m, { x: 100 + DEFAULT_TOLERANCES.bandPt - 0.01, y: 50 }).status).toBe("ambiguous");
    expect(panelAt(m, { x: 100 + DEFAULT_TOLERANCES.bandPt + 0.01, y: 50 }).status).toBe("panel");
  });
  it("treats a hole as outside and a free slit as not splitting the panel", () => {
    const h = model([...CARD, ...box(30, 30, 60, 70), ...line(CUT, 140, 30, 140, 70)]);
    expect(panelCount(h)).toBe(2);
    expect(panelAt(h, { x: 45, y: 50 })).toEqual({ status: "outside" });
    expect(panelAt(h, { x: 130, y: 50 })).toEqual({ status: "panel", panel: "P02", piece: "K1" });
    expect(panelAt(h, { x: 150, y: 50 })).toEqual({ status: "panel", panel: "P02", piece: "K1" });
    expect(panelAt(h, { x: 140.5, y: 50 }).status).toBe("ambiguous");
  });
});

describe("lineKind", () => {
  const m = model(CARD);
  it("names the line under a point", () => {
    expect(lineKind(m, { x: 100.5, y: 50 })).toMatchObject({ status: "crease" });
    expect(lineKind(m, { x: 0.5, y: 50 })).toMatchObject({ status: "cut" });
    expect(lineKind(m, { x: 50, y: 50 })).toEqual({ status: "none" });
  });
  it("is ambiguous between the on-line radius and the band, and where cut and crease meet", () => {
    const off = lineKind(m, { x: 102, y: 50 });
    expect(off.status).toBe("ambiguous");
    if (off.status === "ambiguous") expect(off.candidates).toEqual(["crease", "none"]);
    const junction = lineKind(m, { x: 100, y: 1 });
    expect(junction.status).toBe("ambiguous");
    if (junction.status === "ambiguous") expect(junction.candidates).toEqual(["crease", "cut"]);
  });
});

describe("adjacency and pieces", () => {
  it("separates crease and cut neighbours on one shared line", () => {
    // Crease on the lower half of x = 100, cut on the upper half.
    const m = model([...box(0, 0, 200, 100), ...line(CREASE, 100, 0, 100, 50), ...line(CUT, 100, 50, 100, 100)]);
    const a = adjacentPanels(m, "P01");
    expect(a.acrossCrease.map((x) => x.panel)).toEqual(["P02"]);
    expect(a.acrossCut.map((x) => x.panel)).toEqual(["P02"]);
    expect(a.acrossCrease[0]!.sharedLength).toBeCloseTo(50, 1);
    expect(pieceCount(m)).toBe(1);
  });
  it("counts separate pieces and keeps panels in their own piece", () => {
    const m = model([...box(0, 0, 90, 100), ...line(CREASE, 45, 0, 45, 100), ...box(110, 0, 200, 100), ...line(CREASE, 155, 0, 155, 100)]);
    expect(panelCount(m)).toBe(4);
    expect(pieceCount(m)).toBe(2);
    const left = panelAt(m, { x: 20, y: 50 });
    const right = panelAt(m, { x: 180, y: 50 });
    expect(left.status === "panel" && right.status === "panel").toBe(true);
    if (left.status === "panel" && right.status === "panel") {
      expect(pieceOf(m, left.panel)).not.toBe(pieceOf(m, right.panel));
      expect(adjacentPanels(m, left.panel).acrossCrease).toHaveLength(1);
    }
  });
  it("reports a boundary shorter than the band as an ambiguous contact, not adjacency", () => {
    const sq = (x: number, y: number, s: number) => ({ id: `${x},${y}`, outer: rect(x, y, x + s, y + s), holes: [] });
    const a = { id: "A", outer: rect(0, 0, 10, 10), holes: [] };
    const b = { id: "B", outer: [{ x: 10, y: 8 }, { x: 20, y: 8 }, { x: 20, y: 20 }, { x: 10, y: 20 }, { x: 10, y: 10 }], holes: [] };
    const fold = { id: "F01", kind: "crease" as const, pathIds: ["x"], polylines: [[{ x: 10, y: 0 }, { x: 10, y: 20 }]], length: 20 };
    a.outer = [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 8 }, { x: 10, y: 10 }, { x: 0, y: 10 }];
    const { adjacency } = computeAdjacency([a, b, sq(50, 50, 5)], [fold], { ...DEFAULT_TOLERANCES });
    expect(adjacency).toEqual([{ a: "A", b: "B", kind: "crease", sharedLength: 2, certainty: "contact", lineIds: ["F01"], flags: [] }]);
  });
});

describe("regionCrossings", () => {
  const m = model(CARD);
  it("lists lines crossed and panels covered for a clear placement", () => {
    const r = regionCrossings(m, rect(80, 20, 120, 80));
    expect(r).toMatchObject({ status: "determinate", crosses: { cut: [], crease: ["F01"] }, crossesCut: false, crossesCrease: true, extendsOutsideMaterial: false });
    expect(r.panels).toEqual({ overlaps: ["P01", "P02"], ambiguous: [] });
    expect(regionCrossings(m, rect(20, 20, 60, 80))).toMatchObject({ status: "determinate", crossesCrease: false, panels: { overlaps: ["P01"], ambiguous: [] } });
  });
  it("detects running off the material across a cut", () => {
    const r = regionCrossings(m, rect(20, -20, 60, 30));
    expect(r).toMatchObject({ crossesCut: true, extendsOutsideMaterial: true });
  });
  it("is ambiguous when a line only grazes the edge band", () => {
    const r = regionCrossings(m, rect(60, 20, 98.5, 80));
    expect(r.status).toBe("ambiguous");
    expect(r.crossesCrease).toBe("ambiguous");
    expect(r.panels).toEqual({ overlaps: ["P01"], ambiguous: ["P02"] });
  });
  it("rejects non-convex and degenerate regions", () => {
    const l = [{ x: 0, y: 0 }, { x: 40, y: 0 }, { x: 40, y: 10 }, { x: 10, y: 10 }, { x: 10, y: 40 }, { x: 0, y: 40 }];
    expect(() => regionCrossings(m, l)).toThrow(/convex/);
    expect(() => regionCrossings(m, [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 2 }])).toThrow();
  });
});

describe("human label scoring", () => {
  it("accepts on-line/unsure or any remaining candidate for ambiguous answers, and only the answer otherwise", () => {
    const amb = { status: "ambiguous" as const, reason: "", candidates: ["P01", "P02"] };
    expect(["on-line", "unsure", "P01", "P02"].map((l) => panelLabelAgrees(amb, l))).toEqual([true, true, true, true]);
    expect(panelLabelAgrees(amb, "outside")).toBe(false);
    expect(panelLabelAgrees({ status: "panel", panel: "P01", piece: "K1" }, "P01")).toBe(true);
    expect(panelLabelAgrees({ status: "panel", panel: "P01", piece: "K1" }, "on-line")).toBe(false);
    expect(panelLabelAgrees({ status: "outside" }, "outside")).toBe(true);
    expect(lineLabelAgrees({ status: "ambiguous", reason: "", candidates: ["crease", "none"], lines: [] }, "cut")).toBe(false);
    expect(lineLabelAgrees({ status: "crease", lines: ["F01"], distance: 0 }, "crease")).toBe(true);
  });
});

describe("precommitted human-probe selection and review files", () => {
  const sel = [{ id: "SYN-q01", slot: "interior" as const, category: "interior" as const, x: 50, y: 50, design: "SYN" }];
  const panels = new Map([["SYN", ["P01", "P02"]]]);
  it("accepts only selected probes and allowed label values", () => {
    const ok = validateLabels({ instructions: "", labels: { "SYN-q01": { panel: "P01", line: "none", note: "x", resolution: "" } } }, sel, panels);
    expect(ok.labels["SYN-q01"]).toMatchObject({ design: "SYN", x: 50, y: 50, panel: "P01", line: "none" });
    expect(() => validateLabels({ instructions: "", labels: { "SYN-q01": { panel: "P09" } } }, sel, panels)).toThrow(/not a panel/);
    expect(() => validateLabels({ instructions: "", labels: { "SYN-q01": { line: "fold" } } }, sel, panels)).toThrow(/line must be/);
    expect(() => validateLabels({ instructions: "", labels: { "SYN-q02": { panel: null } } }, sel, panels)).toThrow(/precommitted/);
  });
  it("refuses a sign-off with unanswered items, or a 'disagree' without a note", () => {
    const base = Object.fromEntries(CHECKLIST.map((c) => [c.key, true]));
    expect(validateReview({ reviewer: "r", designs: { SYN: { ...base, signedOff: true, notes: "" } } }, ["SYN"]).designs.SYN!.signedOff).toBe(true);
    expect(() => validateReview({ reviewer: "r", designs: { SYN: { ...base, panels: null, signedOff: true, notes: "" } } }, ["SYN"])).toThrow(/every checklist item/);
    expect(() => validateReview({ reviewer: "r", designs: { SYN: { ...base, pieces: false, signedOff: true, notes: "" } } }, ["SYN"])).toThrow(/needs a note/);
  });
});

describe.skipIf(!corpusPresent || !fs.existsSync(SELECTION_FILE))("committed human-probe selection", () => {
  it("has exactly 4 probes per pool design and still equals the algorithm's output", () => {
    const committed = JSON.parse(fs.readFileSync(SELECTION_FILE, "utf8")) as { selected: { id: string; design: string; slot: string; x: number; y: number }[] };
    expect(committed.selected).toHaveLength(4 * POOL.length);
    for (const { id } of POOL) {
      const d = loadNormalized(id);
      const m = buildOracleModel(d);
      const probes = makeProbes(m, checkDesign(d, m).result);
      const fresh = selectHumanProbes(m, probes);
      const mine = committed.selected.filter((s) => s.design === id);
      expect(mine.map((s) => s.slot)).toEqual(["interior", "near-crease", "near-cut", "tricky-or-outside"]);
      expect(fresh.map((s) => [s.id, s.x, s.y])).toEqual(mine.map((s) => [s.id, s.x, s.y]));
      const interior = probes.find((q) => q.id === mine[0]!.id)!;
      expect(interior.oracle.panelAt.status).toBe("panel");
      if (m.pieces.length > 1 && interior.oracle.panelAt.status === "panel") {
        const largest = [...m.panels].sort((a, b) => b.area - a.area)[0]!;
        expect(pieceOf(m, interior.oracle.panelAt.panel)).not.toBe(largest.piece);
      }
    }
  });
});

describe("determinism", () => {
  it("builds identical models and answers on repeated runs", () => {
    const a = model(CARD);
    const b = model(CARD);
    expect(stableJson(a)).toBe(stableJson(b));
    const q = { x: 101, y: 50 };
    expect(stableJson(panelAt(a, q))).toBe(stableJson(panelAt(b, q)));
  });
});

/** Deterministic pseudo-random numbers (LCG) so property tests are reproducible. */
function lcg(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 32);
}

describe.skipIf(!corpusPresent)("pool designs", () => {
  for (const { id } of POOL) {
    it(`${id}: independent checks pass and oracles agree with brute-force sampling`, () => {
      const d = loadNormalized(id);
      const m = buildOracleModel(d);
      const frozen = path.join(PATHS.root, "corpus/pool/oracle-models", `${id}.json`);
      if (fs.existsSync(frozen)) expect(stableJson(m)).toBe(fs.readFileSync(frozen, "utf8"));

      const { result } = checkDesign(d, m);
      expect(result.failures).toEqual([]);

      // Adjacency is symmetric; every panel's own interior point maps back to it (or is honestly ambiguous).
      for (const p of m.panels) {
        const a = adjacentPanels(m, p.id);
        for (const n of a.acrossCrease) expect(adjacentPanels(m, n.panel).acrossCrease.map((x) => x.panel)).toContain(p.id);
        const at = panelAt(m, p.interiorPoint);
        if (at.status !== "ambiguous") expect(at).toMatchObject({ status: "panel", panel: p.id });
      }

      // regionCrossings vs sampling on 15 random rectangles.
      const rnd = lcg(Number.parseInt(sha256(new TextEncoder().encode(id)).slice(0, 8), 16));
      const gb = d.geometryBoundingBox;
      const band = m.tolerances.bandPt;
      for (let k = 0; k < 15; k++) {
        const w = 10 + rnd() * 80;
        const h = 10 + rnd() * 80;
        const x0 = gb.minX - 10 + rnd() * (gb.maxX - gb.minX);
        const y0 = gb.minY - 10 + rnd() * (gb.maxY - gb.minY);
        const r = regionCrossings(m, rect(x0, y0, x0 + w, y0 + h));
        const inner = new Set<string>();
        const outer = new Set<string>();
        for (let y = y0 - band; y <= y0 + h + band; y += 1)
          for (let x = x0 - band; x <= x0 + w + band; x += 1) {
            const owner = m.panels.find((p) => pointInRegion({ x, y }, p.outer, p.holes))?.id;
            if (!owner) continue;
            outer.add(owner);
            if (x > x0 + band && x < x0 + w - band && y > y0 + band && y < y0 + h - band) inner.add(owner);
          }
        for (const p of inner) expect(r.panels.overlaps).toContain(p);
        for (const p of outer) expect([...r.panels.overlaps, ...r.panels.ambiguous]).toContain(p);
        for (const p of r.panels.overlaps) expect(outer.has(p)).toBe(true);
        // Lines: sample every 0.5 units along each polyline.
        for (const l of m.lines) {
          let inInner = false;
          let inOuter = false;
          for (const pl of l.polylines)
            for (let i = 1; i < pl.length; i++) {
              const a = pl[i - 1]!;
              const b = pl[i]!;
              const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 0.5));
              for (let j = 0; j <= n; j++) {
                const x = a.x + ((b.x - a.x) * j) / n;
                const y = a.y + ((b.y - a.y) * j) / n;
                if (x > x0 + band && x < x0 + w - band && y > y0 + band && y < y0 + h - band) inInner = true;
                if (x > x0 - band && x < x0 + w + band && y > y0 - band && y < y0 + h + band) inOuter = true;
              }
            }
          const listed = [...r.crosses.cut, ...r.crosses.crease, ...r.ambiguousLines];
          if (inInner && !l.kind.startsWith("gap")) expect(r.crosses[l.kind as "cut" | "crease"]).toContain(l.id);
          if (inOuter) expect(listed).toContain(l.id);
          if (listed.includes(l.id)) expect(inOuter).toBe(true);
        }
      }
    });
  }

  it("SPD082 matches the panel and piece counts made by eye in Gate 0", () => {
    const m = buildOracleModel(loadNormalized("SPD082"));
    expect(panelCount(m)).toBe(13);
    expect(pieceCount(m)).toBe(1);
  });
});
