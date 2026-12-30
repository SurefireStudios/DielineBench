/**
 * Raster region labelling of a supplied JPG preview, used by Gate 1 as a check
 * that does not depend on the parser's planar arrangement: regions are found by
 * flood fill on the JPG's own ink, after closing crease dashes and drafting gaps
 * with a disk dilation.
 */
import type { BBox, Point } from "@dielinebench/eps-parser";
import { decodeJpeg, INK_THRESHOLD } from "./correspondence";

export interface RasterRegion {
  label: number;
  /** Non-ink pixels of the component (before ink pixels were shared out). */
  corePixels: number;
  /** Pixels after every ink pixel was given to its nearest region (≈ area up to the line centres). */
  pixels: number;
  /** A core pixel near the component's centroid, in source units. */
  sample: Point;
}

export interface RasterSeam {
  a: number;
  b: number;
  /** Seam length in pixels (4-neighbour label changes). */
  pixels: number;
  /** Share of seam pixels with original JPG ink within one pixel. */
  inkFraction: number;
  /** Up to 11 seam pixels, evenly spread along the seam (source units). */
  samples: Point[];
}

export interface RasterLabelling {
  width: number;
  height: number;
  /** Source units per pixel (x, y). */
  unitsPerPx: { x: number; y: number };
  /** Original ink mask (1 = ink). */
  ink: Uint8Array;
  /** Component label per pixel before ink was shared out (0 = outside, -1 = dilated ink). */
  core: Int32Array;
  /** Label per pixel after sharing ink pixels out (0 = outside). */
  full: Int32Array;
  regions: RasterRegion[];
  seams: RasterSeam[];
  removedSpecks: number;
  toPixel: (p: Point) => { x: number; y: number };
  toSource: (x: number, y: number) => Point;
}

export const RASTER_DILATION_PX = 6;
const SPECK_PX = 20;

function dilateDisk(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  const offs: [number, number][] = [];
  const ri = Math.floor(r);
  for (let dy = -ri; dy <= ri; dy++) for (let dx = -ri; dx <= ri; dx++) if (dx * dx + dy * dy <= r * r) offs.push([dx, dy]);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!m[y * w + x]) continue;
      for (const [dx, dy] of offs) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h) out[yy * w + xx] = 1;
      }
    }
  return out;
}

