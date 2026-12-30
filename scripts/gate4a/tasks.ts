/**
 * Gate 4A Part 7: development task candidates. Every gold answer is an oracle answer (Part 6), so it comes only
 * from the owner's record plus the transform; unknown answers never become candidates. Candidates are drafts for
 * the owner's review: development-only, not selected benchmark tasks, and never shown to a model in Gate 4A.
 *
 * Types are taken in a fixed priority order, at most three per structure and MAX_PER_TYPE instances per type.
 */
import { ANGLE_TOL } from "./checks";
import { dot, polygonCentroid } from "./transform";

const DEG = Math.PI / 180;
import { finalAdjacent, finalFace, finalOrientation, printedFace, unhingedPairs, type ArtworkRotation, type Face, type OracleContext } from "./oracles";

export const TASK_TYPES = ["orientation", "appearance-bias", "emergent-adjacency", "interior-exterior", "final-face"] as const;
export type TaskType = (typeof TASK_TYPES)[number];
export const MAX_TYPES = 3;
export const MAX_PER_TYPE = 8;

export interface TaskCandidate {
  id: string;
  designId: string;
  type: TaskType;
  question: string;
  choices: string[];
  gold: string;
  /** The oracle calls that give the gold answer, with their basis. */
  oracle: { call: string; basis: string }[];
  /** For appearance-bias pairs: the id of the other half. */
  pair?: string;
}

/** How to hold the assembled object, from two owner-named faces, so the view is fixed without saying "upright". */
function holding(faces: { panel: string; face: Face }[]): string | null {
  const pick = (f: Face) => faces.find((x) => x.face === f)?.panel;
  const clauses = [
    pick("top") ? `panel ${pick("top")} on top` : pick("bottom") ? `panel ${pick("bottom")} underneath` : null,
    pick("front") ? `panel ${pick("front")} facing you` : pick("back") ? `panel ${pick("back")} facing away from you` : null,
    pick("right") ? `panel ${pick("right")} on your right` : pick("left") ? `panel ${pick("left")} on your left` : null,
  ].filter((x): x is string => !!x);
  return clauses.length >= 2 ? `Assemble the structure and hold it with ${clauses.slice(0, 2).join(" and ")}.` : null;
}
/** The C7 view of a face: straight at an upright face; for top and bottom, with the front edge at the bottom of the view. */
const look = (panel: string, face: Face) =>
  face === "top" ? `Look straight down at panel ${panel}, with the edge nearest you at the bottom of your view.`
  : face === "bottom" ? `Look straight up at panel ${panel} from below, with the edge nearest you at the bottom of your view.`
  : `Look straight at the outside of panel ${panel}.`;
const DIR_CHOICES = ["up", "right", "down", "left"];
const ROT: ArtworkRotation[] = [0, 90, 180, 270];
const SHEET_EDGE: Record<ArtworkRotation, string> = { 0: "top", 90: "right-hand edge", 180: "bottom", 270: "left-hand edge" };
const rotText = (r: ArtworkRotation) => (r === 0 ? "upright (its top toward the top of the flat sheet)" : `turned ${r}° clockwise from upright on the flat sheet`);

/** Outer faces the owner named, confirmed by geometry, with the printed side recorded outside. */
function namedOuterFaces(ctx: OracleContext): { panel: string; face: Face }[] {
  return ctx.t.panels
    .map((p) => ({ panel: p.panel, f: finalFace(ctx, p.panel) }))
    .filter((x) => x.f.value !== "unknown" && ctx.a.panels[x.panel]?.printedFace === "exterior")
    .map((x) => ({ panel: x.panel, face: x.f.value as Face }));
}

