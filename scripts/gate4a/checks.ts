/**
 * Gate 4A Part 5: consistency checks. Each compares a human observation with the transform computed from the
 * human fold records. Tolerances were fixed in docs/gate-4a-plan.md before any annotation existed.
 *
 * Results are pass, inconsistent, not-checkable (an input is unknown), warning (investigate) or fail (an engine
 * fault or a physically impossible geometry). Software never edits a human value to make a check pass.
 */
import type { Point } from "@dielinebench/eps-parser";
import { pointInRegion, pointRingDistance, type OracleModel } from "@dielinebench/oracles";
import type { PhysicalAnnotation } from "./annotation";
import type { Hinge } from "./hinges";
import { add, cross, dot, norm, scale, sub, unit, type PanelPose, type TransformResult, type V3 } from "./transform";

const DEG = Math.PI / 180;
export const ANGLE_TOL = 10;
export const EDGE_MEET_TOL = 4.5;
export const PLANE_CONTACT_TOL = 4.5;
export const PENETRATION_TOL = 1.5;
export const CENTROID_MARGIN = 1;
export const ARROW_DOMINANCE = Math.cos(30 * DEG);
export const MIN_OVERLAP_FRACTION = 0.05;

export type CheckStatus = "pass" | "inconsistent" | "not-checkable" | "warning" | "fail";
export interface CheckResult {
  check: "C1" | "C2" | "C3" | "C4" | "C5" | "C6" | "C7" | "C8";
  status: CheckStatus;
  subject: string;
  detail: string;
}

export interface ObjectFrame {
  up?: V3;
  forward?: V3;
  right?: V3;
  /** Complete right-handed frame, when at least two directions are known. */
  full?: { up: V3; forward: V3; right: V3 };
  sources: Record<"up" | "forward" | "right", string[]>;
}

const angleDeg = (a: V3, b: V3) => Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))) / DEG;
const f1 = (v: number) => v.toFixed(1);

/** Outward normal of a panel from its recorded printed face: n if exterior, −n if interior, else null. */
export function outward(pose: PanelPose | undefined, rec: PhysicalAnnotation["panels"][string] | undefined): V3 | null {
  if (!pose?.normal || !rec) return null;
  if (rec.printedFace === "exterior") return pose.normal;
  if (rec.printedFace === "interior") return scale(pose.normal, -1);
  return null;
}

const FACE_AXIS: Record<string, ["up" | "forward" | "right", 1 | -1]> = {
  top: ["up", 1],
  bottom: ["up", -1],
  front: ["forward", 1],
  back: ["forward", -1],
  right: ["right", 1],
  left: ["right", -1],
};

