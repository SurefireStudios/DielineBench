/**
 * Gate 4A Part 6: development-only query oracles. Each is a deterministic function of the owner's validated
 * record and the transform computed from it, using the check rules and tolerances fixed in Part 5. An answer is
 * "unknown", with its reason, whenever an input is unknown or the geometry is ambiguous; an unknown answer is
 * never graded. Nothing is read from photos or drawings, and no model is queried.
 *
 * A structure gets no oracle answers while any check FAILs or is inconsistent without the owner accepting it as a
 * known model limit (`benchmark/physical-dev/accepted-limits.json`).
 */
import type { OracleModel } from "@dielinebench/oracles";
import type { PhysicalAnnotation } from "./annotation";
import { ANGLE_TOL, ARROW_DOMINANCE, EDGE_MEET_TOL, edgeMeetFraction, outward, viewDirection, type CheckReport, type DIRS } from "./checks";
import type { Hinge } from "./hinges";
import { add, dot, scale, type PanelPose, type TransformResult, type V3 } from "./transform";

export const ORACLE_SCHEMA = "dielinebench.gate4a.oracles/1";
const DEG = Math.PI / 180;

export type Unknown = { value: "unknown"; basis: string };
export type Answer<T> = { value: T; basis: string } | Unknown;
export type Direction = (typeof DIRS)[number];
export type ArtworkRotation = 0 | 90 | 180 | 270;
export const FACES = ["top", "bottom", "front", "back", "left", "right"] as const;
export type Face = (typeof FACES)[number];

export interface AcceptedLimit {
  designId: string;
  check: string;
  subject: string;
  reason: string;
  decision: string;
}

export interface OracleContext {
  designId: string;
  model: OracleModel;
  hinges: readonly Hinge[];
  t: TransformResult;
  a: PhysicalAnnotation;
  checks: CheckReport;
  accepted: readonly AcceptedLimit[];
}

const unknown = (basis: string): Unknown => ({ value: "unknown", basis });

/** Oracles are built only when no check fails and every inconsistency is an owner-accepted model limit. */
export function oracleGate(ctx: OracleContext): { open: boolean; blockers: string[]; accepted: string[] } {
  const isAccepted = (r: CheckReport["results"][number]) => ctx.accepted.some((x) => x.designId === ctx.designId && x.check === r.check && x.subject === r.subject);
  const bad = ctx.checks.results.filter((r) => r.status === "fail" || r.status === "inconsistent");
  const blockers = [...ctx.t.failures, ...bad.filter((r) => !isAccepted(r)).map((r) => `${r.check} ${r.status} ${r.subject}: ${r.detail}`)];
  return { open: blockers.length === 0, blockers, accepted: bad.filter(isAccepted).map((r) => `${r.check} ${r.subject}`) };
}

function computed(ctx: OracleContext, panel: string): PanelPose | Unknown {
  const p = ctx.t.panels.find((x) => x.panel === panel);
  if (!p) return unknown(`${panel} is not a panel of ${ctx.designId}`);
  if (p.status !== "computed") return unknown(`${panel}'s position is unknown (fold ${p.blockedBy} is unknown)`);
  return p;
}
const isUnknown = (x: unknown): x is Unknown => typeof x === "object" && x !== null && (x as Unknown).value === "unknown";

/**
 * Which way artwork on `panel` points in the C7 view of the assembled object. `artworkRotation` is how far the
 * artwork's up is turned clockwise from the top of the flat printed sheet, seen from the printed side (0 = the
 * printed kit arrow).
 */
export function finalOrientation(ctx: OracleContext, panel: string, artworkRotation: ArtworkRotation = 0): Answer<Direction> {
  const p = computed(ctx, panel);
  if (isUnknown(p)) return p;
  const full = ctx.checks.frame.full;
  if (!full) return unknown("the object's up/front/right are not known from at least two owner-named faces");
  const r = artworkRotation * DEG;
  const v = add(scale(p.yAxis!, Math.cos(r)), scale(p.xAxis!, Math.sin(r)));
  const { dir, score } = viewDirection(p, full, v);
  if (score < ARROW_DOMINANCE) return unknown(`diagonal in this view (${(Math.acos(Math.min(1, score)) / DEG).toFixed(1)}° off ${dir})`);
  return { value: dir, basis: `transform of the owner's folds; view rule C7; ${(Math.acos(Math.min(1, score)) / DEG).toFixed(1)}° off ${dir}` };
}

/** The printed-side normal after assembly, in the object frame where known, and a face name only where the owner recorded one that the geometry agrees with. */
export function finalNormal(ctx: OracleContext, panel: string): Answer<{ reference: V3; object: { up: number; forward: number; right: number } | null; namedFace: Face | null }> {
  const p = computed(ctx, panel);
  if (isUnknown(p)) return p;
  const n = p.normal!;
  const full = ctx.checks.frame.full;
  const object = full ? { up: dot(n, full.up), forward: dot(n, full.forward), right: dot(n, full.right) } : null;
  return { value: { reference: n, object, namedFace: namedFace(ctx, panel) }, basis: "transform of the owner's folds" };
}

const FACE_DIR: Record<Face, (f: NonNullable<CheckReport["frame"]["full"]>) => V3> = {
  top: (f) => f.up,
  bottom: (f) => scale(f.up, -1),
  front: (f) => f.forward,
  back: (f) => scale(f.forward, -1),
  right: (f) => f.right,
  left: (f) => scale(f.right, -1),
};

