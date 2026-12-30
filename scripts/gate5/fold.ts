/**
 * Gate 5: loop-aware folding. The frozen Gate 4A engine folds along a breadth-first hinge tree and reports any
 * hinge that closes a loop as unsupported. Here every such hinge is checked instead: the panel on its far side
 * is re-derived through that hinge from the panel on its near side, using the hinge's own fold record, and the
 * largest vertex distance between the two placements is the loop's closure error. A loop that does not close
 * within `LOOP_CLOSURE_TOL` is a failure, and nothing is adjusted to make it close. No model is queried.
 *
 * A crease shorter than `POINT_CONTACT_PT` is a corner contact, not a hinge: two pt of score cannot hold a panel
 * at an angle, and where it is collinear with a real hinge of the same panel (SPD256's corner webs) treating it as
 * rigid would tear the panel. Such creases are left out of the fold and listed.
 */
import type { OracleModel } from "@dielinebench/oracles";
import type { PhysicalAnnotation } from "../gate4a/annotation";
import type { Hinge } from "../gate4a/hinges";
import { apply, compose, cross, dot, foldStructure, hingeAngle, norm, rotationAbout, scale, sub, unit, type TransformResult, type V3 } from "../gate4a/transform";

/**
 * Zero-thickness folding leaves board-thickness allowances unclosed: SPD256's flat-folded corner webs land 1.8–5.8 pt
 * from where the walls put them (the webs' diagonals are cut at 42°/48°, not 45°, to take the extra layers).
 */
export const LOOP_CLOSURE_TOL = 6;
export const POINT_CONTACT_PT = 3;
const LOOP_MSG = / closes a hinge loop; loops are not supported$/;

export interface LoopClosure {
  foldId: string;
  panels: [string, string];
  /** Largest vertex distance (pt) between the far panel as placed by the tree and as re-derived through this hinge; null when either panel is unknown. */
  errorPt: number | null;
}

export interface LoopFoldResult extends TransformResult {
  loops: LoopClosure[];
  /** Creases shorter than POINT_CONTACT_PT, left out of the fold. */
  pointContacts: string[];
}

export const rigidHinges = (hinges: readonly Hinge[]) => hinges.filter((h) => h.length >= POINT_CONTACT_PT);

export function foldWithLoops(m: OracleModel, allHinges: readonly Hinge[], a: PhysicalAnnotation, reference?: string): LoopFoldResult {
  const hinges = rigidHinges(allHinges);
  const t = foldStructure(m, hinges, a, reference);
  const loopIds = new Set(t.failures.filter((f) => LOOP_MSG.test(f)).map((f) => f.split(" ")[0]!));
  const pose = new Map(t.panels.map((p) => [p.panel, p]));
  const panelById = new Map(m.panels.map((p) => [p.id, p]));
  const loops: LoopClosure[] = [];
  const failures = t.failures.filter((f) => !LOOP_MSG.test(f));
  for (const h of hinges) {
    if (!loopIds.has(h.foldId)) continue;
    const [nearId, farId] = h.panels;
    const near = pose.get(nearId)?.transform;
    const far = pose.get(farId)?.transform;
    const rec = a.folds[h.foldId];
    const ang = rec ? hingeAngle(rec) : null;
    if (!near || !far || !ang) {
      loops.push({ foldId: h.foldId, panels: h.panels, errorPt: null });
      continue;
    }
    // Same construction as the frozen engine: rotate the far panel about the hinge, toward +z for a valley.
    const o: V3 = [h.axis[0].x, h.axis[0].y, 0];
    const dir = unit(sub([h.axis[1].x, h.axis[1].y, 0], o));
    const fp = panelById.get(farId)!;
    let u: V3 = [-dir[1], dir[0], 0];
    if (dot(sub([fp.interiorPoint.x, fp.interiorPoint.y, 0], o), u) < 0) u = scale(u, -1);
    const T = compose(near, rotationAbout(o, cross(u, [0, 0, 1]), ang.theta));
    const errorPt = Math.max(...fp.outer.map((q) => norm(sub(apply(T, [q.x, q.y, 0]), apply(far, [q.x, q.y, 0])))));
    loops.push({ foldId: h.foldId, panels: h.panels, errorPt });
    if (errorPt > LOOP_CLOSURE_TOL) failures.push(`loop: ${h.foldId} does not close (${farId} lands ${errorPt.toFixed(2)} pt from where the rest of the sheet puts it; limit ${LOOP_CLOSURE_TOL} pt)`);
  }
  return { ...t, failures, loops, pointContacts: allHinges.filter((h) => h.length < POINT_CONTACT_PT).map((h) => h.foldId) };
}
