import type { BBox, Point } from "@dielinebench/eps-parser";
import {
  bboxHeight,
  bboxValid,
  bboxWidth,
  buildArrangement,
  emptyBBox,
  findBridges,
  findGapBridges,
  faceAcross,
  regionHalfEdges,
  flattenSegment,
  groupCollinear,
  rayParity,
  round,
  samplePoints,
  segmentLength,
  segmentsBBox,
  symmetryScores,
  unionBBox,
  type Arrangement,
  type GapBridge,
  type InputPiece,
  type KindedPoint,
  type SymmetryScores,
} from "@dielinebench/geometry";
import type { ClassifiedGeometry, VectorPath } from "./classify";

/** Snapping / splitting tolerance for the planar arrangement, in source units (pt). */
export const ARRANGEMENT_TOLERANCE_PT = 0.5;
/** Free line ends this close to other geometry (ahead of them, or another free end) are joined. */
export const GAP_CLOSE_TOLERANCE_PT = 3;
const CURVE_CHORD_PT = 2;

export type PanelConfidence = "high" | "medium" | "low" | "unavailable";

export interface PanelCandidate {
  id: string;
  area: number;
  boundary: Point[];
  holes: Point[][];
  interiorPoint: Point | null;
  adjacentCreases: string[];
  neighbors: string[];
  /** Boundary length that is cut vs crease. */
  cutBoundaryLength: number;
  creaseBoundaryLength: number;
  piece: number;
}

export interface PanelSegmentation {
  panelCandidateCount: number;
  panelCandidates: PanelCandidate[];
  panelSegmentationConfidence: PanelConfidence;
  confidenceIssues: string[];
  materialArea: number;
  /** Σ panel-face area / material area from the cut-only arrangement (1 = consistent). */
  panelAreaRatio: number;
  sliverFaceCount: number;
  /** Max BFS depth over the panel crease-adjacency graph, from the largest panel of each piece. */
  panelGraphDepth: number;
}

export interface DesignFeatures {
  cutPathCount: number;
  creasePathCount: number;
  unclassifiedPathCount: number;
  excludedPathCount: number;
  guideCount: number;
  cutSegmentCount: number;
  creaseSegmentCount: number;
  lineSegmentCount: number;
  curveSegmentCount: number;
  cutCurveSegmentCount: number;
  creaseCurveSegmentCount: number;
  closedPathCount: number;
  openPathCount: number;
  /** Distinct fold lines: maximal collinear runs of straight crease segments + curved crease runs. */
  creaseLineCount: number;
  curvedCreaseRunCount: number;
  /** Connected components of all cut + crease geometry (after snapping). */
  connectedComponentCount: number;
  /** Connected components of cut geometry alone (holes and loose slits count separately). */
  cutComponentCount: number;
  /** Separate material pieces (closed cut regions, holes subtracted). */
  pieceCount: number;
  /** Closed cut loops inside material (window / punch-out holes). */
  holeCount: number;
  creaseIntersectionCount: number;
  cutCreaseIntersectionCount: number;
  totalCutLength: number;
  totalCreaseLength: number;
  /** Cut length not on any closed boundary (internal slits, free cut ends). */
  danglingCutLength: number;
  /** Crease length with a free end (crease not terminating on cut/crease, overshoots). */
  danglingCreaseLength: number;
  /** Length where a crease coincides with a cut. */
  cutCreaseOverlapLength: number;
  geometryBBox: BBox;
  width: number;
  height: number;
  /** width / height of the classified geometry. */
  aspectRatio: number;
  /** max(width,height) / min(width,height). */
  elongation: number;
  symmetry: SymmetryScores;
  /** (total cut + crease length) / sqrt(bbox area): scale-free. */
  geometryDensity: number;
  /** material area / bbox area. */
  materialFill: number;
  panels: PanelSegmentation;
  arrangement: {
    maxSnapDistance: number;
    snappedEndpoints: number;
    splitPieces: number;
    /** Drafting gaps closed by joining free ends (see GAP_CLOSE_TOLERANCE_PT). */
    closedGaps: { cut: number; crease: number; maxGap: number };
  };
}