function byType(ctx: OracleContext): Record<TaskType, TaskCandidate[]> {
  const id = ctx.designId;
  const out: Record<TaskType, TaskCandidate[]> = { orientation: [], "appearance-bias": [], "emergent-adjacency": [], "interior-exterior": [], "final-face": [] };
  const faces = namedOuterFaces(ctx);
  const hold = holding(faces);

  // The arrow is turned on the flat sheet so the answers cycle up, right, down, left across panels; otherwise one
  // structure can give the same answer every time and a constant guess scores full marks.
  for (const { panel, face } of faces) {
    if (!hold) break;
    const want = DIR_CHOICES[out.orientation.length % DIR_CHOICES.length];
    const pick = ROT.map((r) => ({ r, o: finalOrientation(ctx, panel, r) })).find((x) => x.o.value === want);
    if (!pick) continue;
    out.orientation.push({ id: "", designId: id, type: "orientation", question: `Panel ${panel} has an arrow printed on it, pointing to the ${SHEET_EDGE[pick.r]} of the flat sheet (seen from the printed side). ${hold} ${look(panel, face)} Which way does the arrow on ${panel} point?`, choices: DIR_CHOICES, gold: pick.o.value, oracle: [{ call: `finalOrientation(${panel}, ${pick.r})`, basis: pick.o.basis }] });
  }

  // Appearance bias: artwork upright on the flat sheet that ends up wrong, paired with artwork that looks wrong flat but ends upright.
  for (const { panel, face } of faces) {
    const ans = ROT.map((r) => ({ r, o: finalOrientation(ctx, panel, r) }));
    const flat = ans[0]!;
    const fix = ans.find((x) => x.r !== 0 && x.o.value === "up");
    if (flat.o.value === "unknown" || flat.o.value === "up" || !fix || !hold) continue;
    const ask = (r: ArtworkRotation) => `A logo is printed on panel ${panel}, ${rotText(r)}. ${hold} ${look(panel, face)} Which way does the top of the logo point?`;
    out["appearance-bias"].push(
      { id: "", designId: id, type: "appearance-bias", question: ask(0), choices: DIR_CHOICES, gold: flat.o.value, oracle: [{ call: `finalOrientation(${panel}, 0)`, basis: flat.o.basis }] },
      { id: "", designId: id, type: "appearance-bias", question: ask(fix.r), choices: DIR_CHOICES, gold: "up", oracle: [{ call: `finalOrientation(${panel}, ${fix.r})`, basis: fix.o.basis }] },
    );
  }

  // Emergent adjacency: panels apart on the flat sheet whose edges meet at an angle after assembly, against the
  // nearest-looking pairs that do not.
  const flatCentre = new Map(ctx.model.panels.map((p) => [p.id, polygonCentroid(p.outer)]));
  const dist = ([a, b]: [string, string]) => Math.hypot(flatCentre.get(a)!.x - flatCentre.get(b)!.x, flatCentre.get(a)!.y - flatCentre.get(b)!.y);
  // Panels lying flat on each other (glue, tuck, overlap) are not an edge meeting, so they are left out.
  const normal = new Map(ctx.t.panels.map((p) => [p.panel, p.normal]));
  const stacked = ([a, b]: [string, string]) => { const na = normal.get(a), nb = normal.get(b); return !!na && !!nb && Math.abs(dot(na, nb)) >= Math.cos(ANGLE_TOL * DEG); };
  const pairs = unhingedPairs(ctx).filter((pr) => !stacked(pr)).map((pr) => ({ pr, ans: finalAdjacent(ctx, ...pr) }));
  const yes = pairs.filter((x) => x.ans.value === true).sort((x, y) => dist(y.pr) - dist(x.pr));
  const no = pairs.filter((x) => x.ans.value === false).sort((x, y) => dist(x.pr) - dist(y.pr));
  const n = Math.min(yes.length, no.length, MAX_PER_TYPE / 2);
  for (const x of [...yes.slice(0, n), ...no.slice(0, n)])
    out["emergent-adjacency"].push({ id: "", designId: id, type: "emergent-adjacency", question: `Panels ${x.pr[0]} and ${x.pr[1]} are not joined by a fold on the flat sheet. After assembly, does an edge of ${x.pr[0]} meet an edge of ${x.pr[1]} (as at a corner of the object)?`, choices: ["yes", "no"], gold: x.ans.value === true ? "yes" : "no", oracle: [{ call: `finalAdjacent(${x.pr[0]}, ${x.pr[1]})`, basis: x.ans.basis }] });

  for (const p of ctx.t.panels) {
    const f = printedFace(ctx, p.panel);
    if (f.value === "unknown") continue;
    out["interior-exterior"].push({ id: "", designId: id, type: "interior-exterior", question: `After assembly, does the printed side of panel ${p.panel} face the outside or the inside of the object?`, choices: ["outside", "inside"], gold: f.value === "exterior" ? "outside" : "inside", oracle: [{ call: `printedFace(${p.panel})`, basis: f.basis }] });
  }

  for (const { panel } of faces) {
    const f = finalFace(ctx, panel);
    if (f.value === "unknown") continue;
    out["final-face"].push({ id: "", designId: id, type: "final-face", question: `Which face of the assembled object does panel ${panel} become?`, choices: ["top", "bottom", "front", "back", "left", "right"], gold: f.value, oracle: [{ call: `finalFace(${panel})`, basis: f.basis }] });
  }
  return out;
}

export function taskCandidates(ctx: OracleContext): { candidates: TaskCandidate[]; types: TaskType[]; available: Record<TaskType, number> } {
  const all = byType(ctx);
  const available = Object.fromEntries(TASK_TYPES.map((t) => [t, all[t].length])) as Record<TaskType, number>;
  const types = TASK_TYPES.filter((t) => all[t].length).slice(0, MAX_TYPES);
  const candidates: TaskCandidate[] = [];
  for (const type of types) {
    const list = all[type].slice(0, type === "appearance-bias" ? MAX_PER_TYPE - (MAX_PER_TYPE % 2) : MAX_PER_TYPE);
    list.forEach((c, i) => (c.id = `${ctx.designId}-${type}-${String(i + 1).padStart(2, "0")}`));
    if (type === "appearance-bias") for (let i = 0; i + 1 < list.length; i += 2) [list[i]!.pair, list[i + 1]!.pair] = [list[i + 1]!.id, list[i]!.id];
    candidates.push(...list);
  }
  return { candidates, types, available };
}