/** C5: named faces. Builds the object frame from the panels the owner named, and checks they agree. */
export function namedFaces(t: TransformResult, a: PhysicalAnnotation): { results: CheckResult[]; frame: ObjectFrame } {
  const results: CheckResult[] = [];
  const pose = new Map(t.panels.map((p) => [p.panel, p]));
  const contrib: Record<"up" | "forward" | "right", { panel: string; face: string; d: V3 }[]> = { up: [], forward: [], right: [] };
  for (const [id, rec] of Object.entries(a.panels)) {
    const map = FACE_AXIS[rec.finalFace];
    if (!map) continue;
    const o = outward(pose.get(id), rec);
    if (!o) {
      results.push({ check: "C5", status: "not-checkable", subject: id, detail: `recorded as ${rec.finalFace}, but ${pose.get(id)?.status === "unknown" ? `its position is unknown (fold ${pose.get(id)?.blockedBy})` : `its printed face is "${rec.printedFace}", so its outward side is unknown`}` });
      continue;
    }
    contrib[map[0]].push({ panel: id, face: rec.finalFace, d: scale(o, map[1]) });
  }
  const frame: ObjectFrame = { sources: { up: [], forward: [], right: [] } };
  for (const axis of ["up", "forward", "right"] as const) {
    const cs = contrib[axis];
    if (!cs.length) continue;
    let ok = true;
    for (let i = 0; i < cs.length; i++)
      for (let j = i + 1; j < cs.length; j++) {
        const ang = angleDeg(cs[i]!.d, cs[j]!.d);
        if (ang > ANGLE_TOL) {
          ok = false;
          const same = cs[i]!.face === cs[j]!.face;
          results.push({ check: "C5", status: "inconsistent", subject: `${cs[i]!.panel}/${cs[j]!.panel}`, detail: `${cs[i]!.panel} (${cs[i]!.face}) and ${cs[j]!.panel} (${cs[j]!.face}) should ${same ? "face the same way" : "face opposite ways"}, but the folded shape puts them ${f1(same ? ang : 180 - ang)}° ${same ? "apart" : "from opposite"}` });
        }
      }
    if (ok) results.push({ check: "C5", status: "pass", subject: cs.map((c) => c.panel).join(","), detail: `${cs.map((c) => `${c.panel} ${c.face}`).join(", ")} agree within ${ANGLE_TOL}°` });
    frame[axis] = unit(cs.reduce((s, c) => add(s, c.d), [0, 0, 0] as V3));
    frame.sources[axis] = cs.map((c) => c.panel);
  }
  const pairs = [
    ["up", "forward"],
    ["up", "right"],
    ["forward", "right"],
  ] as const;
  for (const [x, y] of pairs) {
    const u = frame[x];
    const v = frame[y];
    if (!u || !v) continue;
    const ang = angleDeg(u, v);
    if (Math.abs(ang - 90) > ANGLE_TOL) results.push({ check: "C5", status: "inconsistent", subject: `${x}/${y}`, detail: `the ${x} faces (${frame.sources[x].join(", ")}) and ${y} faces (${frame.sources[y].join(", ")}) should be at 90°, but are at ${f1(ang)}°` });
    else results.push({ check: "C5", status: "pass", subject: `${x}/${y}`, detail: `${x} and ${y} faces are at ${f1(ang)}°` });
  }
  if (frame.up && frame.forward && frame.right) {
    const h = dot(unit(cross(frame.up, frame.forward)), frame.right);
    if (h < Math.cos(ANGLE_TOL * DEG)) results.push({ check: "C5", status: "inconsistent", subject: "left/right", detail: `left and right are swapped relative to top and front (handedness ${f1(h)}; a mirror image of the recorded faces)` });
    else results.push({ check: "C5", status: "pass", subject: "left/right", detail: "left and right agree with top and front (not mirrored)" });
  }
  const { up, forward, right } = frame;
  let full: ObjectFrame["full"];
  if (up && forward) {
    const f = unit(sub(forward, scale(up, dot(forward, up))));
    full = { up, forward: f, right: cross(up, f) };
  } else if (up && right) {
    const r = unit(sub(right, scale(up, dot(right, up))));
    full = { up, right: r, forward: cross(r, up) };
  } else if (forward && right) {
    const r = unit(sub(right, scale(forward, dot(right, forward))));
    full = { forward, right: r, up: cross(forward, r) };
  }
  if (full) frame.full = full;
  return { results, frame };
}

/** C6: exterior/interior from the object centroid. Only for a closed, roughly convex object. */
export function interiorExterior(t: TransformResult, a: PhysicalAnnotation): CheckResult[] {
  const computed = t.panels.filter((p) => p.status === "computed");
  const pose = new Map(t.panels.map((p) => [p.panel, p]));
  const total = computed.reduce((s, p) => s + p.areaPt2, 0);
  const cObj = scale(computed.reduce((s, p) => add(s, scale(p.centroid!, p.areaPt2)), [0, 0, 0] as V3), 1 / total);
  // Convexity: every panel the owner named as an outer face must be a supporting plane of the folded shape.
  const outer = Object.entries(a.panels).filter(([id, r]) => FACE_AXIS[r.finalFace] && outward(pose.get(id), r));
  if (!outer.length) return [{ check: "C6", status: "not-checkable", subject: "object", detail: "no outer face (front/back/left/right/top/bottom) has a known printed side, so closure and convexity cannot be confirmed" }];
  for (const [id, r] of outer) {
    const o = outward(pose.get(id), r)!;
    const c = pose.get(id)!.centroid!;
    let worst = { d: -Infinity, panel: "" };
    for (const p of computed) for (const v of p.vertices!) if (dot(sub(v, c), o) > worst.d) worst = { d: dot(sub(v, c), o), panel: p.panel };
    if (worst.d > PLANE_CONTACT_TOL)
      return [{ check: "C6", status: "not-checkable", subject: "object", detail: `the folded shape is not closed and convex around ${id} (${r.finalFace}): part of ${worst.panel} lies ${f1(worst.d)} pt outside it, so inside/outside cannot be judged from the centre` }];
  }
  const out: CheckResult[] = [];
  for (const [id, rec] of Object.entries(a.panels)) {
    const p = pose.get(id);
    if (rec.printedFace !== "exterior" && rec.printedFace !== "interior") continue;
    if (!p?.normal) {
      out.push({ check: "C6", status: "not-checkable", subject: id, detail: `position unknown (fold ${p?.blockedBy})` });
      continue;
    }
    const s = dot(sub(p.centroid!, cObj), p.normal);
    const predicted = s >= CENTROID_MARGIN ? "exterior" : s <= -CENTROID_MARGIN ? "interior" : null;
    if (!predicted) out.push({ check: "C6", status: "not-checkable", subject: id, detail: `the printed face is edge-on to the centre (${f1(s)} pt)` });
    else if (predicted === rec.printedFace) out.push({ check: "C6", status: "pass", subject: id, detail: `printed face ${rec.printedFace} (${f1(s)} pt)` });
    else out.push({ check: "C6", status: "inconsistent", subject: id, detail: `recorded printed face ${rec.printedFace}, but the folds put it facing ${predicted === "exterior" ? "out of" : "into"} the object (${f1(s)} pt)` });
  }
  return out;
}

