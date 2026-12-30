/**
 * Gate 5 Steps 6–7: the eight final tasks. The rule below is fixed before any model call and reads only the owner's
 * records, the geometry and the determinacy proofs; nothing about how any model might do is an input.
 *
 * Selection:
 *  1. A panel is eligible when its determinacy is proven and its artwork has a spot where no other panel lies over or
 *     under it in an order the assembly sentence leaves open.
 *  2. Within a structure, eligible panels rank by folds from the nearest anchor (more first), then panel id.
 *  3. The appearance pair goes on the best-ranked panel, over both structures, that is viewed upright (not from
 *     below), whose artwork upright on the sheet does not end up "up", and that has a turn that does. Without one,
 *     all eight are arrow tasks.
 *  4. Each structure gets four tasks: its top-ranked panels, plus the pair panel's two if it holds the pair.
 *
 * Balance: the pair's golds are fixed by its definition. The six arrow tasks, SPD134's then SPD256's in rank order,
 * take their golds from GOLD_SEQUENCE, and the arrow is turned on the sheet to the one rotation that gives that gold.
 * With a pair on SPD256 this gives each structure one of each direction, and two of each overall.
 */
import { sha256, stableJson } from "@dielinebench/corpus-analyzer";
import type { Point } from "@dielinebench/eps-parser";
import { pointInRegion, pointSegmentDistance, type OracleModel } from "@dielinebench/oracles";
import type { ArtworkRotation, Direction } from "../gate4a/oracles";
import { apply, dot, polygonCentroid, sub, type V3 } from "../gate4a/transform";
import { NOTATION } from "../gate4b/prompts";
import { layout, RENDER_CLEARANCE, type RenderSpec } from "../gate4b/render";
import { HELDOUT_DESIGNS, type HeldoutDesignId } from "./common";
import { hingePath, proveDeterminacy, type Determinacy, type HeldoutContext, type View } from "./determinacy";

export const SELECTION_VERSION = "dielinebench.gate5.selection/1";
export const GOLD_SEQUENCE: Direction[] = ["up", "left", "down", "right", "left", "right"];
export const GOLD_SEQUENCE_NO_PAIR: Direction[] = ["up", "left", "down", "right", "up", "left", "down", "right"];
export const TASKS_PER_STRUCTURE = 4;
const ROTATIONS: ArtworkRotation[] = [0, 90, 180, 270];
const COVER_PLANE_TOL = 4.5;
const MIN_ARTWORK_R = 6;
const SHEET_EDGE: Record<ArtworkRotation, string> = { 0: "top", 90: "right-hand edge", 180: "bottom", 270: "left-hand edge" };
const rotText = (r: ArtworkRotation) => (r === 0 ? "upright (its top toward the top of the flat sheet)" : `turned ${r}° clockwise from upright on the flat sheet`);

export type FinalType = "orientation" | "appearance-bias";
export interface FinalSpec {
  taskId: string;
  designId: HeldoutDesignId;
  type: FinalType;
  panel: string;
  view: View;
  rotationDeg: ArtworkRotation;
  gold: Direction;
  pair: string | null;
  hingesFromAnchor: number;
}
type Shape = Pick<FinalSpec, "type" | "panel" | "view" | "rotationDeg">;

const look = (panel: string, view: View) =>
  view === "below" ? `Look straight up at panel ${panel} from below, with the edge nearest you at the bottom of your view.`
  : view === "inside" ? `Look straight at the printed side of panel ${panel} from inside the tray.`
  : `Look straight at the outside of panel ${panel}.`;

export function questionFor(ctx: HeldoutContext, s: Shape): string {
  const { vertical, front } = ctx.rule.anchors;
  const hold = `Assemble the structure and hold it with panel ${vertical.panel} ${vertical.face === "top" ? "on top" : "underneath"} and panel ${front} facing you.`;
  return s.type === "orientation"
    ? `Panel ${s.panel} has an arrow printed on it, pointing to the ${SHEET_EDGE[s.rotationDeg]} of the flat sheet (seen from the printed side). ${hold} ${look(s.panel, s.view)} Which way does the arrow on ${s.panel} point?`
    : `A logo is printed on panel ${s.panel}, ${rotText(s.rotationDeg)}. ${hold} ${look(s.panel, s.view)} Which way does the top of the logo point?`;
}

/**
 * One answer line, the same for every task. Gate 4B asked for one word, and three of the four models replied with
 * nothing else, so their failures could not be read. Here each model shows its reasoning, then gives one final line.
 */
