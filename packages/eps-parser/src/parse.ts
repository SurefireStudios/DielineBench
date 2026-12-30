import { splitLines, tokenizeLine, type Token } from "./tokenize";
import type {
  BBox,
  Color,
  EpsHeader,
  LayerInfo,
  PaintOperator,
  ParsedEps,
  ParserWarning,
  Point,
  RasterObject,
  RawPath,
  Segment,
} from "./types";

/**
 * Operators observed in the corpus page sections (Adobe Illustrator 8 EPS)
 * and how each is handled. Anything not listed here is reported as unknown.
 *
 * Geometry:   m l L c C v V y Y
 * Painting:   N n F f S s B b, and `*` (guide conversion: `(N) *`)
 * Style:      w d j J M K k G g R O A Ar XR D Ap
 * Structure:  u U *u *U Lb Ln LB
 * Tags:       XT (`/BBAccumRotation (r) XT`, a rotation bookkeeping tag)
 * Raster:     XG Xh XI XH (placed raster image; never geometry)
 */
const PAINT_OPS = new Set<PaintOperator>(["N", "n", "F", "f", "S", "s", "B", "b"]);
const IGNORED_STYLE_OPS: Record<string, number> = {
  // operator -> number of operands consumed
  j: 1,
  J: 1,
  M: 1,
  R: 1,
  O: 1,
  A: 1,
  Ar: 1,
  XR: 1,
  D: 1,
  Ap: 1,
};
const CLOSING_PAINT = new Set(["n", "f", "s", "b"]);

interface Subpath {
  start: Point;
  segments: Segment[];
  closed: boolean;
  startLine: number;
}

interface GState {
  lineWidth: number;
  dash: number[];
  dashPhase: number;
  strokeColor: Color;
  fillColor: Color;
  lineCap: number;
  lineJoin: number;
}

function parseBBox(value: string): BBox | null {
  const nums = value.trim().split(/\s+/).map(Number);
  if (nums.length !== 4 || nums.some((v) => !Number.isFinite(v))) return null;
  const [minX, minY, maxX, maxY] = nums as [number, number, number, number];
  return { minX, minY, maxX, maxY };
}

function stripParens(v: string): string {
  const t = v.trim();
  return t.startsWith("(") && t.endsWith(")") ? t.slice(1, -1) : t;
}

export function parseHeader(lines: string[]): EpsHeader {
  const header: EpsHeader = {
    dscVersion: null,
    epsfVersion: null,
    creator: null,
    title: null,
    creationDate: null,
    boundingBox: null,
    hiResBoundingBox: null,
    aiRulerUnits: null,
    aiArtSize: null,
  };
  const first = lines[0] ?? "";
  const m = first.match(/^%!PS-Adobe-(\S+)(?:\s+EPSF-(\S+))?/);
  if (m) {
    header.dscVersion = m[1] ?? null;
    header.epsfVersion = m[2] ?? null;
  }
  for (const line of lines) {
    if (line.startsWith("%%EndComments") || line.startsWith("%%BeginProlog")) break;
    const kv = line.match(/^(%%?[A-Za-z0-9_]+):\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1]!;
    const val = kv[2]!;
    switch (key) {
      case "%%Creator":
        header.creator = val.trim();
        break;
      case "%%Title":
        header.title = stripParens(val);
        break;
      case "%%CreationDate":
        header.creationDate = val.trim();
        break;
      case "%%BoundingBox":
        header.boundingBox = parseBBox(val);
        break;
      case "%%HiResBoundingBox":
        header.hiResBoundingBox = parseBBox(val);
        break;
      case "%AI5_RulerUnits":
        header.aiRulerUnits = Number(val.trim());
        break;
      case "%AI5_ArtSize": {
        const a = val.trim().split(/\s+/).map(Number);
        if (a.length === 2 && a.every(Number.isFinite)) header.aiArtSize = [a[0]!, a[1]!];
        break;
      }
    }
  }
  return header;
}

const NO_COLOR: Color = { space: "unset", values: [] };

/**
 * Parse an Adobe Illustrator 8 EPS file into raw vector paths.
 *
 * Only the page section (between `%%EndSetup` and `%%PageTrailer`) is
 * interpreted; the prolog/setup only define procsets. No PostScript program
 * is executed: operators are interpreted with a fixed, documented table.
 */
