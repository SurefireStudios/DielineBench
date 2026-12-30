import { describe, expect, it } from "vitest";
import { parseEps, readEpsContainer, tokenizeLine } from "@dielinebench/eps-parser";
import { syntheticEps } from "./helpers";

describe("EPS parser", () => {
  it("reads %%BoundingBox and %%HiResBoundingBox", () => {
    const p = parseEps(syntheticEps(["1 w []0 d", "0 0 m", "10 0 L", "S"], "-181 59 119 457", "-180.4893 59.0273 118.1484 456.8774"), "t.eps");
    expect(p.header.boundingBox).toEqual({ minX: -181, minY: 59, maxX: 119, maxY: 457 });
    expect(p.header.hiResBoundingBox).toEqual({ minX: -180.4893, minY: 59.0273, maxX: 118.1484, maxY: 456.8774 });
    expect(p.header.creator).toBe("Adobe Illustrator(R) 8.0");
  });

  it("extracts moveto/lineto paths, closing with s", () => {
    const p = parseEps(syntheticEps(["1 w []0 d", "0 0 m", "100 0 L", "100 50 l", "0 50 L", "s"]), "t.eps");
    expect(p.paths).toHaveLength(1);
    const path = p.paths[0]!;
    expect(path.closed).toBe(true);
    expect(path.segments).toHaveLength(4); // 3 explicit + closing segment
    expect(path.segments.every((s) => s.kind === "line")).toBe(true);
    expect(path.segments[3]).toEqual({ kind: "line", from: { x: 0, y: 50 }, to: { x: 0, y: 0 } });
    expect(path.source.startLine).toBeGreaterThan(0);
    expect(path.source.paintOperator).toBe("s");
  });

  it("extracts curves for c/C, v/V and y/Y with the right control points", () => {
    const p = parseEps(syntheticEps(["0 0 m", "10 20 30 20 40 0 c", "50 10 60 0 v", "70 10 80 0 y", "S"]), "t.eps");
    const [c, v, y] = p.paths[0]!.segments;
    expect(c).toEqual({ kind: "cubic", from: { x: 0, y: 0 }, c1: { x: 10, y: 20 }, c2: { x: 30, y: 20 }, to: { x: 40, y: 0 } });
    expect(v).toEqual({ kind: "cubic", from: { x: 40, y: 0 }, c1: { x: 40, y: 0 }, c2: { x: 50, y: 10 }, to: { x: 60, y: 0 } });
    expect(y).toEqual({ kind: "cubic", from: { x: 60, y: 0 }, c1: { x: 70, y: 10 }, c2: { x: 80, y: 0 }, to: { x: 80, y: 0 } });
  });

  it("records stroke width and dash pattern in effect when a path is painted", () => {
    const p = parseEps(syntheticEps(["1 w []0 d", "0 0 m", "10 0 L", "S", "0.5 w [3 ]0 d", "0 5 m", "10 5 L", "S"]), "t.eps");
    expect(p.paths.map((x) => [x.strokeWidth, x.dashPattern])).toEqual([
      [1, []],
      [0.5, [3]],
    ]);
  });

  it("marks Illustrator guides ((N) * and (S) *) as guides", () => {
    const p = parseEps(syntheticEps(["0 0 m", "10 0 L", "(N) *", "0 0 m", "5 5 l", "(S) *"]), "t.eps");
    expect(p.paths.map((x) => [x.isGuide, x.guideSourcePaint])).toEqual([
      [true, "N"],
      [true, "S"],
    ]);
  });

  it("reports unknown operators instead of silently discarding them", () => {
    const p = parseEps(syntheticEps(["0 0 m", "1 2 3 frobnicate", "10 0 L", "S", "42 zap"]), "t.eps");
    expect(p.unknownOperators.map((u) => u.operator).sort()).toEqual(["frobnicate", "zap"]);
    const inPath = p.warnings.find((w) => w.message.includes("frobnicate"))!;
    expect(inPath.severity).toBe("geometry"); // occurred while a path was being built
    expect(p.warnings.find((w) => w.message.includes("zap"))!.severity).toBe("warning");
  });

  it("records hidden layers", () => {
    const src = syntheticEps(["0 0 m", "10 0 L", "S"]).replace("LB\r%AI5_EndLayer--", "LB\r%AI5_EndLayer--\r%AI5_BeginLayer\r0 1 0 1 0 0 0 1 255 79 79 0 50 Lb\r(Hidden) Ln\r0 0 m\r5 5 L\rS\rLB\r%AI5_EndLayer--");
    const p = parseEps(src, "t.eps");
    expect(p.layers.map((l) => [l.name, l.visible])).toEqual([
      ["Layer 1", true],
      ["Hidden", false],
    ]);
    expect(p.paths[1]!.layer).toBe(1);
  });

  it("unwraps DOS EPS binary containers", () => {
    const ps = Buffer.from(syntheticEps(["0 0 m", "10 0 L", "S"]), "latin1");
    const header = Buffer.alloc(30);
    header.set([0xc5, 0xd0, 0xd3, 0xc6]);
    header.writeUInt32LE(30, 4);
    header.writeUInt32LE(ps.length, 8);
    header.writeUInt16LE(0xffff, 28);
    const c = readEpsContainer(new Uint8Array(Buffer.concat([header, ps])));
    expect(c.format).toBe("dos-eps-binary");
    expect(parseEps(c.postscript, "t.eps").paths).toHaveLength(1);
  });

  it("tokenizes strings, arrays and operators", () => {
    expect(tokenizeLine("0.5 w [3 ]0 d (a (b) c) *u", 1).map((t) => [t.type, t.value])).toEqual([
      ["number", 0.5],
      ["operator", "w"],
      ["array", [3]],
      ["number", 0],
      ["operator", "d"],
      ["string", "a (b) c"],
      ["operator", "*u"],
    ]);
  });
});
