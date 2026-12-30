/**
 * Gate 4B grader. Fixed before any model response exists (docs/gate-4b-plan.md, "Grader").
 *
 * The answer is read from the model's visible text only:
 *  1. strict: the whole text, normalised, is one of the task's answer words;
 *  2. otherwise the last non-empty line, normalised, is one of them (recorded as not strictly formatted);
 *  3. otherwise the response is unparsed and graded incorrect.
 * Normalising lowercases, trims, removes markdown emphasis, code ticks and quotes, a leading "answer:" or
 * "final answer:", and trailing punctuation. Nothing else is inferred from the text.
 */
export const GRADER_VERSION = "dielinebench.gate4b.grader/1";

export type ParseRule = "strict" | "last-line" | "unparsed";

export function normalise(s: string): string {
  let t = s.trim().toLowerCase();
  t = t.replace(/[*_`"“”'‘’]/g, "").trim();
  t = t.replace(/^(final answer|answer)\s*[:\-–—]\s*/, "").trim();
  return t.replace(/[.!;:,]+$/, "").trim();
}

export function parseAnswer(text: string, choices: readonly string[]): { answer: string | null; rule: ParseRule } {
  if (choices.includes(normalise(text))) return { answer: normalise(text), rule: "strict" };
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const last = lines.length ? normalise(lines[lines.length - 1]!) : "";
  if (choices.includes(last)) return { answer: last, rule: "last-line" };
  return { answer: null, rule: "unparsed" };
}

export interface Grade {
  graderVersion: typeof GRADER_VERSION;
  answer: string | null;
  rule: ParseRule;
  strictFormat: boolean;
  correct: boolean;
}

export function gradeAnswer(text: string, choices: readonly string[], gold: string): Grade {
  const { answer, rule } = parseAnswer(text, choices);
  return { graderVersion: GRADER_VERSION, answer, rule, strictFormat: rule === "strict", correct: answer === gold };
}
