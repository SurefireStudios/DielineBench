/**
 * Deterministic Pilot-5 grader. No model, no network, no semantic interpretation.
 *
 * Response parsing, in order:
 *  1. the whole reply (trimmed) parsed as JSON;
 *  2. otherwise, exactly one syntactically valid JSON object found in the reply
 *     (in prose or a Markdown code fence). Zero or several candidate objects: "malformed".
 * A malformed reply grades every requirement "invalid". Whether the reply was the bare
 * JSON object and nothing else is recorded separately as `strictFormatCompliance`;
 * it never affects the structural score.
 * String values are matched to the allowed options after trimming, ignoring case; nothing else is normalised.
 *
 * Each graded unit (requirement) is one of:
 *   correct · incorrect · missing (key absent or null) · invalid (wrong type or value outside the allowed set)
 * Extra top-level keys are reported and ignored. In a list, a value outside the allowed
 * set makes that whole list invalid; duplicates are ignored. A list requirement may
 * cover several logically dependent labels as one unit (see gold.ts): it is correct
 * only if every one of them is right.
 */
import type { Gold, Requirement } from "./gold";

export const GRADER_VERSION = "dielinebench.pilot5.grader/2";

export type Outcome = "correct" | "incorrect" | "missing" | "invalid";

export interface RequirementResult {
  id: string;
  outcome: Outcome;
  expected: unknown;
  given: unknown;
}
export interface FindingResult {
  requirement: string;
  condition: string;
  truth: boolean;
  /** true / false as asserted, or null when the answer was missing or invalid. */
  asserted: boolean | null;
}
export interface CaseGrade {
  caseId: string;
  graderVersion: string;
  responseStatus: "ok" | "malformed";
  /** How the JSON was obtained: the whole reply, or the one object extracted from it. */
  parseMode: "raw" | "extracted" | null;
  /** Diagnostic only: the reply was exactly one JSON object and nothing else. Not part of any accuracy. */
  strictFormatCompliance: boolean;
  parseError?: string;
  requirements: RequirementResult[];
  extraKeys: string[];
  counts: Record<Outcome, number>;
  requirementAccuracy: number;
  complete: boolean;
  findings: FindingResult[];
}

type Parsed = { ok: true; value: Record<string, unknown>; mode: "raw" | "extracted" } | { ok: false; error: string };
const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

