/**
 * Gate 2 (Pilot-5): determinism, oracle-derived gold, ambiguity rejection,
 * counterfactual flips, grader edge cases, regeneration from the manifest,
 * the Gate 1 freeze, and the absence of any model API dependency.
 * Run `pnpm gate2` first so the files on disk exist.
 */
import fs from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { PATHS, readJson, sha256 } from "@dielinebench/corpus-analyzer";
import { Layout } from "../scripts/gate2/artwork";
import { buildPilot5, variantHashes, type BuiltCase } from "../scripts/gate2/build";
import { GATE1_FREEZE_SHA256, hashFile, loadFrozenGate1, MANIFEST_FILE } from "../scripts/gate2/common";
import { goldAdjacency, goldPanelPairs, goldRegionCrossings } from "../scripts/gate2/gold";
import { aggregate, gradeResponse } from "../scripts/gate2/grader";
import { buildManifest, variantFiles, withoutRasterHashes } from "../scripts/gate2/manifest";
import { caseSvg, renderCasePng } from "../scripts/gate2/render";
import { FREEZE_FILE, verifyFreeze } from "../scripts/gate1/freezeManifest";
import { CASE_CHECKLIST, caseAccepted, needsRecheck, type Gate2Review } from "../scripts/gate2/reviewFiles";

let built: { pilot5Ids: string[]; cases: BuiltCase[] };
const byId = (id: string) => built.cases.find((c) => c.def.id === id)!;
const json = (o: unknown) => JSON.stringify(o);

beforeAll(() => {
  built = buildPilot5();
});

describe("determinism", () => {
  it("1. places artwork identically on every build", () => {
    const again = buildPilot5();
    for (const c of built.cases) {
      const d = again.cases.find((x) => x.def.id === c.def.id)!;
      expect(d.base.artworkJson).toBe(c.base.artworkJson);
      expect(d.counterfactuals.map((v) => v.artworkJson)).toEqual(c.counterfactuals.map((v) => v.artworkJson));
    }
  });
  it("2. renders byte-identical images", () => {
    for (const c of built.cases) {
      const frame = [c.base, ...c.counterfactuals].flatMap((v) => v.items);
      const png = renderCasePng(caseSvg(c.design.model, c.base.items, {}, frame));
      expect(sha256(png)).toBe(sha256(c.base.png));
    }
  });
  it("3. generates identical gold", () => {
    for (const c of built.cases) expect(json(c.def.gold(c.design.model, c.base.items))).toBe(json(c.base.gold));
  });
  it("4. grades identically, and the gold response scores 100%", () => {
    for (const c of built.cases) {
      const text = json(c.base.gold.expectedResponse);
      const a = gradeResponse(c.def.id, c.base.gold, text);
      expect(json(gradeResponse(c.def.id, c.base.gold, text))).toBe(json(a));
      expect(a.complete).toBe(true);
      expect(a.requirementAccuracy).toBe(1);
    }
  });
});

