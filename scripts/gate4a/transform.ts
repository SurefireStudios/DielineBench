/**
 * Gate 4A Part 4: the transform engine. It folds the frozen panel polygons by the human fold records.
 *
 * The flat sheet lies in z = 0 in EPS x/y (points); the printed face normal is +z. A valley turns the child
 * panel toward +z by the recorded angle (the printed faces come together), a mountain turns it by −θ. Angles
 * are used exactly as recorded: never snapped, smoothed or optimised. A panel whose hinge path contains an
 * unknown fold is reported unknown with that fold; nothing is filled in. Engine faults (a hinge that does not
 * stay joined, a non-rigid rotation) are FAILs that are surfaced, never repaired.
 */
import type { Point } from "@dielinebench/eps-parser";
import type { OracleModel } from "@dielinebench/oracles";
import type { PhysicalAnnotation } from "./annotation";
import type { Hinge } from "./hinges";

export const ENGINE_SCHEMA = "dielinebench.gate4a.transform/1";
export const HINGE_TOL = 0.01;
export const RIGID_TOL = 1e-9;
export const STRAIGHT_TOL = 1.5;

export type V3 = [number, number, number];
/** Rigid transform x' = R·x + t; R row-major. */
export interface Rigid {
  R: [V3, V3, V3];
  t: V3;
}

export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: V3, s: number): V3 => [a[0] * s, a[1] * s, a[2] * s];
export const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a: V3): V3 => scale(a, 1 / norm(a));
const mulMV = (R: Rigid["R"], v: V3): V3 => [dot(R[0], v), dot(R[1], v), dot(R[2], v)];
const mulMM = (A: Rigid["R"], B: Rigid["R"]): Rigid["R"] => {
  const col = (j: number): V3 => [B[0][j], B[1][j], B[2][j]];
  return [0, 1, 2].map((i) => [dot(A[i]!, col(0)), dot(A[i]!, col(1)), dot(A[i]!, col(2))]) as Rigid["R"];
};
export const apply = (T: Rigid, p: V3): V3 => add(mulMV(T.R, p), T.t);
export const rotateVec = (T: Rigid, v: V3): V3 => mulMV(T.R, v);
/** A ∘ B: first B, then A. */
export const compose = (A: Rigid, B: Rigid): Rigid => ({ R: mulMM(A.R, B.R), t: add(mulMV(A.R, B.t), A.t) });
export const IDENTITY: Rigid = { R: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], t: [0, 0, 0] };
const p3 = (p: Point): V3 => [p.x, p.y, 0];

/** Rotation by θ (radians, right-hand rule) about the line through `o` with unit direction `a` (Rodrigues). */
export function rotationAbout(o: V3, a: V3, theta: number): Rigid {
  const [x, y, z] = a;
  const c = Math.cos(theta);
  const s = Math.sin(theta);
  const C = 1 - c;
  const R: Rigid["R"] = [
    [c + x * x * C, x * y * C - z * s, x * z * C + y * s],
    [y * x * C + z * s, c + y * y * C, y * z * C - x * s],
    [z * x * C - y * s, z * y * C + x * s, c + z * z * C],
  ];
  return { R, t: sub(o, mulMV(R, o)) };
}

/** Largest deviation of R from orthonormality, and its determinant. */
export function rigidity(T: Rigid): { orthoError: number; det: number } {
  const R = T.R;
  let e = 0;
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) e = Math.max(e, Math.abs(dot(R[i]!, R[j]!) - (i === j ? 1 : 0)));
  return { orthoError: e, det: dot(R[0], cross(R[1], R[2])) };
}

/** Area centroid of a simple polygon in the flat sheet. */
export function polygonCentroid(ring: readonly Point[]): Point {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!;
    const q = ring[(i + 1) % ring.length]!;
    const w = p.x * q.y - q.x * p.y;
    a += w;
    cx += (p.x + q.x) * w;
    cy += (p.y + q.y) * w;
  }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}

/** Signed hinge angle in radians from one fold record, or null when the record leaves it unknown. */
export function hingeAngle(f: PhysicalAnnotation["folds"][string]): { theta: number } | null {
  if (f.folded === "no") return { theta: 0 };
  if (f.folded !== "yes" || f.direction === "unknown" || f.angle === "unknown") return null;
  const deg = f.angle === "custom" ? f.customAngleDeg : Number(f.angle);
  if (deg === null || !Number.isFinite(deg)) return null;
  return { theta: ((f.direction === "valley" ? 1 : -1) * deg * Math.PI) / 180 };
}

export interface PanelPose {
  panel: string;
  status: "computed" | "unknown";
  /** For unknown panels: the first fold on the path from the reference panel whose record is unknown. */
  blockedBy?: string;
  /** Hinge path from the reference panel. */
  path: string[];
  transform?: Rigid;
  /** Printed-face normal R·ẑ, and the panel's sheet axes R·x̂ and R·ŷ (ŷ is the printed arrow direction). */
  normal?: V3;
  xAxis?: V3;
  yAxis?: V3;
  vertices?: V3[];
  centroid?: V3;
  areaPt2: number;
}

export interface HingeResult {
  foldId: string;
  panels: [string, string];
  parent: string;
  child: string;
  thetaDeg: number | null;
  /** Largest distance between the hinge endpoints as carried by the two panels (C1). */
  gapPt: number | null;
  straightnessPt: number;
}

export interface TransformResult {
  schemaVersion: typeof ENGINE_SCHEMA;
  designId: string;
  referencePanel: string;
  referenceRule: string;
  panels: PanelPose[];
  hinges: HingeResult[];
  /** Engine FAILs (C1, C2, hinge straightness). Never repaired. */
  failures: string[];
}

