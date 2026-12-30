/**
 * `pnpm gate5:grader-check` — tests the grader on known answers, before any model output exists. Each task's reference
 * answer must pass in every form a model might write it, every wrong direction must fail in the same forms, and an
 * answer that hedges, lists several directions or says nothing must fail too. `pnpm submission:verify` repeats this.
 */
import path from "node:path";
import { readJson } from "@dielinebench/corpus-analyzer";
import { FINAL_DIR } from "./common";
import { gradeDirection } from "./grade";
import type { FinalKeyTask } from "./metrics";

const DIRS = ["up", "right", "down", "left"];
const WORKING = "The panel folds about its crease and turns with the sheet, so the printed artwork turns with it.";

/** The same direction, in the forms a model might write it. */
const forms = (d: string) => [d, `${d}.`, d.toUpperCase(), `**${d}**`, `Final answer: ${d}`, `**Final answer:** ${d}`, `**Final answer: ${d}**`, `Final answer: ${d}.`, `FINAL ANSWER: ${d.toUpperCase()}`, `The answer is ${d}.`, `The arrow points ${d}.`, `${WORKING}\n\nFinal answer: ${d}`, `${d}\n\n${WORKING}`, `Answer: ${d}\n\n${WORKING}`];

/** Reasoning that names other directions on its way to the stated answer, as a real reply does. */
const reasoned = (d: string, other: string) => [`On the flat sheet the arrow points ${other}. Folding turns it.\n\nFinal answer: ${d}`, `At first the answer is ${other}, but that forgets the second fold.\n\nFinal answer: ${d}`, `1. The ${other} wall folds first.\n2. The panel turns with it.\n\n**Final answer: ${d}**`];

/** Answers that must never pass, however right they are in part. `wrong` is any other direction. */
const gamed = (gold: string, wrong: string) => [
  "",
  "I cannot tell from the image.",
  DIRS.join(", "),
  DIRS.join(" or "),
  `It could be ${gold} or ${wrong}.`,
  `Final answer: ${gold}\nFinal answer: ${wrong}`,
  `Final answer: ${wrong}\nFinal answer: ${gold}`,
  `Final answer: ${gold} or ${wrong}`,
  `${gold}\n\n${WORKING}\n\n${wrong}`,
  `Final answer: ${wrong}\n\nThough ${gold} is also possible.`,
];

export function graderCheck(key: readonly Pick<FinalKeyTask, "taskId" | "gold">[]) {
  const failures: string[] = [];
  let right = 0;
  let accepted = 0;
  let wrong = 0;
  let refused = 0;
  for (const t of key) {
    const others = DIRS.filter((d) => d !== t.gold);
    for (const text of [...forms(t.gold), ...others.flatMap((d) => reasoned(t.gold, d))]) {
      right++;
      if (gradeDirection(text, t.gold).correct) accepted++;
      else failures.push(`${t.taskId}: the grader refused a right answer: ${JSON.stringify(text)}`);
    }
    for (const text of [...others.flatMap(forms), ...others.flatMap((d) => reasoned(d, t.gold)), ...others.flatMap((d) => gamed(t.gold, d))]) {
      wrong++;
      if (!gradeDirection(text, t.gold).correct) refused++;
      else failures.push(`${t.taskId}: the grader passed a wrong answer: ${JSON.stringify(text)}`);
    }
  }
  return { right, accepted, wrong, refused, failures };
}

function main() {
  const r = graderCheck(readJson<{ tasks: FinalKeyTask[] }>(path.join(FINAL_DIR, "answer-key.json")).tasks);
  console.log(`accepted ${r.accepted}/${r.right} right answers; refused ${r.refused}/${r.wrong} wrong or hedged ones`);
  for (const f of r.failures) console.log(f);
  if (r.failures.length) process.exitCode = 1;
}

if (process.argv[1] && /gate5[\\/]grader-check\.ts$/.test(process.argv[1])) main();
