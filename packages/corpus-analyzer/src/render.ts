import { Resvg } from "@resvg/resvg-js";
import type { BBox, Segment } from "@dielinebench/eps-parser";
import type { VectorPath } from "./classify";
import type { NormalizedDesign } from "./design";

const f = (v: number) => (Math.round(v * 1000) / 1000).toString();

export function pathD(segs: readonly Segment[], closed: boolean): string {
  if (segs.length === 0) return "";
  const parts = [`M${f(segs[0]!.from.x)} ${f(segs[0]!.from.y)}`];
  for (const s of segs) {
    if (s.kind === "line") parts.push(`L${f(s.to.x)} ${f(s.to.y)}`);
    else parts.push(`C${f(s.c1.x)} ${f(s.c1.y)} ${f(s.c2.x)} ${f(s.c2.y)} ${f(s.to.x)} ${f(s.to.y)}`);
  }
  if (closed) parts.push("Z");
  return parts.join("");
}

export const COLORS = {
  cut: "#111111",
  crease: "#1c6dd0",
  unclassified: "#e8590c",
  excluded: "#9b59b6",
  panelFill: ["#fff3bf", "#d3f9d8", "#d0ebff", "#ffe3e3", "#e5dbff", "#c3fae8", "#ffe8cc", "#f1f3f5"],
};

export interface StyleOptions {
  /** User units per output pixel; sizes below are given in pixels. */
  unitsPerPx: number;
  showUnclassified?: boolean;
  showExcluded?: boolean;
  showPanels?: boolean;
  only?: "cut" | "crease";
}

/** The geometry of a design as SVG elements in source coordinates (y up; wrap in a flipping group). */
export function geometryElements(d: NormalizedDesign, o: StyleOptions): string {
  const u = o.unitsPerPx;
  const out: string[] = [];
  if (o.showPanels) {
    (d.panels?.panelCandidates ?? []).forEach((p, i) => {
      const rings = [p.boundary, ...p.holes]
        .map((r) => "M" + r.map((q) => `${f(q.x)} ${f(q.y)}`).join("L") + "Z")
        .join("");
      out.push(`<path d="${rings}" fill="${COLORS.panelFill[i % COLORS.panelFill.length]}" fill-rule="evenodd" stroke="none"/>`);
    });
  }
  const draw = (paths: readonly VectorPath[], stroke: string, width: number, dash: string | null, extra = "") => {
    for (const p of paths) {
      const d0 = pathD(p.segments, p.closed);
      if (!d0) continue;
      out.push(
        `<path d="${d0}" fill="none" stroke="${stroke}" stroke-width="${f(width * u)}"${dash ? ` stroke-dasharray="${dash}"` : ""} stroke-linejoin="round" stroke-linecap="butt"${extra}/>`,
      );
    }
  };
  if (o.only !== "crease") draw(d.cutPaths, COLORS.cut, 1.6, null);
  if (o.only !== "cut") draw(d.creasePaths, COLORS.crease, 1.3, `${f(5 * u)} ${f(3.5 * u)}`);
  if (o.showUnclassified !== false && !o.only)
    draw(d.unclassifiedPaths, COLORS.unclassified, 3, `${f(7 * u)} ${f(3 * u)} ${f(1.5 * u)} ${f(3 * u)}`, ' stroke-opacity="0.9"');
  if (o.showExcluded && !o.only) draw(d.excludedPaths, COLORS.excluded, 1, `${f(1.5 * u)} ${f(2.5 * u)}`, ' stroke-opacity="0.8"');
  return out.join("\n");
}

export function viewBoxFor(b: BBox, marginFrac = 0.04): { x: number; y: number; w: number; h: number } {
  const w = Math.max(b.maxX - b.minX, 1);
  const h = Math.max(b.maxY - b.minY, 1);
  const m = Math.max(w, h) * marginFrac;
  return { x: b.minX - m, y: b.minY - m, w: w + 2 * m, h: h + 2 * m };
}

const flip = (vb: { y: number; h: number }) => `matrix(1 0 0 -1 0 ${f(2 * vb.y + vb.h)})`;

