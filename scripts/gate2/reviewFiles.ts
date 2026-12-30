/**
 * The Gate 2 human sanity-review record (docs/manual-review/gate2-review.json),
 * shared by the pipeline, the local review utility and the freeze.
 *
 * For each case the reviewer first answers the question blind (same image, same
 * question, same answer choices as the model). That answer is locked when submitted
 * and only then is the expected answer shown. The checklist and sign-off follow.
 * A signed-off case is locked. If a case's prompt changes after its blind review,
 * it also needs a separate, non-blind re-check of the new wording before the freeze.
 */
import { REVIEWER_ROLE } from "../gate1/reviewFiles";
import type { Requirement } from "./gold";
import { gradeResponse } from "./grader";

export const CASE_CHECKLIST: { key: string; question: string }[] = [
  { key: "placementMatches", question: "The coloured marks are where the case description says they are, and each counterfactual moves only the one mark it names." },
  { key: "goldMakesSense", question: "Having compared it with my own answer, the expected answer is correct (any difference is explained in my notes)." },
  { key: "noAmbiguousPoint", question: "No graded mark sits so close to a line, or so near a corner, that I would hesitate over the answer." },
  { key: "wordingDoesNotLeak", question: "The question wording does not give away the answer." },
  { key: "testsIntendedCapability", question: "The case tests what its 'why it matters' says it tests." },
];

/** The reviewer's own answer, given before the expected answer was shown. Locked once saved. */
export interface BlindAnswer {
  answer: Record<string, unknown>;
  submittedOn: string;
  agreed: number;
  total: number;
  differences: { id: string; yours: unknown; expected: unknown; outcome: string }[];
}

export type CaseReview = { [key: string]: unknown; signedOff: boolean; notes: string; blindAnswer: BlindAnswer | null };
/** Non-blind re-check of a case whose prompt changed after its blind review. */
export type Recheck = { [key: string]: unknown; promptSha256: string; signedOff: boolean; notes: string; date: string | null };
export interface Gate2Review {
  reviewer: string;
  role: string;
  date: string | null;
  cases: Record<string, CaseReview>;
  rechecks: Record<string, Recheck>;
}

/**
 * Prompt hashes the 2026-10-30 blind review saw. DB-P05's prompt was reworded afterwards
 * (neutral "structural condition" wording), so it needs a re-check; the prompt text at
 * blind review is kept in docs/manual-review/gate2-DB-P05-prompt-at-blind-review.txt.
 */
export const BLIND_REVIEW_PROMPT_SHA256: Record<string, string> = {
  "DB-P01": "79e0b3a6152aa791b352114a2568de47069eb9bfa4b4f0be73a89f4218ef171c",
  "DB-P02": "a404f7a79092906e98f23030a220aa382ec83cd1d502320fa3e1266cbdd7bcc0",
  "DB-P03": "7427745dca8f7ef4ee1719f57515ee1ed81449c7f690ed3d9d138142f72efae3",
  "DB-P04": "0b10b9a371e5576001d7610d158e717e846ded68c458c35986b3fe4718f111d4",
  "DB-P05": "59be84175d0d735380cc8fbed0d01f1cc042cc8150cb467feb7fae03c77c83a5",
};
export const needsRecheck = (id: string, promptSha256: string) => BLIND_REVIEW_PROMPT_SHA256[id] !== promptSha256;

export function emptyReview(caseIds: string[], reviewer: string): Gate2Review {
  return {
    reviewer,
    role: REVIEWER_ROLE,
    date: null,
    cases: Object.fromEntries(caseIds.map((id) => [id, { ...Object.fromEntries(CASE_CHECKLIST.map((c) => [c.key, null])), signedOff: false, notes: "", blindAnswer: null } as CaseReview])),
    rechecks: {},
  };
}

const allAgreed = (r: Record<string, unknown>) => CASE_CHECKLIST.every((c) => r[c.key] === true);

/**
 * A case is accepted only when it was answered blind, every item is agreed and it is signed off;
 * and, if its prompt changed since the blind review, the re-check of the current prompt is too.
 */
export function caseAccepted(review: Gate2Review, id: string, promptSha256: string): boolean {
  const r = review.cases[id];
  if (!r || !r.blindAnswer || !r.signedOff || !allAgreed(r)) return false;
  if (!needsRecheck(id, promptSha256)) return true;
  const k = review.rechecks?.[id];
  return !!k && k.promptSha256 === promptSha256 && k.signedOff && allAgreed(k);
}

const asBlindAnswer = (v: unknown): BlindAnswer | null => {
  const b = v as Partial<BlindAnswer> | null;
  return b && typeof b === "object" && b.answer && typeof b.answer === "object" && Array.isArray(b.differences) ? (b as BlindAnswer) : null;
};