/** Every top-level `{…}` span (string-aware brace matching) that parses as a JSON object. */
function jsonObjectCandidates(text: string): Record<string, unknown>[] {
  const found: Record<string, unknown>[] = [];
  let i = 0;
  while ((i = text.indexOf("{", i)) !== -1) {
    let depth = 0;
    let inStr = false;
    let end = -1;
    for (let j = i; j < text.length; j++) {
      const ch = text[j];
      if (inStr) {
        if (ch === "\\") j++;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') inStr = true;
      else if (ch === "{") depth++;
      else if (ch === "}" && --depth === 0) {
        end = j;
        break;
      }
    }
    if (end === -1) {
      i++;
      continue;
    }
    let v: unknown;
    try {
      v = JSON.parse(text.slice(i, end + 1));
    } catch {
      i++;
      continue;
    }
    if (isObject(v)) {
      found.push(v);
      i = end + 1;
    } else i++;
  }
  return found;
}

export function parseResponse(text: string): Parsed {
  const t = text.trim();
  let whole: unknown;
  let wholeOk = false;
  try {
    whole = JSON.parse(t);
    wholeOk = true;
  } catch {
    /* fall through to extraction */
  }
  if (wholeOk) return isObject(whole) ? { ok: true, value: whole, mode: "raw" } : { ok: false, error: "top-level JSON value is not an object" };
  const c = jsonObjectCandidates(t);
  if (c.length === 1) return { ok: true, value: c[0]!, mode: "extracted" };
  return { ok: false, error: c.length === 0 ? "no valid JSON object found" : `${c.length} JSON objects found; expected exactly one` };
}

/** The allowed option a string answer names (trimmed, case-insensitive), or null. */
const canon = (options: string[], v: unknown): string | null =>
  typeof v === "string" ? (options.find((o) => o.toLowerCase() === v.trim().toLowerCase()) ?? null) : null;

function gradeOne(r: Requirement, obj: Record<string, unknown>): { outcome: Outcome; given: unknown; asserted?: Record<string, boolean> } {
  const raw = obj[r.key];
  if (raw === undefined || raw === null) return { outcome: "missing", given: raw ?? null };
  if (r.type === "int") {
    if (typeof raw !== "number" || !Number.isInteger(raw)) return { outcome: "invalid", given: raw };
    return { outcome: raw === r.expected ? "correct" : "incorrect", given: raw };
  }
  if (r.type === "enum") {
    const v = canon(r.options, raw);
    if (v === null) return { outcome: "invalid", given: raw };
    const asserted = Object.fromEntries(Object.entries(r.findings ?? {}).map(([c, vals]) => [c, vals.includes(v)]));
    return { outcome: v === r.expected ? "correct" : "incorrect", given: v, asserted };
  }
  const vals = Array.isArray(raw) ? raw.map((x) => canon(r.options, x)) : null;
  if (!vals || vals.includes(null)) return { outcome: "invalid", given: raw };
  const present = Object.fromEntries(r.members.map((mb) => [mb, vals.includes(mb)]));
  const ok = r.members.every((mb) => present[mb] === r.expected);
  const all = r.members.every((mb) => present[mb]);
  return { outcome: ok ? "correct" : "incorrect", given: r.members.length === 1 ? present[r.members[0]!] : present, asserted: r.finding ? { [r.finding]: all } : {} };
}

/** Truth of each finding condition attached to a requirement. */
function truths(r: Requirement): Record<string, boolean> {
  if (r.type === "enum") return Object.fromEntries(Object.entries(r.findings ?? {}).map(([c, vals]) => [c, vals.includes(r.expected)]));
  if (r.type === "set-contains" && r.finding) return { [r.finding]: r.expected };
  return {};
}

export function gradeResponse(caseId: string, gold: Pick<Gold, "requirements">, responseText: string): CaseGrade {
  const parsed = parseResponse(responseText);
  const results: RequirementResult[] = [];
  const findings: FindingResult[] = [];
  let extraKeys: string[] = [];
  for (const r of gold.requirements) {
    const g = parsed.ok ? gradeOne(r, parsed.value) : { outcome: "invalid" as const, given: null };
    results.push({ id: r.id, outcome: g.outcome, expected: r.expected, given: g.given });
    for (const [condition, truth] of Object.entries(truths(r))) {
      const asserted = "asserted" in g && g.asserted && condition in g.asserted ? g.asserted[condition]! : null;
      findings.push({ requirement: r.id, condition, truth, asserted });
    }
  }
  if (parsed.ok) {
    const known = new Set(gold.requirements.map((r) => r.key));
    extraKeys = Object.keys(parsed.value).filter((k) => !known.has(k)).sort();
  }
  const counts: Record<Outcome, number> = { correct: 0, incorrect: 0, missing: 0, invalid: 0 };
  for (const r of results) counts[r.outcome]++;
  return {
    caseId,
    graderVersion: GRADER_VERSION,
    responseStatus: parsed.ok ? "ok" : "malformed",
    parseMode: parsed.ok ? parsed.mode : null,
    strictFormatCompliance: parsed.ok && parsed.mode === "raw",
    ...(parsed.ok ? {} : { parseError: parsed.error }),
    requirements: results,
    extraKeys,
    counts,
    requirementAccuracy: results.length ? counts.correct / results.length : 0,
    complete: results.length > 0 && counts.correct === results.length,
    findings,
  };
}

export interface Metrics {
  cases: number;
  /** Cases with every requirement correct / cases. Each case has equal weight. */
  completeCaseRate: number;
  /** Requirement accuracy within each case, averaged with equal weight per case. */
  macroRequirementAccuracy: number;
  /** Secondary diagnostic only: correct requirements / all requirements, pooled across cases. */
  microRequirementAccuracy: number;
  requirements: number;
  /** Diagnostic: findings asserted that are not true / all conditions that are not true. Null when there are none. */
  falseFindingRate: number | null;
  /** Diagnostic: true conditions not asserted (including missing or invalid answers) / all true conditions. */
  missRate: number | null;
  /** Diagnostic, never part of accuracy: replies that were exactly the JSON object and nothing else. */
  strictFormatComplianceRate: number;
  outcomes: Record<Outcome, number>;
  perCase: { caseId: string; complete: boolean; requirementAccuracy: number; correct: number; requirements: number; strictFormatCompliance: boolean }[];
}

/** Measurable aggregates; which one is the hackathon's primary metric is not decided here. */
export function aggregate(grades: CaseGrade[]): Metrics {
  const reqs = grades.flatMap((g) => g.requirements);
  const fs = grades.flatMap((g) => g.findings);
  const neg = fs.filter((f) => !f.truth);
  const pos = fs.filter((f) => f.truth);
  const outcomes: Record<Outcome, number> = { correct: 0, incorrect: 0, missing: 0, invalid: 0 };
  for (const r of reqs) outcomes[r.outcome]++;
  const n = grades.length;
  return {
    cases: n,
    completeCaseRate: n ? grades.filter((g) => g.complete).length / n : 0,
    macroRequirementAccuracy: n ? grades.reduce((a, g) => a + g.requirementAccuracy, 0) / n : 0,
    microRequirementAccuracy: reqs.length ? outcomes.correct / reqs.length : 0,
    requirements: reqs.length,
    falseFindingRate: neg.length ? neg.filter((f) => f.asserted === true).length / neg.length : null,
    missRate: pos.length ? pos.filter((f) => f.asserted !== true).length / pos.length : null,
    strictFormatComplianceRate: n ? grades.filter((g) => g.strictFormatCompliance).length / n : 0,
    outcomes,
    perCase: grades.map((g) => ({
      caseId: g.caseId,
      complete: g.complete,
      requirementAccuracy: g.requirementAccuracy,
      correct: g.counts.correct,
      requirements: g.requirements.length,
      strictFormatCompliance: g.strictFormatCompliance,
    })),
  };
}
