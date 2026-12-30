/**
 * `pnpm submission:bundle` — builds the code ZIP micro1 asks for: dist/submission/ and dist/dielinebench-submission.zip.
 *
 * The source corpus and the print kits stay out. The bundle takes allow-listed text files and an evidence/ folder holding
 * the manifests, reference answers and their proofs, prompts, the eight task images, recorded replies, transcripts and
 * results, so a judge can rebuild every score with `pnpm submission:verify` and ask a model again with
 * `pnpm submission:rerun`. The owner confirmed on 2026-11-06 that they hold the rights to share the images.
 *
 * It refuses to run until the final results are frozen, because the code, key and plan name the held-out panels and
 * answers, and publishing them before every model has answered would spoil the held-out set. It also refuses if any
 * file holds a real key value from the environment, and if the ZIP is over micro1's 50 MB limit.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { PATHS } from "@dielinebench/corpus-analyzer";

export const BUNDLE_DIR = path.join(PATHS.root, "dist/submission");
export const BUNDLE_ZIP = path.join(PATHS.root, "dist/dielinebench-submission.zip");
export const ZIP_LIMIT_BYTES = 50 * 1024 * 1024;
const FINAL = "benchmark/heldout/final";
const RESULTS_FREEZE = `${FINAL}/final-results-freeze.json`;
const TOP = ["README.md", "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", "tsconfig.json", "vitest.config.ts", ".gitignore", ".npmrc", ".env.example"];
const TREES = ["packages", "scripts", "tests", "docs"];
const RESULT_FILES = ["benchmark/gate4b/gate4b-results.md", "benchmark/gate4b/clean-interpretation.md", "benchmark/gate4b/defects.md", `${FINAL}/final-results.md`];
const TEXT = /\.(ts|tsx|js|cjs|mjs|md|json|yaml|yml|html|ps1|txt)$/i;
/** Reviewer labels, copies of pilot prompts and the owner's own to-do notes: not needed to read or run the code. */
const EXCLUDE = /^docs\/manual-review\/|^docs\/submission-checklist\.md$|^docs\/video-script\.md$|(^|\/)node_modules\/|(^|\/)dist\//;

const walk = (root: string, rel: string): string[] => {
  const dir = path.join(root, rel);
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const r = `${rel}/${d.name}`;
    return d.isDirectory() ? walk(root, r) : [r];
  });
};

/** The files a bundle would hold, and any that break its rules. Pure apart from reading the tree. */
export function planBundle(root = PATHS.root): { files: string[]; problems: string[] } {
  const files = [...TOP, ...RESULT_FILES, ...TREES.flatMap((t) => walk(root, t))].filter((f) => fs.existsSync(path.join(root, f)) && !EXCLUDE.test(f)).sort();
  const problems = files.filter((f) => !TEXT.test(f) && !TOP.includes(f)).map((f) => `not an allowed text file: ${f}`);
  for (const f of files) if (/^(corpus|benchmark\/(?!gate4b\/[a-z0-9-]+\.md$|heldout\/final\/final-results\.md$))/.test(f)) problems.push(`private path: ${f}`);
  return { files, problems };
}

/** Source and destination of every evidence file. evidence/ mirrors benchmark/heldout/final/ so manifest paths map directly. */
export function planEvidence(root = PATHS.root): { from: string; to: string }[] {
  const mirror = (rel: string) => ({ from: `${FINAL}/${rel}`, to: `evidence/${rel}` });
  const tasks = walk(root, `${FINAL}/tasks`).filter((f) => /\/(model\/prompt\.txt|model\/image\.png|task\.json)$/.test(f));
  return [
    { from: "benchmark/heldout/final-benchmark-freeze.json", to: "evidence/final-benchmark-freeze.json" },
    ...["answer-key.json", "determinacy.json", "selection.json", "fold-result-SPD134.json", "fold-result-SPD256.json", "review.json", "physical-spot-check.md", "final-results.json", "final-results.md", "final-transcripts.md", "final-results-freeze.json"].map(mirror),
    ...tasks.map((f) => mirror(f.slice(FINAL.length + 1))),
    ...walk(root, `${FINAL}/results`).map((f) => mirror(f.slice(FINAL.length + 1))),
  ].filter((e) => fs.existsSync(path.join(root, e.from)));
}

export function keyProblems(files: readonly string[], env: Record<string, string | undefined>, root = PATHS.root): string[] {
  const keys = Object.entries(env).filter(([k, v]) => /^DIELINEBENCH_.*_API_KEY$/.test(k) && v && v.length > 10);
  return files.flatMap((f) => {
    const b = fs.readFileSync(path.join(root, f));
    return keys.filter(([, v]) => b.includes(v!)).map(([k]) => `${f} holds the value of ${k}`);
  });
}

/** Windows tar, not Compress-Archive: its entries use forward slashes, so the ZIP unpacks correctly on Linux too. */
export function zipFolder(dir: string, file: string) {
  fs.rmSync(file, { force: true });
  const r = process.platform === "win32" ? spawnSync(path.join(process.env.SystemRoot ?? "C:/Windows", "System32/tar.exe"), ["-a", "-c", "-f", file, "-C", dir, "."], { stdio: "inherit" }) : spawnSync("zip", ["-qr", file, "."], { cwd: dir, stdio: "inherit" });
  if (r.status !== 0) throw new Error("could not build the ZIP");
}

function main() {
  if (!fs.existsSync(path.join(PATHS.root, RESULTS_FREEZE))) throw new Error(`${RESULTS_FREEZE} does not exist: the code and plan name the held-out answers, so nothing is bundled before every model has answered`);
  const { files, problems } = planBundle();
  const evidence = planEvidence();
  const all = [...problems, ...keyProblems([...files, ...evidence.map((e) => e.from)], process.env)];
  if (all.length) throw new Error(`bundle refused:\n  ${all.join("\n  ")}`);
  fs.rmSync(BUNDLE_DIR, { recursive: true, force: true });
  // The entry is the ZIP's README, as micro1 requires; the repository's own README stays beside it.
  const copies = [...files.filter((f) => f !== "README.md").map((f) => ({ from: f, to: f })), ...evidence, { from: "README.md", to: "REPOSITORY.md" }, { from: "docs/submission.md", to: "README.md" }];
  for (const { from, to } of copies) {
    const dest = path.join(BUNDLE_DIR, to);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(PATHS.root, from), dest);
  }
  zipFolder(BUNDLE_DIR, BUNDLE_ZIP);
  const size = fs.statSync(BUNDLE_ZIP).size;
  if (size > ZIP_LIMIT_BYTES) throw new Error(`the ZIP is ${(size / 1048576).toFixed(1)} MB, over the 50 MB limit`);
  console.log(`bundled ${copies.length} files, ${evidence.length} of them evidence, into ${path.relative(PATHS.root, BUNDLE_ZIP)} (${(size / 1048576).toFixed(1)} MB)`);
}

if (process.argv[1] && /submission[\\/]bundle\.ts$/.test(process.argv[1])) {
  try {
    main();
  } catch (e) {
    console.error((e as Error).message);
    process.exitCode = 1;
  }
}
