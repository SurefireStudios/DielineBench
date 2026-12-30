/**
 * Gate 1 candidate pool: the 27-design Gate 0 shortlist narrowed to 15.
 * Selection is a documented judgement (diversity and interpretability first; the
 * complexity score is triage only). Every number quoted here is re-checked by
 * scripts/gate1/run.ts, which fails if a pool design stops passing its checks.
 *
 * Categories are intended uses. "orientation" and "flap/occlusion" stay hypotheses
 * until human fold semantics exist; in Gate 1 they are graded only on 2D structure.
 */
export type PoolRole =
  | "simple/control"
  | "panel-membership"
  | "cut-vs-crease"
  | "asymmetric"
  | "orientation (hypothesis)"
  | "flap/occlusion (hypothesis)"
  | "complex/full-preflight"
  | "multi-piece";

export interface PoolEntry {
  id: string;
  roles: PoolRole[];
  why: string;
}

export const POOL: PoolEntry[] = [
  { id: "SPD372A", roles: ["simple/control"], why: "Three-panel wrap with two parallel creases and no drafting gaps; the easiest possible structure, a floor for any later comparison." },
  { id: "SPD388B", roles: ["simple/control"], why: "Three panels like SPD372A but of unequal widths, so 'which panel' cannot be answered by symmetry; two short crease gaps (≤ 1.34) closed." },
  { id: "SPD384A", roles: ["panel-membership", "simple/control"], why: "Seven panels in one strip, including narrow panels between doubled creases: a clean test of point-to-panel assignment next to closely spaced folds." },
  { id: "SPD404A", roles: ["panel-membership", "cut-vs-crease"], why: "Ten panels in two rows separated by a line that is part cut, part crease: the same straight line changes kind along its length, so neighbours differ by row position." },
  { id: "SPD082", roles: ["asymmetric"], why: "Gate 0 manual-validation sample whose panel, fold-line and piece counts were also counted by eye from the JPG; strongly asymmetric (proxy 0.65)." },
  { id: "SPD134", roles: ["asymmetric"], why: "Most asymmetric clean design on the shortlist (proxy 0.70) with curved cut edges; no mirror shortcut for locating panels." },
  { id: "SPD386B", roles: ["orientation (hypothesis)", "panel-membership"], why: "Eight-panel elongated sleeve with a crease chain of depth 6; graded here only on flat structure, a later fold candidate." },
  { id: "SPD380B", roles: ["orientation (hypothesis)"], why: "Thirteen panels including narrow doubled-crease strips; size twin of SPD382B (kept out as a natural minimal-pair reference)." },
  { id: "SPD190", roles: ["flap/occlusion (hypothesis)", "complex/full-preflight"], why: "23 panels with diagonal creases in the corners (EPS title 'Taartdoos', Dutch for cake box); V-notches nearly touch neighbouring flaps, which the raster check shows are not adjacency." },
  { id: "SPD256", roles: ["flap/occlusion (hypothesis)"], why: "27 panels, many small leaf flaps around a body, no drafting gaps; dense but clean." },
  { id: "SPD156", roles: ["complex/full-preflight", "cut-vs-crease"], why: "Layout rotated 45° with diagonal creases and lock slits; tests answers that cannot lean on horizontal/vertical alignment." },
  { id: "SPD358A", roles: ["multi-piece", "panel-membership"], why: "Three separate rectangular pieces of different sizes, each a simple strip of panels: multi-piece membership with nothing else difficult, a control for SPD212." },
  { id: "SPD212", roles: ["multi-piece"], why: "Three separate pieces (one long piece and two square pieces) with clean geometry and no gaps: the multi-piece case for pieceOf/pieceCount." },
];

export interface Exclusion {
  id: string;
  reason: string;
  /** Usable as a substitute if a pool design fails human review. */
  reserve: boolean;
}

