/**
 * Gate 5 Step 5: determinacy. A candidate's answer is proven only when two things hold:
 *  - every fold on the path from the viewing anchors to the target is owner-confirmed with a known side and angle;
 *  - an exhaustive search finds no other assembly that fits the model-facing information and gives a different
 *    direction.
 *
 * The search tries every combination of flat, mountain or valley at 90° or 180° (plus the confirmed angle, either
 * way) on every fold of the object's shell and the target's path. It keeps the combinations that satisfy the
 * structure's stated assembly sentence and the two named anchors, as tests on the folded geometry. The record is
 * not used to filter: it must simply turn out to be one of the survivors. No model is queried.
 */
import fs from "node:fs";
import path from "node:path";
import { sha256 } from "@dielinebench/corpus-analyzer";
import { validateAnnotation, type KitManifest, type PhysicalAnnotation } from "../gate4a/annotation";
import { ARROW_DOMINANCE, EDGE_MEET_TOL, runChecks, viewDirection, type ObjectFrame } from "../gate4a/checks";
import { hingesOf, type Hinge } from "../gate4a/hinges";
import { finalOrientation, oracleGate, type ArtworkRotation, type Direction, type OracleContext } from "../gate4a/oracles";
import { add, apply, cross, dot, foldStructure, norm, polygonCentroid, scale, sub, unit, type PanelPose, type TransformResult, type V3 } from "../gate4a/transform";
import { heldoutKitDir, loadHeldoutDesigns, type HeldoutDesignId } from "./common";
import { foldWithLoops, rigidHinges } from "./fold";
import { proposalFor } from "./proposals";

export const DETERMINACY_SCHEMA = "dielinebench.gate5.determinacy/1";
const ROTATIONS: ArtworkRotation[] = [0, 90, 180, 270];
const FACE_TOL = 4.5;
/** An inner panel "hangs down inside" when its middle is at least this share of the wall height below the rim. */
const HANG_FRACTION = 0.25;

export type View = "outside" | "below" | "inside";
export interface StructureRule {
  designId: HeldoutDesignId;
  /** Exact model-facing sentence, identical for every task of the structure. */
  assembly: string;
  /** The two named anchors of every task: the panel on top or underneath, and the panel facing the viewer. */
  anchors: { vertical: { panel: string; face: "top" | "bottom" }; front: string };
  /** Panels the sentence makes the outer shell: printed side out, each a supporting plane of the shell. */
  shell: string[];
  /** Folds of the shell, always searched. */
  shellFolds: string[];
  /** Two free edges the sentence says must meet (a closed tube), as sheet points on each panel. */
  closure?: { panel: string; points: [number, number][] }[];
  /** Panels the sentence says hang down inside, with the fold that carries each. */
  inner: Record<string, string>;
  /** Candidate targets and how each is viewed. */
  candidates: Record<string, View>;
}

export function structureRule(id: HeldoutDesignId, hinges: readonly Hinge[]): StructureRule {
  const axis = (f: string) => hinges.find((h) => h.foldId === f)!.axis.map((p) => [p.x, p.y] as [number, number]);
  if (id === "SPD134")
    return {
      designId: id,
      assembly: "The finished object is a closed rectangular box with the printed side on the outside.",
      anchors: { vertical: { panel: "P12", face: "top" }, front: "P06" },
      shell: ["P02", "P06", "P07", "P13", "P12"],
      shellFolds: ["F02", "F04", "F06", "F07B"],
      // The free top edge of P02 meets the fold of the small flap at the bottom of P13: the sides close into a tube.
      closure: [{ panel: "P02", points: [[193.3, 453.1], [240.8, 453.1]] }, { panel: "P13", points: axis("F10") }],
      inner: {},
      candidates: { P02: "outside", P05: "below", P07: "outside", P13: "outside", P14: "below" },
    };
  return {
    designId: id,
    assembly: "The finished object is an open-top tray. The printed side is on the outside of its base and four walls. Any panel beyond a wall folds over that wall's top edge and goes down inside the tray.",
    anchors: { vertical: { panel: "P12", face: "bottom" }, front: "P23" },
    shell: ["P12", "P05", "P13", "P15", "P23"],
    shellFolds: ["F07", "F16", "F12C", "F13C"],
    inner: { P04: "F04", P14: "F10", P16: "F11", P24: "F19" },
    candidates: { P04: "inside", P05: "outside", P13: "outside", P14: "inside", P15: "outside", P16: "inside", P24: "inside" },
  };
}

