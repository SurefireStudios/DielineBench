import { parseEps, readEpsContainer, type BBox, type EpsHeader, type LayerInfo, type ParserWarning, type RasterObject } from "@dielinebench/eps-parser";
import { classifyParsed, type ClassifiedGeometry, type VectorPath } from "./classify";
import { bboxValid, emptyBBox, segmentsBBox, unionBBox } from "@dielinebench/geometry";
import { computeFeatures, type DesignFeatures, type PanelSegmentation } from "./features";

export const SCHEMA_VERSION = "dielinebench.gate0.normalized/1";

export interface NormalizedDesign {
  schemaVersion: string;
  id: string;
  units: {
    coordinateSpace: string;
    transformsPresent: boolean;
    physicalScaleVerified: false;
    note: string;
  };
  /** Declared %%HiResBoundingBox (falls back to %%BoundingBox). */
  boundingBox: BBox | null;
  declaredIntegerBoundingBox: BBox | null;
  /** Tight box of classified cut + crease geometry. */
  geometryBoundingBox: BBox;
  /** Visualization frame: normalized = (source - origin) / scale, y up, longest side spans 0..1. */
  normalizedFrame: { originX: number; originY: number; scale: number };
  cutPaths: VectorPath[];
  creasePaths: VectorPath[];
  unclassifiedPaths: VectorPath[];
  excludedPaths: VectorPath[];
  guides: ClassifiedGeometry["guides"];
  occlusion: ClassifiedGeometry["occlusion"];
  rasters: RasterObject[];
  /** Filled by the analyze stage (null after parse). */
  stats: Omit<DesignFeatures, "panels"> | null;
  panels: PanelSegmentation | null;
  parser: {
    container: "plain" | "dos-eps-binary";
    header: EpsHeader;
    layers: LayerInfo[];
    warnings: ParserWarning[];
    unknownOperators: { operator: string; count: number; firstLine: number }[];
    operatorCounts: Record<string, number>;
    pageSection: { startLine: number; endLine: number } | null;
  };
  source: { epsFile: string; jpgFile: string | null; epsSha256: string; jpgSha256: string | null };
}

export interface DesignInput {
  id: string;
  epsFile: string;
  epsBytes: Uint8Array;
  epsSha256: string;
  jpgFile: string | null;
  jpgSha256: string | null;
}

/** Parse stage: EPS bytes -> classified geometry in source units (no derived features). */
export function parseDesign(input: DesignInput): NormalizedDesign {
  const container = readEpsContainer(input.epsBytes);
  const parsed = parseEps(container.postscript, input.epsFile);
  if (container.format !== "plain") {
    parsed.warnings.unshift({
      code: "dos-eps-binary-header",
      severity: "info",
      message: `DOS EPS binary wrapper: PostScript at bytes ${container.psOffset}..${container.psOffset + container.psLength}; preview(s): ${container.preview.map((p) => p.kind).join(", ") || "none"}`,
    });
  }
  const g = classifyParsed(parsed);
  let gb = emptyBBox();
  for (const p of [...g.cutPaths, ...g.creasePaths]) gb = unionBBox(gb, segmentsBBox(p.segments));
  if (!bboxValid(gb)) gb = { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  const scale = Math.max(gb.maxX - gb.minX, gb.maxY - gb.minY) || 1;
  return {
    schemaVersion: SCHEMA_VERSION,
    id: input.id,
    units: {
      coordinateSpace: "PostScript default user space (1 unit = 1/72 inch), copied verbatim from the EPS",
      transformsPresent: false,
      physicalScaleVerified: false,
      note: "Coordinates are exact source units. No transform operators occur in the page section. Whether drawings are 1:1 with the physical carton is not stated in the files, so no millimetre values are derived.",
    },
    boundingBox: parsed.header.hiResBoundingBox ?? parsed.header.boundingBox,
    declaredIntegerBoundingBox: parsed.header.boundingBox,
    geometryBoundingBox: gb,
    normalizedFrame: { originX: gb.minX, originY: gb.minY, scale },
    cutPaths: g.cutPaths,
    creasePaths: g.creasePaths,
    unclassifiedPaths: g.unclassifiedPaths,
    excludedPaths: g.excludedPaths,
    guides: g.guides,
    occlusion: g.occlusion,
    rasters: parsed.rasters,
    stats: null,
    panels: null,
    parser: {
      container: container.format,
      header: parsed.header,
      layers: parsed.layers,
      warnings: parsed.warnings,
      unknownOperators: parsed.unknownOperators,
      operatorCounts: Object.fromEntries(Object.entries(parsed.operatorCounts).sort(([a], [b]) => a.localeCompare(b))),
      pageSection: parsed.pageSection,
    },
    source: { epsFile: input.epsFile, jpgFile: input.jpgFile, epsSha256: input.epsSha256, jpgSha256: input.jpgSha256 },
  };
}

/** Analyze stage: derive structural features and panel candidates from classified geometry. */
export function analyzeDesign(d: NormalizedDesign): NormalizedDesign {
  const { panels, ...stats } = computeFeatures(d);
  return { ...d, stats, panels };
}

export function buildNormalizedDesign(input: DesignInput): NormalizedDesign {
  return analyzeDesign(parseDesign(input));
}