function piecesOf(paths: readonly VectorPath[], kind: "cut" | "crease", tagOf: (p: VectorPath, si: number) => number): InputPiece[] {
  const out: InputPiece[] = [];
  for (const p of paths)
    p.segments.forEach((s, si) => {
      const pts = flattenSegment(s, CURVE_CHORD_PT);
      for (let i = 1; i < pts.length; i++) out.push({ a: pts[i - 1]!, b: pts[i]!, kind, pathId: p.id, tag: tagOf(p, si) });
    });
  return out;
}

function materialEdges(cutArr: Arrangement): number[] {
  const bridges = findBridges(cutArr);
  return cutArr.edges.filter((e) => !e.dangling && !bridges.has(e.id)).map((e) => e.id);
}

export interface StructureArrangements {
  /** Cut + crease arrangement (gap-bridged). */
  arr: Arrangement;
  /** Drafting gaps closed in `arr`. */
  gaps: GapBridge[];
  /** Cut-only arrangement (gap-bridged), used for material parity. */
  cutArr: Arrangement;
  /** Fold-line group of crease segment `si` of path `p` (straight groups first, then curved runs). */
  creaseTag: (p: VectorPath, si: number) => number;
  straightGroupCount: number;
  curvedRuns: number;
  isMaterial: (p: Point | null) => boolean;
}

/** The arrangements every structural feature (and the Gate 1 oracles) is derived from. */
export function buildStructureArrangements(g: Pick<ClassifiedGeometry, "cutPaths" | "creasePaths">): StructureArrangements {
  const cut = g.cutPaths;
  const crease = g.creasePaths;

  // Fold lines: group straight crease segments by collinearity; each curved run is its own line.
  const straight: { a: Point; b: Point; key: string }[] = [];
  const curvedRunOf = new Map<string, number>();
  let curvedRuns = 0;
  for (const p of crease) {
    let prevCurved = false;
    p.segments.forEach((s, si) => {
      if (s.kind === "line") {
        straight.push({ a: s.from, b: s.to, key: `${p.id}#${si}` });
        prevCurved = false;
      } else {
        if (!prevCurved) curvedRuns++;
        curvedRunOf.set(`${p.id}#${si}`, curvedRuns - 1);
        prevCurved = true;
      }
    });
  }
  const groups = groupCollinear(straight);
  const straightGroupCount = groups.length ? Math.max(...groups) + 1 : 0;
  const groupOf = new Map<string, number>();
  straight.forEach((s, i) => groupOf.set(s.key, groups[i]!));
  const creaseTag = (p: VectorPath, si: number) =>
    groupOf.get(`${p.id}#${si}`) ?? straightGroupCount + (curvedRunOf.get(`${p.id}#${si}`) ?? 0);

  const cutPieces = piecesOf(cut, "cut", () => -1);
  const creasePieces = piecesOf(crease, "crease", creaseTag);
  const bridged = (pieces: InputPiece[]) => {
    const first = buildArrangement(pieces, ARRANGEMENT_TOLERANCE_PT);
    const gaps = findGapBridges(first, GAP_CLOSE_TOLERANCE_PT);
    const extra: InputPiece[] = gaps.map((b) => ({ a: b.from, b: b.to, kind: b.kind, pathId: `gap-bridge:${b.kind}`, tag: -2 }));
    return { arr: gaps.length ? buildArrangement([...pieces, ...extra], ARRANGEMENT_TOLERANCE_PT) : first, gaps };
  };
  const { arr, gaps } = bridged([...cutPieces, ...creasePieces]);
  const { arr: cutArr } = bridged(cutPieces);
  const matEdges = materialEdges(cutArr);
  const isMaterial = (p: Point | null) => (p ? rayParity(p, cutArr, matEdges) : false);
  return { arr, gaps, cutArr, creaseTag, straightGroupCount, curvedRuns, isMaterial };
}