export interface HeldoutContext extends OracleContext {
  designId: HeldoutDesignId;
  rule: StructureRule;
  allHinges: Hinge[];
  recordSha256: string;
  manifestSha256: string;
}

/** The folded record of one structure. Refuses a record saved for an older wording of the proposal, or with errors. */
export function heldoutContext(id: HeldoutDesignId, root?: string): HeldoutContext {
  const d = loadHeldoutDesigns().get(id)!;
  const dir = heldoutKitDir(id, root);
  const mBuf = fs.readFileSync(path.join(dir, "kit-manifest.json"));
  const rBuf = fs.readFileSync(path.join(dir, "annotation.json"));
  const a = JSON.parse(rBuf.toString("utf8")) as PhysicalAnnotation;
  const v = validateAnnotation(a, JSON.parse(mBuf.toString("utf8")) as KitManifest, sha256(mBuf));
  if (v.errors.length) throw new Error(`${id}: the record has errors: ${v.errors.join("; ")}`);
  const p = proposalFor(id, d.model);
  const want = `Proposal v${p.version}. Answers: ${p.statements.map((s) => `${s.id} yes`).join(", ")}.`;
  const legacy = `Answers: ${p.statements.map((s) => `${s.id} yes`).join(", ")}.`;
  if (a.notes !== want && !(p.version === 1 && a.notes === legacy)) throw new Error(`${id}: the record is not an all-yes answer to proposal v${p.version} (notes: ${a.notes})`);
  const allHinges = hingesOf(d.model);
  const hinges = rigidHinges(allHinges);
  const t = foldWithLoops(d.model, allHinges, a);
  const checks = runChecks(d.model, hinges, t, a);
  return { designId: id, model: d.model, hinges, t, a, checks, accepted: [], rule: structureRule(id, allHinges), allHinges, recordSha256: sha256(rBuf), manifestSha256: sha256(mBuf) };
}

/** Folds on the hinge path between two panels, over confirmed rigid hinges only; null if there is none. */
export function hingePath(ctx: HeldoutContext, from: string, to: string): string[] | null {
  const known = ctx.hinges.filter((h) => ctx.a.folds[h.foldId]?.folded === "yes" && ctx.a.folds[h.foldId]?.direction !== "unknown");
  const seen = new Map<string, string[]>([[from, []]]);
  const queue = [from];
  while (queue.length) {
    const p = queue.shift()!;
    if (p === to) return seen.get(p)!;
    for (const h of known) {
      if (!h.panels.includes(p)) continue;
      const q = h.panels[0] === p ? h.panels[1] : h.panels[0];
      if (seen.has(q)) continue;
      seen.set(q, [...seen.get(p)!, h.foldId]);
      queue.push(q);
    }
  }
  return null;
}

interface Option {
  label: string;
  set: Partial<PhysicalAnnotation["folds"][string]>;
}
const opt = (dir: "mountain" | "valley", deg: number): Option => {
  const std = deg === 90 || deg === 180;
  return { label: `${dir === "mountain" ? "M" : "V"}${deg}`, set: { folded: "yes", direction: dir, angle: (std ? String(deg) : "custom") as "90", customAngleDeg: std ? null : deg } };
};
const FLAT: Option = { label: "flat", set: { folded: "no", direction: "unknown", angle: "0", customAngleDeg: null } };

function optionsFor(ctx: HeldoutContext, fold: string): Option[] {
  const out = [FLAT, opt("mountain", 90), opt("valley", 90), opt("mountain", 180), opt("valley", 180)];
  const custom = ctx.a.folds[fold]?.customAngleDeg;
  if (custom != null) out.push(opt("mountain", custom), opt("valley", custom));
  return out;
}

