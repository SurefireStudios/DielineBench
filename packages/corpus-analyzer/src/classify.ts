import type { BBox, LayerInfo, ParsedEps, RawPath, Segment } from "@dielinebench/eps-parser";
import { flattenSegment, pointInRing, samplePoints, segmentsBBox, segmentsLength, signedArea } from "@dielinebench/geometry";

export type PathClass = "cut" | "crease" | "unclassified" | "excluded";

/**
 * Dash families observed in the corpus:
 *  solid      []                      -> candidate CUT
 *  dash-3     [3]                     -> candidate CREASE (corpus default)
 *  dash-other any other dash with on-length > 0.1 (e.g. [9 3], [5], [5 1]) -> candidate CREASE, flagged
 *  dotted     on-length <= 0.1 (e.g. [0.01 2]) -> UNCLASSIFIED (role ambiguous), flagged
 */
export type DashFamily = "solid" | "dash-3" | "dash-other" | "dotted";

export function dashFamily(dash: readonly number[]): DashFamily {
  if (dash.length === 0 || dash.every((d) => d === 0)) return "solid";
  if (dash.length === 1 && dash[0] === 3) return "dash-3";
  if ((dash[0] ?? 0) <= 0.1) return "dotted";
  return "dash-other";
}

export const dashKey = (dash: readonly number[]): string => `[${dash.join(" ")}]`;

export interface VectorPath {
  id: string;
  segments: Segment[];
  closed: boolean;
  strokeWidth?: number;
  dashPattern: number[];
  dashPhase: number;
  dashFamily: DashFamily;
  /** PostScript line cap (0 butt, 1 round, 2 square); matters for dotted strokes. */
  lineCap: number;
  sourceOrder: number;
  subpathIndex: number;
  paint: { stroked: boolean; filled: boolean; fill: FillKind; operator: string };
  /** Length of this path lying under a later white (knockout) fill, i.e. not visible when printed. */
  occludedLength?: number;
  layer: number;
  compoundId: number | null;
  source: { startLine: number; endLine: number };
  /** Why the path received its class (always non-empty). */
  reasons: string[];
}

export interface ClassifiedGeometry {
  cutPaths: VectorPath[];
  creasePaths: VectorPath[];
  unclassifiedPaths: VectorPath[];
  /** Non-guide excluded paths (hidden layer, unpainted). Guides are summarised separately. */
  excludedPaths: VectorPath[];
  guides: { count: number; byPaint: Record<string, number>; firstLine: number | null };
  occlusion: OcclusionSummary;
}

export interface OcclusionSummary {
  /** White-filled closed shapes (painter's-model occluders). */
  occluders: number;
  affectedPaths: number;
  /** Total cut + crease length hidden under later knockout fills (source units, ±0.5). */
  hiddenLength: number;
}

const OCCLUSION_STEP = 0.5;

/**
 * Painter's model check: a white fill hides anything painted before it.
 * Measures (does not remove) cut/crease length lying strictly inside a later
 * knockout fill, more than the path's stroke half-width from the fill edge.
 */
export function measureOcclusion(g: Omit<ClassifiedGeometry, "occlusion">): OcclusionSummary {
  const all = [...g.cutPaths, ...g.creasePaths, ...g.unclassifiedPaths, ...g.excludedPaths];
  const occluders = all
    .filter((p) => p.paint.fill === "white" && p.segments.length > 0)
    .map((p) => ({ order: p.sourceOrder, ring: p.segments.flatMap((s) => flattenSegment(s, 1).slice(0, -1)) }))
    .filter((o) => o.ring.length >= 3 && Math.abs(signedArea(o.ring)) > 0.5);
  let affected = 0;
  let hidden = 0;
  for (const p of [...g.cutPaths, ...g.creasePaths]) {
    const later = occluders.filter((o) => o.order > p.sourceOrder);
    if (!later.length) continue;
    const margin = (p.strokeWidth ?? 1) / 2 + 0.1;
    let n = 0;
    for (const pt of samplePoints(p.segments, OCCLUSION_STEP)) {
      if (later.some((o) => pointInRing(pt, o.ring) && distanceToRing(pt, o.ring) > margin)) n++;
    }
    if (n > 0) {
      p.occludedLength = Math.round(n * OCCLUSION_STEP * 100) / 100;
      affected++;
      hidden += p.occludedLength;
    }
  }
  return { occluders: occluders.length, affectedPaths: affected, hiddenLength: Math.round(hidden * 100) / 100 };
}

function distanceToRing(pt: { x: number; y: number }, ring: readonly { x: number; y: number }[]): number {
  let best = Infinity;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    const t = l2 ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / l2)) : 0;
    best = Math.min(best, Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy)));
  }
  return best;
}

/** Paths extending more than this beyond %%HiResBoundingBox are treated as suspicious. */
export const BBOX_TOLERANCE_PT = 1;

function toVectorPath(p: RawPath, reasons: string[]): VectorPath {
  return {
    id: p.id + (p.subpathIndex > 0 ? `.${p.subpathIndex}` : ""),
    segments: p.segments,
    closed: p.closed,
    strokeWidth: p.stroked ? p.strokeWidth : undefined,
    dashPattern: p.dashPattern,
    dashPhase: p.dashPhase,
    dashFamily: dashFamily(p.dashPattern),
    lineCap: p.lineCap,
    sourceOrder: p.sourceOrder,
    subpathIndex: p.subpathIndex,
    paint: { stroked: p.stroked, filled: p.filled, fill: fillKind(p), operator: p.source.paintOperator },
    layer: p.layer,
    compoundId: p.compoundId,
    source: { startLine: p.source.startLine, endLine: p.source.endLine },
    reasons,
  };
}

