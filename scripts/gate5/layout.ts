/**
 * Held-out kit sheet layout. It follows the frozen Gate 4A layout (scripts/gate4a/kit.ts) rule for rule:
 * the same frozen polylines, panel ids and reference arrows inside panels, fold ids beside hinges, clearances,
 * title block, 1-inch square and 50 mm bar. It differs in four places only:
 *  - a hinge shorter than MIN_LABELLED_HINGE_PT (a corner contact) keeps its fold id in the manifest but has no
 *    printed id;
 *  - the title names the held-out kit;
 *  - among equally clear spots for a panel id, the one nearest the panel's middle is used (Gate 4A: first in scan
 *    order), which leaves room for the fold ids at the ends of SPD256's narrow bands;
 *  - a panel too small to hold its id clear of every line (SPD256's lock tabs, 3–4 mm wide) gets its id just
 *    outside the dieline, on bare paper, at a spot nearer that panel than any other, still clear of every line
 *    and every other mark. Such a panel gets no arrow. The Gate 4A layout stops on such a panel instead.
 * The Gate 4A code is frozen, so its layout is not edited; its exported helpers are reused read-only.
 */
import type { Point } from "@dielinebench/eps-parser";
import { pointInRegion, type OracleModel } from "@dielinebench/oracles";
import { boxLineDistance, lineDistance, type Box } from "../gate2/artwork";
import type { DevDesign } from "../gate4a/common";
import { textStrokes, textWidth } from "../gate4a/font";
import { hingesOf, type Hinge } from "../gate4a/hinges";
import { FOLD_LABEL_CLEARANCE, PANEL_MARK_CLEARANCE, type FoldMark, type KitLayout, type PanelMark } from "../gate4a/kit";
import type { Mark } from "../gate4a/pdf";

const MARGIN = 36;
const HEADER = 178;
const MM50 = (50 / 25.4) * 72;
const INK = { line: "#000000", fold: "#1d4ed8", panel: "#4b5563", arrow: "#6b7280", text: "#000000" };
const ARROW_LENGTHS = [16, 12, 9, 7];
const FOLD_LABEL_H = 5.5;
const OUTSIDE_LABEL_H = 5;
/** An outside id must be nearer its own panel than any other panel by at least this much (pt). */
const OUTSIDE_MARGIN = 2;

const r3 = (v: number) => Math.round(v * 1000) / 1000;
const rp = (p: Point): Point => ({ x: r3(p.x), y: r3(p.y) });
const overlaps = (a: Box, b: Box, pad: number) => a.x < b.x + b.w + pad && b.x < a.x + a.w + pad && a.y < b.y + b.h + pad && b.y < a.y + a.h + pad;
const segDist = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y);
};
const ringDist = (p: Point, ring: readonly Point[]) => Math.min(...ring.map((a, i) => segDist(p, a, ring[(i + 1) % ring.length]!)));

export interface HeldoutPanelMark extends PanelMark {
  /** True when the id sits outside the dieline, next to its panel, because no spot inside was clear of every line. */
  labelOutside: boolean;
}
export interface HeldoutFoldMark extends Omit<FoldMark, "labelBox"> {
  /** Null for a corner contact shorter than MIN_LABELLED_HINGE_PT: no printed id could be nearer it than its neighbours. */
  labelBox: Box | null;
  /** True when the fold id sits on bare paper beside its hinge, because no spot on the sheet was clear. */
  labelOutside: boolean;
}
/**
 * A hinge shorter than this (pt) is a corner contact, where a long crease passes a panel corner (SPD256 has four,
 * 1.3–1.9 pt). Its id stays in the kit manifest and on the review page but is not printed.
 */
export const MIN_LABELLED_HINGE_PT = 3;