/** Outward printed normal of the shell's named anchors gives the object frame of one assembly; null if they do not make one. */
function frameOf(rule: StructureRule, pose: Map<string, PanelPose>): NonNullable<ObjectFrame["full"]> | null {
  const v = pose.get(rule.anchors.vertical.panel)?.normal;
  const f = pose.get(rule.anchors.front)?.normal;
  if (!v || !f) return null;
  const up = rule.anchors.vertical.face === "top" ? v : scale(v, -1);
  if (Math.abs(dot(up, f)) > Math.sin((10 * Math.PI) / 180)) return null;
  const forward = unit(sub(f, scale(up, dot(f, up))));
  return { up, forward, right: cross(up, forward) };
}

/** Does this assembly satisfy the structure's assembly sentence? Geometry only; the record is not consulted. */
function fitsSentence(ctx: HeldoutContext, t: TransformResult, target: string, view: View): boolean {
  const rule = ctx.rule;
  const pose = new Map(t.panels.filter((p) => p.status === "computed").map((p) => [p.panel, p]));
  const shell = rule.shell.map((id) => pose.get(id));
  if (shell.some((p) => !p)) return false;
  const verts = shell.flatMap((p) => p!.vertices!);
  // Printed side out: every shell panel is a supporting plane of the shell, with its printed normal pointing away.
  for (const p of shell) for (const v of verts) if (dot(sub(v, p!.centroid!), p!.normal!) > FACE_TOL) return false;
  // Faces of a box or tray are distinct: no two shell panels face the same way.
  for (let i = 0; i < shell.length; i++) for (let j = i + 1; j < shell.length; j++) if (dot(shell[i]!.normal!, shell[j]!.normal!) > 0.9) return false;
  for (const p of shell) {
    const out = scale(verts.reduce((s, v) => add(s, v), [0, 0, 0] as V3), 1 / verts.length);
    if (dot(sub(p!.centroid!, out), p!.normal!) < FACE_TOL) return false;
  }
  if (rule.closure) {
    const [a, b] = rule.closure;
    const pts = (c: { panel: string; points: [number, number][] }) => c.points.map(([x, y]) => apply(pose.get(c.panel)!.transform!, [x, y, 0]));
    const [pa, pb] = [pts(a!), pts(b!)];
    const near = pa.every((p) => pb.some((q) => norm(sub(p, q)) <= 2 * EDGE_MEET_TOL));
    if (!near) return false;
  }
  const tp = pose.get(target);
  if (!tp) return false;
  if (view === "below") {
    // A closing flap of the closed box: it lies across the end of the tube, inside the box's outline.
    const base = rule.anchors.vertical.panel;
    if (dot(tp.normal!, pose.get(base)!.normal!) > -0.9) return false;
  }
  if (rule.inner[target]) {
    // Over the top edge and down inside: within the tray's outline, below the rim, and not out past any wall.
    const base = pose.get(rule.anchors.vertical.panel)!;
    const up = scale(base.normal!, -1);
    const h = (v: V3) => dot(sub(v, base.centroid!), up);
    const rim = Math.max(...verts.map(h));
    if (h(tp.centroid!) > rim * (1 - HANG_FRACTION)) return false;
    for (const w of rule.shell) {
      const p = pose.get(w)!;
      for (const v of tp.vertices!) if (dot(sub(v, p.centroid!), p.normal!) > FACE_TOL) return false;
    }
  }
  return true;
}

export interface Determinacy {
  designId: string;
  panel: string;
  view: View;
  status: "proven" | "not-proven";
  reasons: string[];
  path: string[];
  searched: { folds: string[]; combinations: number; survivors: number };
  /** rotation → the single direction found (or every direction found, when not proven). */
  directions: Record<string, Direction[]>;
  survivors: string[];
  recordAmongSurvivors: boolean;
  /** Share of the fold-sign flip check: the answer if every fold were reversed (printed side in), for the evidence only. */
  gold: Record<string, Direction | "unknown">;
}