export function labelJpegRegions(jpg: Uint8Array, bbox: BBox, dilationPx = RASTER_DILATION_PX): RasterLabelling {
  const img = decodeJpeg(jpg);
  const w = img.width;
  const h = img.height;
  const ink = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const lum = 0.299 * img.data[4 * i]! + 0.587 * img.data[4 * i + 1]! + 0.114 * img.data[4 * i + 2]!;
    if (lum < INK_THRESHOLD) ink[i] = 1;
  }
  const closed = dilateDisk(ink, w, h, dilationPx);
  const sx = w / (bbox.maxX - bbox.minX);
  const sy = h / (bbox.maxY - bbox.minY);

  // Components of non-ink pixels; everything reachable from the image border is "outside" (0).
  const core = new Int32Array(w * h).fill(-2);
  for (let i = 0; i < w * h; i++) if (closed[i]) core[i] = -1;
  const comps: number[][] = [];
  const stack: number[] = [];
  const flood = (start: number, label: number, keep: number[] | null) => {
    core[start] = label;
    stack.push(start);
    while (stack.length) {
      const i = stack.pop()!;
      keep?.push(i);
      const x = i % w;
      const y = (i / w) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
        if (j >= 0 && core[j] === -2) {
          core[j] = label;
          stack.push(j);
        }
    }
  };
  for (let x = 0; x < w; x++)
    for (const i of [x, (h - 1) * w + x]) if (core[i] === -2) flood(i, 0, null);
  for (let y = 0; y < h; y++)
    for (const i of [y * w, y * w + w - 1]) if (core[i] === -2) flood(i, 0, null);
  let removedSpecks = 0;
  for (let i = 0; i < w * h; i++) {
    if (core[i] !== -2) continue;
    const pix: number[] = [];
    flood(i, comps.length + 1, pix);
    if (pix.length < SPECK_PX) {
      for (const j of pix) core[j] = -1;
      removedSpecks++;
    } else comps.push(pix);
  }
  // Relabel to 1..n in discovery order (specks left gaps).
  const relabel = new Map<number, number>();
  for (let i = 0; i < w * h; i++) if (core[i]! > 0 && !relabel.has(core[i]!)) relabel.set(core[i]!, relabel.size + 1);
  for (let i = 0; i < w * h; i++) if (core[i]! > 0) core[i] = relabel.get(core[i]!)!;

  // Share ink pixels out to the nearest labelled pixel (multi-source BFS, deterministic order).
  const full = Int32Array.from(core);
  let queue: number[] = [];
  for (let i = 0; i < w * h; i++) if (full[i]! >= 0) queue.push(i);
  while (queue.length) {
    const next: number[] = [];
    for (const i of queue) {
      const x = i % w;
      const y = (i / w) | 0;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1])
        if (j >= 0 && full[j] === -1) {
          full[j] = full[i]!;
          next.push(j);
        }
    }
    queue = next;
  }

  const n = relabel.size;
  const corePx = new Array<number>(n + 1).fill(0);
  const fullPx = new Array<number>(n + 1).fill(0);
  const cx = new Array<number>(n + 1).fill(0);
  const cy = new Array<number>(n + 1).fill(0);
  for (let i = 0; i < w * h; i++) {
    const c = core[i]!;
    if (c > 0) {
      corePx[c]!++;
      cx[c]! += i % w;
      cy[c]! += (i / w) | 0;
    }
    if (full[i]! > 0) fullPx[full[i]!]!++;
  }
  const best = new Array<{ i: number; d: number } | null>(n + 1).fill(null);
  for (let i = 0; i < w * h; i++) {
    const c = core[i]!;
    if (c <= 0) continue;
    const d = Math.hypot((i % w) - cx[c]! / corePx[c]!, ((i / w) | 0) - cy[c]! / corePx[c]!);
    if (!best[c] || d < best[c]!.d) best[c] = { i, d };
  }
  const toSource = (x: number, y: number): Point => ({ x: bbox.minX + (x + 0.5) / sx, y: bbox.maxY - (y + 0.5) / sy });
  const regions: RasterRegion[] = [];
  for (let c = 1; c <= n; c++) {
    const i = best[c]!.i;
    regions.push({ label: c, corePixels: corePx[c]!, pixels: fullPx[c]!, sample: toSource(i % w, (i / w) | 0) });
  }

  // Seams between labels, with the original ink seen along them.
  const seamMap = new Map<string, { a: number; b: number; pixels: number; inked: number; at: number[] }>();
  const inkNear = (i: number) => {
    const x = i % w;
    const y = (i / w) | 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        const yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < w && yy < h && ink[yy * w + xx]) return true;
      }
    return false;
  };
  for (let i = 0; i < w * h; i++) {
    const x = i % w;
    for (const j of [x < w - 1 ? i + 1 : -1, i + w < w * h ? i + w : -1]) {
      if (j < 0 || full[i] === full[j]) continue;
      const a = Math.min(full[i]!, full[j]!);
      const b = Math.max(full[i]!, full[j]!);
      const k = `${a}|${b}`;
      if (!seamMap.has(k)) seamMap.set(k, { a, b, pixels: 0, inked: 0, at: [] });
      const s = seamMap.get(k)!;
      s.pixels++;
      s.at.push(i);
      if (inkNear(i)) s.inked++;
    }
  }
  const seams = [...seamMap.values()]
    .map((s) => {
      const k = Math.min(11, s.at.length);
      const samples = Array.from({ length: k }, (_, j) => s.at[Math.floor(((j + 0.5) * s.at.length) / k)]!).map((i) => toSource(i % w, (i / w) | 0));
      return { a: s.a, b: s.b, pixels: s.pixels, inkFraction: Math.round((s.inked / s.pixels) * 1000) / 1000, samples };
    })
    .sort((p, q) => p.a - q.a || p.b - q.b);

  return {
    width: w,
    height: h,
    unitsPerPx: { x: 1 / sx, y: 1 / sy },
    ink,
    core,
    full,
    regions,
    seams,
    removedSpecks,
    toPixel: (p) => ({ x: Math.floor((p.x - bbox.minX) * sx), y: Math.floor((bbox.maxY - p.y) * sy) }),
    toSource,
  };
}