function enclosedArea(segs: readonly Segment[]): number {
  const ring = segs.flatMap((s) => flattenSegment(s, 1).slice(0, -1));
  return ring.length >= 3 ? Math.abs(signedArea(ring)) : 0;
}

function exceeds(b: BBox, ref: BBox, tol: number): boolean {
  return b.minX < ref.minX - tol || b.minY < ref.minY - tol || b.maxX > ref.maxX + tol || b.maxY > ref.maxY + tol;
}

export type FillKind = "none" | "white" | "black" | "other";

export function fillKind(p: Pick<RawPath, "filled" | "fillColor">): FillKind {
  if (!p.filled) return "none";
  const c = p.fillColor;
  if (c.space === "cmyk") {
    const [cc, m, y, k] = c.values;
    if (cc === 0 && m === 0 && y === 0 && k === 0) return "white";
    if (k === 1 || (cc === 1 && m === 1 && y === 1)) return "black";
    return "other";
  }
  if (c.space === "gray") return c.values[0] === 1 ? "white" : c.values[0] === 0 ? "black" : "other";
  return "other";
}

const isBlack = (p: RawPath) =>
  p.strokeColor.space === "cmyk"
    ? p.strokeColor.values.join(" ") === "0 0 0 1"
    : p.strokeColor.space === "gray"
      ? p.strokeColor.values[0] === 0
      : false;

export function classifyPath(p: RawPath, layers: readonly LayerInfo[], hiRes: BBox | null): { cls: PathClass; reasons: string[] } {
  const layer = layers[p.layer];
  if (p.isGuide) return { cls: "excluded", reasons: [`illustrator-guide (${p.source.paintOperator})`] };
  if (layer && !layer.visible) return { cls: "excluded", reasons: [`hidden-layer '${layer.name ?? p.layer}'`] };
  if (layer && !layer.printing) return { cls: "excluded", reasons: [`non-printing-layer '${layer.name ?? p.layer}'`] };
  if (!p.stroked && !p.filled) return { cls: "excluded", reasons: ["unpainted-path"] };

  const reasons: string[] = [];
  const length = segmentsLength(p.segments);
  if (length < 0.01) {
    // A zero-length stroked subpath paints nothing with butt caps (PLRM 4.5.2); with round caps it paints a dot.
    if (!p.filled && p.lineCap !== 1) return { cls: "excluded", reasons: ["zero-length stray anchor point (paints nothing)"] };
    return { cls: "unclassified", reasons: ["degenerate-zero-length (would paint a dot)"] };
  }
  if (p.filled) {
    const area = p.closed || p.source.paintOperator === "b" || p.source.paintOperator === "f" ? enclosedArea(p.segments) : 0;
    const fill = fillKind(p);
    if (!p.stroked) {
      if (fill === "white" && area > 0.5)
        return { cls: "excluded", reasons: [`knockout fill (white, area ${area.toFixed(2)} pt²): paints no line but occludes geometry drawn before it`] };
      return { cls: "unclassified", reasons: [`filled-shape (${fill} fill, area ${area.toFixed(2)} pt²)`] };
    }
    if (area > 0.5 && fill !== "white") return { cls: "unclassified", reasons: [`filled-and-stroked-shape (${fill} fill, area ${area.toFixed(2)} pt²)`] };
    reasons.push(area > 0.5 ? "white (knockout) fill: stroke classified; fill occludes geometry drawn before it" : "fill ignored: path encloses no area");
  }
  if (!isBlack(p)) return { cls: "unclassified", reasons: [`non-black-stroke ${JSON.stringify(p.strokeColor)}`] };
  if (hiRes && exceeds(segmentsBBox(p.segments), hiRes, BBOX_TOLERANCE_PT)) {
    return { cls: "unclassified", reasons: [...reasons, "outside-declared-hires-bbox"] };
  }
  const fam = dashFamily(p.dashPattern);
  switch (fam) {
    case "solid":
      return { cls: "cut", reasons: [...reasons, "solid stroke -> candidate CUT"] };
    case "dash-3":
      return { cls: "crease", reasons: [...reasons, "dash [3] -> candidate CREASE"] };
    case "dash-other":
      return { cls: "crease", reasons: [...reasons, `nonstandard dash ${dashKey(p.dashPattern)} -> candidate CREASE (flagged)`] };
    case "dotted":
      return {
        cls: "unclassified",
        reasons: [...reasons, `dotted stroke ${dashKey(p.dashPattern)}: role ambiguous (perforation / score / annotation)`],
      };
  }
}

export function classifyParsed(parsed: ParsedEps): ClassifiedGeometry {
  const out: ClassifiedGeometry = {
    cutPaths: [],
    creasePaths: [],
    unclassifiedPaths: [],
    excludedPaths: [],
    guides: { count: 0, byPaint: {}, firstLine: null },
    occlusion: { occluders: 0, affectedPaths: 0, hiddenLength: 0 },
  };
  for (const p of parsed.paths) {
    const { cls, reasons } = classifyPath(p, parsed.layers, parsed.header.hiResBoundingBox);
    if (p.isGuide) {
      out.guides.count++;
      const k = p.guideSourcePaint ?? "?";
      out.guides.byPaint[k] = (out.guides.byPaint[k] ?? 0) + 1;
      out.guides.firstLine ??= p.source.startLine;
      continue;
    }
    const vp = toVectorPath(p, reasons);
    if (cls === "cut") out.cutPaths.push(vp);
    else if (cls === "crease") out.creasePaths.push(vp);
    else if (cls === "unclassified") out.unclassifiedPaths.push(vp);
    else out.excludedPaths.push(vp);
  }
  out.occlusion = measureOcclusion(out);
  return out;
}
