/**
 * Gate 4B model-facing prompt text. Every prompt is the same notation block, then the frozen Gate 4A candidate
 * question verbatim (including its viewing frame, e.g. "hold it with panel P12 on top and panel P11 facing you"),
 * then one answer line fixed per answer kind. The notation removes hidden drawing conventions; it says nothing
 * about how any crease folds, and nothing that differs with the gold answer.
 */
import type { Candidate } from "./common";

export const NOTATION = [
  "The image shows a flat packaging dieline: one sheet of paperboard, cut out and creased but not yet folded, seen from its printed side.",
  "- Solid lines are cuts: the outer edges of the sheet and any slits.",
  "- Dashed lines are creases: the sheet folds along them.",
  "- Labels made of the letter P and two digits name panels, the regions bounded by cuts and creases. Only the panels the question mentions are labelled, and they are lightly shaded grey. The labels and shading mark the drawing only; they are not printed on the sheet.",
  "- An arrow or logo drawn inside a panel is printed on that panel, on the side shown. The top of the image is the top of the flat sheet.",
  "The image does not say which way any crease folds or by how much. Fold and assemble the sheet into the finished object it is designed to make, and answer about that assembled object.",
].join("\n");

/** One answer line per answer kind, identical for every task of that kind (never ordered by the gold answer). */
export const ANSWER_LINE = {
  direction: 'Answer exactly "up", "right", "down" or "left".',
  yesno: 'Answer exactly "yes" or "no".',
} as const;

export const answerKind = (c: Candidate): keyof typeof ANSWER_LINE => (c.type === "emergent-adjacency" ? "yesno" : "direction");

export const promptFor = (c: Candidate): string => `${NOTATION}\n\nQuestion: ${c.question}\n\n${ANSWER_LINE[answerKind(c)]}\n`;
