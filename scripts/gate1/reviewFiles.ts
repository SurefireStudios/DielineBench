/**
 * The human-review files of Gate 1, shared by the pipeline (scripts/gate1/run.ts)
 * and the local review utility (scripts/gate1/review-server.ts).
 */
import path from "node:path";
import { PATHS } from "@dielinebench/corpus-analyzer";
import type { SelectedProbe } from "./selection";

export const REVIEW_FILE = path.join(PATHS.root, "docs/manual-review/gate1-review.json");
export const LABEL_FILE = path.join(PATHS.root, "docs/manual-review/gate1-probe-labels.json");
export const SELECTION_FILE = path.join(PATHS.root, "docs/manual-review/gate1-human-probe-selection.json");

export const REVIEWER_ROLE = "project owner, human designer review (not a certified structural-packaging engineer)";

/** Structure checklist: each answered true (agree) or false (disagree, with a note). */
export const CHECKLIST: { key: string; question: string }[] = [
  { key: "panels", question: "The panel count and the visible panel boundaries make sense to a human designer." },
  { key: "pieces", question: "The piece count is correct." },
  { key: "lineSemantics", question: "Solid = cut and dashed = crease look correct for every line." },
  { key: "neighbours", question: "The crease and cut neighbour relationships look reasonable." },
  { key: "closedGaps", question: "Every automatically closed drafting gap is acceptable (or there are none)." },
  { key: "noMisleadingArtifacts", question: "No narrow bridge, pinched face or other drafting artifact makes the panel definition misleading." },
];

export type DesignReview = Record<string, boolean | null> & { signedOff: boolean; notes: string };
export interface Review {
  reviewer: string;
  role: string;
  date: string | null;
  designs: Record<string, DesignReview>;
}

export const PANEL_SPECIAL = ["outside", "on-line", "unsure"] as const;
export const LINE_LABELS = ["cut", "crease", "none", "unsure"] as const;

export interface ProbeLabel {
  design: string;
  x: number;
  y: number;
  panel: string | null;
  line: (typeof LINE_LABELS)[number] | null;
  note: string;
  /** Filled after scoring, only for a disagreement: how it was reviewed and resolved. */
  resolution: string;
}
export interface Labels {
  instructions: string;
  labels: Record<string, ProbeLabel>;
}

export const LABEL_INSTRUCTIONS =
  "Label only the 52 precommitted probes (docs/manual-review/gate1-human-probe-selection.json), preferably with `pnpm gate1:review`. panel = a panel id (P01…), 'outside', 'on-line' or 'unsure'; line = 'cut', 'crease', 'none' or 'unsure'. Leave null until labelled. 'resolution' is written only after scoring, for a disagreement.";

export function emptyDesignReview(): DesignReview {
  const r: Record<string, boolean | null | string> = {};
  for (const c of CHECKLIST) r[c.key] = null;
  return { ...(r as Record<string, null>), signedOff: false, notes: "" } as DesignReview;
}

/** A design passes human review when it is signed off with every checklist item true. */
export function designAccepted(r: DesignReview | undefined): boolean {
  return !!r && r.signedOff && CHECKLIST.every((c) => r[c.key] === true);
}

const fail = (msg: string): never => {
  throw new Error(msg);
};

/** Validate a review object coming from the review utility. */
export function validateReview(input: unknown, poolIds: readonly string[]): Review {
  const o = input as Review;
  if (!o || typeof o !== "object" || typeof o.reviewer !== "string" || typeof o.designs !== "object") fail("review: malformed");
  const designs: Record<string, DesignReview> = {};
  for (const id of poolIds) {
    const d = o.designs[id] ?? emptyDesignReview();
    const out = emptyDesignReview();
    for (const c of CHECKLIST) {
      const v = d[c.key];
      if (v !== null && v !== true && v !== false) fail(`review ${id}.${c.key}: must be true, false or null`);
      out[c.key] = v as boolean | null;
    }
    out.notes = typeof d.notes === "string" ? d.notes.slice(0, 4000) : "";
    out.signedOff = d.signedOff === true;
    if (out.signedOff && CHECKLIST.some((c) => out[c.key] === null)) fail(`review ${id}: answer every checklist item before signing off`);
    if (out.signedOff && CHECKLIST.some((c) => out[c.key] === false) && !out.notes.trim()) fail(`review ${id}: a 'disagree' answer needs a note`);
    designs[id] = out;
  }
  return { reviewer: o.reviewer.slice(0, 200), role: REVIEWER_ROLE, date: typeof o.date === "string" ? o.date.slice(0, 10) : null, designs };
}

/** Validate labels coming from the review utility: only selected probes, only allowed values. */
export function validateLabels(input: unknown, selection: readonly (SelectedProbe & { design: string })[], panelIds: ReadonlyMap<string, readonly string[]>): Labels {
  const o = input as Labels;
  if (!o || typeof o !== "object" || typeof o.labels !== "object") fail("labels: malformed");
  const labels: Record<string, ProbeLabel> = {};
  for (const s of selection) {
    const l = o.labels[s.id];
    const panels = panelIds.get(s.design)!;
    const panel = l?.panel ?? null;
    const line = l?.line ?? null;
    if (panel !== null && !panels.includes(panel) && !(PANEL_SPECIAL as readonly string[]).includes(panel)) fail(`${s.id}: panel '${panel}' is not a panel of ${s.design} or one of ${PANEL_SPECIAL.join(", ")}`);
    if (line !== null && !(LINE_LABELS as readonly string[]).includes(line)) fail(`${s.id}: line must be one of ${LINE_LABELS.join(", ")}`);
    labels[s.id] = {
      design: s.design,
      x: s.x,
      y: s.y,
      panel,
      line,
      note: typeof l?.note === "string" ? l.note.slice(0, 2000) : "",
      resolution: typeof l?.resolution === "string" ? l.resolution.slice(0, 4000) : "",
    };
  }
  for (const id of Object.keys(o.labels)) if (!labels[id]) fail(`${id}: not one of the 52 precommitted probes`);
  return { instructions: LABEL_INSTRUCTIONS, labels };
}