/** Gate 4A rule: id and arrow inside the panel at its clearest spot, or null if nothing fits. */
function placeInside(m: OracleModel, id: string): Omit<PanelMark, "piece" | "areaPt2"> | null {
  const p = m.panels.find((x) => x.id === id)!;
  const xs = p.outer.map((q) => q.x);
  const ys = p.outer.map((q) => q.y);
  const grid: { c: Point; open: number }[] = [];
  for (let y = Math.ceil(Math.min(...ys)); y <= Math.max(...ys); y++)
    for (let x = Math.ceil(Math.min(...xs)); x <= Math.max(...xs); x++) {
      const c = { x, y };
      if (pointInRegion(c, p.outer, p.holes)) grid.push({ c, open: lineDistance(m, c) });
    }
  // Most open first, as in Gate 4A. Among equally open spots (a long band has a whole line of them) the one nearest
  // the panel's middle wins, instead of the first in scan order, so the id does not crowd a fold id at one end.
  const mid = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
  const off = (c: Point) => Math.hypot(c.x - mid.x, c.y - mid.y);
  grid.sort((a, b) => b.open - a.open || off(a.c) - off(b.c));
  const layouts = [...ARROW_LENGTHS.flatMap((L) => [{ L, stacked: false }, { L, stacked: true }]), { L: 0, stacked: false }];
  for (const { L, stacked } of layouts) {
    const th = L >= 10 || L === 0 ? 5 : 4;
    const hw = L * 0.2;
    const tw = textWidth(id, th);
    const gw = !L ? tw : stacked ? Math.max(2 * hw, tw) : 2 * hw + 1.5 + tw;
    const gh = !L ? th : stacked ? L + 1.5 + th : Math.max(L, th);
    const left = (c: Point) => (L && !stacked ? c.x - hw : c.x - gw / 2);
    let best: { s: number; c: Point } | null = null;
    for (const { c, open } of grid) {
      const bound = open - Math.min(gw, gh) / 2;
      if (bound < PANEL_MARK_CLEARANCE || (best && bound <= best.s)) break;
      const s = boxLineDistance(m, { x: left(c), y: c.y - gh / 2, w: gw, h: gh });
      if (s >= PANEL_MARK_CLEARANCE && (!best || s > best.s)) best = { s, c };
    }
    if (!best) continue;
    const c = best.c;
    if (!L) return { panel: id, arrow: null, labelBox: { x: r3(c.x - tw / 2), y: r3(c.y - th / 2), w: r3(tw), h: th } };
    if (stacked) {
      const top = c.y + gh / 2;
      return { panel: id, arrow: { tail: rp({ x: c.x, y: top - L }), tip: rp({ x: c.x, y: top }), lengthPt: L }, labelBox: { x: r3(c.x - tw / 2), y: r3(c.y - gh / 2), w: r3(tw), h: th } };
    }
    return { panel: id, arrow: { tail: rp({ x: c.x, y: c.y - L / 2 }), tip: rp({ x: c.x, y: c.y + L / 2 }), lengthPt: L }, labelBox: { x: r3(c.x + hw + 1.5), y: r3(c.y - th / 2), w: r3(tw), h: th } };
  }
  return null;
}

