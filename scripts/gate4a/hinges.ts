/**
 * Hinges: one per crease adjacency in the frozen oracle model (a panel pair joined along one crease line).
 *
 * A Gate 1 fold line (F05) can hinge several panel pairs. They may fold differently, so Gate 4A records
 * each hinge separately. Its fold id is the line id when the line hinges one pair (F01), otherwise the
 * line id plus a letter, ordered top-to-bottom then left-to-right by the hinge midpoint (F05A, F05B, ...).
 *
 * The hinge axis is the shared boundary of the two panels on that crease, read from the panel polygons.
 * Nothing about how the hinge folds is read or inferred here: only where it is.
 */
import type { Point } from "@dielinebench/eps-parser";
import { pointPolylineDistance, pointRingDistance, type OracleModel } from "@dielinebench/oracles";

export interface Hinge {
  foldId: string;
  line: string;
  panels: [string, string];
  /** Axis endpoints in EPS units (y up), ordered along the axis. */
  axis: [Point, Point];
  length: number;
  /** Oracle-model shared length for the pair, for comparison. */
  modelSharedLength: number;
  /** Largest distance of any shared-edge vertex from the axis; a rigid hinge must be straight. */
  straightnessPt: number;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const rp = (p: Point): Point => ({ x: r3(p.x), y: r3(p.y) });

export function hingesOf(m: OracleModel): Hinge[] {
  const tol = m.tolerances;
  const panel = (id: string) => m.panels.find((p) => p.id === id)!;
  const raw = m.adjacency
    .filter((a) => a.kind === "crease")
    .map((a) => {
      if (a.lineIds.length !== 1) throw new Error(`${m.designId}: ${a.a}/${a.b} crease adjacency names ${a.lineIds.length} lines`);
      const line = m.lines.find((l) => l.id === a.lineIds[0])!;
      const onLine = (p: Point) => Math.min(...line.polylines.map((pl) => pointPolylineDistance(p, pl))) <= tol.onLinePt;
      const ringB = panel(a.b).outer;
      const ringA = panel(a.a).outer;
      const pts: Point[] = [];
      const edges: [Point, Point][] = [];
      for (let i = 0; i < ringA.length; i++) {
        const p = ringA[i]!;
        const q = ringA[(i + 1) % ringA.length]!;
        const mid = { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 };
        if (onLine(p) && onLine(q) && onLine(mid) && pointRingDistance(mid, ringB) <= tol.onLinePt && pointRingDistance(p, ringB) <= tol.onLinePt && pointRingDistance(q, ringB) <= tol.onLinePt) {
          pts.push(p, q);
          edges.push([p, q]);
        }
      }
      if (!edges.length) throw new Error(`${m.designId}: no shared edge found for crease ${a.a}/${a.b} on ${line.id}`);
      const [lp, lq] = edges.reduce((best, e) => (Math.hypot(e[1].x - e[0].x, e[1].y - e[0].y) > Math.hypot(best[1].x - best[0].x, best[1].y - best[0].y) ? e : best));
      const L = Math.hypot(lq.x - lp.x, lq.y - lp.y);
      let u = { x: (lq.x - lp.x) / L, y: (lq.y - lp.y) / L };
      // Orient axes left-to-right, or bottom-to-top when vertical, so ids and endpoints are stable.
      if (u.x < -1e-9 || (Math.abs(u.x) <= 1e-9 && u.y < 0)) u = { x: -u.x, y: -u.y };
      const t = pts.map((p) => (p.x - lp.x) * u.x + (p.y - lp.y) * u.y);
      const t0 = Math.min(...t);
      const t1 = Math.max(...t);
      const at = (s: number) => ({ x: lp.x + u.x * s, y: lp.y + u.y * s });
      const straightness = Math.max(...pts.map((p) => Math.abs(-(p.x - lp.x) * u.y + (p.y - lp.y) * u.x)));
      return { line: line.id, panels: [a.a, a.b] as [string, string], axis: [rp(at(t0)), rp(at(t1))] as [Point, Point], length: r3(t1 - t0), modelSharedLength: a.sharedLength, straightnessPt: r3(straightness) };
    });
  const byLine = new Map<string, typeof raw>();
  for (const h of raw) byLine.set(h.line, [...(byLine.get(h.line) ?? []), h]);
  const out: Hinge[] = [];
  for (const [line, hs] of [...byLine].sort(([a], [b]) => a.localeCompare(b))) {
    const mid = (h: (typeof raw)[number]) => ({ x: (h.axis[0].x + h.axis[1].x) / 2, y: (h.axis[0].y + h.axis[1].y) / 2 });
    const sorted = [...hs].sort((a, b) => mid(b).y - mid(a).y || mid(a).x - mid(b).x);
    if (sorted.length > 26) throw new Error(`${m.designId}: ${line} hinges more than 26 panel pairs`);
    sorted.forEach((h, i) => out.push({ foldId: sorted.length === 1 ? line : `${line}${String.fromCharCode(65 + i)}`, ...h }));
  }
  return out;
}

/** Whether the hinge graph of each piece is a tree (connected, no loops). Loops would add closure constraints. */
export function hingeGraph(m: OracleModel, hinges: readonly Hinge[]): { pieces: { id: string; panels: number; hinges: number; connected: boolean; loops: number }[] } {
  return {
    pieces: m.pieces.map((k) => {
      const set = new Set(k.panels);
      const hs = hinges.filter((h) => set.has(h.panels[0]) && set.has(h.panels[1]));
      const parent = new Map(k.panels.map((p) => [p, p]));
      const find = (p: string): string => (parent.get(p) === p ? p : find(parent.get(p)!));
      for (const h of hs) parent.set(find(h.panels[0]), find(h.panels[1]));
      const components = new Set(k.panels.map(find)).size;
      return { id: k.id, panels: set.size, hinges: hs.length, connected: components === 1, loops: hs.length - (set.size - components) };
    }),
  };
}
