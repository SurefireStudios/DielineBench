import jpeg from "jpeg-js";
import type { NormalizedDesign } from "./design";
import { faithfulSvg, renderPixels, type PixelFrame } from "./render";

/** Pixels darker than this (0-255 luminance) count as ink. */
export const INK_THRESHOLD = 160;
/** A pixel "matches" if ink of the other image lies within this Chebyshev radius. */
export const MATCH_RADIUS_PX = 3;
const SEARCH_RADIUS_PX = 4;

export interface CorrespondenceResult {
  jpgWidth: number;
  jpgHeight: number;
  /** Pixel size implied by %%HiResBoundingBox at 200 dpi. */
  expectedWidth: number;
  expectedHeight: number;
  /** Pixels per source unit actually used (jpg size / hires bbox size). */
  scaleX: number;
  scaleY: number;
  bestOffset: { dx: number; dy: number };
  jpgInkPixels: number;
  geometryInkPixels: number;
  /** Share of JPG ink explained by parsed geometry. */
  recall: number;
  /** Share of parsed-geometry ink present in the JPG. */
  precision: number;
  f1: number;
  /** Same metrics if unclassified paths were drawn too (null when there are none). */
  withUnclassified: { recall: number; precision: number; f1: number } | null;
}

export function decodeJpeg(buf: Uint8Array): { width: number; height: number; data: Uint8Array } {
  const img = jpeg.decode(buf, { useTArray: true, formatAsRGBA: true, maxMemoryUsageInMB: 1024 });
  return { width: img.width, height: img.height, data: img.data };
}

function inkMask(rgba: Uint8Array, w: number, h: number): Uint8Array {
  const m = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const lum = 0.299 * rgba[4 * i]! + 0.587 * rgba[4 * i + 1]! + 0.114 * rgba[4 * i + 2]!;
    if (lum < INK_THRESHOLD) m[i] = 1;
  }
  return m;
}

/** Square (Chebyshev) dilation via separable running max. */
function dilate(m: Uint8Array, w: number, h: number, r: number): Uint8Array {
  // 1-D max filter of radius r along a line of `n` cells starting at `start` with `stride`.
  const pass = (src: Uint8Array, dst: Uint8Array, n: number, start: number, stride: number) => {
    let count = 0;
    for (let k = 0; k < Math.min(r, n); k++) count += src[start + k * stride]!;
    for (let k = 0; k < n; k++) {
      if (k + r < n) count += src[start + (k + r) * stride]!;
      if (k - r - 1 >= 0) count -= src[start + (k - r - 1) * stride]!;
      if (count > 0) dst[start + k * stride] = 1;
    }
  };
  const tmp = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) pass(m, tmp, w, y * w, 1);
  const out = new Uint8Array(w * h);
  for (let x = 0; x < w; x++) pass(tmp, out, h, x, w);
  return out;
}

function inkList(m: Uint8Array): Int32Array {
  let n = 0;
  for (let i = 0; i < m.length; i++) n += m[i]!;
  const out = new Int32Array(n);
  let k = 0;
  for (let i = 0; i < m.length; i++) if (m[i]) out[k++] = i;
  return out;
}

function hits(list: Int32Array, target: Uint8Array, w: number, h: number, dx: number, dy: number): number {
  let c = 0;
  for (let k = 0; k < list.length; k++) {
    const i = list[k]!;
    const x = (i % w) + dx;
    const y = ((i / w) | 0) + dy;
    if (x >= 0 && y >= 0 && x < w && y < h && target[y * w + x]) c++;
  }
  return c;
}

function score(jpgMask: Uint8Array, geoMask: Uint8Array, w: number, h: number) {
  const jpgList = inkList(jpgMask);
  const geoList = inkList(geoMask);
  const jpgDil = dilate(jpgMask, w, h, MATCH_RADIUS_PX);
  const geoDil = dilate(geoMask, w, h, MATCH_RADIUS_PX);
  let best = { dx: 0, dy: 0, recall: 0, precision: 0, f1: -1 };
  for (let dy = -SEARCH_RADIUS_PX; dy <= SEARCH_RADIUS_PX; dy++)
    for (let dx = -SEARCH_RADIUS_PX; dx <= SEARCH_RADIUS_PX; dx++) {
      // geometry shifted by (dx,dy): JPG pixel p matches if geoDil[p - d] ; geo pixel q matches if jpgDil[q + d]
      const recall = jpgList.length ? hits(jpgList, geoDil, w, h, -dx, -dy) / jpgList.length : 0;
      const precision = geoList.length ? hits(geoList, jpgDil, w, h, dx, dy) / geoList.length : 0;
      const f1 = recall + precision > 0 ? (2 * recall * precision) / (recall + precision) : 0;
      if (f1 > best.f1 + 1e-12) best = { dx, dy, recall, precision, f1 };
    }
  return { ...best, jpgInk: jpgList.length, geoInk: geoList.length };
}

export function computeCorrespondence(d: NormalizedDesign, jpgBytes: Uint8Array): CorrespondenceResult {
  const img = decodeJpeg(jpgBytes);
  const bb = d.boundingBox ?? d.geometryBoundingBox;
  const fr: PixelFrame = { bbox: bb, width: img.width, height: img.height };
  const jpgMask = inkMask(img.data, img.width, img.height);
  const geo = renderPixels(faithfulSvg(d, fr));
  const s = score(jpgMask, inkMask(geo.pixels, geo.width, geo.height), img.width, img.height);
  let withUnclassified: CorrespondenceResult["withUnclassified"] = null;
  if (d.unclassifiedPaths.length) {
    const geo2 = renderPixels(faithfulSvg(d, fr, { unclassified: true }));
    const s2 = score(jpgMask, inkMask(geo2.pixels, geo2.width, geo2.height), img.width, img.height);
    withUnclassified = { recall: r4(s2.recall), precision: r4(s2.precision), f1: r4(s2.f1) };
  }
  return {
    jpgWidth: img.width,
    jpgHeight: img.height,
    expectedWidth: Math.round(((bb.maxX - bb.minX) * 200) / 72),
    expectedHeight: Math.round(((bb.maxY - bb.minY) * 200) / 72),
    scaleX: r4(img.width / (bb.maxX - bb.minX)),
    scaleY: r4(img.height / (bb.maxY - bb.minY)),
    bestOffset: { dx: s.dx, dy: s.dy },
    jpgInkPixels: s.jpgInk,
    geometryInkPixels: s.geoInk,
    recall: r4(s.recall),
    precision: r4(s.precision),
    f1: r4(s.f1),
    withUnclassified,
  };
}

const r4 = (v: number) => Math.round(v * 10000) / 10000;