/**
 * The reference panel is fixed at the identity: the single panel recorded as "bottom", otherwise the panel with
 * the largest area (ties: lowest id). It changes no relative result.
 */
export function referencePanel(m: OracleModel, a: PhysicalAnnotation): { panel: string; rule: string } {
  const bottoms = Object.entries(a.panels).filter(([, p]) => p.finalFace === "bottom").map(([id]) => id);
  if (bottoms.length === 1) return { panel: bottoms[0]!, rule: "the single panel recorded as bottom" };
  const largest = [...m.panels].sort((p, q) => q.area - p.area || p.id.localeCompare(q.id))[0]!;
  return { panel: largest.id, rule: bottoms.length > 1 ? `largest panel (${bottoms.length} panels are recorded as bottom)` : "largest panel (no panel is recorded as bottom)" };
}

export function foldStructure(m: OracleModel, hingeList: readonly Hinge[], a: PhysicalAnnotation, reference?: string): TransformResult {
  const ref = reference ? { panel: reference, rule: "given" } : referencePanel(m, a);
  const panelById = new Map(m.panels.map((p) => [p.id, p]));
  const failures: string[] = [];
  const poses = new Map<string, PanelPose>();
  const hinges: HingeResult[] = [];
  const pieceOf = panelById.get(ref.panel)?.piece;
  if (!pieceOf) throw new Error(`${m.designId}: reference panel ${ref.panel} is not a panel`);
  if (m.pieces.length !== 1) failures.push(`${m.designId} has ${m.pieces.length} pieces; only single-piece structures are folded`);

  const setPose = (id: string, T: Rigid | null, path: string[], blockedBy?: string) => {
    const p = panelById.get(id)!;
    if (!T) {
      poses.set(id, { panel: id, status: "unknown", blockedBy, path, areaPt2: p.area });
      return;
    }
    const c = polygonCentroid(p.outer);
    poses.set(id, {
      panel: id,
      status: "computed",
      path,
      transform: T,
      normal: rotateVec(T, [0, 0, 1]),
      xAxis: rotateVec(T, [1, 0, 0]),
      yAxis: rotateVec(T, [0, 1, 0]),
      vertices: p.outer.map((q) => apply(T, p3(q))),
      centroid: apply(T, p3(c)),
      areaPt2: p.area,
    });
  };

  // Breadth-first over the hinge tree from the reference panel. Each hinge is used once, from parent to child.
  setPose(ref.panel, IDENTITY, []);
  const state = new Map<string, { T: Rigid | null; path: string[]; blockedBy?: string }>([[ref.panel, { T: IDENTITY, path: [] }]]);
  const queue = [ref.panel];
  const used = new Set<string>();
  while (queue.length) {
    const parent = queue.shift()!;
    const ps = state.get(parent)!;
    for (const h of hingeList) {
      if (used.has(h.foldId) || !h.panels.includes(parent)) continue;
      const child = h.panels[0] === parent ? h.panels[1] : h.panels[0];
      used.add(h.foldId);
      if (state.has(child)) {
        failures.push(`${h.foldId} closes a hinge loop; loops are not supported`);
        continue;
      }
      const rec = a.folds[h.foldId];
      const ang = rec ? hingeAngle(rec) : null;
      const o = p3(h.axis[0]);
      const dir = unit(sub(p3(h.axis[1]), o));
      // u: in-plane unit vector perpendicular to the axis, pointing from the axis into the child panel.
      let u: V3 = [-dir[1], dir[0], 0];
      if (dot(sub(p3(panelById.get(child)!.interiorPoint), o), u) < 0) u = scale(u, -1);
      const axisDir = cross(u, [0, 0, 1]);
      const path = [...ps.path, h.foldId];
      let T: Rigid | null = null;
      let blockedBy = ps.blockedBy;
      if (ps.T && ang) T = compose(ps.T, rotationAbout(o, axisDir, ang.theta));
      else if (ps.T && !ang) blockedBy = h.foldId;
      state.set(child, { T, path, blockedBy });
      setPose(child, T, path, blockedBy);
      let gap: number | null = null;
      if (ps.T && T) gap = Math.max(...h.axis.map((q) => norm(sub(apply(ps.T!, p3(q)), apply(T!, p3(q))))));
      if (gap !== null && gap > HINGE_TOL) failures.push(`C1: ${h.foldId} hinge endpoints separate by ${gap.toFixed(4)} pt after folding`);
      if (h.straightnessPt > STRAIGHT_TOL) failures.push(`${h.foldId}: hinge is ${h.straightnessPt} pt off straight (limit ${STRAIGHT_TOL} pt)`);
      hinges.push({ foldId: h.foldId, panels: h.panels, parent, child, thetaDeg: ang ? (ang.theta * 180) / Math.PI : null, gapPt: gap, straightnessPt: h.straightnessPt });
      queue.push(child);
    }
  }
  for (const p of m.panels) if (!poses.has(p.id)) failures.push(`${p.id} is not reachable from ${ref.panel} through hinges`);
  for (const p of poses.values()) {
    if (!p.transform) continue;
    const r = rigidity(p.transform);
    if (r.orthoError > RIGID_TOL || Math.abs(r.det - 1) > RIGID_TOL) failures.push(`C2: ${p.panel} rotation is not rigid (orthonormality error ${r.orthoError.toExponential(2)}, det ${r.det})`);
  }
  const order = (id: string) => m.panels.findIndex((p) => p.id === id);
  return {
    schemaVersion: ENGINE_SCHEMA,
    designId: m.designId,
    referencePanel: ref.panel,
    referenceRule: ref.rule,
    panels: [...poses.values()].sort((p, q) => order(p.panel) - order(q.panel)),
    hinges,
    failures,
  };
}
