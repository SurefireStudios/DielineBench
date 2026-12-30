/** Submission tooling: the text never holds an invented result, and the bundle holds nothing private. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PATHS, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { MODELS } from "../scripts/gate4b/evaluate";
import { gradeDirection } from "../scripts/gate5/grade";
import { computeFinalMetrics, summariseTrials, trialFolder, TRIALS } from "../scripts/gate5/metrics";
import { keyProblems, planBundle, planEvidence, zipFolder } from "../scripts/submission/bundle";
import { fill, PENDING, resultsSection, TEMPLATE } from "../scripts/submission/fill";
import { evidenceEnvelopes, parseEnv } from "../scripts/submission/rerun";
import { verifyEvidence } from "../scripts/submission/verify";

describe("submission text", () => {
  const template = fs.readFileSync(TEMPLATE, "utf8");
  it("says the results are pending until frozen results exist", () => {
    const out = fill(template, null);
    expect(out).toContain(PENDING);
    expect(out).not.toContain("{{");
  });
  it("puts in the results and the per-question table, without the confusion matrices", () => {
    const md = "# Title\n\nIntro.\n\n| Model | Correct / 8 |\n|---|---|\n| A | 6/8 |\n\n## Per task\n\n| Task |\n|---|\n| H01 |\n\n## Direction confusion (rows: gold; columns: answer)\n\nmatrix";
    const out = fill(template, md);
    expect(out).toContain("| A | 6/8 |");
    expect(out).toContain("**Per question**");
    expect(out).toContain("| H01 |");
    expect(out).not.toContain("CONFUSION-BODY");
    expect(() => resultsSection("not a report")).toThrow(/expected form/);
  });
  it("states that the held-out set has no physical samples, and names the evaluated-model conflict", () => {
    expect(template).toMatch(/no sample was made/);
    expect(template).toMatch(/conflict of interest/);
  });
});

describe("evidence check (simulated run, nothing sent)", () => {
  const key = (["up", "right", "down", "left", "up", "right", "down", "left"] as const).map((gold, i) => ({ taskId: `H0${i + 1}`, designId: i < 4 ? "A" : "B", type: "orientation" as const, panel: "P01", gold, flatDirection: "up", pair: null }));
  const reply = (text: string) => Buffer.from(JSON.stringify({ model: MODELS.astra.spec.model, status: "completed", output: [{ type: "message", content: [{ type: "output_text", text }] }] }));
  const hash = (b: Buffer | string) => sha256(Buffer.from(b));
  function evidence(answers: string[]) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "evidence-"));
    const write = (rel: string, b: Buffer | string) => {
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), b);
      return { path: `benchmark/heldout/final/${rel}`, sha256: hash(b) };
    };
    const keyFile = write("answer-key.json", JSON.stringify({ tasks: key }));
    const tasks = key.map((t) => ({ taskId: t.taskId, prompt: write(`tasks/${t.taskId}/model/prompt.txt`, `question ${t.taskId}`), image: { path: "x", sha256: "y" } }));
    const trials = Array.from({ length: TRIALS }, (_, n) => n + 1);
    const runFiles = trials.flatMap((trial) => key.map((t, i) => {
      const base = path.posix.join("results", trialFolder(trial), "runs/R");
      const rawFile = write(`${base}/raw/0${i + 1}-${t.taskId}.response.raw`, reply(answers[i]!));
      return [rawFile, write(`${base}/requests/0${i + 1}-${t.taskId}.json`, JSON.stringify({ taskId: t.taskId, rawResponse: { file: `raw/0${i + 1}-${t.taskId}.response.raw`, sha256: rawFile.sha256 } }))];
    }));
    const rows = key.map((t, i) => { const g = gradeDirection(answers[i]!, t.gold); return { taskId: t.taskId, answer: g.answer, correct: g.correct, strictFormat: g.strictFormat }; });
    const metrics = computeFinalMetrics(key, rows);
    const results = write("final-results.json", stableJson({ results: [{ model: "astra", trials: trials.map((trial) => ({ trial, runId: "R", metrics })), summary: summariseTrials(key, trials.map(() => metrics)) }] }));
    fs.writeFileSync(path.join(dir, "final-benchmark-freeze.json"), JSON.stringify({ tasks, files: [keyFile] }));
    fs.writeFileSync(path.join(dir, "final-results-freeze.json"), JSON.stringify({ files: [...runFiles.flat(), results] }));
    return dir;
  }
  const answers = key.map((t) => t.gold as string);
  answers[0] = "left";
  answers[1] = "It turns when folded.\n\nFinal answer: right";

  it("rebuilds the published scores from raw replies alone", () => {
    const r = verifyEvidence(evidence(answers));
    expect(r.problems).toEqual([]);
    expect(r.scores).toEqual([{ model: "astra", correct: 7 * TRIALS, total: 8 * TRIALS }]);
    expect(r.grader!.accepted).toBe(r.grader!.right);
    expect(r.grader!.refused).toBe(r.grader!.wrong);
  });
  it("catches a missing trial", () => {
    const dir = evidence(answers);
    const file = path.join(dir, "final-results.json");
    const r = JSON.parse(fs.readFileSync(file, "utf8"));
    r.results[0].trials.pop();
    fs.writeFileSync(file, stableJson(r));
    const freeze = path.join(dir, "final-results-freeze.json");
    const m = JSON.parse(fs.readFileSync(freeze, "utf8"));
    m.files.find((f: { path: string }) => f.path.endsWith("final-results.json")).sha256 = hash(fs.readFileSync(file));
    fs.writeFileSync(freeze, JSON.stringify(m));
    expect(verifyEvidence(dir).problems.join()).toMatch(/does not have all/);
  });
  it("catches a reference answer its proof does not give", () => {
    const dir = evidence(answers);
    fs.writeFileSync(path.join(dir, "tasks/H01/task.json"), JSON.stringify({ gold: "up", rotationDeg: 0, determinacy: "proven", determinacyEvidence: { directions: { "0": ["left"] } } }));
    expect(verifyEvidence(dir).problems.join()).toMatch(/H01: the reference answer/);
  });
  it("catches a changed reply", () => {
    const dir = evidence(answers);
    fs.writeFileSync(path.join(dir, "results/runs/R/raw/01-H01.response.raw"), reply("up"));
    expect(verifyEvidence(dir).problems.join()).toMatch(/differs from its manifest/);
  });
  it("catches a published score that the replies do not support, even with matching hashes", () => {
    const dir = evidence(answers);
    const file = path.join(dir, "final-results.json");
    const r = JSON.parse(fs.readFileSync(file, "utf8"));
    r.results[0].trials[0].metrics.primary.correct = 8;
    fs.writeFileSync(file, stableJson(r));
    const freeze = path.join(dir, "final-results-freeze.json");
    const m = JSON.parse(fs.readFileSync(freeze, "utf8"));
    m.files.find((f: { path: string }) => f.path.endsWith("final-results.json")).sha256 = hash(fs.readFileSync(file));
    fs.writeFileSync(freeze, JSON.stringify(m));
    expect(verifyEvidence(dir).problems.join()).toMatch(/differ from the published scores/);
  });
  it("reads keys from a .env file, and an unfilled copy of the template sets nothing", () => {
    expect(parseEnv("# note\r\nA_KEY=abc\nB_KEY=\"d e\"\nC_KEY=\n")).toEqual({ A_KEY: "abc", B_KEY: "d e" });
    expect(parseEnv(fs.readFileSync(path.join(PATHS.root, ".env.example"), "utf8"))).toEqual({});
  });
  it("re-run refuses without frozen results or a task image", () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "evidence-"));
    expect(() => evidenceEnvelopes(empty)).toThrow(/no frozen results/);
    expect(() => evidenceEnvelopes(evidence(answers))).toThrow(/image\.png is not in this bundle/);
  });
});

describe("submission bundle", () => {
  const { files, problems } = planBundle();
  it("holds only allowed text files and no private path", () => {
    expect(problems).toEqual([]);
    expect(files).toContain("README.md");
    expect(files.some((f) => f.startsWith("scripts/gate5/"))).toBe(true);
    for (const f of files) {
      expect(f).not.toMatch(/^corpus\//);
      expect(f).not.toMatch(/^docs\/manual-review\//);
      expect(f).not.toMatch(/\.(png|jpe?g|eps|pdf|raw|zip)$/i);
      expect(f).not.toMatch(/^benchmark\/.*(tasks|runs|requests|physical-dev)/);
    }
  });
  it("takes the task images, reference proofs and transcripts, and nothing from the kits", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "bundle-"));
    const put = (rel: string) => {
      fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
      fs.writeFileSync(path.join(root, rel), "x");
    };
    for (const f of ["tasks/H01/model/prompt.txt", "tasks/H01/model/image.png", "tasks/H01/task.json", "tasks/H01/review/picture.png", "answer-key.json", "review.json", "determinacy.json", "final-transcripts.md", "results/runs/R/raw/01-H01.response.raw", "results/trial-2/runs/R/raw/01-H01.response.raw"]) put(`benchmark/heldout/final/${f}`);
    put("benchmark/heldout/final-benchmark-freeze.json");
    put("benchmark/heldout/SPD134/print-a4.pdf");
    const plan = planEvidence(root).map((e) => e.to);
    for (const f of ["tasks/H01/model/prompt.txt", "tasks/H01/model/image.png", "tasks/H01/task.json", "determinacy.json", "review.json", "final-transcripts.md", "results/runs/R/raw/01-H01.response.raw", "results/trial-2/runs/R/raw/01-H01.response.raw"]) expect(plan).toContain(`evidence/${f}`);
    expect(plan.filter((f) => /picture|print-a4/.test(f))).toEqual([]);
  });
  it("ships a key template with names only", () => {
    expect(files).toContain(".env.example");
    const text = fs.readFileSync(path.join(PATHS.root, ".env.example"), "utf8");
    expect(text.split(/\r?\n/).filter((l) => l && !l.startsWith("#")).every((l) => /^[A-Z_]+=$/.test(l))).toBe(true);
  });
  it("builds a ZIP with forward-slash paths, so it unpacks on any system", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "bundle-"));
    fs.mkdirSync(path.join(root, "in/evidence/tasks"), { recursive: true });
    fs.writeFileSync(path.join(root, "in/evidence/tasks/a.txt"), "x");
    zipFolder(path.join(root, "in"), path.join(root, "out.zip"));
    const bytes = fs.readFileSync(path.join(root, "out.zip"));
    expect(bytes.subarray(0, 2).toString()).toBe("PK");
    expect(bytes.includes("evidence/tasks/a.txt")).toBe(true);
  });
  it("finds a real key value in a file, by value", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "bundle-"));
    fs.writeFileSync(path.join(root, "a.txt"), "x value-of-the-key-123 y");
    fs.writeFileSync(path.join(root, "b.txt"), "clean");
    expect(keyProblems(["a.txt", "b.txt"], { DIELINEBENCH_OPENAI_API_KEY: "value-of-the-key-123", PATH: "x" }, root)).toEqual(["a.txt holds the value of DIELINEBENCH_OPENAI_API_KEY"]);
    fs.rmSync(root, { recursive: true, force: true });
  });
});