describe("oracle-derived answers", () => {
  it("5. regionCrossings: cut / crease / both / neither and preflight findings", () => {
    expect(byId("DB-P02").base.gold.expectedResponse).toEqual({ A: "crease", B: "cut", C: "both", D: "neither" });
    expect(byId("DB-P05").base.gold.expectedResponse).toEqual({
      A: ["crease"],
      B: ["cut", "off_material"],
      C: [],
      D: [],
      E: ["off_material"],
      F: ["crease", "cut", "off_material"],
      different_piece_from_A: ["D"],
    });
  });
  it("6. panelAt: slits do not split a panel, creases do", () => {
    const g = byId("DB-P03").base.gold;
    expect(g.expectedResponse).toEqual({ "A-B": "same", "C-D": "different", "E-F": "same", "G-H": "same", "I-J": "different" });
    const panels = Object.fromEntries(g.evidence.map((e) => [e.object, (e.result as { panel: string }).panel]));
    expect(panels).toMatchObject({ A: "P04", B: "P04", C: "P05", D: "P07", G: "P10", H: "P10", I: "P01", J: "P05" });
  });
  it("7. adjacency: fold, cut-only and not touching", () => {
    expect(byId("DB-P04").base.gold.expectedResponse).toEqual({ "A-B": "cut", "A-C": "fold", "B-D": "fold", "E-F": "cut", "E-G": "fold", "F-H": "fold", "C-G": "none" });
    expect(byId("DB-P01").base.gold.expectedResponse).toEqual({ panels: 3, pieces: 1, X: "crease", Y: "cut" });
  });
  it("8. rejects ambiguous or borderline items instead of grading them", () => {
    const { designs } = loadFrozenGate1();
    const m404 = designs.get("SPD404A")!.model;
    // Rectangle edge 1 unit from crease F01 (x = 135): inside the oracle band.
    const edge = new Layout(m404).region("R", "A", { x: 151, y: 202 }, 30, 24).build();
    expect(() => goldRegionCrossings(m404, edge)).toThrow(/ambiguous/);
    // Edge 5 units from F01: definite for the oracle, but not clear enough to grade.
    const near = new Layout(m404).region("R", "A", { x: 155, y: 202 }, 30, 24).build();
    expect(() => goldRegionCrossings(m404, near)).toThrow(/clarity band/);
    // Dot 5 units from a crease: same rule for points.
    const dot = new Layout(m404).dot("D1", "A", { x: 140, y: 205 }).dot("D2", "B", { x: 175, y: 205 }).build();
    expect(() => goldPanelPairs(m404, dot, [["A", "B"]])).toThrow(/clarity band/);
    // SPD082 P08/P11 also touch at a 1-unit cut contact; the pair is refused.
    const m082 = designs.get("SPD082")!.model;
    const contact = new Layout(m082).panelLabel("L1", "A", "P08").panelLabel("L2", "B", "P11").build();
    expect(() => goldAdjacency(m082, contact, [["A", "B"]])).toThrow(/contact/);
  });
  it("9. every counterfactual flips exactly the named answers", () => {
    for (const c of built.cases)
      for (const cf of c.counterfactuals) {
        const flipped = c.base.gold.requirements.filter((r, i) => json(r.expected) !== json(cf.gold.requirements[i]!.expected)).map((r) => r.id);
        expect(flipped).toEqual(cf.expectFlip);
        // The base answer graded against the counterfactual fails exactly there.
        const g = gradeResponse(cf.id, cf.gold, json(c.base.gold.expectedResponse));
        expect(g.requirements.filter((r) => r.outcome !== "correct").map((r) => r.id)).toEqual(cf.expectFlip);
        expect(cf.prompt).toBe(c.base.prompt);
      }
  });
});

