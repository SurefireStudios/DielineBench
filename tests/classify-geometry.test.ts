import { describe, expect, it } from "vitest";
import { buildArrangement, findGapBridges, type InputPiece } from "@dielinebench/geometry";
import {
  buildNormalizedDesign,
  classifyParsed,
  complexityScore,
  dashFamily,
  designSvg,
  detectAnomalies,
  geometrySignature,
  renderPng,
  sha256,
  stableJson,
} from "@dielinebench/corpus-analyzer";
import { parseEps } from "@dielinebench/eps-parser";
import { bytes, syntheticEps } from "./helpers";

// A 200x100 card: closed solid outline, one dashed crease across the middle.
const CARD = ["1 w []0 d", "0 0 m", "200 0 L", "200 100 L", "0 100 L", "s", "0.5 w [3 ]0 d", "100 0 m", "100 100 L", "S"];
const design = (body: string[], id = "SYN001", bbox = "0 0 200 100") => {
  const src = syntheticEps(body, bbox, bbox);
  return buildNormalizedDesign({ id, epsFile: `${id}.EPS`, epsBytes: bytes(src), epsSha256: sha256(bytes(src)), jpgFile: null, jpgSha256: null });
};

describe("cut / crease classification", () => {
  it("classifies solid strokes as candidate CUT", () => {
    const g = classifyParsed(parseEps(syntheticEps(CARD), "t"));
    expect(g.cutPaths).toHaveLength(1);
    expect(g.cutPaths[0]!.reasons.join()).toContain("CUT");
  });

  it("classifies dashed strokes as candidate CREASE", () => {
    const g = classifyParsed(parseEps(syntheticEps(CARD), "t"));
    expect(g.creasePaths).toHaveLength(1);
    expect(g.creasePaths[0]!.dashFamily).toBe("dash-3");
  });

  it("discovers multiple dash patterns and does not force dotted lines into CREASE", () => {
    expect([[], [3], [9, 3], [5], [0.01, 2]].map(dashFamily)).toEqual(["solid", "dash-3", "dash-other", "dash-other", "dotted"]);
    const g = classifyParsed(
      parseEps(syntheticEps([...CARD, "[9 3 ]0 d", "50 0 m", "50 100 L", "S", "1 J [0.01 2 ]0 d", "150 0 m", "150 100 L", "S"]), "t"),
    );
    expect(g.creasePaths.map((p) => p.dashPattern)).toEqual([[3], [9, 3]]);
    expect(g.unclassifiedPaths.map((p) => p.dashPattern)).toEqual([[0.01, 2]]);
  });

  it("excludes guides, hidden-layer content and zero-length stray points", () => {
    const g = classifyParsed(parseEps(syntheticEps([...CARD, "0 0 m", "500 0 L", "(N) *", "1 w []0 d", "20 20 m", "S"]), "t"));
    expect(g.guides.count).toBe(1);
    expect(g.excludedPaths.map((p) => p.reasons[0])).toEqual(["zero-length stray anchor point (paints nothing)"]);
    expect(g.cutPaths).toHaveLength(1);
  });
});

describe("geometry", () => {
  it("counts connected components and faces", () => {
    const sq = (x: number): InputPiece[] => {
      const p = [
        { x, y: 0 },
        { x: x + 10, y: 0 },
        { x: x + 10, y: 10 },
        { x, y: 10 },
      ];
      return p.map((a, i) => ({ a, b: p[(i + 1) % 4]!, kind: "cut" as const, pathId: `s${x}`, tag: -1 }));
    };
    const arr = buildArrangement([...sq(0), ...sq(20)], 0.5);
    expect(arr.rawComponentCount).toBe(2);
    expect(arr.faces.filter((f) => f.signedArea > 0)).toHaveLength(2);
    // a crease across the first square splits it into two faces
    const arr2 = buildArrangement([...sq(0), { a: { x: 5, y: 0 }, b: { x: 5, y: 10 }, kind: "crease", pathId: "c", tag: 0 }], 0.5);
    expect(arr2.faces.filter((f) => f.signedArea > 0).map((f) => Math.round(f.area))).toEqual([50, 50]);
  });

  it("closes a crease that stops short of the cut, and only ahead of the free end", () => {
    const pieces: InputPiece[] = [
      { a: { x: 0, y: 0 }, b: { x: 0, y: 10 }, kind: "cut", pathId: "a", tag: -1 },
      { a: { x: 1.2, y: 5 }, b: { x: 10, y: 5 }, kind: "crease", pathId: "b", tag: 0 },
    ];
    const bridges = findGapBridges(buildArrangement(pieces, 0.5), 3);
    expect(bridges.filter((b) => b.kind === "crease").map((b) => Math.round(b.gap * 10) / 10)).toEqual([1.2]);
  });

  it("segments the synthetic card into two panels adjacent across the crease", () => {
    const d = design(CARD);
    expect(d.stats!.pieceCount).toBe(1);
    expect(d.panels!.panelCandidateCount).toBe(2);
    expect(d.panels!.panelSegmentationConfidence).toBe("high");
    expect(d.panels!.panelCandidates.map((p) => p.neighbors)).toEqual([["P02"], ["P01"]]);
    expect(d.stats!.cutCreaseIntersectionCount).toBe(2);
  });
});

describe("determinism", () => {
  it("serializes identical geometry byte-for-byte across runs", () => {
    expect(stableJson(design(CARD))).toBe(stableJson(design(CARD)));
  });

  it("produces a deterministic complexity score independent of other designs", () => {
    const a = complexityScore(design(CARD));
    const b = complexityScore(design(CARD));
    expect(a).toEqual(b);
    expect(a.score).toBeGreaterThan(0);
    expect(a.score).toBeLessThan(complexityScore(design([...CARD, "50 0 m", "50 100 L", "S", "150 0 m", "150 100 L", "S"])).score);
  });

  it("gives translated copies the same geometry signature", () => {
    const moved = CARD.map((l) => l.replace(/^(-?[\d.]+) (-?[\d.]+) ([mL])$/, (_, x, y, op) => `${Number(x) + 37} ${Number(y) - 11} ${op}`));
    const a = design(moved, "SYN005", "37 -11 237 89");
    expect(a.cutPaths).toHaveLength(1);
    expect(geometrySignature(a)).toBe(geometrySignature(design(CARD)));
  });
});

describe("previews and anomalies", () => {
  it("renders an SVG with cut and crease styling and a PNG", () => {
    const svg = designSvg(design(CARD), 400);
    expect(svg).toContain("stroke-dasharray");
    expect((svg.match(/<path /g) ?? []).length).toBe(2);
    const png = renderPng(svg, { fitWidth: 400 });
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  });

  it("surfaces parser failures, unknown operators and zero-crease designs in the anomaly report", () => {
    const noCrease = design(["1 w []0 d", "0 0 m", "200 0 L", "200 100 L", "0 100 L", "s"], "SYN002");
    const unknown = design([...CARD, "7 zap"], "SYN003");
    const a = detectAnomalies([noCrease, unknown], { missing: [{ id: "SYN009", message: "no JPG" }], parseFailures: [{ id: "SYN004", error: "Error: boom" }] });
    const cats = a.map((x) => `${x.id}:${x.category}:${x.severity}`);
    expect(cats).toContain("SYN004:parser-failure:blocker");
    expect(cats).toContain("SYN009:missing-pair:blocker");
    expect(cats).toContain("SYN003:unknown-operator:blocker");
    expect(cats).toContain("SYN002:zero-crease:review");
  });
});
