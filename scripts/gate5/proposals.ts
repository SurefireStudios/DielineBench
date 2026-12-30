/**
 * Gate 5 proposals (owner decision 2026-11-05: no physical samples; software proposes, the owner confirms or
 * rejects each statement from pictures). Each statement is a rule written out in plain words with the fold values
 * it implies. Nothing here is a record: a value reaches annotation.json only when the owner confirms its
 * statement, and then with confidence "probable" and a note saying no sample was made. Folds no statement covers
 * stay unknown, with the reason, and can never feed a task. No model is queried.
 */
import type { OracleModel } from "@dielinebench/oracles";
import { blankAnnotation, DEFAULT_ROLE, type AssemblyStep, type FoldRecord, type KitManifest, type PhysicalAnnotation } from "../gate4a/annotation";
import { hingesOf } from "../gate4a/hinges";
import type { HeldoutDesignId } from "./common";
import { POINT_CONTACT_PT } from "./fold";

/** "M90" mountain 90°, "V180" valley 180°, "M154.94" custom angle, "S180" folded 180° with the side unknown. */
export type FoldValue = string;
export type FaceName = "top" | "bottom" | "front" | "back" | "left" | "right";

export interface Statement {
  id: string;
  text: string;
  folds: Record<string, FoldValue>;
  /** Natural position: panels named as faces of the finished object (printed side out). */
  faces?: Record<string, FaceName>;
  /** Assembly steps the statement asserts, such as how a closure is held. */
  steps?: Omit<AssemblyStep, "note">[];
}
export interface Proposal {
  designId: HeldoutDesignId;
  /** Raised whenever a statement's wording or values change, so earlier answers stay tied to what was asked. */
  version: number;
  statements: Statement[];
  /** Folds no statement covers: they stay unknown, with this reason. */
  leftUnknown: { folds: string[]; why: string }[];
  /** Drawing only: flaps that lie inside a wall they touch, drawn just inside it so the two do not flicker. */
  innerLayers: string[];
}

const all = (m: OracleModel) => hingesOf(m).map((h) => h.foldId);
const each = (ids: string[], v: FoldValue) => Object.fromEntries(ids.map((id) => [id, v]));

/**
 * SPD256's end walls: the inner end panel is longer than the outer wall is high, so it cannot fold flat inside.
 * Hung from the top edge with its far edge on the base, it slopes; the fold angle follows from the two lengths.
 */
function slopedInnerWall(m: OracleModel, base: string, top: string, free: string): number {
  const y = (id: string) => hingesOf(m).find((h) => h.foldId === id)!.axis[0].y;
  const wall = Math.abs(y(top) - y(base));
  const inner = Math.abs(y(free) - y(top));
  return Math.round((180 - (Math.acos(wall / inner) * 180) / Math.PI) * 100) / 100;
}

