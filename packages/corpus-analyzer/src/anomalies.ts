import { createHash } from "node:crypto";
import type { Segment } from "@dielinebench/eps-parser";
import { dashKey, type VectorPath } from "./classify";
import type { CorrespondenceResult } from "./correspondence";
import type { NormalizedDesign } from "./design";

export type AnomalyCategory =
  | "missing-pair"
  | "parser-failure"
  | "unknown-operator"
  | "parser-geometry-warning"
  | "binary-eps-container"
  | "unexpected-dash-convention"
  | "dotted-stroke"
  | "unclassified-paths"
  | "filled-shapes"
  | "hidden-or-excluded-content"
  | "zero-crease"
  | "zero-cut"
  | "multi-piece"
  | "disconnected-structure"
  | "open-cut-outline"
  | "dangling-creases"
  | "cut-crease-coincident"
  | "suspicious-bbox"
  | "duplicate-geometry-within-file"
  | "duplicate-geometry-across-files"
  | "panel-segmentation-low-confidence"
  | "eps-jpg-mismatch"
  | "knockout-fill-occlusion";

export type Severity = "info" | "review" | "blocker";

export interface Anomaly {
  id: string;
  category: AnomalyCategory;
  severity: Severity;
  message: string;
}

/** Categories that concern the solid=cut / dashed=crease classification itself. */
export const CLASSIFICATION_CATEGORIES: ReadonlySet<AnomalyCategory> = new Set([
  "unexpected-dash-convention",
  "dotted-stroke",
  "unclassified-paths",
  "filled-shapes",
  "hidden-or-excluded-content",
  "zero-crease",
  "zero-cut",
  "knockout-fill-occlusion",
]);

const q = (v: number, step: number) => Math.round(v / step) * step;

function segKey(s: Segment, ox: number, oy: number, mirror: boolean, step: number): string {
  const pts = s.kind === "line" ? [s.from, s.to] : [s.from, s.c1, s.c2, s.to];
  const mapped = pts.map((p) => `${q((mirror ? -1 : 1) * (p.x - ox), step).toFixed(1)},${q(p.y - oy, step).toFixed(1)}`);
  const fwd = mapped.join(" ");
  const rev = [...mapped].reverse().join(" ");
  return fwd < rev ? fwd : rev;
}

/**
 * Geometry signature: classified segments translated to the geometry bbox
 * origin and quantized to 0.5 source units. Equal signatures mean the two
 * files draw the same structure (up to drawing order and direction).
 */
export function geometrySignature(d: NormalizedDesign, mirror = false): string {
  const gb = d.geometryBoundingBox;
  const ox = mirror ? -gb.maxX : gb.minX;
  const keys: string[] = [];
  for (const [kind, paths] of [
    ["cut", d.cutPaths],
    ["crease", d.creasePaths],
  ] as const)
    for (const p of paths) for (const s of p.segments) keys.push(`${kind}:${segKey(s, ox, gb.minY, mirror, 0.5)}`);
  keys.sort();
  return createHash("sha256").update(keys.join("\n")).digest("hex").slice(0, 16);
}

function duplicatePathsWithin(paths: readonly VectorPath[]): number {
  const seen = new Set<string>();
  let dup = 0;
  for (const p of paths) {
    const k = p.segments.map((s) => segKey(s, 0, 0, false, 0.01)).sort().join("|");
    if (seen.has(k)) dup++;
    else seen.add(k);
  }
  return dup;
}

export interface AnomalyContext {
  missing: { id: string; message: string }[];
  parseFailures: { id: string; error: string }[];
  correspondence?: Map<string, CorrespondenceResult>;
}

