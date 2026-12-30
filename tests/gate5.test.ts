/** Gate 5 (held-out): exposure proof, held-out record, physical-review kits and the review page. No model is queried. */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readJson, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { pointInRegion } from "@dielinebench/oracles";
import { boxLineDistance } from "../scripts/gate2/artwork";
import { blankAnnotation, isBlankAnnotation, validateAnnotation, type KitManifest, type PhysicalAnnotation } from "../scripts/gate4a/annotation";
import { hingesOf } from "../scripts/gate4a/hinges";
import { FOLD_LABEL_CLEARANCE, PANEL_MARK_CLEARANCE } from "../scripts/gate4a/kit";
import { verifyResultsFreeze } from "../scripts/gate4b-results/frozen-results";
import { checkFrozenThrough4b, GATE4B_RESULTS_FREEZE_SHA256, HELDOUT_DESIGNS, HELDOUT_DIR, HELDOUT_RECORD_FILE, loadHeldoutDesigns } from "../scripts/gate5/common";
import { exposureProof } from "../scripts/gate5/exposure";
import { buildHeldoutKit } from "../scripts/gate5/kit";
import { layoutHeldoutKit, MIN_LABELLED_HINGE_PT } from "../scripts/gate5/layout";
import { reviewPage, UI_REPLACEMENTS } from "../scripts/gate5/review-page";
import { foldWithLoops, POINT_CONTACT_PT } from "../scripts/gate5/fold";
import { proposalFor, recordFromAnswers } from "../scripts/gate5/proposals";

const haveRecord = fs.existsSync(HELDOUT_RECORD_FILE);
const haveKits = HELDOUT_DESIGNS.every((id) => fs.existsSync(path.join(HELDOUT_DIR, id, "kit-manifest.json")));

describe("Gate 5 frozen inputs", () => {
  it("verifies every earlier freeze, including the Gate 4B results freeze", () => {
    const f = checkFrozenThrough4b();
    expect(f.gate4bResults.sha256).toBe(GATE4B_RESULTS_FREEZE_SHA256);
    for (const r of Object.values(f)) expect(r.match).toBe(r.total);
    expect(verifyResultsFreeze()!.unlisted).toEqual([]);
  });
});

describe("Gate 5 exposure proof", () => {
  const proof = exposureProof();
  it("resolves every recorded request to exactly one model-facing input, with nothing unrecognised", () => {
    expect(proof.problems).toEqual([]);
    expect(proof.modelFacingInputs.filesMatchRecordedHashes).toBe(true);
    for (const e of proof.evaluations) expect(e.requestArtifacts).toBeGreaterThan(0);
  });
  it("sees the structures that were sent (positive control)", () => {
    expect(proof.designsEverSent).toEqual(["SPD082", "SPD156", "SPD190", "SPD212", "SPD372A", "SPD386B", "SPD404A"]);
  });
  it("finds neither held-out structure, nor any file derived from one, in any request", () => {
    expect(proof.heldoutExposed).toEqual([]);
    expect(proof.derivedFiles.checked).toBeGreaterThan(20);
    expect(proof.derivedFiles.matchingAnySentOrModelFacingHash).toEqual([]);
    expect(proof.promptsNamingHeldout).toEqual([]);
    expect(proof.verdict).toBe("clean");
  });
  it.skipIf(!haveRecord)("is recorded permanently with exactly SPD134 and SPD256", () => {
    const rec = readJson<{ heldoutStructures: { id: string }[]; exposureProof: { verdict: string } }>(HELDOUT_RECORD_FILE);
    expect(rec.heldoutStructures.map((s) => s.id)).toEqual(["SPD134", "SPD256"]);
    expect(rec.exposureProof.verdict).toBe("clean");
  });
});

