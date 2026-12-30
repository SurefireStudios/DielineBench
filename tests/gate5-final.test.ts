/** Gate 5 Steps 5–9: determinacy, selection and balance, the grader, metrics and the built tasks. No model is queried. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PATHS, readJson, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { firstLineReading } from "../scripts/gate4b-results/summary";
import { FORBIDDEN } from "../scripts/gate4b/evaluate";
import { buildFinal, setSha256 } from "../scripts/gate5/build-tasks";
import { FIRST_MODEL, Gate4bStore, MODEL_KEYS, MODELS, requestBody } from "../scripts/gate4b/evaluate";
import { FINAL_DIR, HELDOUT_DESIGNS, HELDOUT_DIR, isFinalFrozen } from "../scripts/gate5/common";
import { auditRequest, finalMetricsFor, runFinal } from "../scripts/gate5/evaluate";
import { buildFinalFreeze, loadFinalEnvelopes, loadFinalKey, loadUnfrozenEnvelopes, reviewProblems, verifyFinalFreeze } from "../scripts/gate5/final-set";
import { finalTasks, saveFinalReview, taskScene } from "../scripts/gate5/final-review";
import { finalResults, resultsMarkdown, transcriptsMarkdown } from "../scripts/gate5/results";
import { heldoutContext, proveDeterminacy } from "../scripts/gate5/determinacy";
import { gradeDirection, parseDirection } from "../scripts/gate5/grade";
import { ANSWER_LINE } from "../scripts/gate5/tasks";
import { graderCheck } from "../scripts/gate5/grader-check";
import { computeFinalMetrics, summariseTrials, TRIALS, type FinalKeyTask } from "../scripts/gate5/metrics";

const haveTasks = fs.existsSync(path.join(FINAL_DIR, "answer-key.json"));

describe("Gate 5 grader", () => {
  const cases: [string, string | null, string][] = [
    ["left", "left", "bare"],
    ["  **Left.**  ", "left", "bare"],
    ["Answer: down", "down", "bare"],
    ["left\n\nThe arrow starts pointing up on the sheet, and the fold turns it.", "left", "signal"],
    ["**right**\n\nIf P05 stayed flat it would point down.", "right", "signal"],
    ["The arrow is up on the sheet.\nAfter folding it turns.\nFinal answer: left", "left", "final-line"],
    ["Walking through it, the top goes to the back.\nThe answer is **down**.", "down", "signal"],
    ["The fold turns it a quarter turn, so it ends up pointing left.", "left", "last-line"],
    ["It starts at the top and turns.\nSo it points left.", "left", "last-line"],
    ["It points downward after the fold.\nThat is my reading.", "down", "only-mention"],
    ["The front wall is the **left** one here.\nThe arrow is **right** of it.\nSo it points up.", "up", "last-line"],
    ["**left**\n\nFinal answer: right", null, "conflict"],
    ["left\n\nright", null, "conflict"],
    ["Either up or down.", null, "conflict"],
    ["I cannot tell from this image.", null, "none"],
    ["", null, "none"],
  ];
  for (const [text, answer, rule] of cases) it(`reads ${JSON.stringify(text.slice(0, 48))} as ${answer} (${rule})`, () => expect(parseDirection(text)).toEqual({ answer, rule }));
  it("does not read 'upright' or 'leftover' as directions", () => expect(parseDirection("upright leftover").answer).toBe(null));
  it("reports formatting separately from correctness, and an invalid response is incorrect", () => {
    expect(gradeDirection("It turns.\n\nFinal answer: left", "left")).toMatchObject({ strictFormat: true, valid: true, correct: true });
    expect(gradeDirection("left\n\nbecause it turns", "left")).toMatchObject({ strictFormat: false, valid: true, correct: true });
    expect(gradeDirection("left\n\nright", "left")).toMatchObject({ valid: false, correct: false });
  });
  it("agrees with the approved clean reading on every recorded Gate 4B direction response", () => {
    const root = path.join(PATHS.root, "benchmark/gate4b/results/runs");
    const diffs: string[] = [];
    let n = 0;
    for (const run of fs.readdirSync(root))
      for (const f of fs.readdirSync(path.join(root, run, "requests"))) {
        const a = readJson<{ taskId: string; visibleText: string }>(path.join(root, run, "requests", f));
        if (/emergent/.test(a.taskId)) continue;
        n++;
        const clean = firstLineReading(a.visibleText, ["up", "right", "down", "left"]).answer;
        if (parseDirection(a.visibleText).answer !== clean) diffs.push(`${run} ${a.taskId}`);
      }
    expect(n).toBe(116);
    expect(diffs).toEqual([]);
  });
});

describe("Gate 5 grader on the requested format", () => {
  it("reads the closing line, and strict format means the reply ended as asked", () => {
    const g = gradeDirection("The flat arrow points left, and the fold turns it.\n\nFinal answer: up", "up");
    expect(g).toMatchObject({ answer: "up", rule: "final-line", strictFormat: true, correct: true });
    expect(gradeDirection("**Final answer: up**", "up").strictFormat).toBe(true);
    expect(gradeDirection("up", "up")).toMatchObject({ rule: "bare", strictFormat: false, correct: true });
  });
  it("does not hold a corrected first thought against the reply", () => {
    expect(gradeDirection("At first the answer is left, but the second fold turns it.\n\nFinal answer: up", "up").correct).toBe(true);
  });
  it("refuses a hedge inside the final answer, and two final answers that disagree", () => {
    expect(gradeDirection("Final answer: up or left", "up")).toMatchObject({ answer: null, rule: "conflict", correct: false });
    expect(gradeDirection("Final answer: up, left", "up").correct).toBe(false);
    expect(gradeDirection("Final answer: left\nFinal answer: up", "up").correct).toBe(false);
  });
});

describe("Gate 5 grader check", () => {
  it("accepts every reference answer and refuses every wrong or hedged one", () => {
    const r = graderCheck(["up", "right", "down", "left"].map((gold, i) => ({ taskId: `T${i}`, gold })));
    expect(r.failures).toEqual([]);
    expect(r.accepted).toBe(r.right);
    expect(r.refused).toBe(r.wrong);
    expect(r.right).toBeGreaterThan(30);
  });
});

describe("Gate 5 metrics", () => {
  const key: FinalKeyTask[] = [
    { taskId: "A", designId: "X", type: "orientation", panel: "P1", gold: "up", flatDirection: "right", pair: null },
    { taskId: "B", designId: "Y", type: "appearance-bias", panel: "P2", gold: "down", flatDirection: "up", pair: "C" },
    { taskId: "C", designId: "Y", type: "appearance-bias", panel: "P2", gold: "up", flatDirection: "down", pair: "B" },
  ];
  it("always gives the per-task and per-structure results with the primary score", () => {
    const m = computeFinalMetrics(key, [{ taskId: "A", answer: "up", correct: true, strictFormat: true }, { taskId: "B", answer: "up", correct: false, strictFormat: false }, { taskId: "C", answer: null, correct: false, strictFormat: false }]);
    expect(m.primary).toEqual({ correct: 1, total: 3 });
    expect(m.completeSet).toBe(false);
    expect(m.byStructure).toEqual({ X: { correct: 1, total: 1 }, Y: { correct: 0, total: 2 } });
    expect(m.perTask.map((t) => t.correct)).toEqual([true, false, false]);
    expect(m.pairExactMatch).toBe(false);
    expect(m.flatAppearanceDiagnostic).toEqual({ eligible: 3, answeredFlatDirection: 1 });
    expect(m.confusionGoldByAnswer.down!.up).toBe(1);
    expect(m.confusionGoldByAnswer.up!.invalid).toBe(1);
    expect(m.formatting.invalid).toEqual(["C"]);
  });
  it("refuses results for tasks not in the key", () => expect(() => computeFinalMetrics(key, [{ taskId: "Z", answer: "up", correct: true, strictFormat: true }])).toThrow(/not in the answer key/));
  it("summarises the spread across trials: pass rate, every-trial and any-trial, per task and per structure", () => {
    const run = (a: string | null, b: string | null, c: string | null) => computeFinalMetrics(key, key.map((t, i) => { const answer = [a, b, c][i] ?? null; return { taskId: t.taskId, answer, correct: answer === t.gold, strictFormat: true }; }));
    const golds = key.map((t) => t.gold);
    const wrong = (g: string) => (g === "up" ? "down" : "up");
    const s = summariseTrials(key, [run(golds[0]!, golds[1]!, golds[2]!), run(golds[0]!, wrong(golds[1]!), golds[2]!), run(golds[0]!, wrong(golds[1]!), wrong(golds[2]!))]);
    expect(s.trials).toBe(3);
    expect(s.correctPerTrial).toEqual([3, 2, 1]);
    expect(s.passRate).toEqual({ correct: 6, total: 9 });
    expect(s.passAll).toEqual({ correct: 1, total: 3 });
    expect(s.passAny).toEqual({ correct: 3, total: 3 });
    expect(s.perTask[1]).toMatchObject({ correct: 1, of: 3 });
    expect(Object.values(s.confusionGoldByAnswer).flatMap((r) => Object.values(r)).reduce((a, b) => a + b, 0)).toBe(9);
  });
  it("fixes the number of trials at a value the hackathon guide calls reasonable", () => expect(TRIALS).toBeGreaterThanOrEqual(3));
});

describe("Gate 5 determinacy", () => {
  const tray = heldoutContext("SPD256");
  it("can fail: without the sentence's 'down inside', the doubled wall's direction is not proven (positive control)", () => {
    const d = proveDeterminacy({ ...tray, rule: { ...tray.rule, inner: {} } }, "P14");
    expect(d.status).toBe("not-proven");
    expect(d.directions[0]!.length).toBeGreaterThan(1);
  }, 30_000);
  it("refuses a record saved for an older wording of the proposal", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "gate5-"));
    fs.mkdirSync(path.join(root, "SPD134"));
    for (const f of ["kit-manifest.json", "annotation.json"]) fs.copyFileSync(path.join(HELDOUT_DIR, "SPD134", f), path.join(root, "SPD134", f));
    const file = path.join(root, "SPD134", "annotation.json");
    const a = readJson<{ notes: string }>(file);
    fs.writeFileSync(file, JSON.stringify({ ...a, notes: "Answers: S1 yes, S2 yes, S3 yes." }));
    expect(() => heldoutContext("SPD134", root)).toThrow(/not an all-yes answer to proposal v2/);
    fs.rmSync(root, { recursive: true, force: true });
  });
});

describe.skipIf(!haveTasks)("Gate 5 final tasks", () => {
  const { built, answerKey, determinacy, selection } = buildFinal();
  const tasks = built.map((b) => b.spec);
  it("builds exactly 8 tasks, 4 per structure, with one appearance pair on one panel", () => {
    expect(tasks.length).toBe(8);
    for (const id of HELDOUT_DESIGNS) expect(tasks.filter((t) => t.designId === id).length).toBe(4);
    const pair = tasks.filter((t) => t.type === "appearance-bias");
    expect(pair.length).toBe(2);
    expect(pair[0]!.panel).toBe(pair[1]!.panel);
    expect(pair[0]!.pair).toBe(pair[1]!.taskId);
    expect(pair.map((t) => t.rotationDeg)[0]).toBe(0);
    expect(pair[1]!.gold).toBe("up");
  });
  it("balances the golds: two of each direction, one of each per structure", () => {
    for (const d of ["up", "right", "down", "left"]) {
      expect(tasks.filter((t) => t.gold === d).length).toBe(2);
      for (const id of HELDOUT_DESIGNS) expect(tasks.filter((t) => t.gold === d && t.designId === id).length).toBe(1);
    }
  });
  it("every task is proven, its record's folds are among the survivors, and every survivor agrees with the gold", () => {
    for (const b of built) {
      const r = b.record;
      expect(r.determinacy).toBe("proven");
      expect(r.determinacyEvidence.recordAmongSurvivors).toBe(true);
      expect(r.determinacyEvidence.directions[b.spec.rotationDeg]).toEqual([b.spec.gold]);
    }
    for (const c of determinacy.candidates) expect(c.reasons).toEqual([]);
  });
  it("no target is an anchor, and no answer equals what the artwork shows on the flat sheet", () => {
    for (const b of built) {
      expect(["P12", "P06", "P23"]).not.toContain(b.spec.panel);
      expect(b.record.flatDirection).not.toBe(b.spec.gold);
    }
  });
  it("prompts carry no grading, provenance or structure names, and say nothing that differs with the gold", () => {
    for (const b of built) {
      expect(b.prompt).not.toMatch(FORBIDDEN);
      expect(b.prompt).toContain("printed side");
      expect(b.prompt.endsWith(`${ANSWER_LINE}\n`)).toBe(true);
    }
  });
  it("the files on disk are exactly what the builder makes (deterministic)", () => {
    for (const b of built) {
      const dir = path.join(FINAL_DIR, "tasks", b.spec.taskId);
      expect(fs.readFileSync(path.join(dir, "model", "prompt.txt"), "utf8")).toBe(b.prompt);
      expect(sha256(fs.readFileSync(path.join(dir, "model", "image.png")))).toBe(sha256(b.image));
      expect(fs.readFileSync(path.join(dir, "task.json"), "utf8")).toBe(stableJson(b.record));
    }
    expect(fs.readFileSync(path.join(FINAL_DIR, "answer-key.json"), "utf8")).toBe(stableJson(answerKey));
    expect(fs.readFileSync(path.join(FINAL_DIR, "selection.json"), "utf8")).toBe(stableJson(selection));
    expect(setSha256(built.map((b) => b.record))).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe.skipIf(!haveTasks)("Gate 5 final freeze", () => {
  const ids = ["H01", "H02"];
  it("needs a saved review of this exact task set with every task confirmed", () => {
    expect(reviewProblems(null, "abc", ids)[0]).toMatch(/has not saved a review/);
    expect(reviewProblems({ setSha256: "old", owner: "A", at: "t", answers: { H01: "yes", H02: "yes" } }, "abc", ids)[0]).toMatch(/saved review is for task set/);
    expect(reviewProblems({ setSha256: "abc", owner: "A", at: "t", answers: { H01: "yes", H02: "no" } }, "abc", ids)).toEqual(["not confirmed by the owner: H02"]);
    expect(reviewProblems({ setSha256: "abc", owner: "A", at: "t", answers: { H01: "yes", H02: "yes" } }, "abc", ids)).toEqual([]);
  });
  it.skipIf(fs.existsSync(path.join(FINAL_DIR, "review.json")))("refuses to freeze before the owner's review", () => expect(() => buildFinalFreeze()).toThrow(/has not saved a review/), 30_000);
  it.skipIf(isFinalFrozen())("no final task can be loaded for sending before the freeze", () => {
    expect(() => loadFinalEnvelopes()).toThrow(/not frozen/);
    expect(() => loadFinalKey()).toThrow(/not frozen/);
  });
  it.skipIf(!isFinalFrozen())("the frozen manifest verifies", () => expect(verifyFinalFreeze()!.mismatches).toEqual([]));
  it.skipIf(isFinalFrozen())("rehearsal: the whole manifest builds, verifies and feeds the loaders, and writes nothing real", () => {
    const text = buildFinalFreeze({ rehearsal: true });
    const m = JSON.parse(text) as { status: string; tasks: { gold: string }[]; files: { path: string }[]; records: Record<string, unknown>; frozenReferences: Record<string, { match: number; total: number }>; exposureAtFreeze: { verdict: string } };
    expect(m.status).toMatch(/rehearsal/);
    expect(m.tasks.length).toBe(8);
    expect(m.exposureAtFreeze.verdict).toBe("clean");
    expect(Object.keys(m.records)).toEqual([...HELDOUT_DESIGNS]);
    for (const r of Object.values(m.frozenReferences)) expect(r.match).toBe(r.total);
    const paths = m.files.map((f) => f.path);
    for (const f of ["benchmark/heldout/final/answer-key.json", "benchmark/heldout/final/determinacy.json", "benchmark/heldout/final/selection.json", "benchmark/heldout/final/fold-result-SPD256.json", "benchmark/heldout/final/tasks/H01/model/prompt.txt", "benchmark/heldout/final/tasks/H08/model/image.png", "benchmark/heldout/SPD134/annotation.json", "benchmark/heldout/SPD256/confirmations.log", "benchmark/heldout/heldout-structures.json", "scripts/gate5/grade.ts", "scripts/gate5/metrics.ts", "scripts/gate5/evaluate.ts", "scripts/gate4b/render.ts", "scripts/gate3/providers.ts", "docs/gate-5-plan.md"]) expect(paths).toContain(f);
    for (const f of paths) expect(f).not.toMatch(/final\/results\/|dry-run\.json|final-benchmark-freeze/);
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "gate5-m-")), "manifest.json");
    fs.writeFileSync(file, text);
    expect(verifyFinalFreeze(PATHS.root, file)!.mismatches).toEqual([]);
    const reads: string[] = [];
    expect(loadFinalEnvelopes({ freezeFile: file, onRead: (f) => reads.push(f) }).length).toBe(8);
    expect(reads.every((f) => /\/model\/(prompt\.txt|image\.png)$/.test(f))).toBe(true);
    expect(loadFinalKey(PATHS.root, file).map((t) => t.gold)).toEqual(m.tasks.map((t) => t.gold));
    expect(isFinalFrozen()).toBe(false);
  }, 60_000);
});

describe.skipIf(!haveTasks)("Gate 5 owner review of the tasks (on a copy)", () => {
  const copy = () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "gate5-review-"));
    fs.cpSync(FINAL_DIR, path.join(root, "final"), { recursive: true });
    for (const f of ["review.json", "review.log"]) fs.rmSync(path.join(root, "final", f), { force: true });
    return root;
  };
  const ids = ["H01", "H02", "H03", "H04", "H05", "H06", "H07", "H08"];
  const all = (a: string) => Object.fromEntries(ids.map((id) => [id, a]));
  it("shows all eight, and saves a review tied to this exact task set", () => {
    const root = copy();
    const d = finalTasks(root);
    expect(d.tasks.map((t) => t.taskId)).toEqual(ids);
    expect(d.review).toBe(null);
    expect(d.tasks[0]!.prompt).toContain("Question:");
    expect(saveFinalReview(root, { answers: all("yes"), setSha256: d.setSha256 })).toMatchObject({ ok: false, error: "type your name first" });
    expect(saveFinalReview(root, { answers: { H01: "yes" }, owner: "T", setSha256: d.setSha256 }).error).toMatch(/answer every task first/);
    expect(saveFinalReview(root, { answers: all("yes"), owner: "T", setSha256: "stale" }).error).toMatch(/Reload the page/);
    expect(saveFinalReview(root, { answers: all("yes"), owner: "T", setSha256: d.setSha256 })).toMatchObject({ ok: true, allYes: true });
    const r = finalTasks(root).review!;
    expect(reviewProblems({ ...r, at: "t" }, d.setSha256, ids)).toEqual([]);
    expect(saveFinalReview(root, { answers: { ...all("yes"), H03: "no" }, owner: "T", setSha256: d.setSha256 })).toMatchObject({ ok: true, allYes: false });
    expect(reviewProblems({ ...finalTasks(root).review!, at: "t" }, d.setSha256, ids)).toEqual(["not confirmed by the owner: H03"]);
    expect(fs.readFileSync(path.join(root, "final", "review.log"), "utf8").trim().split("\n").length).toBe(2);
    fs.rmSync(root, { recursive: true, force: true });
  });
  it("tells the review page which flaps tuck into each other, and only on the box that has them", () => {
    expect(taskScene("H01").tucks).toEqual([["P05", "P14"]]);
    expect(taskScene("H05").tucks).toEqual([]);
  });
  it("gives every task a scene whose arrow points the stated way in the question's view", () => {
    for (const t of finalTasks().tasks) {
      const s = taskScene(t.taskId);
      const d = s.artwork.tip.map((v: number, i: number) => v - s.artwork.tail[i]!);
      const dot = (a: number[], b: number[]) => a.reduce((n, v, i) => n + v * b[i]!, 0);
      const seen = { up: dot(d, s.camera.up), down: -dot(d, s.camera.up), right: dot(d, s.camera.right), left: -dot(d, s.camera.right) };
      expect(Object.entries(seen).sort((a, b) => b[1] - a[1])[0]![0]).toBe(t.gold);
    }
  }, 60_000);
});

describe.skipIf(!haveTasks)("physical spot check sheet", () => {
  it("states what each task's own proof says the kit arrow does", () => {
    const sheet = fs.readFileSync(path.join(PATHS.root, "benchmark/heldout/final/physical-spot-check.md"), "utf8");
    const [box, tray] = sheet.split("## SPD256");
    for (const id of ["H01", "H02", "H03", "H04", "H05", "H06", "H07", "H08"]) {
      const t = JSON.parse(fs.readFileSync(path.join(PATHS.root, "benchmark/heldout/final/tasks", id, "task.json"), "utf8"));
      const row = (t.designId === "SPD134" ? box : tray)!.split("\n").find((l) => l.startsWith(`| ${t.panel} |`));
      expect(row?.split("|").at(-2)?.trim()).toBe(t.determinacyEvidence.directions["0"][0]);
    }
  });
});

describe.skipIf(!haveTasks)("Gate 5 live runner (fake transport, nothing sent)", () => {
  const frozenCheck = () => ({ final: "test" });
  const openAiReply = (model: string, text: string) => Buffer.from(JSON.stringify({ id: "resp_test", model, status: "completed", output: [{ type: "message", content: [{ type: "output_text", text }] }], usage: { input_tokens: 1, output_tokens: 1 } }));
  const key = haveTasks ? readJson<{ tasks: FinalKeyTask[] }>(path.join(FINAL_DIR, "answer-key.json")).tasks : [];
  const envelopes = () => loadUnfrozenEnvelopes();
  const fresh = () => new Gate4bStore(fs.mkdtempSync(path.join(os.tmpdir(), "gate5-run-")));

  it.skipIf(isFinalFrozen())("refuses to run the real thing before the freeze, with no request made", async () => {
    let calls = 0;
    await expect(runFinal({ model: FIRST_MODEL, env: { [MODELS.astra.spec.envVar]: "k" }, store: fresh(), log: () => {}, transport: async () => { calls++; throw new Error("no"); } })).rejects.toThrow(/not frozen/);
    expect(calls).toBe(0);
  }, 30_000);
  it("makes one fresh request per task, grades prose with the robust grader, keeps raw bytes and never records the key", async () => {
    const store = fresh();
    const bodies: string[] = [];
    let i = 0;
    const r = await runFinal({
      model: FIRST_MODEL,
      env: { [MODELS.astra.spec.envVar]: "secret-test-key" },
      store,
      frozenCheck,
      envelopes: envelopes(),
      answerKey: key,
      log: () => {},
      transport: async (_u, init) => {
        bodies.push(init.body);
        const gold = key[i++]!.gold;
        return { status: 200, headers: {}, body: openAiReply(MODELS.astra.spec.model, i === 1 ? `${gold}\n\nIt turns when folded.` : i === 2 ? "left\n\nright" : `It turns when folded.\n\nFinal answer: ${gold}`) };
      },
    });
    expect(r.status).toBe("complete");
    expect(bodies.length).toBe(8);
    const m = finalMetricsFor(store, r.runId, key);
    expect(m.primary.total).toBe(8);
    expect(m.formatting.invalid).toEqual(["H02"]);
    expect(m.primary.correct).toBe(7);
    expect(m.formatting.strict).toBe(6);
    const all = fs.readdirSync(store.runDir(r.runId), { recursive: true }).map(String).filter((f) => f.endsWith(".json")).map((f) => fs.readFileSync(path.join(store.runDir(r.runId), f), "utf8")).join("");
    expect(all).not.toContain("secret-test-key");
    expect(all).not.toMatch(/"authorization"/i);
    await expect(runFinal({ model: FIRST_MODEL, env: { [MODELS.astra.spec.envVar]: "k" }, store, frozenCheck, envelopes: envelopes(), answerKey: key, log: () => {} })).rejects.toThrow(/complete/);
  });
  it("runs trials in order, in their own folders, and only as many as were fixed", async () => {
    const store = fresh();
    const go = (model: "astra" | "anthropic", trial: number) => {
      let i = 0;
      return runFinal({ model, trial, env: { [MODELS[model].spec.envVar]: "k" }, store, frozenCheck, envelopes: envelopes(), answerKey: key, log: () => {}, transport: async () => ({ status: 200, headers: {}, body: openAiReply(MODELS.astra.spec.model, key[i++]!.gold) }) });
    };
    await expect(go("astra", 2)).rejects.toThrow(/before trial 1 is complete/);
    await expect(go("astra", TRIALS + 1)).rejects.toThrow(/fixed before any request/);
    await expect(go("astra", 0)).rejects.toThrow(/fixed before any request/);
    await go("astra", 1);
    const second = await go("astra", 2);
    expect(second.status).toBe("complete");
    expect(fs.existsSync(path.join(store.resultsDir, "trial-2/runs", second.runId, "run-manifest.json"))).toBe(true);
    await expect(go("astra", 2)).rejects.toThrow(/complete/);
    await expect(go("anthropic", 2)).rejects.toThrow(/may not run before|before trial 1/);
    const results = finalResults(store, key);
    expect(results[0]!.summary!.trials).toBe(2);
    expect(results[0]!.summary!.passRate).toEqual({ correct: 16, total: 16 });
    expect(results[0]!.complete).toBe(false);
    expect(results[0]!.record!.requests).toBe(16);
    const md = transcriptsMarkdown(store, results, key, (id) => `prompt of ${id}`);
    expect(md).toContain("prompt of H08");
    expect(md).toContain("2/2 correct");
  });
  it("keeps Astra first, and needs a credential", async () => {
    const store = fresh();
    await expect(runFinal({ model: "anthropic", env: { [MODELS.anthropic.spec.envVar]: "k" }, store, frozenCheck, envelopes: envelopes(), answerKey: key, log: () => {} })).rejects.toThrow(/may not run before/);
    await expect(runFinal({ model: FIRST_MODEL, env: {}, store, frozenCheck, envelopes: envelopes(), answerKey: key, log: () => {} })).rejects.toThrow(/not set/);
  });
  it("audits every model's request bodies: only the frozen prompt and image, nothing that names a structure", () => {
    for (const k of MODEL_KEYS)
      for (const e of envelopes()) {
        const body = requestBody(MODELS[k].spec, e);
        expect(auditRequest(body, e).problems).toEqual([]);
        expect(JSON.stringify(body).split(e.image.toString("base64")).join("")).not.toMatch(/SPD\d/);
      }
  });
  it("still catches a task id outside the image, and a changed prompt", () => {
    const e = envelopes()[0]!;
    const body = requestBody(MODELS.anthropic.spec, e) as Record<string, unknown>;
    expect(auditRequest({ ...body, metadata: { user_id: e.taskId } }, e).problems).toContain("the task id appears in the request");
    expect(auditRequest(requestBody(MODELS.anthropic.spec, { ...e, promptText: `${e.promptText} gold` }), e).ok).toBe(false);
  });
  it("reports never give the aggregate without per-task and per-structure results, and flag unfinished runs", async () => {
    const store = fresh();
    let i = 0;
    await runFinal({ model: FIRST_MODEL, env: { [MODELS.astra.spec.envVar]: "k" }, store, frozenCheck, envelopes: envelopes(), answerKey: key, log: () => {}, transport: async () => ({ status: 200, headers: {}, body: openAiReply(MODELS.astra.spec.model, key[i++]!.gold) }) });
    const results = finalResults(store, key);
    expect(results.map((x) => x.model)[0]).toBe(FIRST_MODEL);
    const md = resultsMarkdown(results, key, "f".repeat(64));
    expect(md).toContain("8/8");
    expect(md).toContain("## Per task");
    expect(md).toContain("| H08 |");
    expect(md).toContain("SPD134 | SPD256");
    expect(md).toContain("Incomplete: no finished primary run yet");
    expect(md).toContain("No physical sample");
    expect(md).toContain("Held-Out Physical Orientation Accuracy");
    expect(md).toContain("## Run record");
    expect(md).toContain("Incomplete: not all");
    expect(md).toContain(`pass^${TRIALS}`);
    expect(md).toContain("about $0.00");
    const noted = resultsMarkdown(results, key, "f".repeat(64), key.map((t) => ({ taskId: t.taskId, view: "below", hingesFromAnchor: 2 })));
    expect(noted).toContain("Why it is hard");
    expect(noted).toContain("2 folds from the panels the prompt fixes");
    expect(results[0]!.record!.requests).toBe(8);
    expect(results[0]!.record!.infrastructureFailures).toBe(0);
  });
});