export const DIRS = ["up", "right", "down", "left"] as const;

/**
 * Which way a direction v lying in panel p points, looking straight at p's printed side with the object upright
 * (the C7 view): for a horizontal face, view-up is toward the back; otherwise it is object up. Score is the cosine
 * to the chosen direction; below ARROW_DOMINANCE the direction is diagonal.
 */
export function viewDirection(p: PanelPose, full: NonNullable<ObjectFrame["full"]>, v: V3): { dir: (typeof DIRS)[number]; score: number } {
  const n = p.normal!;
  const ref = Math.abs(dot(n, full.up)) >= Math.cos(45 * DEG) ? scale(full.forward, -1) : full.up;
  const vu = unit(sub(ref, scale(n, dot(ref, n))));
  const vr = cross(vu, n);
  const scores = [dot(v, vu), dot(v, vr), -dot(v, vu), -dot(v, vr)];
  const best = scores.indexOf(Math.max(...scores));
  return { dir: DIRS[best]!, score: scores[best]! };
}

/** C7: printed arrow direction, seen looking straight at the printed face with the object upright. */
export function arrowDirections(t: TransformResult, a: PhysicalAnnotation, frame: ObjectFrame): CheckResult[] {
  const out: CheckResult[] = [];
  const recorded = Object.entries(a.panels).filter(([, r]) => (DIRS as readonly string[]).includes(r.arrowDirection));
  if (!recorded.length) return out;
  if (!frame.full) return recorded.map(([id]) => ({ check: "C7", status: "not-checkable", subject: id, detail: "the object's up/front/right are not known from at least two named faces" }) as CheckResult);
  const pose = new Map(t.panels.map((p) => [p.panel, p]));
  for (const [id, rec] of recorded) {
    const p = pose.get(id);
    if (!p?.normal) {
      out.push({ check: "C7", status: "not-checkable", subject: id, detail: `position unknown (fold ${p?.blockedBy})` });
      continue;
    }
    const { dir: predicted, score } = viewDirection(p, frame.full, p.yAxis!);
    if (score < ARROW_DOMINANCE) out.push({ check: "C7", status: "not-checkable", subject: id, detail: `the arrow is diagonal in this view (${f1(Math.acos(Math.min(1, score)) / DEG)}° off ${predicted})` });
    else if (predicted === rec.arrowDirection) out.push({ check: "C7", status: "pass", subject: id, detail: `arrow ${predicted}` });
    else out.push({ check: "C7", status: "inconsistent", subject: id, detail: `recorded arrow ${rec.arrowDirection}, but the folds point it ${predicted}` });
  }
  return out;
}

/** Points inside a panel's flat polygon on a grid, at least `inset` from its boundary. */
function interiorSamples(ring: readonly Point[], area: number, inset: number, target = 400): { pts: Point[]; cell: number } {
  const step = Math.max(0.5, Math.sqrt(area / target));
  const xs = ring.map((p) => p.x);
  const ys = ring.map((p) => p.y);
  const pts: Point[] = [];
  for (let x = Math.min(...xs) + step / 2; x < Math.max(...xs); x += step)
    for (let y = Math.min(...ys) + step / 2; y < Math.max(...ys); y += step) {
      const q = { x, y };
      if (pointInRegion(q, ring, []) && pointRingDistance(q, ring) >= inset) pts.push(q);
    }
  return { pts, cell: step * step };
}

