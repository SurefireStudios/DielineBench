/**
 * Gate 4A (physical ground-truth establishment) tests: print kits, hinges, annotation record and review rules.
 * Nothing here writes to benchmark/physical-dev; the kit-writer test uses a temporary directory.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PATHS, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { boxLineDistance } from "../scripts/gate2/artwork";
import { blankAnnotation, isBlankAnnotation, validateAnnotation, type KitManifest, type PhysicalAnnotation } from "../scripts/gate4a/annotation";
import { checkGate4aFrozen, DEV_DESIGNS, FROZEN_REFERENCES, GATE4A_FREEZE_FILE, isGate4aFrozen, kitDir, loadAcceptedLimits, loadDevDesigns, refuseIfGate4aFrozen } from "../scripts/gate4a/common";
import { buildGate4aFreeze, verifyGate4aFreeze } from "../scripts/gate4a/freeze";
import { hingeGraph, hingesOf } from "../scripts/gate4a/hinges";
import { runChecks } from "../scripts/gate4a/checks";
import { commonHingeAxis, foldViewsSvg } from "../scripts/gate4a/render3d";
import { finalAdjacent, finalFace, finalOrientation, oracleGate, printedFace, relativeOrientation, type OracleContext } from "../scripts/gate4a/oracles";
import { taskCandidates } from "../scripts/gate4a/tasks";
import { dot, foldStructure, HINGE_TOL, type TransformResult, type V3 } from "../scripts/gate4a/transform";
import { buildKit, FOLD_LABEL_CLEARANCE, KitChangedError, layoutKit, PANEL_MARK_CLEARANCE, writeKit } from "../scripts/gate4a/kit";

const designs = loadDevDesigns();
const kits = new Map(DEV_DESIGNS.map((id) => [id, buildKit(designs.get(id)!)]));
const manifestOf = (id: (typeof DEV_DESIGNS)[number]) => kits.get(id)!.manifest as unknown as KitManifest & { panels: { panel: string; arrow: { tail: { x: number; y: number }; tip: { x: number; y: number } } | null }[] };
const manifestSha = (id: (typeof DEV_DESIGNS)[number]) => sha256(Buffer.from(stableJson(kits.get(id)!.manifest), "utf8"));

describe("Gate 4A inputs", () => {
  it("verifies the Gate 1, Gate 2 and Gate 3 results freezes and reads only the three development structures", () => {
    const f = checkGate4aFrozen();
    expect([f.gate1.sha256, f.gate2.sha256, f.gate3.sha256]).toEqual([FROZEN_REFERENCES.gate1.sha256, FROZEN_REFERENCES.gate2.sha256, FROZEN_REFERENCES.gate3.sha256]);
    expect([f.gate1.match, f.gate2.match, f.gate3.match]).toEqual([f.gate1.total, f.gate2.total, f.gate3.total]);
    expect([...designs.keys()]).toEqual(["SPD082", "SPD386B", "SPD190"]);
    for (const banned of ["SPD256", "SPD212"]) expect(fs.readdirSync(path.join(PATHS.root, "benchmark/physical-dev"))).not.toContain(banned);
  });

  it("gives every crease adjacency exactly one fold id, with a straight axis of the model's shared length", () => {
    for (const d of designs.values()) {
      const hs = hingesOf(d.model);
      const creases = d.model.adjacency.filter((a) => a.kind === "crease");
      expect(hs.length).toBe(creases.length);
      expect(new Set(hs.map((h) => h.foldId)).size).toBe(hs.length);
      for (const a of creases) expect(hs.filter((h) => h.panels[0] === a.a && h.panels[1] === a.b).length).toBe(1);
      for (const h of hs) {
        expect(h.straightnessPt).toBeLessThanOrEqual(d.model.tolerances.onLinePt);
        expect(Math.abs(h.length - h.modelSharedLength)).toBeLessThan(1);
      }
      expect(hingeGraph(d.model, hs).pieces.every((p) => p.connected && p.loops === 0)).toBe(true);
    }
  });
});

describe("Gate 4A print kits", () => {
  it("draws the frozen cut and score polylines unchanged", () => {
    for (const d of designs.values()) {
      const k = layoutKit(d);
      const { dx, dy } = k.sheet.modelToSheet;
      const lines = d.model.lines.flatMap((l) => l.polylines.map((pl) => ({ score: l.kind.endsWith("crease"), pl })));
      lines.forEach(({ score, pl }, i) => {
        const mk = k.marks[i]!;
        expect(mk.kind).toBe("stroke");
        expect(mk.pts).toEqual(pl.map((p) => ({ x: p.x + dx, y: p.y + dy })));
        expect(mk.kind === "stroke" && !!mk.dash).toBe(score);
      });
    }
  });

  it("puts an id and an up-pointing arrow on every panel and a fold id by every hinge, none touching a line", () => {
    for (const id of DEV_DESIGNS) {
      const m = designs.get(id)!.model;
      const k = layoutKit(designs.get(id)!);
      expect(k.panels.map((p) => p.panel)).toEqual(m.panels.map((p) => p.id));
      for (const p of k.panels) {
        expect(p.arrow, `${id} ${p.panel}`).not.toBeNull();
        expect(p.arrow!.tip.x).toBe(p.arrow!.tail.x);
        expect(p.arrow!.tip.y).toBeGreaterThan(p.arrow!.tail.y);
        const L = p.arrow!.lengthPt;
        expect(boxLineDistance(m, { x: p.arrow!.tail.x - L * 0.2, y: p.arrow!.tail.y, w: L * 0.4, h: L })).toBeGreaterThanOrEqual(PANEL_MARK_CLEARANCE - 1e-6);
        expect(boxLineDistance(m, p.labelBox)).toBeGreaterThanOrEqual(PANEL_MARK_CLEARANCE - 1e-6);
      }
      for (const f of k.folds) expect(boxLineDistance(m, f.labelBox), `${id} ${f.foldId}`).toBeGreaterThanOrEqual(FOLD_LABEL_CLEARANCE - 1e-6);
    }
  });

  it("is deterministic, matches the kit on disk, and fits both paper sizes with exact scale references", () => {
    for (const id of DEV_DESIGNS) {
      const again = buildKit(designs.get(id)!);
      const kit = kits.get(id)!;
      for (const [f, b] of Object.entries(kit.files)) {
        expect(Buffer.from(again.files[f]!).equals(Buffer.from(b))).toBe(true);
        expect(fs.readFileSync(path.join(kitDir(id), f)).equals(typeof b === "string" ? Buffer.from(b, "utf8") : b), `${id}/${f} is stale: run pnpm gate4a`).toBe(true);
      }
      expect(fs.readFileSync(path.join(kitDir(id), "kit-manifest.json"), "utf8")).toBe(stableJson(kit.manifest));
      for (const [f, size] of [["print-letter.pdf", "0 0 612 792"], ["print-a4.pdf", "0 0 595.276 841.89"]] as const) {
        const pdf = (kit.files[f] as Buffer).toString("latin1");
        expect(pdf).toContain(`/MediaBox [${size}]`);
        const xref = Number(/startxref\n(\d+)\n/.exec(pdf)![1]);
        expect(pdf.slice(xref, xref + 4)).toBe("xref");
        [...pdf.slice(xref).matchAll(/^(\d{10}) 00000 n $/gm)].forEach((x, i) => expect(pdf.slice(Number(x[1]), Number(x[1]) + `${i + 1} 0 obj`.length)).toBe(`${i + 1} 0 obj`));
      }
      const m = kit.manifest as { scaleReferences: { squareSidePt: number; barLengthPt: number } };
      expect(m.scaleReferences.squareSidePt).toBe(72);
      expect(m.scaleReferences.barLengthPt).toBeCloseTo((50 / 25.4) * 72, 3);
    }
  });
});

describe("Gate 4A annotation record", () => {
  it("starts with no physical semantics: every fold and panel field unknown, nothing pre-filled", () => {
    for (const id of DEV_DESIGNS) {
      const a = blankAnnotation(manifestOf(id), manifestSha(id));
      expect(isBlankAnnotation(a)).toBe(true);
      for (const f of Object.values(a.folds)) expect(f).toEqual({ folded: "unknown", direction: "unknown", angle: "unknown", customAngleDeg: null, confidence: "unknown", note: null });
      for (const p of Object.values(a.panels)) expect(p).toEqual({ printedFace: "unknown", arrowDirection: "unknown", finalFace: "unknown", note: null });
      expect([a.relations, a.assembly.steps]).toEqual([[], []]);
      const v = validateAnnotation(a, manifestOf(id), manifestSha(id));
      expect(v.errors).toEqual([]);
      expect(v.completeness.ready).toBe(false);
      // The record on disk is either still blank or a valid human record for this exact kit.
      const disk = JSON.parse(fs.readFileSync(path.join(kitDir(id), "annotation.json"), "utf8")) as PhysicalAnnotation;
      expect(validateAnnotation(disk, manifestOf(id), manifestSha(id)).errors).toEqual([]);
    }
  });

  it("refuses unknown ids and invalid values, and warns on contradictions without changing anything", () => {
    const k = manifestOf("SPD082");
    const sha = manifestSha("SPD082");
    const good = blankAnnotation(k, sha);
    const bad = (mutate: (a: PhysicalAnnotation) => void) => {
      const a = structuredClone(good);
      mutate(a);
      return validateAnnotation(a, k, sha);
    };
    expect(bad((a) => ((a.folds as Record<string, unknown>).F99 = a.folds.F01)).errors.join()).toContain("F99");
    expect(bad((a) => ((a.folds.F01 as unknown as Record<string, unknown>).direction = "up")).errors.length).toBe(1);
    expect(bad((a) => Object.assign(a.folds.F01, { angle: "custom", customAngleDeg: 200 })).errors.length).toBe(1);
    expect(bad((a) => a.relations.push({ a: "P01", b: "P01", kind: "glue", outer: null, note: null })).errors.length).toBe(1);
    expect(bad((a) => a.relations.push({ a: "P01", b: "P02", kind: "glue", outer: "a", note: null })).errors.length).toBe(1);
    expect(bad((a) => a.assembly.steps.push({ action: "fold", folds: ["F77"], panels: [], joinType: "none", note: null })).errors.length).toBe(1);
    expect(bad((a) => a.photos.perspective.push("../secret.jpg")).errors.length).toBe(1);
    expect(bad((a) => (a.kit.manifestSha256 = "0".repeat(64))).errors.length).toBe(1);
    const w = bad((a) => {
      Object.assign(a.folds.F01, { folded: "no", direction: "valley" });
      Object.assign(a.folds.F02, { folded: "yes", angle: "0" });
      a.printScale.squareMeasuredMm = 24.0;
    });
    expect(w.errors).toEqual([]);
    expect(w.warnings.length).toBe(3);
  });

  it("is ready for the freeze only when every fold, the scale, the eight photo views and the steps are recorded", () => {
    const k = manifestOf("SPD386B");
    const sha = manifestSha("SPD386B");
    const a = blankAnnotation(k, sha);
    Object.assign(a, { date: "2026-11-03", annotator: { name: "Owner", role: "human designer review" }, material: { stock: "250 gsm card", note: null } });
    a.printScale = { paper: "letter", printedAtActualSize: "yes", squareMeasuredMm: 25.4, barMeasuredMm: 50 };
    for (const f of Object.values(a.folds)) Object.assign(f, { folded: "yes", direction: "mountain", angle: "90", confidence: "physically-established" });
    a.assembly.steps.push({ action: "folded and glued", folds: [], panels: [], joinType: "glue", note: null });
    expect(validateAnnotation(a, k, sha).completeness.missing).toEqual([expect.stringContaining("photos")]);
    for (const s of ["flatBeforeCutting", "cutAndScored", "partlyAssembled", "assembledFront", "assembledBack", "assembledTop", "assembledBottom", "perspective"] as const) a.photos[s].push(`${s}.jpg`);
    const v = validateAnnotation(a, k, sha);
    expect(v.completeness.ready).toBe(true);
    expect(v.completeness.counts.panelsPrintedFaceUnknown).toBe(8);
    a.printScale = { paper: "letter", printedAtActualSize: "no", squareMeasuredMm: 41.28, barMeasuredMm: 79.375 };
    const off = validateAnnotation(a, k, sha);
    expect(off.completeness.ready).toBe(true);
    expect(off.warnings).toEqual([expect.stringContaining("squareMeasuredMm"), expect.stringContaining("barMeasuredMm")]);
    a.printScale.printedAtActualSize = "unknown";
    a.assembly.steps = [];
    const noSteps = validateAnnotation(a, k, sha).completeness;
    expect(noSteps.ready).toBe(true);
    expect(noSteps.counts.steps).toBe(0);
    a.printScale.squareMeasuredMm = null;
    expect(validateAnnotation(a, k, sha).completeness.missing).toEqual(["measured 1-inch square"]);
  });

  it("never changes a kit under an annotation that was started against a different kit", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "gate4a-"));
    const d = designs.get("SPD386B")!;
    const first = writeKit(d, root);
    expect(first.written).toContain("annotation.json");
    expect(writeKit(d, root).written).toEqual([]);
    const file = path.join(root, "SPD386B", "annotation.json");
    const a = JSON.parse(fs.readFileSync(file, "utf8")) as PhysicalAnnotation;
    a.annotator.name = "Owner";
    fs.writeFileSync(file, stableJson(a));
    expect(writeKit(d, root).written).toEqual([]);
    a.kit.manifestSha256 = "0".repeat(64);
    fs.writeFileSync(file, stableJson(a));
    fs.writeFileSync(path.join(root, "SPD386B", "print.svg"), "changed");
    expect(() => writeKit(d, root)).toThrow(KitChangedError);
    expect(fs.readFileSync(path.join(root, "SPD386B", "print.svg"), "utf8")).toBe("changed");
  });
});

describe("Gate 4A makes no model call", () => {
  it("has no network client, credential or model reference in its code, and the review page talks only to its own server", () => {
    const dir = path.join(PATHS.root, "scripts/gate4a");
    for (const f of fs.readdirSync(dir)) {
      const src = fs.readFileSync(path.join(dir, f), "utf8");
      for (const banned of ["node:https", "https.request", "API_KEY", "anthropic", "openai", "gemini", "generativelanguage", "../gate3/evaluate", "../gate3/providers", "../gate3b"]) expect(src.toLowerCase().includes(banned.toLowerCase()), `${f}: ${banned}`).toBe(false);
      if (f.endsWith(".ts")) expect(/\bfetch\(/.test(src), `${f}: fetch`).toBe(false);
      for (const m of src.matchAll(/fetch\(\s*(["'`])(.)/g)) expect(m[2], `${f}: fetch target`).toBe("/");
    }
  });
});

describe("Gate 4A transform engine and consistency checks", () => {
  const d = designs.get("SPD386B")!;
  const hinges = hingesOf(d.model);
  const record = (fold: Partial<PhysicalAnnotation["folds"][string]>) => {
    const a = blankAnnotation(manifestOf("SPD386B"), manifestSha("SPD386B"));
    for (const f of Object.values(a.folds)) Object.assign(f, { folded: "yes", direction: "valley", angle: "90" }, fold);
    return a;
  };
  const relative = (t: TransformResult, p: string, q: string) => {
    const A = t.panels.find((x) => x.panel === p)!.transform!;
    const B = t.panels.find((x) => x.panel === q)!.transform!;
    // A⁻¹·B, as a matrix and a translation.
    const Rt = [0, 1, 2].map((i) => [A.R[0][i], A.R[1][i], A.R[2][i]] as V3);
    const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => dot(Rt[i]!, [B.R[0][j], B.R[1][j], B.R[2][j]])));
    const tt = [0, 1, 2].map((i) => dot(Rt[i]!, [B.t[0] - A.t[0], B.t[1] - A.t[1], B.t[2] - A.t[2]]));
    return [...R.flat(), ...tt];
  };

  it("turns a valley toward the viewer of the printed face and a mountain away, keeping every hinge joined", () => {
    for (const [direction, sign] of [["valley", 1], ["mountain", -1]] as const) {
      const t = foldStructure(d.model, hinges, record({ direction }), "P05");
      expect(t.failures).toEqual([]);
      const child = t.panels.find((p) => p.panel === "P03")!;
      expect(Math.sign(child.centroid![2])).toBe(sign);
      expect(t.hinges.every((h) => h.gapPt !== null && h.gapPt < HINGE_TOL)).toBe(true);
    }
  });

  it("gives the same relative positions whichever panel is the reference", () => {
    const a = record({});
    a.folds.F03!.direction = "mountain";
    a.folds.F06!.angle = "45";
    const one = foldStructure(d.model, hinges, a, "P05");
    const two = foldStructure(d.model, hinges, a, "P06");
    for (const [p, q] of [["P01", "P08"], ["P03", "P06"], ["P02", "P04"]]) relative(one, p!, q!).forEach((v, i) => expect(v).toBeCloseTo(relative(two, p!, q!)[i]!, 9));
  });

  it("leaves panels beyond an unknown fold unknown, naming that fold, and fills nothing in", () => {
    const a = record({});
    a.folds.F04 = { folded: "unknown", direction: "unknown", angle: "unknown", customAngleDeg: null, confidence: "unknown", note: null };
    const t = foldStructure(d.model, hinges, a, "P05");
    const p = t.panels.find((x) => x.panel === "P06")!;
    expect(p.status).toBe("unknown");
    expect(p.blockedBy).toBe("F04");
    expect(p.transform).toBeUndefined();
    expect(t.panels.find((x) => x.panel === "P08")!.blockedBy).toBe("F04");
    expect(t.panels.find((x) => x.panel === "P01")!.status).toBe("computed");
  });

  it("flags panels that pass through each other, and coplanar arrows that disagree", () => {
    // Folding every SPD386B hinge flat back (180°) stacks the strip on itself: contact, not crossing.
    const flat = foldStructure(d.model, hinges, record({ angle: "180" }), "P05");
    expect(runChecks(d.model, hinges, flat, record({ angle: "180" })).results.filter((r) => r.status === "fail")).toEqual([]);
    // Turning P05 and P02 inward by 135° each about the narrow P04 makes them cut through each other.
    const crossing = record({ folded: "no", angle: "0" });
    for (const id of ["F07", "F03"]) Object.assign(crossing.folds[id]!, { folded: "yes", direction: "valley", angle: "135" });
    const c = runChecks(d.model, hinges, foldStructure(d.model, hinges, crossing, "P04"), crossing);
    expect(c.results.filter((r) => r.status === "fail").map((r) => r.subject)).toContain("P02/P05");
    // Two panels joined by a flat fold carry their arrows the same way.
    const k190 = designs.get("SPD190")!;
    const a = blankAnnotation(manifestOf("SPD190"), manifestSha("SPD190"));
    for (const f of Object.values(a.folds)) Object.assign(f, { folded: "no", angle: "0" });
    Object.assign(a.panels.P17!, { printedFace: "exterior", finalFace: "bottom" });
    Object.assign(a.panels.P22!, { printedFace: "exterior", finalFace: "front" });
    const t = foldStructure(k190.model, hingesOf(k190.model), a);
    expect(t.failures).toEqual([]);
    expect(t.panels.every((p) => Math.abs(p.normal![2] - 1) < 1e-12)).toBe(true);
  });

  it("draws a side profile only for a structure whose hinges are all parallel", () => {
    expect(commonHingeAxis(hinges)).not.toBeNull();
    for (const id of ["SPD082", "SPD190"] as const) expect(commonHingeAxis(hingesOf(designs.get(id)!.model)), id).toBeNull();
    const a = record({});
    const t = foldStructure(d.model, hinges, a);
    expect(foldViewsSvg(t, runChecks(d.model, hinges, t, a).frame, commonHingeAxis(hinges))).toContain("side profile");
  });

  it("matches the folded results on disk to the current records", () => {
    for (const id of DEV_DESIGNS) {
      const file = path.join(kitDir(id), "fold-result.json");
      if (!fs.existsSync(file)) continue;
      const r = JSON.parse(fs.readFileSync(file, "utf8")) as { inputs: { annotationSha256: string } };
      expect(r.inputs.annotationSha256, `${id}: run pnpm gate4a:fold`).toBe(sha256(fs.readFileSync(path.join(kitDir(id), "annotation.json"))));
    }
  });
});

describe("Gate 4A oracles and task candidates", () => {
  const ctxOf = (id: (typeof DEV_DESIGNS)[number], a?: PhysicalAnnotation): OracleContext => {
    const k = designs.get(id)!;
    const rec = a ?? (JSON.parse(fs.readFileSync(path.join(kitDir(id), "annotation.json"), "utf8")) as PhysicalAnnotation);
    const hs = hingesOf(k.model);
    const t = foldStructure(k.model, hs, rec);
    return { designId: id, model: k.model, hinges: hs, t, a: rec, checks: runChecks(k.model, hs, t, rec), accepted: loadAcceptedLimits() };
  };

  it("answers unknown, never a guess, when the folds are unknown", () => {
    const ctx = ctxOf("SPD082", blankAnnotation(manifestOf("SPD082"), manifestSha("SPD082")));
    for (const p of ctx.t.panels) {
      if (p.status === "computed") continue;
      expect(finalOrientation(ctx, p.panel).value).toBe("unknown");
      expect(printedFace(ctx, p.panel).value).toBe("unknown");
      expect(finalFace(ctx, p.panel).value).toBe("unknown");
    }
    expect(taskCandidates(ctx).candidates).toEqual([]);
  });

  it("turns the answer a quarter step for each quarter turn of the artwork, and a panel matches itself", () => {
    const ctx = ctxOf("SPD190");
    const order = ["up", "right", "down", "left"];
    for (const p of ctx.t.panels) {
      const base = finalOrientation(ctx, p.panel, 0).value;
      if (base === "unknown") continue;
      ([90, 180, 270] as const).forEach((r) => expect(finalOrientation(ctx, p.panel, r).value, `${p.panel} ${r}`).toBe(order[(order.indexOf(base) + r / 90) % 4]));
      expect(relativeOrientation(ctx, p.panel, p.panel).value).toBe(0);
    }
  });

  it("closes the gate on an inconsistency the owner has not accepted", () => {
    const a = JSON.parse(fs.readFileSync(path.join(kitDir("SPD082"), "annotation.json"), "utf8")) as PhysicalAnnotation;
    expect(oracleGate(ctxOf("SPD082", a)).open).toBe(true);
    const wrong = finalOrientation(ctxOf("SPD082", a), "P11").value === "left" ? "right" : "left";
    a.panels.P11!.arrowDirection = wrong;
    const g = oracleGate(ctxOf("SPD082", a));
    expect(g.open).toBe(false);
    expect(g.blockers.some((b) => b.startsWith("C7 inconsistent P11"))).toBe(true);
    expect(oracleGate({ ...ctxOf("SPD082"), accepted: [] }).open).toBe(false);
  });

  it("gives every candidate a known gold answer that its oracle call reproduces", () => {
    for (const id of DEV_DESIGNS) {
      const ctx = ctxOf(id);
      const { candidates, types } = taskCandidates(ctx);
      expect(types.length).toBeLessThanOrEqual(3);
      expect(new Set(candidates.map((c) => c.id)).size).toBe(candidates.length);
      for (const c of candidates) {
        expect(c.choices).toContain(c.gold);
        const call = c.oracle[0]!.call;
        const m = /^(\w+)\(([^)]*)\)$/.exec(call)!;
        const args = m[2]!.split(", ");
        const v =
          m[1] === "finalOrientation" ? finalOrientation(ctx, args[0]!, Number(args[1]) as 0).value
          : m[1] === "finalAdjacent" ? (finalAdjacent(ctx, args[0]!, args[1]!).value === true ? "yes" : "no")
          : m[1] === "printedFace" ? ({ exterior: "outside", interior: "inside" } as Record<string, string>)[printedFace(ctx, args[0]!).value]
          : finalFace(ctx, args[0]!).value;
        expect(v, `${c.id}: ${call}`).toBe(c.gold);
      }
    }
  });

  it("spreads orientation answers so no single guess scores full marks", () => {
    for (const id of DEV_DESIGNS) {
      const golds = taskCandidates(ctxOf(id)).candidates.filter((c) => c.type === "orientation").map((c) => c.gold);
      if (golds.length < 2) continue;
      const most = Math.max(...["up", "right", "down", "left"].map((d) => golds.filter((g) => g === d).length));
      expect(most, `${id}: ${golds.join(" ")}`).toBeLessThanOrEqual(Math.ceil(golds.length / 4));
    }
  });

  it("matches the oracle answers on disk to the current records", () => {
    for (const id of DEV_DESIGNS) {
      const file = path.join(kitDir(id), "oracle-answers.json");
      if (!fs.existsSync(file)) continue;
      const r = JSON.parse(fs.readFileSync(file, "utf8")) as { inputs: { annotationSha256: string } };
      expect(r.inputs.annotationSha256, `${id}: run pnpm gate4a:oracles`).toBe(sha256(fs.readFileSync(path.join(kitDir(id), "annotation.json"))));
    }
  });
});

describe("Gate 4A freeze (Part 10)", () => {
  it("builds the same freeze twice, hashing the records, kits, photos, results and code", () => {
    const text = buildGate4aFreeze();
    expect(buildGate4aFreeze()).toBe(text);
    const f = JSON.parse(text) as { files: { path: string }[]; structures: { designId: string; annotation: { status: string } }[]; ownerApproval: { statement: string } };
    const paths = f.files.map((x) => x.path);
    for (const id of DEV_DESIGNS)
      for (const name of ["annotation.json", "saves.log", "kit-manifest.json", "fold-result.json", "oracle-answers.json"]) expect(paths).toContain(`benchmark/physical-dev/${id}/${name}`);
    expect(paths).toContain("scripts/gate4a/oracles.ts");
    expect(paths).not.toContain("benchmark/physical-dev/gate4a-freeze.json");
    expect(f.structures.every((s) => s.annotation.status === "complete")).toBe(true);
    expect(f.ownerApproval.statement).toBe("Reviewed, freeze it");
  });

  it("matches the freeze on disk, when there is one, and then refuses further writes", () => {
    if (!isGate4aFrozen()) return;
    const v = verifyGate4aFreeze()!;
    expect(v.mismatches).toEqual([]);
    expect(fs.readFileSync(GATE4A_FREEZE_FILE, "utf8")).toBe(buildGate4aFreeze());
    expect(() => refuseIfGate4aFrozen()).toThrow(/frozen/);
  });
});