export function proveDeterminacy(ctx: HeldoutContext, panel: string): Determinacy {
  const rule = ctx.rule;
  const view = rule.candidates[panel]!;
  const anchor = rule.anchors.vertical.panel;
  const reasons: string[] = [];
  const gate = oracleGate(ctx);
  if (!gate.open) reasons.push(`the record's checks are not clean: ${gate.blockers.join("; ")}`);
  const pathFolds = hingePath(ctx, anchor, panel);
  if (!pathFolds) reasons.push(`no confirmed fold path from ${anchor} to ${panel}`);
  const folds = [...new Set([...rule.shellFolds, ...(pathFolds ?? [])])];
  const trees = ctx.hinges.filter((h) => folds.includes(h.foldId));
  const options = folds.map((f) => optionsFor(ctx, f));
  const total = options.reduce((n, o) => n * o.length, 1);
  const directions: Record<string, Set<Direction>> = Object.fromEntries(ROTATIONS.map((r) => [r, new Set<Direction>()]));
  const survivors: string[] = [];
  const recordCode = folds.map((f) => { const r = ctx.a.folds[f]!; return `${f}=${r.direction === "mountain" ? "M" : "V"}${r.angle === "custom" ? r.customAngleDeg : r.angle}`; }).join(" ");
  const a: PhysicalAnnotation = JSON.parse(JSON.stringify(ctx.a));
  for (let n = 0; n < total; n++) {
    let k = n;
    const code: string[] = [];
    folds.forEach((f, i) => {
      const o = options[i]![k % options[i]!.length]!;
      k = Math.floor(k / options[i]!.length);
      Object.assign(a.folds[f]!, o.set);
      code.push(`${f}=${o.label}`);
    });
    const t = foldStructure(ctx.model, trees, a, anchor);
    if (!fitsSentence(ctx, t, panel, view)) continue;
    const pose = new Map(t.panels.filter((p) => p.status === "computed").map((p) => [p.panel, p]));
    const full = frameOf(rule, pose);
    if (!full) continue;
    survivors.push(code.join(" "));
    const tp = pose.get(panel)!;
    for (const r of ROTATIONS) {
      const c = Math.cos((r * Math.PI) / 180);
      const s = Math.sin((r * Math.PI) / 180);
      const { dir, score } = viewDirection(tp, full, add(scale(tp.yAxis!, c), scale(tp.xAxis!, s)));
      if (score < ARROW_DOMINANCE) reasons.push(`${code.join(" ")}: the artwork is diagonal`);
      directions[r]!.add(dir);
    }
  }
  const recordAmongSurvivors = survivors.includes(recordCode);
  if (!recordAmongSurvivors) reasons.push(`the confirmed folds (${recordCode}) do not fit the assembly sentence`);
  if (!survivors.length) reasons.push("no assembly fits the sentence");
  for (const r of ROTATIONS) if (directions[r]!.size > 1) reasons.push(`artwork at ${r}°: valid assemblies disagree (${[...directions[r]!].join(", ")})`);
  const gold = Object.fromEntries(ROTATIONS.map((r) => [r, finalOrientation(ctx, panel, r).value])) as Determinacy["gold"];
  for (const r of ROTATIONS) if (gold[r] === "unknown" || (directions[r]!.size === 1 && !directions[r]!.has(gold[r] as Direction))) reasons.push(`artwork at ${r}°: the record gives ${gold[r]}, the search ${[...directions[r]!].join(", ")}`);
  return {
    designId: ctx.designId,
    panel,
    view,
    status: reasons.length ? "not-proven" : "proven",
    reasons: [...new Set(reasons)].slice(0, 12),
    path: pathFolds ?? [],
    searched: { folds, combinations: total, survivors: survivors.length },
    directions: Object.fromEntries(ROTATIONS.map((r) => [r, [...directions[r]!]])),
    survivors: survivors.slice(0, 12),
    recordAmongSurvivors,
    gold,
  };
}

export const flatCentre = (ctx: HeldoutContext, panel: string) => polygonCentroid(ctx.model.panels.find((p) => p.id === panel)!.outer);