/** A world point in a panel's flat sheet frame: (x, y) on the sheet and z off its plane. */
const toFlat = (p: PanelPose, w: V3): V3 => {
  const T = p.transform!;
  const d = sub(w, T.t);
  return [T.R[0][0] * d[0] + T.R[1][0] * d[1] + T.R[2][0] * d[2], T.R[0][1] * d[0] + T.R[1][1] * d[1] + T.R[2][1] * d[2], T.R[0][2] * d[0] + T.R[1][2] * d[1] + T.R[2][2] * d[2]];
};
const toWorld = (p: PanelPose, q: Point): V3 => {
  const T = p.transform!;
  return add([T.R[0][0] * q.x + T.R[0][1] * q.y, T.R[1][0] * q.x + T.R[1][1] * q.y, T.R[2][0] * q.x + T.R[2][1] * q.y], T.t);
};

/** Area of A lying on B (within PLANE_CONTACT_TOL of B's plane and inside B), from interior samples of A. */
function contactArea(A: PanelPose, ringA: readonly Point[], B: PanelPose, ringB: readonly Point[]): number {
  const s = interiorSamples(ringA, A.areaPt2, PENETRATION_TOL);
  let n = 0;
  for (const q of s.pts) {
    const f = toFlat(B, toWorld(A, q));
    const fq = { x: f[0], y: f[1] };
    if (Math.abs(f[2]) <= PLANE_CONTACT_TOL && pointInRegion(fq, ringB, []) && pointRingDistance(fq, ringB) >= PENETRATION_TOL) n++;
  }
  return n * s.cell;
}

/** Deepest crossing of two non-parallel panels: how far inside both panels their intersection line runs. */
function crossingDepth(A: PanelPose, ringA: readonly Point[], B: PanelPose, ringB: readonly Point[]): number {
  // B's outline in A's frame; where it crosses A's plane (z = 0) gives B's chords along the plane intersection.
  const bInA = B.vertices!.map((v) => toFlat(A, v));
  const zs = bInA.map((v) => (Math.abs(v[2]) < 1e-9 ? 1e-9 : v[2]));
  const hits: Point[] = [];
  for (let i = 0; i < bInA.length; i++) {
    const j = (i + 1) % bInA.length;
    if (zs[i]! > 0 === zs[j]! > 0) continue;
    const s = zs[i]! / (zs[i]! - zs[j]!);
    hits.push({ x: bInA[i]![0] + s * (bInA[j]![0] - bInA[i]![0]), y: bInA[i]![1] + s * (bInA[j]![1] - bInA[i]![1]) });
  }
  if (hits.length < 2) return 0;
  const d = { x: hits[1]!.x - hits[0]!.x, y: hits[1]!.y - hits[0]!.y };
  hits.sort((p, q) => (p.x - hits[0]!.x) * d.x + (p.y - hits[0]!.y) * d.y - ((q.x - hits[0]!.x) * d.x + (q.y - hits[0]!.y) * d.y));
  let deepest = 0;
  for (let k = 0; k + 1 < hits.length; k += 2) {
    const p = hits[k]!;
    const q = hits[k + 1]!;
    const L = Math.hypot(q.x - p.x, q.y - p.y);
    const n = Math.max(2, Math.ceil(L / 0.5));
    for (let i = 1; i < n; i++) {
      const pa = { x: p.x + ((q.x - p.x) * i) / n, y: p.y + ((q.y - p.y) * i) / n };
      if (!pointInRegion(pa, ringA, [])) continue;
      const fb = toFlat(B, toWorld(A, pa));
      const pb = { x: fb[0], y: fb[1] };
      if (!pointInRegion(pb, ringB, [])) continue;
      deepest = Math.max(deepest, Math.min(pointRingDistance(pa, ringA), pointRingDistance(pb, ringB)));
    }
  }
  return deepest;
}

const RELATION_KINDS = new Set(["overlaps", "glue", "tuck", "slot"]);