export function designSvg(d: NormalizedDesign, pxWidth: number, opts: Omit<StyleOptions, "unitsPerPx"> & { legend?: boolean } = {}): string {
  const vb = viewBoxFor(d.geometryBoundingBox);
  const u = vb.w / pxWidth;
  const pxHeight = Math.round((vb.h / vb.w) * pxWidth);
  const legend = opts.legend
    ? `<g font-family="Arial, Helvetica, sans-serif" font-size="${f(11 * u)}" fill="#333">
<text x="${f(vb.x + 6 * u)}" y="${f(vb.y + 14 * u)}">${d.id}  cut ${d.cutPaths.length} · crease ${d.creasePaths.length} · unclassified ${d.unclassifiedPaths.length}</text></g>`
    : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${pxWidth}" height="${pxHeight}" viewBox="${f(vb.x)} ${f(vb.y)} ${f(vb.w)} ${f(vb.h)}">
<rect x="${f(vb.x)}" y="${f(vb.y)}" width="${f(vb.w)}" height="${f(vb.h)}" fill="#ffffff"/>
<g transform="${flip(vb)}">
${geometryElements(d, { ...opts, unitsPerPx: u })}
</g>
${legend}
</svg>
`;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

export interface SheetItem {
  design: NormalizedDesign;
  caption: string;
}

/** Grid contact sheet; each cell shows the parser render with the ID (and caption) beneath. */
export function contactSheetSvg(title: string, items: readonly SheetItem[], columns = 5, cell = 300): string {
  const labelH = 44;
  const pad = 14;
  const headerH = 70;
  const rows = Math.max(1, Math.ceil(items.length / columns));
  const W = columns * cell;
  const H = headerH + rows * (cell + labelH);
  const cells = items.map((it, i) => {
    const cx = (i % columns) * cell;
    const cy = headerH + Math.floor(i / columns) * (cell + labelH);
    const vb = viewBoxFor(it.design.geometryBoundingBox, 0.02);
    const inner = cell - 2 * pad;
    const u = Math.max(vb.w, vb.h) / inner;
    return `<g>
<rect x="${cx + 4}" y="${cy + 4}" width="${cell - 8}" height="${cell + labelH - 8}" fill="#ffffff" stroke="#d0d4d9" rx="6"/>
<svg x="${cx + pad}" y="${cy + pad}" width="${inner}" height="${inner}" viewBox="${f(vb.x)} ${f(vb.y)} ${f(vb.w)} ${f(vb.h)}" preserveAspectRatio="xMidYMid meet">
<g transform="${flip(vb)}">${geometryElements(it.design, { unitsPerPx: u })}</g>
</svg>
<text x="${cx + cell / 2}" y="${cy + cell + 6}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="17" font-weight="bold" fill="#111">${esc(it.design.id)}</text>
<text x="${cx + cell / 2}" y="${cy + cell + 26}" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="12.5" fill="#555">${esc(it.caption)}</text>
</g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<rect width="${W}" height="${H}" fill="#f4f5f7"/>
<text x="20" y="32" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="bold" fill="#111">${esc(title)}</text>
<text x="20" y="56" font-family="Arial, Helvetica, sans-serif" font-size="13" fill="#444">black solid = candidate CUT · blue dashed = candidate CREASE · orange dash-dot = UNCLASSIFIED (review)</text>
${cells.join("\n")}
</svg>
`;
}

export interface PixelFrame {
  /** Source bbox that maps onto the full raster (the JPG previews cover %%HiResBoundingBox). */
  bbox: BBox;
  width: number;
  height: number;
  dx?: number;
  dy?: number;
}

/** Source -> pixel transform: px = (x - minX) * sx + dx, py = (maxY - y) * sy + dy. */
export function frameTransform(fr: PixelFrame): string {
  const sx = fr.width / (fr.bbox.maxX - fr.bbox.minX);
  const sy = fr.height / (fr.bbox.maxY - fr.bbox.minY);
  return `matrix(${f(sx)} 0 0 ${f(-sy)} ${f(-fr.bbox.minX * sx + (fr.dx ?? 0))} ${f(fr.bbox.maxY * sy + (fr.dy ?? 0))})`;
}

/**
 * Faithful raster of classified geometry in a pixel frame: black strokes with
 * the EPS stroke widths and dash arrays (used for pixel correspondence).
 */
export function faithfulSvg(d: NormalizedDesign, fr: PixelFrame, include: { unclassified?: boolean } = {}): string {
  // Painter's model: source order, with white (knockout) fills painted so they hide earlier lines.
  const knockouts = d.excludedPaths.filter((p) => p.paint.fill === "white");
  const paths = [...d.cutPaths, ...d.creasePaths, ...knockouts, ...(include.unclassified ? d.unclassifiedPaths : [])].sort(
    (a, b) => a.sourceOrder - b.sourceOrder || a.subpathIndex - b.subpathIndex,
  );
  const els = paths
    .map((p) => {
      const dash = p.dashPattern.length ? ` stroke-dasharray="${p.dashPattern.join(" ")}" stroke-dashoffset="${p.dashPhase}"` : "";
      const cap = ["butt", "round", "square"][p.lineCap] ?? "butt";
      const fill = p.paint.fill === "white" ? "#fff" : p.paint.filled ? "#000" : "none";
      const stroke = p.paint.stroked ? ` stroke="#000" stroke-width="${p.strokeWidth ?? 1}" stroke-linecap="${cap}"` : "";
      return `<path d="${pathD(p.segments, p.closed)}" fill="${fill}"${stroke}${dash}/>`;
    })
    .join("\n");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${fr.width}" height="${fr.height}" viewBox="0 0 ${fr.width} ${fr.height}">
<rect width="${fr.width}" height="${fr.height}" fill="#fff"/>
<g transform="${frameTransform(fr)}">${els}</g>
</svg>`;
}

