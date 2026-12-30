/**
 * Gate 3 metrics, defined (docs/gate-3-plan.md) before any model output existed.
 *
 * Canonical Pilot-5: the frozen grader's aggregate over the five cases (complete-case rate and
 * macro requirement accuracy weight cases equally; micro accuracy is a secondary diagnostic).
 *
 * Counterfactual sensitivity, per canonical/counterfactual pair (same prompt, one mark moved):
 *  - changed units D: graded units whose gold answer differs between the pair (the frozen "answers that flip");
 *  - unchanged units S: every other graded unit;
 *  - followed: share of D where the model's answer differs between the two images;
 *  - correctFlip: share of D answered correctly in both images;
 *  - stability: share of S where the model gives the same valid answer to both images;
 *  - pairConsistent: correctFlip = 1 and stability = 1;
 *  - counterfactual accuracy: the frozen grader's accuracy on the counterfactual case alone.
 * A missing or invalid answer never counts as changed, unchanged or correct.
 */
import { aggregate, type CaseGrade, type Metrics } from "../gate2/grader";

export interface PairScore {
  caseId: string;
  counterfactualId: string;
  changedUnits: string[];
  followed: number;
  correctFlip: number;
  stability: number;
  pairConsistent: boolean;
  counterfactualAccuracy: number;
  counterfactualComplete: boolean;
}

const valid = (o: string) => o === "correct" || o === "incorrect";

export function scorePair(base: CaseGrade, cf: CaseGrade, changedUnits: string[]): PairScore {
  const b = new Map(base.requirements.map((r) => [r.id, r]));
  const c = new Map(cf.requirements.map((r) => [r.id, r]));
  if (b.size !== c.size || [...b.keys()].some((k) => !c.has(k))) throw new Error(`${cf.caseId}: graded units differ from ${base.caseId}`);
  const D = changedUnits;
  const S = [...b.keys()].filter((k) => !D.includes(k));
  const same = (k: string) => JSON.stringify(b.get(k)!.given) === JSON.stringify(c.get(k)!.given);
  const bothValid = (k: string) => valid(b.get(k)!.outcome) && valid(c.get(k)!.outcome);
  const share = (xs: string[], f: (k: string) => boolean) => (xs.length ? xs.filter(f).length / xs.length : 1);
  const correctFlip = share(D, (k) => b.get(k)!.outcome === "correct" && c.get(k)!.outcome === "correct");
  const stability = share(S, (k) => bothValid(k) && same(k));
  return {
    caseId: base.caseId,
    counterfactualId: cf.caseId,
    changedUnits: D,
    followed: share(D, (k) => bothValid(k) && !same(k)),
    correctFlip,
    stability,
    pairConsistent: correctFlip === 1 && stability === 1,
    counterfactualAccuracy: cf.requirementAccuracy,
    counterfactualComplete: cf.complete,
  };
}

export interface CounterfactualSummary {
  pairs: PairScore[];
  pairConsistencyRate: number;
  meanFollowed: number;
  meanCorrectFlip: number;
  meanStability: number;
  /** The six counterfactual cases graded as cases, each weighted equally. */
  counterfactualMetrics: Metrics;
}

export function summarizeCounterfactuals(pairs: PairScore[], cfGrades: CaseGrade[]): CounterfactualSummary {
  const mean = (f: (p: PairScore) => number) => (pairs.length ? pairs.reduce((a, p) => a + f(p), 0) / pairs.length : 0);
  return {
    pairs,
    pairConsistencyRate: mean((p) => (p.pairConsistent ? 1 : 0)),
    meanFollowed: mean((p) => p.followed),
    meanCorrectFlip: mean((p) => p.correctFlip),
    meanStability: mean((p) => p.stability),
    counterfactualMetrics: aggregate(cfGrades),
  };
}

export const canonicalMetrics = (grades: CaseGrade[]): Metrics => aggregate(grades);