/** Best fraction of the shorter edge of some edge pair of A and B lying within `tol` of the other edge (C3 rule). */
export function edgeMeetFraction(A: PanelPose, B: PanelPose, tol: number): number {
  let best = 0;
  const ea = A.vertices!.map((v, i, vs) => [v, vs[(i + 1) % vs.length]!] as const);
  const eb = B.vertices!.map((v, i, vs) => [v, vs[(i + 1) % vs.length]!] as const);
  const segDist = (p: V3, s: readonly [V3, V3]) => {
    const d = sub(s[1], s[0]);
    const u = Math.max(0, Math.min(1, dot(sub(p, s[0]), d) / Math.max(1e-12, dot(d, d))));
    return norm(sub(p, add(s[0], scale(d, u))));
  };
  for (const x of ea)
    for (const y of eb) {
      const [short, long] = norm(sub(x[1], x[0])) <= norm(sub(y[1], y[0])) ? [x, y] : [y, x];
      let hit = 0;
      for (let i = 0; i <= 20; i++) if (segDist(add(short[0], scale(sub(short[1], short[0]), i / 20)), long) <= tol) hit++;
      best = Math.max(best, hit / 21);
    }
  return best;
}

/** C3 (adjacent), C4 (overlap/glue/tuck/slot) and C8 (impossible geometry). */
export function contacts(m: OracleModel, hinges: readonly Hinge[], t: TransformResult, a: PhysicalAnnotation): CheckResult[] {
  const out: CheckResult[] = [];
  const pose = new Map(t.panels.map((p) => [p.panel, p]));
  const ring = new Map(m.panels.map((p) => [p.id, p.outer]));
  const known = (id: string) => pose.get(id)?.status === "computed";
  const computed = t.panels.filter((p) => p.status === "computed");
  const total = computed.reduce((s, p) => s + p.areaPt2, 0);
  const cObj = scale(computed.reduce((s, p) => add(s, scale(p.centroid!, p.areaPt2)), [0, 0, 0] as V3), 1 / total);

  if (!a.relations.length) out.push({ check: "C3", status: "not-checkable", subject: "relations", detail: "no panel relationships are recorded; C3 and C4 have nothing to check" });
  for (const r of a.relations) {
    const subj = `${r.a} ${r.kind} ${r.b}`;
    const chk = r.kind === "adjacent" ? "C3" : "C4";
    if (!known(r.a) || !known(r.b)) {
      out.push({ check: chk, status: "not-checkable", subject: subj, detail: "a panel's position is unknown" });
      continue;
    }
    const A = pose.get(r.a)!;
    const B = pose.get(r.b)!;
    if (r.kind === "adjacent") {
      const best = edgeMeetFraction(A, B, EDGE_MEET_TOL);
      out.push(best >= 0.5 ? { check: "C3", status: "pass", subject: subj, detail: `an edge of each meets over ${Math.round(best * 100)}% of the shorter edge` } : { check: "C3", status: "inconsistent", subject: subj, detail: `recorded as meeting after assembly, but no edges come within ${EDGE_MEET_TOL} pt over half their length` });
      continue;
    }
    const par = Math.abs(dot(A.normal!, B.normal!));
    const area = Math.max(contactArea(A, ring.get(r.a)!, B, ring.get(r.b)!), contactArea(B, ring.get(r.b)!, A, ring.get(r.a)!));
    const smaller = Math.min(A.areaPt2, B.areaPt2);
    if (par < Math.cos(ANGLE_TOL * DEG)) out.push({ check: "C4", status: "inconsistent", subject: subj, detail: `recorded as ${r.kind}, but the folds put the two panels at ${f1(angleDeg(A.normal!, B.normal!))}° to each other` });
    else if (area < MIN_OVERLAP_FRACTION * smaller) {
      const gap = Math.abs(dot(sub(B.centroid!, A.centroid!), A.normal!));
      const why = gap > PLANE_CONTACT_TOL ? `they are parallel yet ${f1(gap)} pt apart (contact tolerance ${PLANE_CONTACT_TOL} pt)` : `they lie on each other over only ${f1((100 * area) / smaller)}% of the smaller panel`;
      out.push({ check: "C4", status: "inconsistent", subject: subj, detail: `recorded as ${r.kind}, but ${why}` });
    }
    else {
      let detail = `parallel and in contact over ${f1((100 * area) / smaller)}% of the smaller panel`;
      if (r.kind === "overlaps" && (r.outer === "a" || r.outer === "b")) {
        const [o, i] = r.outer === "a" ? [A, B] : [B, A];
        const dirOut = unit(sub(o.centroid!, cObj));
        const sep = dot(sub(o.centroid!, i.centroid!), scale(o.normal!, Math.sign(dot(o.normal!, dirOut)) || 1));
        if (sep < -PLANE_CONTACT_TOL) {
          out.push({ check: "C4", status: "inconsistent", subject: subj, detail: `recorded ${o.panel} outermost, but it lies ${f1(-sep)} pt inside ${i.panel}` });
          continue;
        }
        detail += "; overlap order is a physical fact the zero-thickness model cannot confirm, and nothing contradicts it";
      }
      out.push({ check: "C4", status: "pass", subject: subj, detail });
    }
  }

  // C8: every pair that is neither hinged nor related.
  const hinged = new Set(hinges.map((h) => [...h.panels].sort().join("/")));
  const related = new Set(a.relations.filter((r) => RELATION_KINDS.has(r.kind) || r.kind === "adjacent").map((r) => [r.a, r.b].sort().join("/")));
  let crossings = 0;
  for (let i = 0; i < computed.length; i++)
    for (let j = i + 1; j < computed.length; j++) {
      const A = computed[i]!;
      const B = computed[j]!;
      const key = [A.panel, B.panel].sort().join("/");
      if (hinged.has(key)) continue;
      const ra = ring.get(A.panel)!;
      const rb = ring.get(B.panel)!;
      if (Math.abs(dot(A.normal!, B.normal!)) >= Math.cos(ANGLE_TOL * DEG)) {
        if (related.has(key)) continue;
        const area = Math.max(contactArea(A, ra, B, rb), contactArea(B, rb, A, ra));
        if (area >= MIN_OVERLAP_FRACTION * Math.min(A.areaPt2, B.areaPt2)) out.push({ check: "C8", status: "warning", subject: `${A.panel}/${B.panel}`, detail: `lie on each other over ${f1((100 * area) / Math.min(A.areaPt2, B.areaPt2))}% of the smaller panel, with no relationship recorded` });
        continue;
      }
      const depth = Math.max(crossingDepth(A, ra, B, rb), crossingDepth(B, rb, A, ra));
      if (depth > PENETRATION_TOL) {
        crossings++;
        out.push({ check: "C8", status: "fail", subject: `${A.panel}/${B.panel}`, detail: `pass through each other: the crossing runs ${f1(depth)} pt inside both panels (physically impossible)` });
      }
    }
  if (!crossings) out.push({ check: "C8", status: "pass", subject: "all panel pairs", detail: `no two computed panels pass through each other by more than ${PENETRATION_TOL} pt` });
  return out;
}