export function computeFeatures(g: ClassifiedGeometry): DesignFeatures {
  const cut = g.cutPaths;
  const crease = g.creasePaths;
  const all = [...cut, ...crease];
  const segs = all.flatMap((p) => p.segments);
  const { arr, gaps, cutArr, straightGroupCount, curvedRuns, isMaterial } = buildStructureArrangements(g);

  // Junctions on the full (unpruned) graph.
  const incident = arr.vertices.map(() => ({ cut: false, creaseTags: new Set<number>(), crease: false }));
  let overlap = 0;
  let danglingCut = 0;
  let danglingCrease = 0;
  for (const e of arr.edges) {
    const isCut = e.kinds.has("cut");
    const isCrease = e.kinds.has("crease");
    if (isCut && isCrease) overlap += e.length;
    if (e.dangling) {
      if (isCut) danglingCut += e.length;
      else danglingCrease += e.length;
    }
    for (const v of [e.u, e.v]) {
      const inc = incident[v]!;
      if (isCut) inc.cut = true;
      if (isCrease) {
        inc.crease = true;
        for (const t of e.tags) if (t >= 0) inc.creaseTags.add(t);
      }
    }
  }
  const creaseIntersectionCount = incident.filter((i) => i.creaseTags.size >= 2).length;
  const cutCreaseIntersectionCount = incident.filter((i) => i.cut && i.crease).length;

  // Pieces and holes from the cut-only arrangement.
  const bounded = cutArr.faces.filter((f) => f.signedArea > 0);
  const materialFaces = bounded.filter((f) => f.area >= 1 && isMaterial(f.interiorPoint));
  const materialArea = materialFaces.reduce((a, f) => a + f.area, 0);
  // A hole is a separate cut loop nested directly inside a material face.
  const holeCount = materialFaces.reduce((a, f) => a + f.holes.length, 0);

  const maxGap = gaps.reduce((m, b) => Math.max(m, b.gap), 0);
  const panels = segmentPanels(arr, isMaterial, materialArea, materialFaces.length, g, danglingCrease, crease, maxGap);

  // Symmetry and density.
  let bb = emptyBBox();
  for (const p of all) bb = unionBBox(bb, segmentsBBox(p.segments));
  const w = bboxValid(bb) ? bboxWidth(bb) : 0;
  const h = bboxValid(bb) ? bboxHeight(bb) : 0;
  const diag = Math.hypot(w, h) || 1;
  const samples: KindedPoint[] = [
    ...samplePoints(cut.flatMap((p) => p.segments), diag / 300).map((p) => ({ ...p, kind: 0 })),
    ...samplePoints(crease.flatMap((p) => p.segments), diag / 300).map((p) => ({ ...p, kind: 1 })),
  ];
  const symmetry = symmetryScores(samples, bb, diag / 150);

  const totalCutLength = cut.reduce((a, p) => a + p.segments.reduce((b, s) => b + segmentLength(s), 0), 0);
  const totalCreaseLength = crease.reduce((a, p) => a + p.segments.reduce((b, s) => b + segmentLength(s), 0), 0);
  const bboxArea = w * h;

  return {
    cutPathCount: cut.length,
    creasePathCount: crease.length,
    unclassifiedPathCount: g.unclassifiedPaths.length,
    excludedPathCount: g.excludedPaths.length,
    guideCount: g.guides.count,
    cutSegmentCount: cut.reduce((a, p) => a + p.segments.length, 0),
    creaseSegmentCount: crease.reduce((a, p) => a + p.segments.length, 0),
    lineSegmentCount: segs.filter((s) => s.kind === "line").length,
    curveSegmentCount: segs.filter((s) => s.kind === "cubic").length,
    cutCurveSegmentCount: cut.reduce((a, p) => a + p.segments.filter((s) => s.kind === "cubic").length, 0),
    creaseCurveSegmentCount: crease.reduce((a, p) => a + p.segments.filter((s) => s.kind === "cubic").length, 0),
    closedPathCount: all.filter((p) => p.closed).length,
    openPathCount: all.filter((p) => !p.closed).length,
    creaseLineCount: straightGroupCount + curvedRuns,
    curvedCreaseRunCount: curvedRuns,
    connectedComponentCount: arr.rawComponentCount,
    cutComponentCount: cutArr.rawComponentCount,
    pieceCount: materialFaces.length,
    holeCount,
    creaseIntersectionCount,
    cutCreaseIntersectionCount,
    totalCutLength: round(totalCutLength, 3),
    totalCreaseLength: round(totalCreaseLength, 3),
    danglingCutLength: round(danglingCut, 3),
    danglingCreaseLength: round(danglingCrease, 3),
    cutCreaseOverlapLength: round(overlap, 3),
    geometryBBox: bboxValid(bb)
      ? { minX: round(bb.minX), minY: round(bb.minY), maxX: round(bb.maxX), maxY: round(bb.maxY) }
      : { minX: 0, minY: 0, maxX: 0, maxY: 0 },
    width: round(w, 3),
    height: round(h, 3),
    aspectRatio: round(h > 0 ? w / h : 0, 4),
    elongation: round(Math.min(w, h) > 0 ? Math.max(w, h) / Math.min(w, h) : 0, 4),
    symmetry: {
      mirrorLeftRight: round(symmetry.mirrorLeftRight, 4),
      mirrorTopBottom: round(symmetry.mirrorTopBottom, 4),
      rotation180: round(symmetry.rotation180, 4),
      asymmetry: round(symmetry.asymmetry, 4),
    },
    geometryDensity: round(bboxArea > 0 ? (totalCutLength + totalCreaseLength) / Math.sqrt(bboxArea) : 0, 4),
    materialFill: round(bboxArea > 0 ? materialArea / bboxArea : 0, 4),
    panels,
    arrangement: {
      maxSnapDistance: round(arr.stats.maxSnapDistance, 4),
      snappedEndpoints: arr.stats.snappedEndpoints,
      splitPieces: arr.stats.splitPieces,
      closedGaps: {
        cut: gaps.filter((b) => b.kind === "cut").length,
        crease: gaps.filter((b) => b.kind === "crease").length,
        maxGap: round(gaps.reduce((m, b) => Math.max(m, b.gap), 0), 3),
      },
    },
  };
}

