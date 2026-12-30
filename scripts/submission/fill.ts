/**
 * `pnpm submission:fill` — writes docs/submission.md from docs/submission-template.md, putting in the frozen final
 * results, or a plain "pending" notice while they do not exist. It never invents or estimates a number.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS } from "@dielinebench/corpus-analyzer";

export const TEMPLATE = path.join(PATHS.root, "docs/submission-template.md");
export const OUTPUT = path.join(PATHS.root, "docs/submission.md");
const RESULTS_MD = path.join(PATHS.root, "benchmark/heldout/final/final-results.md");
const RESULTS_FREEZE = path.join(PATHS.root, "benchmark/heldout/final/final-results-freeze.json");
export const PENDING = "**Pending.** No model has answered the held-out questions yet, so no held-out score exists. Do not submit with this notice in place unless the entry says plainly that the held-out run has not happened.";

/** The results tables, task notes and run record, without the report's title or confusion matrices. */
export function resultsSection(md: string): string {
  const start = md.search(/^\| Model/m);
  const end = md.indexOf("## Direction confusion");
  if (start < 0 || end < 0) throw new Error("final-results.md is not in the expected form");
  return md.slice(start, end).replace("## Per task", "## Per question").replace(/^## (.+)$/gm, "**$1**").trim();
}

export function fill(template: string, resultsMd: string | null): string {
  return template.replace("{{FINAL_RESULTS}}", resultsMd === null ? PENDING : resultsSection(resultsMd));
}

function main() {
  const frozen = fs.existsSync(RESULTS_FREEZE) && fs.existsSync(RESULTS_MD);
  fs.writeFileSync(OUTPUT, fill(fs.readFileSync(TEMPLATE, "utf8"), frozen ? fs.readFileSync(RESULTS_MD, "utf8") : null));
  console.log(`wrote docs/submission.md (${frozen ? "with the frozen final results" : "final results pending"})`);
}

if (process.argv[1] && /submission[\\/]fill\.ts$/.test(process.argv[1])) main();