export interface CheckReport {
  frame: ObjectFrame;
  results: CheckResult[];
  summary: Record<CheckStatus, number>;
}

export function runChecks(m: OracleModel, hinges: readonly Hinge[], t: TransformResult, a: PhysicalAnnotation): CheckReport {
  const results: CheckResult[] = [];
  const c1 = t.failures.filter((f) => f.startsWith("C1"));
  const c2 = t.failures.filter((f) => f.startsWith("C2"));
  const computedHinges = t.hinges.filter((h) => h.gapPt !== null);
  results.push(c1.length ? { check: "C1", status: "fail", subject: "hinges", detail: c1.join("; ") } : { check: "C1", status: "pass", subject: "hinges", detail: `${computedHinges.length} computed hinges stay joined within 0.01 pt` });
  results.push(c2.length ? { check: "C2", status: "fail", subject: "panels", detail: c2.join("; ") } : { check: "C2", status: "pass", subject: "panels", detail: "every computed panel moved rigidly" });
  const unknown = t.panels.filter((p) => p.status === "unknown");
  if (unknown.length) results.push({ check: "C2", status: "not-checkable", subject: unknown.map((p) => p.panel).join(","), detail: `position unknown: ${unknown.map((p) => `${p.panel} (fold ${p.blockedBy})`).join(", ")}` });
  const { results: c5, frame } = namedFaces(t, a);
  results.push(...contacts(m, hinges, t, a), ...c5, ...interiorExterior(t, a), ...arrowDirections(t, a, frame));
  const summary: Record<CheckStatus, number> = { pass: 0, inconsistent: 0, "not-checkable": 0, warning: 0, fail: 0 };
  for (const r of results) summary[r.status]++;
  return { frame, results, summary };
}
