/**
 * Model-facing image: the frozen oracle geometry on white, cut = solid black,
 * crease = dashed black, synthetic artwork in colour. Fixed scale PX_PER_UNIT.
 * Closed drafting gaps (all under 1.5 units) are drawn in the kind they close,
 * which is the interpretation the human reviewer accepted in Gate 1.
 * No panel ids, coordinates or answers are drawn.
 */
import type { Point } from "@dielinebench/eps-parser";
import { renderPng } from "@dielinebench/corpus-analyzer";
import type { OracleModel } from "@dielinebench/oracles";
import { DOT_R, itemBounds, LABEL_H, PANEL_LABEL_R, type Box, type Item } from "./artwork";
import { FRAME_MARGIN, PX_PER_UNIT } from "./common";
import { textPath, textWidth } from "./font";

export const STYLE = {
  lineWidthPx: 2.4,
  creaseDashPx: [10, 6],
  labelColor: "#c026d3",
  regionFillOpacity: 0.2,
  regionStrokePx: 2,
} as const;

interface Frame {
  minX: number;
  maxY: number;
  w: number;
  h: number;
}

export function frameFor(m: OracleModel, items: Item[]): Frame {
  const boxes: Box[] = items.flatMap(itemBounds);
  for (const l of m.lines) for (const pl of l.polylines) for (const p of pl) boxes.push({ x: p.x, y: p.y, w: 0, h: 0 });
  const minX = Math.min(...boxes.map((b) => b.x)) - FRAME_MARGIN;
  const minY = Math.min(...boxes.map((b) => b.y)) - FRAME_MARGIN;
  const maxX = Math.max(...boxes.map((b) => b.x + b.w)) + FRAME_MARGIN;
  const maxY = Math.max(...boxes.map((b) => b.y + b.h)) + FRAME_MARGIN;
  return { minX, maxY, w: Math.round((maxX - minX) * PX_PER_UNIT), h: Math.round((maxY - minY) * PX_PER_UNIT) };
}

const f2 = (v: number) => v.toFixed(2);

export interface Overlay {
  /** Lines to highlight (evidence images only), with a colour each. */
  lines?: { id: string; color: string }[];
  /** Panels to tint, with a text tag drawn at their interior point (evidence images only). */
  panels?: { id: string; color: string; tag?: string }[];
}

/**
 * SVG of the case. `overlay` is used only for the reviewer's evidence images, never for the model.
 * `frameItems` fixes the frame across a case and its counterfactuals, so only the moved mark differs.
 */