describe.skipIf(!haveRecord || !haveKits)("Gate 5 physical-review kits", () => {
  const designs = loadHeldoutDesigns();
  const frozen = checkFrozenThrough4b();
  const recordSha = sha256(fs.readFileSync(HELDOUT_RECORD_FILE));
  for (const id of HELDOUT_DESIGNS) {
    const d = designs.get(id)!;
    const dir = path.join(HELDOUT_DIR, id);
    it(`${id}: kit files on disk are exactly what the builder makes (deterministic)`, () => {
      const kit = buildHeldoutKit(d, frozen, recordSha);
      for (const [f, b] of Object.entries(kit.files)) expect(fs.readFileSync(path.join(dir, f)).equals(typeof b === "string" ? Buffer.from(b, "utf8") : b)).toBe(true);
      expect(fs.readFileSync(path.join(dir, "kit-manifest.json"), "utf8")).toBe(stableJson(kit.manifest));
    });
    it(`${id}: has a fold id for every hinge and an id for every panel`, () => {
      const m = readJson<KitManifest>(path.join(dir, "kit-manifest.json"));
      expect(m.folds.map((f) => f.foldId)).toEqual(hingesOf(d.model).map((h) => h.foldId));
      expect(m.panels.map((p) => p.panel)).toEqual(d.model.panels.map((p) => p.id));
    });
    it(`${id}: the record is valid, and either blank or made from the owner's logged answers`, () => {
      const manifestText = fs.readFileSync(path.join(dir, "kit-manifest.json"));
      const m = JSON.parse(manifestText.toString("utf8")) as KitManifest;
      const a = readJson<PhysicalAnnotation>(path.join(dir, "annotation.json"));
      expect(validateAnnotation(a, m, sha256(manifestText)).errors).toEqual([]);
      const blank = blankAnnotation(m, sha256(manifestText));
      expect(isBlankAnnotation(blank)).toBe(true);
      for (const f of Object.values(blank.folds)) expect([f.folded, f.direction, f.angle, f.confidence]).toEqual(["unknown", "unknown", "unknown", "unknown"]);
      for (const p of Object.values(blank.panels)) expect([p.printedFace, p.arrowDirection, p.finalFace]).toEqual(["unknown", "unknown", "unknown"]);
      if (isBlankAnnotation(a)) expect(a).toEqual(blank);
      else {
        expect(fs.existsSync(path.join(dir, "confirmations.log"))).toBe(true);
        expect(a.notes).toMatch(/^(Proposal v\d+\. )?Answers: /);
        for (const f of Object.values(a.folds)) expect(f.confidence).not.toBe("physically-established");
      }
    });
    it(`${id}: no mark touches a cut or score line; ids off the dieline sit on bare paper`, () => {
      const k = layoutHeldoutKit(d);
      const onPaper = (x: number, y: number) => d.model.panels.some((p) => pointInRegion({ x, y }, p.outer, p.holes));
      for (const p of k.panels) {
        expect(boxLineDistance(d.model, p.labelBox)).toBeGreaterThanOrEqual(PANEL_MARK_CLEARANCE);
        if (p.labelOutside) expect(onPaper(p.labelBox.x + p.labelBox.w / 2, p.labelBox.y + p.labelBox.h / 2)).toBe(false);
        if (p.arrow) expect(boxLineDistance(d.model, { x: p.arrow.tail.x - p.arrow.lengthPt * 0.2, y: p.arrow.tail.y, w: p.arrow.lengthPt * 0.4, h: p.arrow.lengthPt })).toBeGreaterThanOrEqual(PANEL_MARK_CLEARANCE);
      }
      for (const f of k.folds) {
        if (!f.labelBox) {
          expect(f.length).toBeLessThan(MIN_LABELLED_HINGE_PT);
          continue;
        }
        expect(boxLineDistance(d.model, f.labelBox)).toBeGreaterThanOrEqual(FOLD_LABEL_CLEARANCE);
      }
    });
  }
  it("SPD134 needs no fallback; SPD256's lock tabs and four corner contacts do", () => {
    const a = layoutHeldoutKit(designs.get("SPD134")!);
    expect(a.panels.some((p) => p.labelOutside) || a.folds.some((f) => f.labelOutside || !f.labelBox)).toBe(false);
    const b = layoutHeldoutKit(designs.get("SPD256")!);
    expect(b.panels.filter((p) => p.labelOutside).map((p) => p.panel)).toEqual(["P02", "P03", "P10", "P11", "P17", "P18", "P25", "P26"]);
    expect(b.folds.filter((f) => !f.labelBox).map((f) => f.foldId)).toEqual(["F12B", "F12D", "F13B", "F13D"]);
  });
});