export const ANSWER_LINE = 'Explain your reasoning briefly. Then end with one last line that is exactly "Final answer: up", "Final answer: right", "Final answer: down" or "Final answer: left".';

/** The whole prompt: the Gate 4B notation, the structure's assembly sentence, the question and the answer line. */
export const promptFor = (ctx: HeldoutContext, s: Shape) => `${NOTATION}\n\n${ctx.rule.assembly}\n\nQuestion: ${questionFor(ctx, s)}\n\n${ANSWER_LINE}\n`;

/**
 * Other placed panels lying on the same plane over a circle of artwork, when the assembly sentence does not say which
 * is in front. A doubled wall's two layers are excluded: the sentence puts the inner one inside its wall.
 */
export function coveredBy(ctx: HeldoutContext, panel: string, center: Point, radiusPt: number): string[] {
  const pose = new Map(ctx.t.panels.filter((p) => p.status === "computed").map((p) => [p.panel, p]));
  const target = pose.get(panel)!;
  const { inner, shell } = ctx.rule;
  const stated = (q: string) => (inner[q] && shell.includes(panel)) || (inner[panel] && shell.includes(q));
  const circle: [number, number][] = [[0, 0], ...Array.from({ length: 16 }, (_, i): [number, number] => [Math.cos((i * Math.PI) / 8), Math.sin((i * Math.PI) / 8)])];
  const ring = circle.map(([x, y]) => apply(target.transform!, [center.x + x * radiusPt, center.y + y * radiusPt, 0]));
  const out: string[] = [];
  for (const m of ctx.model.panels) {
    const p = pose.get(m.id);
    if (!p || m.id === panel || stated(m.id) || Math.abs(dot(p.normal!, target.normal!)) < 0.98) continue;
    if (Math.abs(dot(sub(target.centroid!, p.centroid!), p.normal!)) > COVER_PLANE_TOL) continue;
    const R = p.transform!.R;
    const local = (v: V3) => {
      const d = sub(v, p.transform!.t);
      return { x: R[0][0] * d[0] + R[1][0] * d[1] + R[2][0] * d[2], y: R[0][1] * d[0] + R[1][1] * d[1] + R[2][1] * d[2] };
    };
    if (ring.some((v) => pointInRegion(local(v), m.outer, m.holes))) out.push(m.id);
  }
  return out;
}

/**
 * The Gate 4B layout, except that artwork landing on an overlap moves to the largest clear circle on the panel (ties:
 * nearest the panel's centre, then lowest y and x), with the layout's clearances from lines and labels. The spot does
 * not depend on the artwork's rotation.
 */
export function renderSpecFor(ctx: HeldoutContext, s: Pick<FinalSpec, "type" | "panel" | "rotationDeg">): RenderSpec {
  const spec = layout(ctx.model, { panels: [s.panel, ctx.rule.anchors.vertical.panel, ctx.rule.anchors.front], artwork: { kind: s.type === "orientation" ? "arrow" : "logo", panel: s.panel, rotationDeg: s.rotationDeg } });
  const a = spec.artwork!;
  if (!coveredBy(ctx, s.panel, a.center, a.radiusPt).length) return spec;
  const m = ctx.model.panels.find((p) => p.id === s.panel)!;
  const segs = ctx.model.lines.flatMap((l) => l.polylines.flatMap((pl) => pl.slice(1).map((q, i) => [pl[i]!, q] as const)));
  const lineDist = (p: Point) => Math.min(...segs.map(([u, v]) => pointSegmentDistance(p, u, v)));
  const labelDist = (p: Point) => Math.min(...spec.labels.map(({ box: b }) => Math.hypot(Math.max(b.x - p.x, 0, p.x - b.x - b.w), Math.max(b.y - p.y, 0, p.y - b.y - b.h))));
  const c = polygonCentroid(m.outer);
  const xs = m.outer.map((p) => p.x);
  const ys = m.outer.map((p) => p.y);
  let best: { p: Point; r: number; d: number } | null = null;
  for (let y = Math.ceil(Math.min(...ys)); y <= Math.max(...ys); y++)
    for (let x = Math.ceil(Math.min(...xs)); x <= Math.max(...xs); x++) {
      const p = { x, y };
      if (!pointInRegion(p, m.outer, m.holes)) continue;
      let r = Math.floor(Math.min(lineDist(p) - RENDER_CLEARANCE, labelDist(p) - RENDER_CLEARANCE, a.radiusPt));
      while (r >= MIN_ARTWORK_R && coveredBy(ctx, s.panel, p, r).length) r--;
      if (r < MIN_ARTWORK_R) continue;
      const d = Math.hypot(x - c.x, y - c.y);
      if (!best || r > best.r || (r === best.r && d < best.d - 1e-9)) best = { p, r, d };
    }
  return best ? { ...spec, artwork: { ...a, center: best.p, radiusPt: best.r } } : spec;
}