/**
 * Validates a review posted by the page (or read from disk). Blind answers are never
 * taken from the page: they come from `stored`, the record already on disk.
 */
export function validateGate2Review(v: unknown, caseIds: string[], stored: unknown = null, currentPrompts: Record<string, string> = {}): Gate2Review {
  const o = v as Partial<Gate2Review>;
  if (!o || typeof o !== "object" || typeof o.reviewer !== "string" || !o.cases || typeof o.cases !== "object") throw new Error("review must have reviewer and cases");
  const diskReview = (stored ?? {}) as Partial<Gate2Review>;
  const disk = (diskReview.cases ?? {}) as Record<string, Partial<CaseReview>>;
  const cases: Record<string, CaseReview> = {};
  const rechecks: Record<string, Recheck> = {};
  for (const id of caseIds) {
    // A signed-off case is locked: the stored record is kept exactly as it is.
    if (disk[id]?.signedOff === true && asBlindAnswer(disk[id]!.blindAnswer)) {
      cases[id] = disk[id] as CaseReview;
      const prev = diskReview.rechecks?.[id];
      const now = currentPrompts[id];
      if (prev?.signedOff === true) rechecks[id] = prev;
      else if (now && needsRecheck(id, now)) {
        const k = ((o.rechecks ?? {}) as Record<string, Partial<Recheck>>)[id] ?? {};
        const out = { promptSha256: now, signedOff: k.signedOff === true, notes: typeof k.notes === "string" ? k.notes.slice(0, 4000) : "", date: typeof k.date === "string" ? k.date.slice(0, 10) : null } as Recheck;
        for (const c of CASE_CHECKLIST) out[c.key] = k[c.key] === true ? true : k[c.key] === false ? false : null;
        if (out.signedOff) {
          if (!CASE_CHECKLIST.every((c) => out[c.key] !== null)) throw new Error(`${id} re-check: answer every check before signing off`);
          if (!out.notes.trim()) throw new Error(`${id} re-check: add a note on the reworded prompt and on the blind differences before signing off`);
        }
        rechecks[id] = out;
      }
      continue;
    }
    const c = (o.cases as Record<string, Partial<CaseReview>>)[id] ?? {};
    const out = { signedOff: c.signedOff === true, notes: typeof c.notes === "string" ? c.notes.slice(0, 4000) : "", blindAnswer: asBlindAnswer(disk[id]?.blindAnswer) } as CaseReview;
    for (const k of CASE_CHECKLIST) out[k.key] = c[k.key] === true ? true : c[k.key] === false ? false : null;
    const answered = CASE_CHECKLIST.every((k) => out[k.key] !== null);
    const disagrees = CASE_CHECKLIST.some((k) => out[k.key] === false);
    const differs = (out.blindAnswer?.differences.length ?? 0) > 0;
    if (out.signedOff) {
      if (!out.blindAnswer) throw new Error(`${id}: give your own answer first, before signing off`);
      if (!answered) throw new Error(`${id}: answer every check before signing off`);
      if ((disagrees || differs) && !out.notes.trim()) throw new Error(`${id}: add a note (needed for any Disagree, or where your answer differs from the expected one) before signing off`);
    }
    cases[id] = out;
  }
  return { reviewer: o.reviewer.slice(0, 200), role: REVIEWER_ROLE, date: typeof o.date === "string" ? o.date.slice(0, 10) : null, cases, rechecks };
}

export interface FormField {
  key: string;
  type: "int" | "enum" | "set";
  options: string[];
}

/** The answer fields of a case, in order, with their allowed choices only (no expected values). */
export function answerForm(reqs: Requirement[]): FormField[] {
  const out: FormField[] = [];
  for (const r of reqs) {
    if (out.some((f) => f.key === r.key)) continue;
    out.push({ key: r.key, type: r.type === "int" ? "int" : r.type === "enum" ? "enum" : "set", options: r.type === "int" ? [] : r.options });
  }
  return out;
}

/** Grades the reviewer's blind answer with the benchmark grader and records the differences. */
export function blindAnswerRecord(caseId: string, reqs: Requirement[], answer: Record<string, unknown>, date: string): BlindAnswer {
  const g = gradeResponse(caseId, { requirements: reqs }, JSON.stringify(answer));
  return {
    answer,
    submittedOn: date,
    agreed: g.counts.correct,
    total: g.requirements.length,
    differences: g.requirements.filter((r) => r.outcome !== "correct").map((r) => ({ id: r.id, yours: r.given, expected: r.expected, outcome: r.outcome })),
  };
}
