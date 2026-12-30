/**
 * Gate 4A physical annotation record (dielinebench.gate4a.physical-annotation/1).
 *
 * Every value is a human observation of a physically made sample. The blank record has every
 * semantic field set to "unknown" or null; nothing is pre-filled from the geometry, and nothing
 * may be filled in by software or by a language model. Schema: docs/gate4a-physical-annotation.schema.json.
 */
import fs from "node:fs";
import path from "node:path";

export const ANNOTATION_SCHEMA = "dielinebench.gate4a.physical-annotation/1";
export const DEFAULT_ROLE = "human designer review (not a certified structural-packaging engineer)";

export const ENUMS = {
  folded: ["yes", "no", "unknown"],
  direction: ["mountain", "valley", "unknown"],
  angle: ["0", "45", "90", "135", "180", "custom", "unknown"],
  confidence: ["physically-established", "probable", "unknown"],
  printedFace: ["exterior", "interior", "mixed-occluded", "unknown"],
  arrowDirection: ["up", "right", "down", "left", "not-visible", "unknown"],
  finalFace: ["front", "back", "left", "right", "top", "bottom", "interior", "other", "unknown"],
  relation: ["adjacent", "overlaps", "tuck", "slot", "glue"],
  overlapOuter: ["a", "b", "unknown"],
  joinType: ["none", "fold-only", "glue", "tuck", "slot", "tape", "other", "unknown"],
  paper: ["letter", "a4", "other"],
  yesNoUnknown: ["yes", "no", "unknown"],
  status: ["in-progress", "complete"],
} as const;
type E<K extends keyof typeof ENUMS> = (typeof ENUMS)[K][number];

export const PHOTO_SLOTS = ["flatBeforeCutting", "cutAndScored", "partlyAssembled", "assembledFront", "assembledBack", "assembledTop", "assembledBottom", "perspective"] as const;
export type PhotoSlot = (typeof PHOTO_SLOTS)[number];

export interface FoldRecord {
  folded: E<"folded">;
  direction: E<"direction">;
  angle: E<"angle">;
  customAngleDeg: number | null;
  confidence: E<"confidence">;
  note: string | null;
}
export interface PanelRecord {
  printedFace: E<"printedFace">;
  arrowDirection: E<"arrowDirection">;
  finalFace: E<"finalFace">;
  note: string | null;
}
export interface Relation {
  a: string;
  b: string;
  kind: E<"relation">;
  /** Overlaps only: which panel is outermost, seen from outside the finished object. */
  outer: E<"overlapOuter"> | null;
  note: string | null;
}
export interface AssemblyStep {
  action: string;
  folds: string[];
  panels: string[];
  joinType: E<"joinType">;
  note: string | null;
}
export interface PhysicalAnnotation {
  schemaVersion: typeof ANNOTATION_SCHEMA;
  designId: string;
  kit: { manifestSha256: string; oracleModelSha256: string };
  status: E<"status">;
  annotator: { name: string | null; role: string | null };
  date: string | null;
  material: { stock: string | null; note: string | null };
  printScale: { paper: E<"paper"> | null; printedAtActualSize: E<"yesNoUnknown">; squareMeasuredMm: number | null; barMeasuredMm: number | null };
  folds: Record<string, FoldRecord>;
  panels: Record<string, PanelRecord>;
  relations: Relation[];
  assembly: { steps: AssemblyStep[] };
  photos: Record<PhotoSlot | "other", string[]>;
  notes: string | null;
}

/** The parts of a kit manifest the annotation refers to. */
export interface KitManifest {
  designId: string;
  oracleModel: { sha256: string };
  panels: { panel: string }[];
  folds: { foldId: string; panels: [string, string] }[];
}

const BLANK_FOLD: FoldRecord = { folded: "unknown", direction: "unknown", angle: "unknown", customAngleDeg: null, confidence: "unknown", note: null };
const BLANK_PANEL: PanelRecord = { printedFace: "unknown", arrowDirection: "unknown", finalFace: "unknown", note: null };