export function caseSvg(m: OracleModel, items: Item[], overlay: Overlay = {}, frameItems: Item[] = items): string {
  const fr = frameFor(m, frameItems);
  const px = (p: Point): [number, number] => [(p.x - fr.minX) * PX_PER_UNIT, (fr.maxY - p.y) * PX_PER_UNIT];
  const P = (p: Point) => px(p).map(f2).join(" ");
  const poly = (pl: readonly Point[]) => `M${pl.map(P).join(" L")}`;
  const ring = (r: readonly Point[]) => `${poly(r)} Z`;
  const out: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${fr.w}" height="${fr.h}" viewBox="0 0 ${fr.w} ${fr.h}">`,
    `<rect width="${fr.w}" height="${fr.h}" fill="#ffffff"/>`,
  ];

  for (const t of overlay.panels ?? []) {
    const p = m.panels.find((q) => q.id === t.id)!;
    out.push(`<path d="${ring(p.outer)} ${p.holes.map(ring).join(" ")}" fill="${t.color}" fill-opacity="0.35" fill-rule="evenodd"/>`);
  }
  for (const it of items)
    if (it.kind === "region") {
      const [x, y] = px({ x: it.x, y: it.y + it.height });
      out.push(`<rect x="${f2(x)}" y="${f2(y)}" width="${f2(it.width * PX_PER_UNIT)}" height="${f2(it.height * PX_PER_UNIT)}" fill="${it.color}" fill-opacity="${STYLE.regionFillOpacity}"/>`);
    }

  const hl = new Map((overlay.lines ?? []).map((l) => [l.id, l.color]));
  for (const l of m.lines) {
    const crease = l.kind === "crease" || l.kind === "gap-crease";
    const d = l.polylines.map(poly).join(" ");
    if (hl.has(l.id)) out.push(`<path d="${d}" fill="none" stroke="${hl.get(l.id)}" stroke-width="${STYLE.lineWidthPx * 3.5}" stroke-opacity="0.55" stroke-linecap="round"/>`);
    out.push(
      `<path d="${d}" fill="none" stroke="#000000" stroke-width="${STYLE.lineWidthPx}" stroke-linecap="butt" stroke-linejoin="miter"${crease ? ` stroke-dasharray="${STYLE.creaseDashPx.join(" ")}"` : ""}/>`,
    );
  }

  const text = (s: string, at: Point, color: string, h = LABEL_H) => {
    const d = textPath(s, at.x, at.y, h, px);
    return `<path d="${d}" fill="none" stroke="#ffffff" stroke-width="${f2(PX_PER_UNIT * 2.6)}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${color}" stroke-width="${f2(PX_PER_UNIT * 0.9)}" stroke-linecap="round" stroke-linejoin="round"/>`;
  };
  for (const it of items) {
    if (it.kind === "region") {
      const [x, y] = px({ x: it.x, y: it.y + it.height });
      out.push(`<rect x="${f2(x)}" y="${f2(y)}" width="${f2(it.width * PX_PER_UNIT)}" height="${f2(it.height * PX_PER_UNIT)}" fill="none" stroke="${it.color}" stroke-width="${STYLE.regionStrokePx}"/>`);
      out.push(text(it.label, it.labelAt, it.color));
    } else if (it.kind === "dot") {
      const [x, y] = px(it);
      out.push(`<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(DOT_R * PX_PER_UNIT)}" fill="${STYLE.labelColor}"/>`);
      out.push(text(it.label, it.labelAt, STYLE.labelColor));
    } else if (it.kind === "pointer") {
      const [hx, hy] = px(it.head);
      const [tx, ty] = px(it.tail);
      const n = Math.hypot(hx - tx, hy - ty);
      const u = [(hx - tx) / n, (hy - ty) / n] as const;
      const a = 4 * PX_PER_UNIT;
      const b = 1.6 * PX_PER_UNIT;
      const base = [hx - u[0] * a, hy - u[1] * a];
      out.push(`<path d="M${f2(tx)} ${f2(ty)} L${f2(base[0]!)} ${f2(base[1]!)}" stroke="${STYLE.labelColor}" stroke-width="${f2(PX_PER_UNIT * 0.8)}" fill="none"/>`);
      out.push(`<path d="M${f2(hx)} ${f2(hy)} L${f2(base[0]! - u[1] * b)} ${f2(base[1]! + u[0] * b)} L${f2(base[0]! + u[1] * b)} ${f2(base[1]! - u[0] * b)} Z" fill="${STYLE.labelColor}"/>`);
      out.push(text(it.label, it.labelAt, STYLE.labelColor));
    } else {
      const [x, y] = px(it);
      out.push(`<circle cx="${f2(x)}" cy="${f2(y)}" r="${f2(PANEL_LABEL_R * PX_PER_UNIT)}" fill="#ffffff" stroke="${STYLE.labelColor}" stroke-width="${f2(PX_PER_UNIT * 0.6)}"/>`);
      out.push(text(it.label, { x: it.x - textWidth(it.label, LABEL_H * 0.75) / 2, y: it.y - (LABEL_H * 0.75) / 2 }, STYLE.labelColor, LABEL_H * 0.75));
    }
  }
  for (const t of overlay.panels ?? [])
    if (t.tag) {
      const p = m.panels.find((q) => q.id === t.id)!;
      out.push(text(t.tag, { x: p.interiorPoint.x - textWidth(t.tag, 6) / 2, y: p.interiorPoint.y + 8 }, "#111111", 6));
    }
  out.push("</svg>");
  return out.join("\n");
}

export const renderCasePng = (svg: string): Buffer => renderPng(svg);