export function parseEps(source: string, file: string): ParsedEps {
  const lines = splitLines(source);
  const header = parseHeader(lines);
  const warnings: ParserWarning[] = [];
  const operatorCounts: Record<string, number> = {};
  const unknown = new Map<string, { count: number; firstLine: number }>();
  const layers: LayerInfo[] = [];
  const paths: RawPath[] = [];
  const rasters: RasterObject[] = [];

  if (!lines[0]?.startsWith("%!PS-Adobe")) {
    warnings.push({ code: "not-postscript", severity: "geometry", message: "File does not start with %!PS-Adobe" });
  }
  if (!header.boundingBox) {
    warnings.push({ code: "missing-bbox", severity: "warning", message: "No usable %%BoundingBox" });
  }
  if (!header.hiResBoundingBox) {
    warnings.push({ code: "missing-hires-bbox", severity: "warning", message: "No usable %%HiResBoundingBox" });
  }

  const startIdx = lines.indexOf("%%EndSetup");
  let endIdx = lines.indexOf("%%PageTrailer");
  if (endIdx < 0) endIdx = lines.indexOf("%%Trailer");
  if (startIdx < 0 || endIdx < 0 || endIdx <= startIdx) {
    warnings.push({
      code: "no-page-section",
      severity: "geometry",
      message: "Could not locate the page section (%%EndSetup ... %%PageTrailer)",
    });
    return {
      file,
      header,
      layers,
      paths,
      rasters,
      operatorCounts,
      unknownOperators: [],
      warnings,
      pageSection: null,
      lineCount: lines.length,
    };
  }

  // Executable operators appearing in the setup section would indicate drawing
  // outside the page section; Illustrator 8 never does this, but check.
  const gs: GState = {
    lineWidth: 1,
    dash: [],
    dashPhase: 0,
    strokeColor: NO_COLOR,
    fillColor: NO_COLOR,
    lineCap: 0,
    lineJoin: 0,
  };
  let stack: Token[] = [];
  let subpaths: Subpath[] = [];
  let current: Point | null = null;
  let layerIndex = -1;
  let groupDepth = 0;
  let compoundId: number | null = null;
  let compoundCounter = 0;
  let sourceOrder = 0;
  let pendingRaster: RasterObject | null = null;
  let inData = false;

  const warn = (code: string, severity: ParserWarning["severity"], message: string, line: number) =>
    warnings.push({ code, severity, message, line });

  const popNumbers = (count: number, op: string, line: number): number[] | null => {
    if (stack.length < count) {
      warn("stack-underflow", "geometry", `Operator '${op}' expected ${count} operands, found ${stack.length}`, line);
      stack = [];
      return null;
    }
    const args = stack.splice(stack.length - count, count);
    if (!args.every((t) => t.type === "number")) {
      warn("operand-type", "geometry", `Operator '${op}' expected numeric operands`, line);
      return null;
    }
    return args.map((t) => (t as { value: number }).value);
  };

  const pathInProgress = () => subpaths.length > 0;

  const lineTo = (p: Point, line: number, op: string) => {
    const sp = subpaths[subpaths.length - 1];
    if (!current || !sp) {
      warn("no-current-point", "geometry", `'${op}' without a current point`, line);
      return;
    }
    sp.segments.push({ kind: "line", from: current, to: p });
    current = p;
  };

  const curveTo = (c1: Point, c2: Point, p: Point, line: number, op: string) => {
    const sp = subpaths[subpaths.length - 1];
    if (!current || !sp) {
      warn("no-current-point", "geometry", `'${op}' without a current point`, line);
      return;
    }
    sp.segments.push({ kind: "cubic", from: current, c1, c2, to: p });
    current = p;
  };

  const finishPath = (paintOp: string, isGuide: boolean, guideSourcePaint: string | null, line: number) => {
    if (!pathInProgress()) {
      // A paint operator with no path: Illustrator emits this after raster
      // objects (`F` closing an %AI5_BeginRaster block). Not geometry.
      if (!pendingRaster) warn("empty-paint", "info", `Paint operator '${paintOp}' with no current path`, line);
      pendingRaster = null;
      return;
    }
    const effectivePaint = isGuide ? (guideSourcePaint ?? "N") : paintOp;
    const closes = CLOSING_PAINT.has(effectivePaint);
    const layer = layers[layerIndex];
    subpaths.forEach((sp, subIdx) => {
      const segs = sp.segments;
      let closed = sp.closed;
      if (closes && !closed) {
        const last = segs.length ? segs[segs.length - 1]!.to : sp.start;
        if (Math.hypot(last.x - sp.start.x, last.y - sp.start.y) > 1e-9) {
          segs.push({ kind: "line", from: last, to: sp.start });
        }
        closed = true;
      } else if (!closed && segs.length > 0) {
        const last = segs[segs.length - 1]!.to;
        // An open path whose end point coincides with its start is geometrically closed.
        if (Math.hypot(last.x - sp.start.x, last.y - sp.start.y) < 1e-6) closed = true;
      }
      paths.push({
        id: `${file.replace(/\.[^.]+$/, "")}:p${String(sourceOrder).padStart(4, "0")}`,
        sourceOrder,
        subpathIndex: subIdx,
        segments: segs,
        closed,
        stroked: ["S", "s", "B", "b"].includes(effectivePaint),
        filled: ["F", "f", "B", "b"].includes(effectivePaint),
        strokeWidth: gs.lineWidth,
        dashPattern: [...gs.dash],
        dashPhase: gs.dashPhase,
        strokeColor: gs.strokeColor,
        fillColor: gs.fillColor,
        lineCap: gs.lineCap,
        lineJoin: gs.lineJoin,
        isGuide,
        guideSourcePaint,
        layer: layerIndex,
        groupDepth,
        compoundId,
        source: { file, startLine: sp.startLine, endLine: line, paintOperator: isGuide ? `(${guideSourcePaint}) *` : paintOp },
      });
      sourceOrder++;
    });
    if (layer === undefined) warn("path-outside-layer", "warning", "Painted path outside any %AI5_BeginLayer", line);
    subpaths = [];
    current = null;
  };

  for (let li = startIdx + 1; li < endIdx; li++) {
    const text = lines[li]!;
    const lineNo = li + 1;
    if (text.startsWith("%")) {
      if (text.startsWith("%%BeginData")) inData = true;
      else if (text.startsWith("%%EndData")) inData = false;
      else if (text.startsWith("%AI5_BeginRaster")) {
        pendingRaster = {
          layer: layerIndex,
          matrix: null,
          pixelWidth: null,
          pixelHeight: null,
          linkedFile: null,
          startLine: lineNo,
        };
        rasters.push(pendingRaster);
      }
      continue;
    }
    if (inData && text.trim() !== "XI") {
      warn("data-block-content", "warning", "Non-comment content inside %%BeginData block", lineNo);
    }
    for (const tok of tokenizeLine(text, lineNo)) {
      if (tok.type === "invalid") {
        warn("tokenize", "geometry", `Unparseable token ${JSON.stringify(tok.value)}: ${tok.reason}`, lineNo);
        continue;
      }
      if (tok.type !== "operator") {
        stack.push(tok);
        continue;
      }
      const op = tok.value;
      operatorCounts[op] = (operatorCounts[op] ?? 0) + 1;
      let a: number[] | null;
      switch (op) {
        case "m":
          if ((a = popNumbers(2, op, lineNo))) {
            current = { x: a[0]!, y: a[1]! };
            subpaths.push({ start: current, segments: [], closed: false, startLine: lineNo });
          }
          break;
        case "l":
        case "L":
          if ((a = popNumbers(2, op, lineNo))) lineTo({ x: a[0]!, y: a[1]! }, lineNo, op);
          break;
        case "c":
        case "C":
          if ((a = popNumbers(6, op, lineNo)))
            curveTo({ x: a[0]!, y: a[1]! }, { x: a[2]!, y: a[3]! }, { x: a[4]!, y: a[5]! }, lineNo, op);
          break;
        case "v":
        case "V":
          // First control point equals the current point.
          if ((a = popNumbers(4, op, lineNo)) && current)
            curveTo(current, { x: a[0]!, y: a[1]! }, { x: a[2]!, y: a[3]! }, lineNo, op);
          else if (a) warn("no-current-point", "geometry", `'${op}' without a current point`, lineNo);
          break;
        case "y":
        case "Y":
          // Second control point equals the end point.
          if ((a = popNumbers(4, op, lineNo)))
            curveTo({ x: a[0]!, y: a[1]! }, { x: a[2]!, y: a[3]! }, { x: a[2]!, y: a[3]! }, lineNo, op);
          break;
        case "N":
        case "n":
        case "F":
        case "f":
        case "S":
        case "s":
        case "B":
        case "b":
          finishPath(op, false, null, lineNo);
          break;
        case "*": {
          const t = stack.pop();
          const paint = t?.type === "string" ? t.value : null;
          if (!paint || !PAINT_OPS.has(paint as PaintOperator)) {
            warn("guide-operand", "warning", `Guide operator '*' with unexpected operand ${JSON.stringify(paint)}`, lineNo);
          }
          finishPath("*", true, paint, lineNo);
          break;
        }
        case "w":
          if ((a = popNumbers(1, op, lineNo))) gs.lineWidth = a[0]!;
          break;
        case "d": {
          const phase = stack.pop();
          const arr = stack.pop();
          if (arr?.type === "array" && phase?.type === "number") {
            gs.dash = arr.value;
            gs.dashPhase = phase.value;
          } else {
            warn("dash-operand", "geometry", "Dash operator 'd' with unexpected operands", lineNo);
          }
          break;
        }
        case "j":
          if ((a = popNumbers(1, op, lineNo))) gs.lineJoin = a[0]!;
          break;
        case "J":
          if ((a = popNumbers(1, op, lineNo))) gs.lineCap = a[0]!;
          break;
        case "K":
          if ((a = popNumbers(4, op, lineNo))) gs.strokeColor = { space: "cmyk", values: [a[0]!, a[1]!, a[2]!, a[3]!] };
          break;
        case "k":
          if ((a = popNumbers(4, op, lineNo))) gs.fillColor = { space: "cmyk", values: [a[0]!, a[1]!, a[2]!, a[3]!] };
          break;
        case "G":
          if ((a = popNumbers(1, op, lineNo))) gs.strokeColor = { space: "gray", values: [a[0]!] };
          break;
        case "g":
          if ((a = popNumbers(1, op, lineNo))) gs.fillColor = { space: "gray", values: [a[0]!] };
          break;
        case "u":
          groupDepth++;
          break;
        case "U":
          groupDepth = Math.max(0, groupDepth - 1);
          break;
        case "*u":
          compoundId = compoundCounter++;
          break;
        case "*U":
          compoundId = null;
          break;
        case "Lb": {
          const n = stack.length;
          const flags = stack.splice(0, n).filter((t) => t.type === "number").map((t) => (t as { value: number }).value);
          if (flags.length < 4) warn("layer-operands", "warning", "Layer operator 'Lb' with too few operands", lineNo);
          layerIndex = layers.length;
          layers.push({
            index: layerIndex,
            name: null,
            visible: flags[0] !== 0,
            printing: flags[3] !== 0,
            rawFlags: flags,
            startLine: lineNo,
          });
          break;
        }
        case "Ln": {
          const t = stack.pop();
          const layer = layers[layerIndex];
          if (layer && t?.type === "string") layer.name = t.value;
          break;
        }
        case "LB":
          if (pathInProgress()) warn("unpainted-path", "geometry", "Layer closed with an unpainted path pending", lineNo);
          break;
        case "XT":
          stack.splice(-2, 2);
          break;
        case "XG": {
          const idx = stack.pop();
          const name = stack.pop();
          if (pendingRaster && name?.type === "string") pendingRaster.linkedFile = name.value;
          void idx;
          break;
        }
        case "Xh": {
          const args = stack.splice(0, stack.length);
          const mat = args.find((t) => t.type === "array");
          const nums = args.filter((t) => t.type === "number").map((t) => (t as { value: number }).value);
          if (pendingRaster) {
            pendingRaster.matrix = mat?.type === "array" ? mat.value : null;
            pendingRaster.pixelWidth = nums[0] ?? null;
            pendingRaster.pixelHeight = nums[1] ?? null;
          }
          break;
        }
        case "XI":
        case "XH":
          stack = [];
          break;
        default: {
          const consumed = IGNORED_STYLE_OPS[op];
          if (consumed !== undefined) {
            popNumbers(consumed, op, lineNo);
            break;
          }
          const u = unknown.get(op);
          if (u) u.count++;
          else unknown.set(op, { count: 1, firstLine: lineNo });
          warn(
            "unknown-operator",
            pathInProgress() ? "geometry" : "warning",
            `Unknown operator '${op}'${pathInProgress() ? " while a path was under construction" : ""}`,
            lineNo,
          );
          stack = [];
        }
      }
    }
  }
  if (pathInProgress()) {
    warn("unpainted-path", "geometry", "Page section ended with an unpainted path pending", endIdx);
  }
  if (stack.length > 0) {
    warn("dangling-operands", "warning", `${stack.length} unused operand(s) at end of page section`, endIdx);
  }

  return {
    file,
    header,
    layers,
    paths,
    rasters,
    operatorCounts,
    unknownOperators: [...unknown].map(([operator, v]) => ({ operator, ...v })),
    warnings,
    pageSection: { startLine: startIdx + 1, endLine: endIdx + 1 },
    lineCount: lines.length,
  };
}