describe("grader", () => {
  it("10. malformed responses: every requirement invalid", () => {
    const g = byId("DB-P02").base.gold;
    for (const text of ["not json", "[1, 2]", '{"A": "cut"', ""]) {
      const r = gradeResponse("DB-P02", g, text);
      expect(r.responseStatus).toBe("malformed");
      expect(r.counts.invalid).toBe(g.requirements.length);
      expect(r.complete).toBe(false);
    }
    expect(gradeResponse("DB-P02", g, '```json\n{"A":"crease","B":"cut","C":"both","D":"neither"}\n```').complete).toBe(true);
  });
  it("11. missing answers are missing, not wrong", () => {
    const r = gradeResponse("DB-P02", byId("DB-P02").base.gold, '{"A": "crease", "B": null}');
    expect(r.counts).toEqual({ correct: 1, incorrect: 0, missing: 3, invalid: 0 });
    const p = gradeResponse("DB-P05", byId("DB-P05").base.gold, '{"A": ["crease"]}');
    expect(p.counts).toEqual({ correct: 3, incorrect: 0, missing: 18, invalid: 0 });
  });
  it("12. extra answers are reported and ignored; out-of-set values are invalid", () => {
    const g = byId("DB-P02").base.gold;
    const r = gradeResponse("DB-P02", g, '{"A": "Crease", "B": "cut", "C": "both", "D": "neither", "E": "cut", "explanation": "x"}');
    expect(r.complete).toBe(true);
    expect(r.extraKeys).toEqual(["E", "explanation"]);
    expect(gradeResponse("DB-P02", g, '{"A": "fold", "B": 3}').counts.invalid).toBe(2);
    const p = gradeResponse("DB-P05", byId("DB-P05").base.gold, '{"A": ["crease", "glue"]}');
    expect(p.requirements.filter((x) => x.id.startsWith("A.")).every((x) => x.outcome === "invalid")).toBe(true);
    // Integer answers must be integers.
    expect(gradeResponse("DB-P01", byId("DB-P01").base.gold, '{"panels": "3", "pieces": 1.5}').counts.invalid).toBe(2);
  });
  it("parses raw, fenced and prose-wrapped JSON; refuses zero or several objects", () => {
    const g = byId("DB-P02").base.gold;
    const ans = '{"A": "crease", "B": "cut", "C": "both", "D": "neither"}';
    const raw = gradeResponse("DB-P02", g, `  ${ans}\n`);
    expect([raw.responseStatus, raw.parseMode, raw.strictFormatCompliance, raw.complete]).toEqual(["ok", "raw", true, true]);
    const fenced = gradeResponse("DB-P02", g, "```json\n" + ans + "\n```");
    expect([fenced.responseStatus, fenced.parseMode, fenced.strictFormatCompliance, fenced.complete]).toEqual(["ok", "extracted", false, true]);
    const prose = gradeResponse("DB-P02", g, `Looking at the dieline, the middle line changes kind {roughly}. Answer:\n${ans}\nHope this helps.`);
    expect([prose.responseStatus, prose.parseMode, prose.strictFormatCompliance, prose.complete]).toEqual(["ok", "extracted", false, true]);
    const two = gradeResponse("DB-P02", g, `First guess ${ans} then corrected {"A": "cut", "B": "cut", "C": "both", "D": "neither"}`);
    expect([two.responseStatus, two.counts.invalid, two.strictFormatCompliance]).toEqual(["malformed", 4, false]);
    expect(two.parseError).toMatch(/2 JSON objects/);
    const broken = gradeResponse("DB-P02", g, 'Answer: {"A": "crease", "B": "cut", "C": both}');
    expect([broken.responseStatus, broken.counts.invalid]).toEqual(["malformed", 4]);
    const none = gradeResponse("DB-P02", g, "A is on the crease, B on a cut, C on both and D on neither.");
    expect([none.responseStatus, none.counts.invalid]).toEqual(["malformed", 4]);
    expect(none.parseError).toMatch(/no valid JSON object/);
    // Extracted JSON is still schema-checked normally.
    const bad = gradeResponse("DB-P02", g, 'Here: {"A": "fold", "B": 7, "C": "both"}');
    expect([bad.responseStatus, bad.parseMode]).toEqual(["ok", "extracted"]);
    expect(bad.counts).toEqual({ correct: 1, incorrect: 0, missing: 1, invalid: 2 });
  });
  it("grades the dependent P05 labels cut + off_material as one unit", () => {
    const g = byId("DB-P05").base.gold;
    expect(g.requirements.length).toBe(21);
    expect((g.dependencies ?? []).map((d) => d.unit)).toEqual(["B.cut+off_material", "F.cut+off_material"]);
    const ids = g.requirements.map((r) => r.id);
    expect(ids).toContain("E.off_material");
    expect(ids).not.toContain("B.cut");
    const full = byId("DB-P05").base.gold.expectedResponse as Record<string, unknown>;
    const half = gradeResponse("DB-P05", g, json({ ...full, B: ["off_material"] }));
    expect(half.requirements.filter((r) => r.outcome !== "correct").map((r) => r.id)).toEqual(["B.cut+off_material"]);
  });
  it("weights cases equally: complete-case rate and macro accuracy; micro is secondary", () => {
    const grades = built.cases.map((c, i) =>
      gradeResponse(c.def.id, c.base.gold, i === 4 ? json({ A: ["crease"] }) : json(c.base.gold.expectedResponse)),
    );
    const m = aggregate(grades);
    const p05 = grades[4]!.requirementAccuracy;
    expect(m.completeCaseRate).toBe(4 / 5);
    expect(m.macroRequirementAccuracy).toBeCloseTo((4 + p05) / 5);
    const total = built.cases.reduce((a, c) => a + c.base.gold.requirements.length, 0);
    expect(total).toBe(41);
    expect(m.microRequirementAccuracy).toBeCloseTo((total - 18) / total);
    expect(m.perCase.map((p) => p.caseId)).toEqual(["DB-P01", "DB-P02", "DB-P03", "DB-P04", "DB-P05"]);
  });
  it("measures false findings and misses", () => {
    const g = byId("DB-P05").base.gold;
    // Says C crosses a crease (false finding), misses F's cut and B's off_material.
    const r = gradeResponse("DB-P05", g, json({ A: ["crease"], B: ["cut"], C: ["crease"], D: [], E: ["off_material"], F: ["crease", "off_material"], different_piece_from_A: ["D"] }));
    const m = aggregate([r]);
    const neg = r.findings.filter((f) => !f.truth).length;
    const pos = r.findings.filter((f) => f.truth).length;
    expect(m.falseFindingRate).toBeCloseTo(1 / neg);
    expect(m.missRate).toBeCloseTo(2 / pos);
    expect(m.completeCaseRate).toBe(0);
    expect(m.strictFormatComplianceRate).toBe(1);
  });
});