/** JPG (faded) with parser geometry drawn on top in the same pixel frame. */
export function overlaySvg(d: NormalizedDesign, fr: PixelFrame, jpgBase64: string): string {
  const sx = fr.width / (fr.bbox.maxX - fr.bbox.minX);
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${fr.width}" height="${fr.height}" viewBox="0 0 ${fr.width} ${fr.height}">
<rect width="${fr.width}" height="${fr.height}" fill="#fff"/>
<image width="${fr.width}" height="${fr.height}" xlink:href="data:image/jpeg;base64,${jpgBase64}" opacity="0.45"/>
<g transform="${frameTransform(fr)}" stroke-opacity="0.75">${geometryElements(d, { unitsPerPx: 1 / sx, showExcluded: true })}</g>
</svg>`;
}

export function sideBySideSvg(d: NormalizedDesign, fr: PixelFrame, jpgBase64: string): string {
  const gap = 24;
  const sx = fr.width / (fr.bbox.maxX - fr.bbox.minX);
  const top = 34;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${2 * fr.width + gap}" height="${fr.height + top}" viewBox="0 0 ${2 * fr.width + gap} ${fr.height + top}">
<rect width="100%" height="100%" fill="#fff"/>
<text x="8" y="22" font-family="Arial, Helvetica, sans-serif" font-size="18" fill="#111">${esc(d.id)} — supplied JPG</text>
<text x="${fr.width + gap + 8}" y="22" font-family="Arial, Helvetica, sans-serif" font-size="18" fill="#111">${esc(d.id)} — parser render (EPS geometry)</text>
<image y="${top}" width="${fr.width}" height="${fr.height}" xlink:href="data:image/jpeg;base64,${jpgBase64}"/>
<rect x="${fr.width + gap / 2 - 1}" y="${top}" width="2" height="${fr.height}" fill="#ccc"/>
<g transform="translate(${fr.width + gap} ${top})"><g transform="${frameTransform(fr)}">${geometryElements(d, { unitsPerPx: 1 / sx })}</g></g>
</svg>`;
}

export interface RenderOptions {
  fitWidth?: number;
  fonts?: boolean;
}

export function renderPng(svg: string, o: RenderOptions = {}): Buffer {
  const r = new Resvg(svg, {
    fitTo: o.fitWidth ? { mode: "width", value: o.fitWidth } : { mode: "original" },
    background: "#ffffff",
    font: { loadSystemFonts: o.fonts ?? false, defaultFontFamily: "Arial" },
  });
  return r.render().asPng();
}

/** Render to raw RGBA pixels at the SVG's own size. */
export function renderPixels(svg: string): { width: number; height: number; pixels: Uint8Array } {
  const img = new Resvg(svg, { fitTo: { mode: "original" }, background: "#ffffff", font: { loadSystemFonts: false } }).render();
  return { width: img.width, height: img.height, pixels: new Uint8Array(img.pixels) };
}
