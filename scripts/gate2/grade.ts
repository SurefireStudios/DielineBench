/**
 * pnpm gate2:grade <caseId> <response-file> [more pairs…] — grades saved model
 * responses against the gold files. Offline: reads files only, calls no model.
 */
import fs from "node:fs";
import path from "node:path";
import { readJson } from "@dielinebench/corpus-analyzer";
import { BENCH_DIR } from "./common";
import type { Gold } from "./gold";
import { aggregate, gradeResponse } from "./grader";

const args = process.argv.slice(2);
if (args.length === 0 || args.length % 2) {
  console.error("usage: pnpm gate2:grade <caseId> <response-file> [<caseId> <response-file> …]");
  process.exit(2);
}
const grades = [];
for (let i = 0; i < args.length; i += 2) {
  const id = args[i]!;
  const dir = path.join(BENCH_DIR, id.includes("-CF") ? "counterfactuals" : "cases", id);
  const gold = readJson<Gold>(path.join(dir, "grader/gold.json"));
  grades.push(gradeResponse(id, gold, fs.readFileSync(args[i + 1]!, "utf8")));
}
console.log(JSON.stringify({ grades, metrics: aggregate(grades) }, null, 2));