function namedFace(ctx: OracleContext, panel: string): Face | null {
  const rec = ctx.a.panels[panel];
  const full = ctx.checks.frame.full;
  if (!rec || !full || !(FACES as readonly string[]).includes(rec.finalFace)) return null;
  const o = outward(ctx.t.panels.find((x) => x.panel === panel), rec);
  if (!o) return null;
  return dot(o, FACE_DIR[rec.finalFace as Face](full)) >= Math.cos(ANGLE_TOL * DEG) ? (rec.finalFace as Face) : null;
}

/** Owner-recorded face name, where the folded geometry agrees with it within ANGLE_TOL. */
export function finalFace(ctx: OracleContext, panel: string): Answer<Face> {
  const rec = ctx.a.panels[panel];
  if (!rec || !(FACES as readonly string[]).includes(rec.finalFace)) return unknown(`the owner did not name ${panel} as an outer face`);
  const f = namedFace(ctx, panel);
  return f ? { value: f, basis: "owner-recorded face, confirmed by the transform (C5 rule)" } : unknown(`the owner named ${panel} ${rec.finalFace}, but the frame or its printed side is unknown, or the geometry disagrees`);
}

/** Owner-recorded printed face, only where check C6 passed for that panel. */
export function printedFace(ctx: OracleContext, panel: string): Answer<"exterior" | "interior"> {
  const rec = ctx.a.panels[panel];
  if (!rec || (rec.printedFace !== "exterior" && rec.printedFace !== "interior")) return unknown(`the owner recorded ${panel}'s printed face as ${rec?.printedFace ?? "nothing"}`);
  const c6 = ctx.checks.results.find((r) => r.check === "C6" && (r.subject === panel || r.subject === "object"));
  if (c6?.status !== "pass") return unknown(`C6 did not confirm it: ${c6 ? c6.detail : "no C6 result"}`);
  return { value: rec.printedFace, basis: `owner-recorded, confirmed by C6 (${c6.detail})` };
}

/**
 * Whether two panels meet edge to edge after assembly. Hinged panels always do. Otherwise: true when an edge pair
 * meets within EDGE_MEET_TOL over at least half the shorter edge (the C3 rule); false when no edge point comes
 * within 2 × EDGE_MEET_TOL; anything between is ambiguous and unknown.
 */
export function finalAdjacent(ctx: OracleContext, a: string, b: string): Answer<boolean> {
  if (ctx.hinges.some((h) => h.panels.includes(a) && h.panels.includes(b))) return { value: true, basis: "hinged on the flat sheet" };
  const A = computed(ctx, a);
  if (isUnknown(A)) return A;
  const B = computed(ctx, b);
  if (isUnknown(B)) return B;
  const meet = edgeMeetFraction(A, B, EDGE_MEET_TOL);
  if (meet >= 0.5) return { value: true, basis: `edges meet within ${EDGE_MEET_TOL} pt over ${Math.round(meet * 100)}% of the shorter edge` };
  const near = edgeMeetFraction(A, B, 2 * EDGE_MEET_TOL);
  if (near === 0) return { value: false, basis: `no edge comes within ${2 * EDGE_MEET_TOL} pt` };
  return unknown(`edges come close but meet over only ${Math.round(meet * 100)}% within ${EDGE_MEET_TOL} pt`);
}

/** Visible from outside or covered, only where the owner physically recorded an overlap order. */
export function visibleAfterAssembly(ctx: OracleContext, panel: string): Answer<"visible" | "occluded"> {
  for (const r of ctx.a.relations) {
    if (r.kind !== "overlaps" || (r.outer !== "a" && r.outer !== "b") || (r.a !== panel && r.b !== panel)) continue;
    const outer = r.outer === "a" ? r.a : r.b;
    return { value: outer === panel ? "visible" : "occluded", basis: `owner-recorded overlap: ${outer} outermost over ${outer === r.a ? r.b : r.a}` };
  }
  return unknown("no overlap order was physically recorded for this panel");
}

/**
 * Rotation from a's printed arrow to b's, clockwise seen from the printed side, for two panels whose printed sides
 * face the same way after assembly (within ANGLE_TOL). Snapped to 0/90/180/270 within ANGLE_TOL, else unknown.
 */
export function relativeOrientation(ctx: OracleContext, a: string, b: string): Answer<0 | 90 | 180 | 270> {
  const A = computed(ctx, a);
  if (isUnknown(A)) return A;
  const B = computed(ctx, b);
  if (isUnknown(B)) return B;
  if (dot(A.normal!, B.normal!) < Math.cos(ANGLE_TOL * DEG)) return unknown("the two printed sides do not face the same way after assembly");
  // Clockwise seen from the printed side: from y toward x.
  const ang = (Math.atan2(dot(B.yAxis!, A.xAxis!), dot(B.yAxis!, A.yAxis!)) / DEG + 360) % 360;
  const snap = (Math.round(ang / 90) * 90) % 360;
  const off = Math.abs(((ang - snap + 540) % 360) - 180);
  if (off > ANGLE_TOL) return unknown(`${ang.toFixed(1)}° is not within ${ANGLE_TOL}° of a quarter turn`);
  return { value: snap as 0 | 90 | 180 | 270, basis: `transform of the owner's folds (${ang.toFixed(1)}°)` };
}

/** Panel pairs, in id order, that are not hinged together. */
export function unhingedPairs(ctx: OracleContext): [string, string][] {
  const ids = ctx.t.panels.map((p) => p.panel).sort();
  const out: [string, string][] = [];
  for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) if (!ctx.hinges.some((h) => h.panels.includes(ids[i]!) && h.panels.includes(ids[j]!))) out.push([ids[i]!, ids[j]!]);
  return out;
}