describe("Gate 5 review page", () => {
  it("is the frozen Gate 4A page with only its title, folder name and book-drawing line changed", () => {
    const html = reviewPage();
    for (const [from, to] of UI_REPLACEMENTS) {
      expect(html).not.toContain(from);
      expect(html).toContain(to);
    }
    expect(html).not.toContain("physical-dev");
  });
});

describe.skipIf(!haveKits)("Gate 5 proposals (owner confirms or rejects; no physical sample)", () => {
  const designs = loadHeldoutDesigns();
  for (const id of HELDOUT_DESIGNS) {
    const d = designs.get(id)!;
    const buf = fs.readFileSync(path.join(HELDOUT_DIR, id, "kit-manifest.json"));
    const k = JSON.parse(buf.toString("utf8")) as KitManifest;
    const p = proposalFor(id, d.model);
    const yes = Object.fromEntries(p.statements.map((s) => [s.id, "yes" as const]));
    it(`${id}: every fold is in exactly one statement or the left-unknown list`, () => {
      const covered = [...p.statements.flatMap((s) => Object.keys(s.folds)), ...p.leftUnknown.flatMap((u) => u.folds)];
      expect([...covered].sort()).toEqual(hingesOf(d.model).map((h) => h.foldId).sort());
    });
    it(`${id}: all-yes answers give a valid record, marked probable and never physically established`, () => {
      const a = recordFromAnswers(p, k, sha256(buf), yes, "Test", "2026-11-05");
      expect(validateAnnotation(a, k, sha256(buf)).errors).toEqual([]);
      for (const f of Object.values(a.folds)) expect(f.confidence).not.toBe("physically-established");
      for (const u of p.leftUnknown) for (const f of u.folds) expect(a.folds[f]!.folded).toBe("unknown");
      for (const p2 of Object.values(a.panels)) expect(p2.arrowDirection).toBe("unknown");
      // Owner, 2026-11-05: SPD134's bottom flaps tuck into each other; nothing is glued there.
      if (id === "SPD134") expect(a.assembly.steps.map((s) => [s.panels, s.joinType])).toEqual([[["P05", "P14"], "tuck"]]);
    });
    it(`${id}: the confirmed shape folds without a failure, and the corner contacts are left out`, () => {
      const t = foldWithLoops(d.model, hingesOf(d.model), recordFromAnswers(p, k, sha256(buf), yes, "Test", "2026-11-05"));
      expect(t.failures).toEqual([]);
      expect(t.pointContacts).toEqual(hingesOf(d.model).filter((h) => h.length < POINT_CONTACT_PT).map((h) => h.foldId));
      const unknown = t.panels.filter((x) => x.status === "unknown").map((x) => x.panel);
      expect(unknown).toEqual(id === "SPD134" ? ["P04", "P10"] : ["P01", "P02", "P03", "P06", "P07", "P08", "P09", "P10", "P11", "P17", "P18", "P19", "P20", "P21", "P22", "P25", "P26", "P27"]);
    });
    it(`${id}: a rejected statement leaves its folds unknown`, () => {
      const s = p.statements[0]!;
      const a = recordFromAnswers(p, k, sha256(buf), { ...yes, [s.id]: "no" }, "Test", "2026-11-05");
      for (const f of Object.keys(s.folds)) expect([a.folds[f]!.folded, a.folds[f]!.note]).toEqual(["unknown", `${s.id}: proposal rejected by the owner`]);
    });
  }
});