export function blankAnnotation(k: KitManifest, manifestSha256: string): PhysicalAnnotation {
  return {
    schemaVersion: ANNOTATION_SCHEMA,
    designId: k.designId,
    kit: { manifestSha256, oracleModelSha256: k.oracleModel.sha256 },
    status: "in-progress",
    annotator: { name: null, role: DEFAULT_ROLE },
    date: null,
    material: { stock: null, note: null },
    printScale: { paper: null, printedAtActualSize: "unknown", squareMeasuredMm: null, barMeasuredMm: null },
    folds: Object.fromEntries(k.folds.map((f) => [f.foldId, { ...BLANK_FOLD }])),
    panels: Object.fromEntries(k.panels.map((p) => [p.panel, { ...BLANK_PANEL }])),
    relations: [],
    assembly: { steps: [] },
    photos: Object.fromEntries([...PHOTO_SLOTS, "other"].map((s) => [s, []])) as unknown as PhysicalAnnotation["photos"],
    notes: null,
  };
}

/** True when nobody has recorded anything yet (every field still at its blank value). */
export function isBlankAnnotation(a: PhysicalAnnotation): boolean {
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  return (
    a.status === "in-progress" &&
    a.annotator?.name === null &&
    (a.annotator?.role === DEFAULT_ROLE || a.annotator?.role === null) &&
    a.date === null &&
    same(a.material, { stock: null, note: null }) &&
    same(a.printScale, { paper: null, printedAtActualSize: "unknown", squareMeasuredMm: null, barMeasuredMm: null }) &&
    Object.values(a.folds ?? {}).every((f) => same(f, BLANK_FOLD)) &&
    Object.values(a.panels ?? {}).every((p) => same(p, BLANK_PANEL)) &&
    !a.relations?.length &&
    !a.assembly?.steps?.length &&
    Object.values(a.photos ?? {}).every((l) => !l.length) &&
    a.notes === null
  );
}

export interface Completeness {
  ready: boolean;
  missing: string[];
  counts: { folds: number; foldsUnknown: number; foldsEstablished: number; panels: number; panelsPrintedFaceUnknown: number; panelsArrowUnknown: number; photoSlotsFilled: number; steps: number };
}
export interface Validation {
  errors: string[];
  warnings: string[];
  completeness: Completeness;
}

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const strOrNull = (v: unknown) => v === null || typeof v === "string";
const numOrNull = (v: unknown) => v === null || (typeof v === "number" && Number.isFinite(v));
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,120}$/;

/**
 * Structural errors block saving. Warnings point at answers that contradict each other or look like a
 * mis-scaled print; they never change a value. Completeness is what the Gate 4A freeze will require.
 */