/** Fallback: the id on bare paper just outside the dieline, nearest its own panel, clear of every line and mark. */
function placeOutside(m: OracleModel, id: string, taken: Box[]): Box {
  const p = m.panels.find((x) => x.id === id)!;
  const tw = textWidth(id, OUTSIDE_LABEL_H);
  const h = OUTSIDE_LABEL_H;
  const cx = p.outer.reduce((s, q) => s + q.x, 0) / p.outer.length;
  const cy = p.outer.reduce((s, q) => s + q.y, 0) / p.outer.length;
  const onPaper = (q: Point) => m.panels.some((o) => pointInRegion(q, o.outer, o.holes));
  for (let r = 4; r <= 40; r += 0.5)
    for (let k = 0; k < 32; k++) {
      const a = (k / 32) * 2 * Math.PI;
      const c = { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
      const bx = { x: r3(c.x - tw / 2), y: r3(c.y - h / 2), w: r3(tw), h };
      const corners = [c, { x: bx.x, y: bx.y }, { x: bx.x + bx.w, y: bx.y }, { x: bx.x, y: bx.y + bx.h }, { x: bx.x + bx.w, y: bx.y + bx.h }];
      if (corners.some(onPaper)) continue;
      if (boxLineDistance(m, bx) < PANEL_MARK_CLEARANCE) continue;
      if (taken.some((o) => overlaps(bx, o, 1.5))) continue;
      const own = ringDist(c, p.outer);
      if (m.panels.some((o) => o.id !== id && ringDist(c, o.outer) < own + OUTSIDE_MARGIN)) continue;
      taken.push(bx);
      return bx;
    }
  throw new Error(`${m.designId}: no clear spot inside or beside panel ${id} for its id`);
}

/** Gate 4A rule: fold id beside its own hinge, clear of every line and mark, nearer its own hinge than any other. */
function placeFoldLabel(m: OracleModel, h: Hinge, all: readonly Hinge[], taken: Box[]): Box {
  const [a, b] = h.axis;
  const u = { x: (b.x - a.x) / h.length, y: (b.y - a.y) / h.length };
  const nrm = { x: -u.y, y: u.x };
  const w = textWidth(h.foldId, FOLD_LABEL_H);
  const across = (Math.abs(nrm.x) * w + Math.abs(nrm.y) * FOLD_LABEL_H) / 2;
  for (const t of [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8])
    for (const d of [across + 3, across + 4.5, across + 6.5])
      for (const s of [1, -1]) {
        const c = { x: a.x + u.x * h.length * t + nrm.x * d * s, y: a.y + u.y * h.length * t + nrm.y * d * s };
        const bx = { x: r3(c.x - w / 2), y: r3(c.y - FOLD_LABEL_H / 2), w: r3(w), h: FOLD_LABEL_H };
        if (boxLineDistance(m, bx) < FOLD_LABEL_CLEARANCE) continue;
        if (taken.some((o) => overlaps(bx, o, 1.5))) continue;
        const own = segDist(c, a, b);
        if (all.some((o) => o !== h && segDist(c, o.axis[0], o.axis[1]) <= own + 0.5)) continue;
        if (!m.panels.some((p) => pointInRegion(c, p.outer, p.holes))) continue;
        taken.push(bx);
        return bx;
      }
  return placeFoldLabelOutside(m, h, all, taken);
}

/**
 * Fallback for a hinge of a tab too small to hold its id on paper: the id on bare paper beside the hinge, clear of
 * every line and mark, and nearer its own hinge than any other by OUTSIDE_MARGIN.
 */
function placeFoldLabelOutside(m: OracleModel, h: Hinge, all: readonly Hinge[], taken: Box[]): Box {
  const [a, b] = h.axis;
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const w = textWidth(h.foldId, FOLD_LABEL_H);
  const onPaper = (q: Point) => m.panels.some((o) => pointInRegion(q, o.outer, o.holes));
  for (let r = 3; r <= 40; r += 0.5)
    for (let k = 0; k < 32; k++) {
      const ang = (k / 32) * 2 * Math.PI;
      const c = { x: mid.x + r * Math.cos(ang), y: mid.y + r * Math.sin(ang) };
      const bx = { x: r3(c.x - w / 2), y: r3(c.y - FOLD_LABEL_H / 2), w: r3(w), h: FOLD_LABEL_H };
      const corners = [c, { x: bx.x, y: bx.y }, { x: bx.x + bx.w, y: bx.y }, { x: bx.x, y: bx.y + bx.h }, { x: bx.x + bx.w, y: bx.y + bx.h }];
      if (corners.some(onPaper)) continue;
      if (boxLineDistance(m, bx) < FOLD_LABEL_CLEARANCE) continue;
      if (taken.some((o) => overlaps(bx, o, 1.5))) continue;
      const own = segDist(c, a, b);
      if (all.some((o) => o !== h && segDist(c, o.axis[0], o.axis[1]) < own + OUTSIDE_MARGIN)) continue;
      taken.push(bx);
      return bx;
    }
  throw new Error(`${m.designId}: no clear spot on or beside the sheet for fold label ${h.foldId}`);
}

export function layoutHeldoutKit(d: DevDesign): Omit<KitLayout, "folds" | "panels"> & { panels: HeldoutPanelMark[]; folds: HeldoutFoldMark[] } {
  const m = d.model;
  const hinges = hingesOf(m);
  const inside = m.panels.map((p) => ({ p, mark: placeInside(m, p.id) }));
  const taken: Box[] = inside.flatMap(({ mark }) => (mark ? [mark.labelBox, ...(mark.arrow ? [{ x: mark.arrow.tail.x - mark.arrow.lengthPt * 0.2, y: mark.arrow.tail.y, w: mark.arrow.lengthPt * 0.4, h: mark.arrow.lengthPt }] : [])] : []));
  // Fold ids first, as in Gate 4A (they must sit beside their hinges); outside panel ids then take bare paper.
  const onPaper = (b: Box) => m.panels.some((o) => pointInRegion({ x: b.x + b.w / 2, y: b.y + b.h / 2 }, o.outer, o.holes));
  const folds: HeldoutFoldMark[] = hinges.map((h) => {
    if (h.length < MIN_LABELLED_HINGE_PT) return { ...h, labelBox: null, labelOutside: false };
    const labelBox = placeFoldLabel(m, h, hinges, taken);
    return { ...h, labelBox, labelOutside: !onPaper(labelBox) };
  });
  const panels: HeldoutPanelMark[] = inside.map(({ p, mark }) =>
    mark ? { ...mark, piece: p.piece, areaPt2: p.area, labelOutside: false } : { panel: p.id, arrow: null, labelBox: placeOutside(m, p.id, taken), piece: p.piece, areaPt2: p.area, labelOutside: true },
  );

  const pts = m.lines.flatMap((l) => l.polylines.flat());
  const outsideBoxes = [...panels, ...folds].filter((p) => p.labelOutside).map((p) => p.labelBox!);
  const minX = Math.min(...pts.map((p) => p.x), ...outsideBoxes.map((b) => b.x));
  const maxX = Math.max(...pts.map((p) => p.x), ...outsideBoxes.map((b) => b.x + b.w));
  const minY = Math.min(...pts.map((p) => p.y), ...outsideBoxes.map((b) => b.y));
  const maxY = Math.max(...pts.map((p) => p.y), ...outsideBoxes.map((b) => b.y + b.h));
  const header = [
    { s: `DIELINEBENCH HELD-OUT - ${d.id} - REVIEW KIT`, h: 8 },
    { s: "PRINT AT 100% - ACTUAL SIZE. DO NOT SCALE TO FIT.", h: 6 },
    { s: "THE INKED SIDE IS THE PRINTED REFERENCE FACE.", h: 6 },
    { s: "MOUNTAIN AND VALLEY ARE JUDGED LOOKING AT THE INKED SIDE.", h: 6 },
    { s: "EVERY ARROW POINTS TO THE TOP OF THIS SHEET.", h: 6 },
    { s: outsideBoxes.length ? "BLUE = FOLD ID. GREY = PANEL ID. AN ID OFF THE DIELINE NAMES THE NEAREST TAB OR FOLD." : "BLUE = FOLD ID. GREY = PANEL ID.", h: 6 },
  ];
  const headerW = Math.max(...header.map((t) => textWidth(t.s, t.h)), 90 + MM50 + 10);
  const W = r3(Math.max(maxX - minX, headerW) + 2 * MARGIN);
  const H = r3(maxY - minY + 2 * MARGIN + HEADER);
  const dx = r3((W - (maxX - minX)) / 2 - minX);
  const dy = r3(MARGIN - minY);
  const S = (p: Point): Point => ({ x: p.x + dx, y: p.y + dy });

  const marks: Mark[] = [];
  const text = (s: string, x: number, y: number, h: number, color: string, width: number) => {
    for (const st of textStrokes(s, x, y, h)) marks.push({ kind: "stroke", pts: st, color, width });
  };
  for (const l of m.lines) {
    const score = l.kind.endsWith("crease");
    for (const pl of l.polylines) marks.push({ kind: "stroke", pts: pl.map(S), color: INK.line, width: score ? 0.5 : 0.6, ...(score ? { dash: [3, 2] as [number, number] } : {}) });
  }
  for (const p of panels) {
    if (p.arrow) {
      const { tail, tip, lengthPt: L } = p.arrow;
      const hw = L * 0.2;
      const hl = L * 0.33;
      marks.push({ kind: "stroke", pts: [S(tail), S({ x: tip.x, y: tip.y - hl * 0.9 })], color: INK.arrow, width: 0.6 });
      marks.push({ kind: "fill", pts: [S(tip), S({ x: tip.x - hw, y: tip.y - hl }), S({ x: tip.x + hw, y: tip.y - hl })], color: INK.arrow });
    }
    const b = S(p.labelBox);
    text(p.panel, b.x, b.y, p.labelBox.h, INK.panel, 0.5);
  }
  for (const f of folds) {
    if (!f.labelBox) continue;
    const b = S(f.labelBox);
    text(f.foldId, b.x, b.y, f.labelBox.h, INK.fold, 0.55);
  }
  let y = H - 22;
  for (const t of header) {
    text(t.s, MARGIN, y, t.h, INK.text, t.h >= 8 ? 0.7 : 0.5);
    y -= t.h + 6;
  }
  const sq = { x: MARGIN, y: y - 76 };
  marks.push({ kind: "stroke", pts: [sq, { x: sq.x + 72, y: sq.y }, { x: sq.x + 72, y: sq.y + 72 }, { x: sq.x, y: sq.y + 72 }], closed: true, color: INK.text, width: 0.5 });
  text("1 IN", sq.x + 36 - textWidth("1 IN", 7) / 2, sq.y + 32.5, 7, INK.text, 0.5);
  const bar = { x: MARGIN + 90, y: sq.y + 46 };
  marks.push({ kind: "stroke", pts: [bar, { x: bar.x + MM50, y: bar.y }], color: INK.text, width: 0.8 });
  for (const x of [bar.x, bar.x + MM50]) marks.push({ kind: "stroke", pts: [{ x, y: bar.y - 5 }, { x, y: bar.y + 5 }], color: INK.text, width: 0.5 });
  text("50 MM", bar.x + MM50 / 2 - textWidth("50 MM", 7) / 2, bar.y + 9, 7, INK.text, 0.5);
  const leg = { x: MARGIN + 90, y: sq.y + 14 };
  marks.push({ kind: "stroke", pts: [leg, { x: leg.x + 30, y: leg.y }], color: INK.line, width: 0.6 });
  text("CUT", leg.x + 36, leg.y - 3, 6, INK.text, 0.5);
  marks.push({ kind: "stroke", pts: [{ x: leg.x + 70, y: leg.y }, { x: leg.x + 100, y: leg.y }], color: INK.line, width: 0.5, dash: [3, 2] });
  text("SCORE", leg.x + 106, leg.y - 3, 6, INK.text, 0.5);
  if (sq.y < maxY + dy + 12) throw new Error(`${d.id}: title block overlaps the dieline`);

  return { designId: d.id, sheet: { widthPt: W, heightPt: H, modelToSheet: { dx, dy } }, panels, folds, marks, scale: { squareSidePt: 72, barLengthPt: r3(MM50) } };
}