export function detectAnomalies(designs: readonly NormalizedDesign[], ctx: AnomalyContext): Anomaly[] {
  const out: Anomaly[] = [];
  const add = (id: string, category: AnomalyCategory, severity: Severity, message: string) => out.push({ id, category, severity, message });
  for (const m of ctx.missing) add(m.id, "missing-pair", "blocker", m.message);
  for (const f of ctx.parseFailures) add(f.id, "parser-failure", "blocker", f.error.split("\n")[0]!);

  for (const d of designs) {
    const s = d.stats;
    const p = d.panels;
    for (const u of d.parser.unknownOperators) add(d.id, "unknown-operator", "blocker", `unknown operator '${u.operator}' ×${u.count} (first at line ${u.firstLine})`);
    const geomWarn = d.parser.warnings.filter((w) => w.severity === "geometry");
    if (geomWarn.length) add(d.id, "parser-geometry-warning", "review", geomWarn.map((w) => `${w.code}@${w.line ?? "?"}: ${w.message}`).join("; "));
    if (d.parser.container !== "plain") add(d.id, "binary-eps-container", "info", "DOS EPS binary wrapper (PostScript section extracted by header offsets)");

    const classified = [...d.cutPaths, ...d.creasePaths];
    const otherDash = d.creasePaths.filter((x) => x.dashFamily === "dash-other");
    if (otherDash.length)
      add(d.id, "unexpected-dash-convention", "review", `${otherDash.length} crease path(s) with nonstandard dash ${[...new Set(otherDash.map((x) => dashKey(x.dashPattern)))].join(", ")} (classified CREASE, needs confirmation)`);
    const dotted = d.unclassifiedPaths.filter((x) => x.dashFamily === "dotted" && !x.paint.filled);
    if (dotted.length) add(d.id, "dotted-stroke", "review", `${dotted.length} dotted path(s) ${[...new Set(dotted.map((x) => dashKey(x.dashPattern)))].join(", ")} left UNCLASSIFIED`);
    const filled = d.unclassifiedPaths.filter((x) => x.paint.filled);
    if (filled.length) add(d.id, "filled-shapes", "review", `${filled.length} filled shape(s) left UNCLASSIFIED (${filled[0]!.reasons[0]})`);
    const otherUnc = d.unclassifiedPaths.filter((x) => !x.paint.filled && x.dashFamily !== "dotted");
    if (otherUnc.length) add(d.id, "unclassified-paths", "review", `${otherUnc.length} unclassified path(s): ${[...new Set(otherUnc.map((x) => x.reasons.at(-1)))].join("; ")}`);
    if (d.excludedPaths.length || d.rasters.length)
      add(
        d.id,
        "hidden-or-excluded-content",
        "info",
        `${d.excludedPaths.length} excluded path(s) (${[...new Set(d.excludedPaths.map((x) => x.reasons[0]))].join("; ") || "none"}), ${d.rasters.length} raster image(s) on layer(s) ${d.rasters.map((r) => r.layer).join(",") || "-"}`,
      );
    if (d.occlusion.hiddenLength > 0)
      add(d.id, "knockout-fill-occlusion", "review", `${d.occlusion.affectedPaths} cut/crease path(s) partly hidden under ${d.occlusion.occluders} white fill(s): ${d.occlusion.hiddenLength} units drawn but not printed (geometry kept as drawn)`);
    else if (d.occlusion.occluders > 0) add(d.id, "knockout-fill-occlusion", "info", `${d.occlusion.occluders} white fill(s), no cut/crease geometry hidden beneath`);
    if (d.creasePaths.length === 0) add(d.id, "zero-crease", "review", "no crease (dashed) paths");
    if (d.cutPaths.length === 0) add(d.id, "zero-cut", "blocker", "no cut (solid) paths");
    if (!s || !p) continue;
    if (s.pieceCount > 1) add(d.id, "multi-piece", "info", `${s.pieceCount} separate material pieces`);
    if (s.connectedComponentCount > Math.max(1, s.pieceCount + s.holeCount))
      add(d.id, "disconnected-structure", "info", `${s.connectedComponentCount} connected components for ${s.pieceCount} piece(s) + ${s.holeCount} hole(s): free-floating slits or creases inside material`);
    if (p.materialArea <= 0) add(d.id, "open-cut-outline", "review", "cut geometry does not close into a material region at 0.5 pt tolerance");
    if (s.totalCreaseLength > 0 && s.danglingCreaseLength / s.totalCreaseLength > 0.15)
      add(d.id, "dangling-creases", "review", `${((100 * s.danglingCreaseLength) / s.totalCreaseLength).toFixed(1)}% of crease length has a free end (crease not meeting cut/crease within 0.5 pt)`);
    if (s.cutCreaseOverlapLength > 1) add(d.id, "cut-crease-coincident", "info", `${s.cutCreaseOverlapLength.toFixed(1)} units of crease drawn on top of cut lines`);
    const dupWithin = duplicatePathsWithin(classified);
    if (dupWithin) add(d.id, "duplicate-geometry-within-file", "review", `${dupWithin} path(s) duplicate another path exactly`);
    if (p.panelSegmentationConfidence === "low") add(d.id, "panel-segmentation-low-confidence", "info", p.confidenceIssues.join("; "));

    const bb = d.boundingBox;
    const gb = d.geometryBoundingBox;
    if (!bb) add(d.id, "suspicious-bbox", "review", "no declared bounding box");
    else {
      const slack = Math.max(gb.minX - bb.minX, gb.minY - bb.minY, bb.maxX - gb.maxX, bb.maxY - gb.maxY);
      const over = Math.max(bb.minX - gb.minX, bb.minY - gb.minY, gb.maxX - bb.maxX, gb.maxY - bb.maxY);
      if (slack > 3) add(d.id, "suspicious-bbox", "review", `declared bbox extends ${slack.toFixed(1)} units beyond classified geometry (content not classified as cut/crease?)`);
      if (over > 1) add(d.id, "suspicious-bbox", "review", `classified geometry extends ${over.toFixed(1)} units outside the declared bbox`);
    }
    const c = ctx.correspondence?.get(d.id);
    if (c) {
      const dimOff = Math.max(Math.abs(c.jpgWidth - c.expectedWidth), Math.abs(c.jpgHeight - c.expectedHeight));
      if (dimOff > 3) add(d.id, "eps-jpg-mismatch", "review", `JPG is ${c.jpgWidth}×${c.jpgHeight}px; bbox at 200 dpi implies ${c.expectedWidth}×${c.expectedHeight}px`);
      if (c.f1 < 0.95)
        add(d.id, "eps-jpg-mismatch", c.f1 < 0.8 ? "blocker" : "review", `pixel correspondence F1 ${c.f1} (recall ${c.recall}, precision ${c.precision})`);
    }
  }

  // Duplicate structures across files.
  const bySig = new Map<string, string[]>();
  const byMirror = new Map<string, string[]>();
  for (const d of designs) {
    if (d.cutPaths.length + d.creasePaths.length === 0) continue;
    const sig = geometrySignature(d);
    (bySig.get(sig) ?? bySig.set(sig, []).get(sig)!).push(d.id);
    const m = geometrySignature(d, true);
    (byMirror.get(m) ?? byMirror.set(m, []).get(m)!).push(d.id);
  }
  for (const ids of bySig.values())
    if (ids.length > 1) for (const id of ids) add(id, "duplicate-geometry-across-files", "review", `identical classified geometry (0.5-unit grid) to ${ids.filter((x) => x !== id).join(", ")}`);
  for (const [sig, ids] of bySig) {
    const mirrored = (byMirror.get(sig) ?? []).filter((x) => !ids.includes(x));
    for (const id of ids)
      if (mirrored.length) add(id, "duplicate-geometry-across-files", "info", `mirror image (left/right) of ${mirrored.join(", ")}`);
  }

  return out.sort((a, b) => a.id.localeCompare(b.id) || a.category.localeCompare(b.category) || a.message.localeCompare(b.message));
}