export const EXCLUSIONS: Exclusion[] = [
  { id: "SPD258", reserve: false, reason: "Pinched face: the four walls around the base are one geometric face (P04), joined only through small corner patches where offset crease and cut lines miss each other. A reader sees four panels; the JPG raster splits them. The 'panel' answer would be correct geometrically but misleading." },
  { id: "SPD260", reserve: false, reason: "Pinched face: a curved cut ends just short of a crease junction, so the right-hand curved panel and the lower-right flap form one face (P06) joined by a thin neck; the JPG raster splits it." },
  { id: "SPD150", reserve: false, reason: "Pinched face: a notch cut sits slightly off the crease line it should meet, so two strips and a side wall form one ring-shaped face (P04) joined by thin necks; the JPG raster splits it into three." },
  { id: "SPD410A", reserve: false, reason: "Four identical pieces (redundant with SPD212) and medium Gate 0 confidence: snap clusters chained end points up to 0.91." },
  { id: "SPD098", reserve: true, reason: "Asymmetry is covered by SPD082 and SPD134. 96.8 units of crease are drawn on top of cut lines, and one 1.87-unit drafting gap is closed; usable but harder to explain." },
  { id: "SPD382B", reserve: false, reason: "Same topology and counts as SPD380B; only lengths differ (likely a size variant). Kept out to avoid a duplicate; recorded as a natural minimal pair." },
  { id: "SPD180", reserve: true, reason: "One narrow panel's raster area differs from its vector area by 17.9% (beyond the 10% check limit), and 29.5 units of crease run on top of cuts. Flap role covered by SPD190 and SPD256." },
  { id: "SPD364", reserve: false, reason: "Medium confidence, 24 cut gaps closed, radial star cuts: the raster check finds 10 junction contacts it cannot classify and one boundary where the vector says cut and the JPG looks dashed (P24~P25)." },
  { id: "SPD254", reserve: false, reason: "Medium confidence, 22 gaps (3 over 1.5), and six boundaries where a crease runs over a short cut, so the vector (cut) and the JPG (mostly dashed) disagree. Real ambiguity; not clean enough." },
  { id: "SPD142", reserve: false, reason: "Medium confidence with one sliver face; boundary P01~P05 is cut in the vector but mostly dashed in the JPG (crease over a short cut)." },
  { id: "SPD300", reserve: false, reason: "Fails the raster check: two panels (P08, P09) are narrower than the 3-unit ambiguity band and merge with neighbours; 20 closed cut gaps exceed 1.5 units; 24 of 29 lines are too short to verify as solid or dashed." },
  { id: "SPD398A", reserve: true, reason: "Passes every check. Same two-row family as SPD404A, with a 3.4-unit dangling crease and three gaps; redundant." },
  { id: "SPD378B", reserve: true, reason: "Passes every check. A single strip of eight panels, redundant with SPD384A and SPD380B." },
  { id: "SPD390B", reserve: true, reason: "Passes every check. Third three-panel control (redundant with SPD372A and SPD388B), and carries a hidden scanned-template raster layer." },
];

/** 3–5 structures recommended for later physical fold annotation (schema only in Gate 1). */
export const FOLD_ANNOTATION_CANDIDATES: { id: string; why: string }[] = [
  { id: "SPD082", why: "EPS title 'Cube': a single-piece carton whose folds look like box edges, and the Gate 0 counts were confirmed by eye. Fold angles should be establishable from a physical sample." },
  { id: "SPD386B", why: "Single-piece elongated strip of parallel creases, plausibly a sleeve: if so, few annotations would make inside/outside and print-side questions gradeable." },
  { id: "SPD212", why: "Three separate pieces: the only clean candidate where relationships between pieces would need annotating, if they are used together." },
  { id: "SPD190", why: "Diagonal corner creases whose fold direction is not obvious from the flat drawing: the strongest fold-direction case, once annotated." },
  { id: "SPD256", why: "Many small flaps around a body: the natural case for overlap/occlusion order, if that order can be established physically." },
];

/** Recommended Pilot-5 structure set (structures only; no questions are written in Gate 1). */
/**
 * Gate 1 approval, recorded by hand from the project owner's decision (not computed).
 * With this set, `pnpm gate1` writes the pool as frozen and fails if the exit is not ready.
 */
export const GATE1_APPROVAL = {
  approvedOn: "2026-10-30",
  by: "project owner, after independent review of the completed human design review",
} as const;

export const PILOT5: { id: string; slot: string; why: string }[] = [
  { id: "SPD372A", slot: "control", why: "Should be easy for any competent reader; anchors the floor." },
  { id: "SPD404A", slot: "panel membership + cut vs crease", why: "Two rows split by a line that changes kind along its length." },
  { id: "SPD156", slot: "cut vs crease + rotated layout", why: "Free lock slits inside panels and a 45° layout; no pinched faces." },
  { id: "SPD082", slot: "asymmetric", why: "Human-counted structure; no symmetry shortcut." },
  { id: "SPD212", slot: "multi-piece", why: "Three pieces; tests keeping parts apart." },
];