function segmentPanels(
  arr: Arrangement,
  isMaterial: (p: Point | null) => boolean,
  materialArea: number,
  pieceCount: number,
  g: ClassifiedGeometry,
  danglingCrease: number,
  crease: readonly VectorPath[],
  maxClosedGap: number,
): PanelSegmentation {
  const issues: string[] = [];
  const empty = (reason: string): PanelSegmentation => ({
    panelCandidateCount: 0,
    panelCandidates: [],
    panelSegmentationConfidence: "unavailable",
    confidenceIssues: [reason],
    materialArea: round(materialArea, 3),
    panelAreaRatio: 0,
    sliverFaceCount: 0,
    panelGraphDepth: 0,
  });
  if (materialArea <= 0) return empty("no closed cut outline: material region could not be determined");

  const faces = arr.faces.filter((f) => f.signedArea > 0 && isMaterial(f.interiorPoint));
  const minArea = Math.max(1, materialArea * 0.0005);
  const compact = (f: (typeof faces)[number]) => (4 * Math.PI * f.area) / (f.perimeter * f.perimeter);
  const panelFaces = faces.filter((f) => f.area >= minArea && compact(f) >= 0.01);
  const slivers = faces.length - panelFaces.length;
  const totalFaceArea = faces.reduce((a, f) => a + f.area, 0);
  const ratio = totalFaceArea / materialArea;

  const faceToPanel = new Map<number, string>();
  const ordered = [...panelFaces].sort((a, b) => {
    const pa = a.interiorPoint!;
    const pb = b.interiorPoint!;
    return pb.y - pa.y || pa.x - pb.x; // top-to-bottom, left-to-right
  });
  ordered.forEach((f, i) => faceToPanel.set(f.id, `P${String(i + 1).padStart(2, "0")}`));

  // Piece membership: faces connected through crease edges.
  const panels: PanelCandidate[] = ordered.map((f) => {
    const creases = new Set<string>();
    const neighbors = new Set<string>();
    let cutLen = 0;
    let creaseLen = 0;
    for (const h of regionHalfEdges(arr, f)) {
      const e = arr.edges[h >> 1]!;
      if (e.kinds.has("cut")) {
        cutLen += e.length;
        continue;
      }
      creaseLen += e.length;
      for (const pid of e.pathIds) if (!pid.startsWith("gap-bridge")) creases.add(pid);
      const other = faceAcross(arr, h);
      const np = other === undefined ? undefined : faceToPanel.get(other);
      if (np) neighbors.add(np);
    }
    return {
      id: faceToPanel.get(f.id)!,
      area: round(f.area, 3),
      boundary: f.ring.map((p) => ({ x: round(p.x, 3), y: round(p.y, 3) })),
      holes: f.holes.map((hid) => arr.faces[hid]!.ring.map((p) => ({ x: round(p.x, 3), y: round(p.y, 3) }))),
      interiorPoint: f.interiorPoint ? { x: round(f.interiorPoint.x, 3), y: round(f.interiorPoint.y, 3) } : null,
      adjacentCreases: [...creases].sort(),
      neighbors: [...neighbors].sort(),
      cutBoundaryLength: round(cutLen, 3),
      creaseBoundaryLength: round(creaseLen, 3),
      piece: -1,
    };
  });

  // Connected groups over crease adjacency, and BFS depth from the largest panel in each group.
  const byId = new Map(panels.map((p) => [p.id, p]));
  let groupNo = 0;
  let depth = 0;
  for (const start of [...panels].sort((a, b) => b.area - a.area || a.id.localeCompare(b.id))) {
    if (start.piece >= 0) continue;
    const dist = new Map<string, number>([[start.id, 0]]);
    const queue = [start.id];
    start.piece = groupNo;
    while (queue.length) {
      const id = queue.shift()!;
      for (const nb of byId.get(id)!.neighbors) {
        if (dist.has(nb)) continue;
        dist.set(nb, dist.get(id)! + 1);
        byId.get(nb)!.piece = groupNo;
        queue.push(nb);
      }
    }
    depth = Math.max(depth, ...dist.values());
    groupNo++;
  }

  // Confidence.
  const totalCrease = crease.reduce((a, p) => a + p.segments.reduce((b, s) => b + segmentLength(s), 0), 0);
  let level: PanelConfidence = "high";
  const lower = (to: "medium" | "low", why: string) => {
    issues.push(why);
    if (to === "low" || level === "high") level = to;
  };
  if (crease.length === 0) lower("medium", "no crease paths: each piece is a single panel");
  if (g.unclassifiedPaths.length > 0) lower("medium", `${g.unclassifiedPaths.length} unclassified path(s) not used for segmentation`);
  const dRatio = totalCrease > 0 ? danglingCrease / totalCrease : 0;
  if (dRatio > 0.15) lower("low", `dangling crease length ${(dRatio * 100).toFixed(1)}% of total crease length`);
  else if (dRatio > 0.02) lower("medium", `dangling crease length ${(dRatio * 100).toFixed(1)}% of total crease length`);
  if (slivers > 3) lower("low", `${slivers} sliver/tiny faces`);
  else if (slivers > 0) lower("medium", `${slivers} sliver/tiny face(s)`);
  if (Math.abs(ratio - 1) > 0.005) lower("low", `panel area / material area = ${ratio.toFixed(4)}`);
  if (maxClosedGap > 2) lower("medium", `drafting gaps up to ${maxClosedGap.toFixed(2)} pt closed`);
  if (arr.stats.maxSnapDistance > ARRANGEMENT_TOLERANCE_PT) lower("medium", `snap clusters chained: end points moved up to ${arr.stats.maxSnapDistance.toFixed(3)} pt`);
  if (groupNo !== pieceCount) lower("medium", `${groupNo} crease-connected panel groups vs ${pieceCount} cut pieces (crease-free cut-off regions)`);

  return {
    panelCandidateCount: panels.length,
    panelCandidates: panels,
    panelSegmentationConfidence: level,
    confidenceIssues: issues,
    materialArea: round(materialArea, 3),
    panelAreaRatio: round(ratio, 5),
    sliverFaceCount: slivers,
    panelGraphDepth: depth,
  };
}
