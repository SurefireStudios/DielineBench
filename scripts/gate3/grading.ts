/**
 * Grading side of Gate 3: frozen gold answers and the frozen grader. Kept apart from the
 * request side (frozen.ts, providers.ts), which never reads grader files.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson } from "@dielinebench/corpus-analyzer";
import { GATE2_FREEZE_FILE, hashFile } from "../gate2/common";
import type { Gold } from "../gate2/gold";
import { gradeResponse, parseResponse, type CaseGrade } from "../gate2/grader";
import { FrozenInputError } from "./frozen";

const freezeHashes = () => new Map(readJson<{ files: { path: string; sha256: string }[] }>(GATE2_FREEZE_FILE).files.map((f) => [f.path, f.sha256]));

export function loadGold(variantId: string): Gold {
  const rel = `benchmark/pilot5/${variantId.includes("-CF") ? "counterfactuals" : "cases"}/${variantId}/grader/gold.json`;
  const want = freezeHashes().get(rel);
  const file = path.join(PATHS.root, rel);
  if (!want || !fs.existsSync(file) || hashFile(file) !== want) throw new FrozenInputError(`${rel} does not match the Gate 2 freeze`);
  return readJson<Gold>(file);
}

/** The frozen pairs: counterfactual id -> its case id and the graded units whose gold answer changes. */
export function frozenPairs(): { counterfactualId: string; caseId: string; changedUnits: string[] }[] {
  const rel = "benchmark/pilot5/pilot5-manifest.json";
  const want = freezeHashes().get(rel);
  if (!want || hashFile(path.join(PATHS.root, rel)) !== want) throw new FrozenInputError(`${rel} does not match the Gate 2 freeze`);
  const m = readJson<{ cases: { caseId: string; counterfactuals: { id: string; answersThatFlip: string[] }[] }[] }>(path.join(PATHS.root, rel));
  return m.cases.flatMap((c) => c.counterfactuals.map((cf) => ({ counterfactualId: cf.id, caseId: c.caseId, changedUnits: cf.answersThatFlip })));
}

export function gradeText(variantId: string, text: string): { grade: CaseGrade; parsedAnswer: Record<string, unknown> | null } {
  const p = parseResponse(text);
  return { grade: gradeResponse(variantId, loadGold(variantId), text), parsedAnswer: p.ok ? p.value : null };
}
