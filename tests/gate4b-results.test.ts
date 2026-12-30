/** The D2 first-line reading (owner-approved secondary reading; the frozen grader is unchanged) and the results freeze. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { APPROVED_CLEAN, cleanInterpretation, isGate4bResultsFrozen, verifyResultsFreeze } from "../scripts/gate4b-results/frozen-results";
import { firstLineReading } from "../scripts/gate4b-results/summary";

const haveRuns = fs.existsSync(path.join(__dirname, "../benchmark/gate4b/results/primary-runs.json"));

describe("Gate 4B clean interpretation and results freeze", () => {
  it.skipIf(!haveRuns)("recomputes the owner-approved clean results from the recorded runs", () => {
    const c = cleanInterpretation();
    for (const m of c.models) {
      expect({ overall: m.clean.overall.correct, orientationFamily: m.clean.orientationFamily.correct, validAdjacency: m.clean.validAdjacency.correct }).toEqual(APPROVED_CLEAN[m.model]);
      expect([m.clean.overall.total, m.clean.orientationFamily.total, m.clean.validAdjacency.total]).toEqual([45, 29, 16]);
    }
    expect(c.models.find((m) => m.model === "anthropic")!.frozenRaw.overall.correct).toBe(5);
  });
  it.skipIf(!isGate4bResultsFrozen())("verifies every frozen results file, with nothing added under results/", () => {
    const v = verifyResultsFreeze()!;
    expect(v.mismatches).toEqual([]);
    expect(v.unlisted).toEqual([]);
    expect(v.match).toBe(v.total);
  });
});

const DIRS = ["up", "right", "down", "left"];

describe("Gate 4B first-line reading (D2)", () => {
  it("keeps every answer the frozen grader already read", () => {
    expect(firstLineReading("left", DIRS)).toEqual({ answer: "left", rule: "frozen" });
    expect(firstLineReading("Reasoning...\nFinal answer: down", DIRS)).toEqual({ answer: "down", rule: "frozen" });
  });
  it("reads an answer word on the first line followed by an explanation", () => {
    expect(firstLineReading("**up**\n\n1. The box layout. The arrow points toward P12.", DIRS)).toEqual({ answer: "up", rule: "first-line" });
    expect(firstLineReading('"Yes."\nBecause the panels meet at a corner.', ["yes", "no"])).toEqual({ answer: "yes", rule: "first-line" });
  });
  it("stays unparsed when another line gives a different answer, or the first line is not an answer word", () => {
    expect(firstLineReading("up\n\nOn reflection:\nleft\nso the arrow ends there.", DIRS).rule).toBe("unparsed");
    expect(firstLineReading("The arrow points up.\nIt is on the side.", DIRS).rule).toBe("unparsed");
    expect(firstLineReading("", DIRS).rule).toBe("unparsed");
  });
});
