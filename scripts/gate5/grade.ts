/**
 * Gate 5 grader, fixed before any model sees a task. The Gate 4B grader marked prose answers wrong when the answer
 * was not on the last line (defect D2); this one accepts exactly one unambiguous final direction, with prose around it.
 *
 * The prompt asks for reasoning, then a last line "Final answer: X". A reply that ends that way is read from that line,
 * so a loose "the answer is X" in the reasoning, later corrected, is not held against it. Two "final answer" statements
 * that disagree are still a conflict.
 *
 * Strong signals of a final answer in the visible text:
 *  - an explicit marker: "final answer: X" or "answer: X" (with or without emphasis);
 *  - the first or last line, normalised, is exactly a direction (with or without emphasis).
 * If they name one direction, that is the answer; if they conflict, the response is invalid. With no strong signal, a
 * last line naming exactly one distinct direction gives it, and otherwise a text naming exactly one distinct direction
 * anywhere gives that. Anything else is invalid: a side remark never overrides a strong signal, and two strong signals
 * that disagree are never resolved. An invalid response is graded incorrect. Formatting is reported separately and
 * never changes correctness.
 *
 * Bold inside a sentence is not a signal: a recorded Gate 4B reply bolds "**left** side wall" while reasoning. The
 * idioms "ends up" and "right angle" are not directions. Strict format means the reply ended as the prompt asked.
 */
import { normalise } from "../gate4b/grade";

export const GRADER_VERSION = "dielinebench.gate5.grader/2";
export type GradedDirection = "up" | "right" | "down" | "left";
export type Rule = "final-line" | "bare" | "signal" | "last-line" | "only-mention" | "conflict" | "none";

const WORD: Record<string, GradedDirection> = { up: "up", upward: "up", upwards: "up", right: "right", rightward: "right", rightwards: "right", down: "down", downward: "down", downwards: "down", left: "left", leftward: "left", leftwards: "left" };
const NAME = "upwards?|rightwards?|downwards?|leftwards?|up|right|down|left";
const ANY = new RegExp(`\\b(${NAME})\\b`, "gi");
const MARKER = new RegExp(`\\b(?:final\\s+answer|answer)\\b[*_\\s]*(?:is)?[*_\\s]*[:\\-–—]?[*_\\s"'“‘\`]*\\b(${NAME})\\b`, "gi");
const FINAL_LINE = new RegExp(`^[*_\\s"'“‘\`]*final\\s+answer[*_\\s]*:[*_\\s"'“‘\`]*(${NAME})[*_\\s"'”’\`.]*$`, "i");
/** A second direction straight after a stated answer: "Final answer: up or left" hedges, and names both. */
const HEDGE = new RegExp(`^[*_\\s"'”’\`]*(?:or|and|/|,)[*_\\s"'“‘\`]*(?:or\\s+)?\\b(${NAME})\\b`, "i");
const IDIOM = /\b(?:end(?:s|ed|ing)?\s+up|right\s+angles?)\b/gi;
const word = (s: string) => WORD[s.toLowerCase()]!;
const mentions = (s: string) => [...new Set([...s.replace(IDIOM, " ").matchAll(ANY)].map((m) => word(m[1]!)))];
const linesOf = (text: string) => text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

const closingLine = (text: string) => {
  const lines = linesOf(text);
  return FINAL_LINE.test(lines[lines.length - 1] ?? "");
};

export function strongSignals(text: string): GradedDirection[] {
  const lines = linesOf(text);
  const closing = closingLine(text);
  const out = [...text.matchAll(MARKER)].filter((m) => !closing || /final/i.test(m[0])).flatMap((m) => {
    const hedge = HEDGE.exec(text.slice(m.index + m[0].length));
    return hedge ? [word(m[1]!), word(hedge[1]!)] : [word(m[1]!)];
  });
  for (const l of [lines[0], lines[lines.length - 1]]) {
    const w = l ? WORD[normalise(l)] : undefined;
    if (w) out.push(w);
  }
  return [...new Set(out)];
}

export function parseDirection(text: string): { answer: GradedDirection | null; rule: Rule } {
  const whole = closingLine(text) ? undefined : WORD[normalise(text)];
  if (whole) return { answer: whole, rule: "bare" };
  const s = strongSignals(text);
  if (s.length === 1) return { answer: s[0]!, rule: closingLine(text) ? "final-line" : "signal" };
  if (s.length > 1) return { answer: null, rule: "conflict" };
  const lines = linesOf(text);
  const last = lines.length ? mentions(lines[lines.length - 1]!) : [];
  if (last.length === 1) return { answer: last[0]!, rule: "last-line" };
  const m = mentions(text);
  if (m.length === 1) return { answer: m[0]!, rule: "only-mention" };
  return { answer: null, rule: m.length ? "conflict" : "none" };
}

export interface Grade {
  graderVersion: typeof GRADER_VERSION;
  answer: GradedDirection | null;
  rule: Rule;
  strictFormat: boolean;
  valid: boolean;
  correct: boolean;
}

export function gradeDirection(text: string, gold: string): Grade {
  const { answer, rule } = parseDirection(text);
  return { graderVersion: GRADER_VERSION, answer, rule, strictFormat: rule === "final-line", valid: answer !== null, correct: answer === gold };
}