describe("review record", () => {
  it("prompts use neutral wording, and a reworded prompt needs a separate re-check", () => {
    for (const c of built.cases) expect(c.base.prompt, c.def.id).not.toMatch(/\b(problems?|errors?|defects?)\b/i);
    const sha = (id: string) => sha256(Buffer.from(byId(id).base.prompt, "utf8"));
    expect(needsRecheck("DB-P01", sha("DB-P01"))).toBe(false);
    expect(needsRecheck("DB-P05", sha("DB-P05"))).toBe(true);
    const checks = Object.fromEntries(CASE_CHECKLIST.map((c) => [c.key, true]));
    const blind = { answer: {}, submittedOn: "2026-10-30", agreed: 18, total: 21, differences: [] };
    const review: Gate2Review = { reviewer: "r", role: "x", date: null, cases: { "DB-P05": { ...checks, signedOff: true, notes: "n", blindAnswer: blind } }, rechecks: {} };
    expect(caseAccepted(review, "DB-P05", sha("DB-P05"))).toBe(false);
    review.rechecks["DB-P05"] = { ...checks, promptSha256: "old", signedOff: true, notes: "n", date: null };
    expect(caseAccepted(review, "DB-P05", sha("DB-P05"))).toBe(false);
    review.rechecks["DB-P05"]!.promptSha256 = sha("DB-P05");
    expect(caseAccepted(review, "DB-P05", sha("DB-P05"))).toBe(true);
  });
});

describe("provenance", () => {
  it("13. regenerates every case exactly as recorded in the manifest", () => {
    const fresh = buildManifest(built.pilot5Ids, built.cases);
    if (process.platform === "win32") expect(fs.readFileSync(MANIFEST_FILE, "utf8")).toBe(fresh);
    else expect(withoutRasterHashes(fs.readFileSync(MANIFEST_FILE, "utf8"))).toBe(withoutRasterHashes(fresh));
    const manifest = readJson<{ gate1Freeze: { sha256: string }; cases: { caseId: string; image: { sha256: string }; gold: { sha256: string } }[] }>(MANIFEST_FILE);
    expect(manifest.gate1Freeze.sha256).toBe(GATE1_FREEZE_SHA256);
    for (const c of built.cases)
      for (const v of [c.base, ...c.counterfactuals]) {
        const f = variantFiles(v);
        const h = variantHashes(v);
        expect(hashFile(f.renderSpec)).toBe(h.renderSpecSha256);
        // Byte-identical rasters are only verified on the Windows build machine; elsewhere the frozen PNG is canonical.
        if (process.platform === "win32") expect(hashFile(f.image)).toBe(h.imageSha256);
        expect(hashFile(f.gold)).toBe(h.goldSha256);
        expect(hashFile(f.prompt)).toBe(h.promptSha256);
        expect(hashFile(f.artwork)).toBe(h.artworkSha256);
      }
    expect(built.pilot5Ids).toEqual(["SPD372A", "SPD404A", "SPD156", "SPD082", "SPD212"]);
  });
  it("14. Gate 1 frozen hashes still match", () => {
    expect(hashFile(FREEZE_FILE)).toBe(GATE1_FREEZE_SHA256);
    const v = verifyFreeze()!;
    expect(v.mismatches).toEqual([]);
    expect(v.match).toBe(19);
  });
  it("15. has no model API dependency", () => {
    const manifests = [path.join(PATHS.root, "package.json"), ...fs.readdirSync(path.join(PATHS.root, "packages")).map((p) => path.join(PATHS.root, "packages", p, "package.json"))];
    const deps = manifests.flatMap((f) => {
      const j = readJson<{ dependencies?: object; devDependencies?: object }>(f);
      return Object.keys({ ...j.dependencies, ...j.devDependencies });
    });
    const banned = /openai|anthropic|google|genai|gemini|mistral|cohere|ollama|langchain|replicate|huggingface/i;
    expect(deps.filter((d) => banned.test(d))).toEqual([]);
    expect(banned.test(fs.readFileSync(path.join(PATHS.root, "pnpm-lock.yaml"), "utf8"))).toBe(false);
    const dir = path.join(PATHS.root, "scripts/gate2");
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".ts"))) {
      const src = fs.readFileSync(path.join(dir, f), "utf8");
      expect(src, f).not.toMatch(/https?:\/\/(?!127\.0\.0\.1|\$\{HOST\}|www\.w3\.org\/2000\/svg)|api\.(openai|anthropic)|generativelanguage/);
      for (const m of src.matchAll(/from "([^"]+)"/g)) expect(m[1]!, f).toMatch(/^(node:(fs|path|http|url)|@dielinebench\/[a-z-]+|\.{1,2}\/.+)$/);
    }
  });
});