export function proposalFor(id: HeldoutDesignId, m: OracleModel): Proposal {
  if (id === "SPD134") {
    const diag = ["F03", "F08"];
    // v2 (owner, 2026-11-05): the bottom is tucked, not a glued crash-lock. v1 asked for glued 180° triangles.
    return {
      designId: id,
      version: 2,
      statements: [
        {
          id: "S1",
          text: "Printed side out, every other score folds 90° away from the print to make a closed box: P02, P06, P07 and P13 form the sides, glued shut by flap P15; P12 is the lid with tuck flap P11 and dust flaps P01 and P08; P03, P05, P09 and P14 close the other end.",
          folds: each(all(m).filter((f) => !diag.includes(f)), "M90"),
        },
        {
          id: "S2",
          text: "The bottom is tucked, not glued: the two large bottom flaps P05 and P14 tuck into each other. How the small corner triangles P04 and P10 fold is hidden inside and is left unknown.",
          folds: {},
          steps: [{ action: "Close the bottom: tuck P05 and P14 into each other (no glue)", folds: ["F05B", "F05D"], panels: ["P05", "P14"], joinType: "tuck" }],
        },
        {
          id: "S3",
          text: "Natural position: the box rests on its tucked bottom (P05, P14) with the lid P12 on top, and the wall with the thumb notch (P06) faces you.",
          folds: {},
          faces: { P12: "top", P05: "bottom", P14: "bottom", P06: "front" },
        },
      ],
      leftUnknown: [{ folds: diag, why: "Bottom corner triangles P04 and P10: hidden inside the tucked bottom, and how they fold is not settled. Left unknown; no task uses them." }],
      innerLayers: ["P01", "P08", "P11", "P15", "P03", "P09", "P04", "P10"],
    };
  }
  const contacts = hingesOf(m).filter((h) => h.length < POINT_CONTACT_PT).map((h) => h.foldId);
  const webs = ["F12A", "F05", "F08B", "F13A", "F06", "F09A", "F12E", "F18", "F14B", "F13E", "F17", "F15B"];
  const tabs = ["F01", "F02", "F03", "F08A", "F09B", "F14A", "F15A", "F20", "F21", "F22"];
  return {
    designId: id,
    version: 1,
    statements: [
      {
        id: "S1",
        text: "Printed side out, P12 is the base of an open tray and the four walls P05, P13, P15 and P23 fold up 90°.",
        folds: { F07: "M90", F16: "M90", F12C: "M90", F13C: "M90" },
      },
      {
        id: "S2",
        text: "The long walls are doubled: P14 and P16 fold over 180° and hang down inside the walls P15 and P13.",
        folds: { F10: "M180", F11: "M180" },
      },
      {
        id: "S3",
        text: `The end walls are triangular: P04 and P24 are longer than the walls are high, so they slope down inside from the top edge until their far edges touch the base (folds F04 ${slopedInnerWall(m, "F07", "F04", "F01")}° and F19 ${slopedInnerWall(m, "F16", "F19", "F22")}°).`,
        folds: { F04: `M${slopedInnerWall(m, "F07", "F04", "F01")}`, F19: `M${slopedInnerWall(m, "F16", "F19", "F22")}` },
      },
      {
        id: "S4",
        text: "Natural position: the tray stands on its base P12 with the open side up, and end wall P23 faces you.",
        folds: {},
        faces: { P12: "bottom", P23: "front" },
      },
    ],
    leftUnknown: [
      { folds: webs, why: "Corner webs (P06–P09, P19–P22): they fold flat inside the tray, but the dieline allows them to lie against either the end or the side walls. Left unknown; no task uses them." },
      { folds: tabs, why: "Small lock tabs and feet (P01–P03, P10, P11, P17, P18, P25–P27): hidden once assembled, and the dieline does not fix how they lock. Left unknown; no task uses them." },
      { folds: contacts, why: `Corner contacts under ${POINT_CONTACT_PT} pt long: not hinges (they crush or tear when the corner is formed). Left unknown.` },
    ],
    innerLayers: ["P14", "P16"],
  };
}

function foldRecord(v: FoldValue): Omit<FoldRecord, "note" | "confidence"> {
  const m = /^([MVS])(\d+(?:\.\d+)?)$/.exec(v);
  if (!m) throw new Error(`bad fold value ${v}`);
  const std = ["45", "90", "135", "180"].includes(m[2]!);
  return {
    folded: "yes",
    direction: m[1] === "M" ? "mountain" : m[1] === "V" ? "valley" : "unknown",
    angle: (std ? m[2] : "custom") as FoldRecord["angle"],
    customAngleDeg: std ? null : Number(m[2]),
  };
}

/**
 * The record the owner's answers produce. Confirmed statements set their folds and faces with confidence "probable";
 * rejected or unanswered ones leave them unknown. Nothing is marked physically established.
 */
export function recordFromAnswers(p: Proposal, k: KitManifest, manifestSha256: string, answers: Record<string, "yes" | "no">, owner: string, date: string): PhysicalAnnotation {
  const a = blankAnnotation(k, manifestSha256);
  const source = `software proposal confirmed by the owner from pictures on ${date}; no physical sample was made`;
  for (const s of p.statements) {
    const yes = answers[s.id] === "yes";
    for (const [f, v] of Object.entries(s.folds)) a.folds[f] = yes ? { ...foldRecord(v), confidence: "probable", note: `${s.id}: ${source}` } : { ...a.folds[f]!, note: `${s.id}: ${answers[s.id] === "no" ? "proposal rejected by the owner" : "not answered"}` };
    if (yes) for (const st of s.steps ?? []) a.assembly.steps.push({ ...st, note: `${s.id}: ${source}` });
    if (yes) for (const [panel, face] of Object.entries(s.faces ?? {})) a.panels[panel] = { ...a.panels[panel]!, printedFace: "exterior", finalFace: face, note: `${s.id}: ${source}` };
  }
  for (const u of p.leftUnknown) for (const f of u.folds) a.folds[f] = { ...a.folds[f]!, note: u.why };
  a.annotator = { name: owner, role: DEFAULT_ROLE };
  a.date = date;
  a.material = { stock: null, note: "No physical sample was made (owner decision 2026-11-05). Values come from software proposals the owner confirmed from pictures." };
  a.notes = `Proposal v${p.version}. Answers: ${p.statements.map((s) => `${s.id} ${answers[s.id] ?? "unanswered"}`).join(", ")}.`;
  return a;
}
