export type Point = {
  x: number;
  y: number;
};

export type Segment =
  | { kind: "line"; from: Point; to: Point }
  | {
      kind: "cubic";
      from: Point;
      c1: Point;
      c2: Point;
      to: Point;
    };

export type BBox = { minX: number; minY: number; maxX: number; maxY: number };

/** Illustrator paint operators that terminate a path object. */
export type PaintOperator = "N" | "n" | "F" | "f" | "S" | "s" | "B" | "b";

export type Color =
  | { space: "cmyk"; values: [number, number, number, number] }
  | { space: "gray"; values: [number] }
  | { space: "unset"; values: [] };

export interface LayerInfo {
  index: number;
  name: string | null;
  visible: boolean;
  printing: boolean;
  /** Raw numeric operands of the `Lb` operator, kept for audit. */
  rawFlags: number[];
  startLine: number;
}

/** Where a path came from, so any extracted geometry can be traced back to the EPS. */
export interface SourceRef {
  file: string;
  /** 1-based line numbers in the EPS after normalizing CR / CRLF line endings to LF. */
  startLine: number;
  endLine: number;
  /** The operator that painted the path (`S`, `s`, `b`, ... or `*` for guides). */
  paintOperator: string;
}

export interface RawPath {
  id: string;
  /** Order of the painted path within the page section (0-based, across subpaths). */
  sourceOrder: number;
  /** Index of the subpath inside one painted path object (almost always 0). */
  subpathIndex: number;
  segments: Segment[];
  closed: boolean;
  stroked: boolean;
  filled: boolean;
  strokeWidth: number;
  dashPattern: number[];
  dashPhase: number;
  strokeColor: Color;
  fillColor: Color;
  lineCap: number;
  lineJoin: number;
  /** True for Illustrator guide objects (`(N) *`, `(S) *`, ...): never printed. */
  isGuide: boolean;
  /** For guides: the paint operator the guide was converted from. */
  guideSourcePaint: string | null;
  layer: number;
  /** Nesting of `u`/`U` groups (0 = top level). */
  groupDepth: number;
  /** Id of the enclosing compound path (`*u` ... `*U`), if any. */
  compoundId: number | null;
  source: SourceRef;
}

export interface RasterObject {
  layer: number;
  /** Image matrix from the `Xh` operator: [a b c d tx ty]. */
  matrix: number[] | null;
  pixelWidth: number | null;
  pixelHeight: number | null;
  linkedFile: string | null;
  startLine: number;
}

export type WarningSeverity = "info" | "warning" | "geometry";

export interface ParserWarning {
  code: string;
  severity: WarningSeverity;
  message: string;
  line?: number;
}

export interface EpsHeader {
  dscVersion: string | null;
  epsfVersion: string | null;
  creator: string | null;
  title: string | null;
  creationDate: string | null;
  boundingBox: BBox | null;
  hiResBoundingBox: BBox | null;
  /** `%AI5_RulerUnits`: Illustrator UI ruler unit (0 in, 1 mm, 2 pt, 3 pica, 4 cm, ...). Display only. */
  aiRulerUnits: number | null;
  aiArtSize: [number, number] | null;
}

export interface ParsedEps {
  file: string;
  header: EpsHeader;
  layers: LayerInfo[];
  paths: RawPath[];
  rasters: RasterObject[];
  /** Count of every operator executed in the page section. */
  operatorCounts: Record<string, number>;
  unknownOperators: { operator: string; count: number; firstLine: number }[];
  warnings: ParserWarning[];
  pageSection: { startLine: number; endLine: number } | null;
  lineCount: number;
}