export const hingesFromAnchor = (ctx: HeldoutContext, panel: string) => Math.min(...[ctx.rule.anchors.vertical.panel, ctx.rule.anchors.front].map((a) => hingePath(ctx, a, panel)?.length ?? Infinity));

export interface Candidate {
  designId: HeldoutDesignId;
  panel: string;
  view: View;
  hinges: number;
  determinacy: Determinacy;
  covering: string[];
  eligible: boolean;
}

export function candidates(ctx: HeldoutContext): Candidate[] {
  return Object.keys(ctx.rule.candidates)
    .map((panel) => {
      const determinacy = proveDeterminacy(ctx, panel);
      const art = renderSpecFor(ctx, { type: "orientation", panel, rotationDeg: 0 }).artwork!;
      const covering = coveredBy(ctx, panel, art.center, art.radiusPt);
      return { designId: ctx.designId, panel, view: determinacy.view, hinges: hingesFromAnchor(ctx, panel), determinacy, covering, eligible: determinacy.status === "proven" && covering.length === 0 };
    })
    .sort((a, b) => b.hinges - a.hinges || a.panel.localeCompare(b.panel));
}

export function selectTasks(contexts: Record<HeldoutDesignId, HeldoutContext>) {
  const all = Object.fromEntries(HELDOUT_DESIGNS.map((id) => [id, candidates(contexts[id])])) as Record<HeldoutDesignId, Candidate[]>;
  const pairable = HELDOUT_DESIGNS.flatMap((id) => all[id].filter((c) => c.eligible && c.view !== "below" && c.determinacy.gold[0] !== "up" && ROTATIONS.some((r) => c.determinacy.gold[r] === "up")));
  const pairPanel = [...pairable].sort((a, b) => b.hinges - a.hinges || a.designId.localeCompare(b.designId) || a.panel.localeCompare(b.panel))[0] ?? null;
  const golds = [...(pairPanel ? GOLD_SEQUENCE : GOLD_SEQUENCE_NO_PAIR)];
  const specs: Omit<FinalSpec, "taskId" | "pair">[] = [];
  for (const id of HELDOUT_DESIGNS) {
    const pairHere = pairPanel?.designId === id;
    const want = TASKS_PER_STRUCTURE - (pairHere ? 2 : 0);
    const rest = all[id].filter((c) => c.eligible && !(pairHere && c.panel === pairPanel!.panel)).slice(0, want);
    if (rest.length !== want) throw new Error(`${id}: only ${rest.length} eligible panels`);
    for (const c of rest) {
      const gold = golds.shift()!;
      const rotationDeg = ROTATIONS.find((r) => c.determinacy.gold[r] === gold)!;
      specs.push({ designId: id, type: "orientation", panel: c.panel, view: c.view, rotationDeg, gold, hingesFromAnchor: c.hinges });
    }
    if (pairHere) {
      const c = pairPanel!;
      const fix = ROTATIONS.find((r) => r !== 0 && c.determinacy.gold[r] === "up")!;
      for (const rotationDeg of [0, fix] as ArtworkRotation[]) specs.push({ designId: id, type: "appearance-bias", panel: c.panel, view: c.view, rotationDeg, gold: c.determinacy.gold[rotationDeg] as Direction, hingesFromAnchor: c.hinges });
    }
  }
  const tasks: FinalSpec[] = specs.map((s, i) => ({ ...s, taskId: `H${String(i + 1).padStart(2, "0")}`, pair: null }));
  const pair = tasks.filter((t) => t.type === "appearance-bias");
  if (pair.length === 2) [pair[0]!.pair, pair[1]!.pair] = [pair[1]!.taskId, pair[0]!.taskId];
  return { tasks, candidates: all, pairPanel: pairPanel ? `${pairPanel.designId} ${pairPanel.panel}` : null };
}

/** The model drawn as the kit and Gate 2 draw it: a gap-crease is a crease and a gap-cut a cut. Lines keep their points. */
export const drawnModel = (m: OracleModel): OracleModel => ({ ...m, lines: m.lines.map((l) => ({ ...l, kind: l.kind === "gap-crease" ? "crease" : l.kind === "gap-cut" ? "cut" : l.kind })) });

export const hashText = (s: string) => sha256(Buffer.from(s, "utf8"));
export const specHash = (x: unknown) => hashText(stableJson(x));