export function validateAnnotation(a: unknown, k: KitManifest, manifestSha256: string, photoDir?: string): Validation {
  const errors: string[] = [];
  const warnings: string[] = [];
  const err = (s: string) => errors.push(s);
  const empty: Completeness = { ready: false, missing: ["valid record"], counts: { folds: 0, foldsUnknown: 0, foldsEstablished: 0, panels: 0, panelsPrintedFaceUnknown: 0, panelsArrowUnknown: 0, photoSlotsFilled: 0, steps: 0 } };
  if (!isObj(a)) return { errors: ["record must be an object"], warnings, completeness: empty };
  const r = a as unknown as PhysicalAnnotation;
  const oneOf = <K extends keyof typeof ENUMS>(where: string, key: K, v: unknown) => {
    if (!(ENUMS[key] as readonly unknown[]).includes(v)) err(`${where}: "${String(v)}" is not one of ${ENUMS[key].join(", ")}`);
  };
  if (r.schemaVersion !== ANNOTATION_SCHEMA) err(`schemaVersion must be ${ANNOTATION_SCHEMA}`);
  if (r.designId !== k.designId) err(`designId must be ${k.designId}`);
  if (!isObj(r.kit) || r.kit.manifestSha256 !== manifestSha256 || r.kit.oracleModelSha256 !== k.oracleModel.sha256) err("kit hashes do not match this kit (the kit or oracle model changed)");
  oneOf("status", "status", r.status);
  if (!isObj(r.annotator) || !strOrNull(r.annotator.name) || !strOrNull(r.annotator.role)) err("annotator must have name and role (text or null)");
  if (!strOrNull(r.date) || (r.date !== null && !/^\d{4}-\d{2}-\d{2}$/.test(r.date))) err("date must be YYYY-MM-DD or null");
  if (!isObj(r.material) || !strOrNull(r.material.stock) || !strOrNull(r.material.note)) err("material must have stock and note (text or null)");
  if (!isObj(r.printScale)) err("printScale is missing");
  else {
    if (r.printScale.paper !== null) oneOf("printScale.paper", "paper", r.printScale.paper);
    oneOf("printScale.printedAtActualSize", "yesNoUnknown", r.printScale.printedAtActualSize);
    for (const [key, nominal] of [["squareMeasuredMm", 25.4], ["barMeasuredMm", 50]] as const) {
      const v = r.printScale[key];
      if (!numOrNull(v) || (v !== null && v <= 0)) err(`printScale.${key} must be a positive number of millimetres or null`);
      else if (v !== null && Math.abs(v / nominal - 1) > 0.01) warnings.push(`printScale.${key} is ${v} mm, ${(((v as number) / nominal - 1) * 100).toFixed(1)}% from ${nominal} mm: the print may not be at actual size`);
    }
  }

  const foldIds = k.folds.map((f) => f.foldId);
  const panelIds = k.panels.map((p) => p.panel);
  if (!isObj(r.folds)) err("folds is missing");
  else {
    for (const id of Object.keys(r.folds)) if (!foldIds.includes(id)) err(`folds: ${id} is not a fold id of this kit`);
    for (const id of foldIds) {
      const f = r.folds[id];
      if (!isObj(f)) {
        err(`folds.${id} is missing`);
        continue;
      }
      oneOf(`folds.${id}.folded`, "folded", f.folded);
      oneOf(`folds.${id}.direction`, "direction", f.direction);
      oneOf(`folds.${id}.angle`, "angle", f.angle);
      oneOf(`folds.${id}.confidence`, "confidence", f.confidence);
      if (!strOrNull(f.note)) err(`folds.${id}.note must be text or null`);
      if (!numOrNull(f.customAngleDeg) || (f.customAngleDeg !== null && (f.customAngleDeg < 0 || f.customAngleDeg > 180))) err(`folds.${id}.customAngleDeg must be 0–180 or null`);
      if (f.angle !== "custom" && f.customAngleDeg !== null) err(`folds.${id}.customAngleDeg is set but angle is not "custom"`);
      if (f.angle === "custom" && f.customAngleDeg === null) warnings.push(`${id}: angle is "custom" but no angle is entered`);
      if (f.folded === "no" && (f.direction !== "unknown" || !["0", "unknown"].includes(f.angle))) warnings.push(`${id}: recorded as not folded, but a direction or a non-zero angle is set`);
      if (f.folded === "yes" && (f.angle === "0" || (f.angle === "custom" && f.customAngleDeg === 0))) warnings.push(`${id}: recorded as folded, but the angle is 0`);
      if (f.confidence === "physically-established" && f.folded === "unknown") warnings.push(`${id}: marked physically established, but "folded" is unknown`);
      if (f.confidence === "physically-established" && f.folded === "yes" && (f.direction === "unknown" || f.angle === "unknown")) warnings.push(`${id}: marked physically established, but its direction or angle is unknown`);
    }
  }
  if (!isObj(r.panels)) err("panels is missing");
  else {
    for (const id of Object.keys(r.panels)) if (!panelIds.includes(id)) err(`panels: ${id} is not a panel id of this kit`);
    for (const id of panelIds) {
      const p = r.panels[id];
      if (!isObj(p)) {
        err(`panels.${id} is missing`);
        continue;
      }
      oneOf(`panels.${id}.printedFace`, "printedFace", p.printedFace);
      oneOf(`panels.${id}.arrowDirection`, "arrowDirection", p.arrowDirection);
      oneOf(`panels.${id}.finalFace`, "finalFace", p.finalFace);
      if (!strOrNull(p.note)) err(`panels.${id}.note must be text or null`);
    }
  }
  if (!Array.isArray(r.relations)) err("relations must be a list");
  else {
    const seen = new Set<string>();
    r.relations.forEach((x, i) => {
      const w = `relations[${i + 1}]`;
      if (!isObj(x)) return err(`${w} must be an object`);
      if (!panelIds.includes(x.a) || !panelIds.includes(x.b)) err(`${w}: both panels must be panel ids of this kit`);
      if (x.a === x.b) err(`${w}: a panel cannot relate to itself`);
      oneOf(`${w}.kind`, "relation", x.kind);
      if (x.kind === "overlaps") {
        if (x.outer !== null) oneOf(`${w}.outer`, "overlapOuter", x.outer);
      } else if (x.outer !== null) err(`${w}: "outer" applies to overlaps only`);
      if (!strOrNull(x.note)) err(`${w}.note must be text or null`);
      const key = `${x.kind}:${[x.a, x.b].sort().join("/")}`;
      if (seen.has(key)) warnings.push(`${w}: the same relation is recorded twice`);
      seen.add(key);
    });
  }
  if (!isObj(r.assembly) || !Array.isArray(r.assembly.steps)) err("assembly.steps must be a list");
  else
    r.assembly.steps.forEach((s, i) => {
      const w = `assembly.steps[${i + 1}]`;
      if (!isObj(s) || typeof s.action !== "string") return err(`${w} must have an action`);
      if (!s.action.trim()) warnings.push(`${w}: the action is empty`);
      if (!Array.isArray(s.folds) || s.folds.some((f) => !foldIds.includes(f))) err(`${w}: folds must be fold ids of this kit`);
      if (!Array.isArray(s.panels) || s.panels.some((p) => !panelIds.includes(p))) err(`${w}: panels must be panel ids of this kit`);
      oneOf(`${w}.joinType`, "joinType", s.joinType);
      if (!strOrNull(s.note)) err(`${w}.note must be text or null`);
    });
  if (!isObj(r.photos)) err("photos is missing");
  else
    for (const slot of [...PHOTO_SLOTS, "other"] as const) {
      const l = r.photos[slot];
      if (!Array.isArray(l) || l.some((f) => typeof f !== "string" || !SAFE_NAME.test(f) || f.includes(".."))) {
        err(`photos.${slot} must be a list of file names in this kit's photos folder`);
        continue;
      }
      if (photoDir) for (const f of l) if (!fs.existsSync(path.join(photoDir, f))) warnings.push(`photos.${slot}: ${f} is not in the photos folder`);
    }
  for (const key of Object.keys(r)) if (!["schemaVersion", "designId", "kit", "status", "annotator", "date", "material", "printScale", "folds", "panels", "relations", "assembly", "photos", "notes"].includes(key)) err(`unknown field "${key}"`);
  if (!strOrNull(r.notes)) err("notes must be text or null");
  if (errors.length) return { errors, warnings, completeness: empty };

  const missing: string[] = [];
  if (!r.annotator.name?.trim()) missing.push("annotator name");
  if (!r.date) missing.push("date");
  if (!r.material.stock?.trim()) missing.push("material");
  if (r.printScale.squareMeasuredMm === null) missing.push("measured 1-inch square");
  if (r.printScale.barMeasuredMm === null) missing.push("measured 50 mm bar");
  // Owner decisions 2026-11-03: an off-scale print is recorded, not blocking (fold semantics do not depend on
  // scale); the measured square and bar are the record. Assembly steps are optional: without them the
  // assembly sequence is unknown and no sequence task is built, but nothing else depends on them.
  const folds = foldIds.map((id) => [id, r.folds[id]!] as const);
  const unknownFolds = folds.filter(([, f]) => f.folded === "unknown" || (f.folded === "yes" && (f.direction === "unknown" || f.angle === "unknown" || (f.angle === "custom" && f.customAngleDeg === null))));
  if (unknownFolds.length) missing.push(`fold record for ${unknownFolds.map(([id]) => id).join(", ")}`);
  const slots = PHOTO_SLOTS.filter((s) => r.photos[s].length);
  if (slots.length < PHOTO_SLOTS.length) missing.push(`photos: ${PHOTO_SLOTS.filter((s) => !r.photos[s].length).join(", ")}`);
  const panels = panelIds.map((id) => r.panels[id]!);
  const completeness: Completeness = {
    ready: missing.length === 0,
    missing,
    counts: {
      folds: folds.length,
      foldsUnknown: unknownFolds.length,
      foldsEstablished: folds.filter(([, f]) => f.confidence === "physically-established").length,
      panels: panels.length,
      panelsPrintedFaceUnknown: panels.filter((p) => p.printedFace === "unknown").length,
      panelsArrowUnknown: panels.filter((p) => p.arrowDirection === "unknown").length,
      photoSlotsFilled: slots.length,
      steps: r.assembly.steps.length,
    },
  };
  if (r.status === "complete" && !completeness.ready) warnings.push(`marked complete, but still missing: ${missing.join("; ")}`);
  return { errors, warnings, completeness };
}
