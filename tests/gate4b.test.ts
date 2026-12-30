/**
 * Gate 4B: development task set, grader, metrics, request wrapper and freeze. No test sends a request; live-run
 * tests use a fake transport and a temporary results folder.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PATHS, readJson, sha256 } from "@dielinebench/corpus-analyzer";
import { lineDistance } from "../scripts/gate2/artwork";
import { ImmutableRunError } from "../scripts/gate3/store";
import { loadDevDesigns } from "../scripts/gate4a/common";
import { buildTask } from "../scripts/gate4b/build";
import { ANSWER_KEY_FILE, artworkOf, checkFrozenThrough4a, FLAT_DIRECTION, GATE4A_FREEZE_SHA256, loadCandidates, namedPanels, TASKS_DIR, type Candidate } from "../scripts/gate4b/common";
import { auditBody, FIRST_MODEL, Gate4bStore, leakProof, MODEL_KEYS, MODELS, requestBody, runLive } from "../scripts/gate4b/evaluate";
import { buildGate4bFreeze, isGate4bFrozen, loadEnvelopes, verifyGate4bFreeze, type Gate4bEnvelope } from "../scripts/gate4b/frozen-set";
import { gradeAnswer, parseAnswer } from "../scripts/gate4b/grade";
import { computeMetrics, type AnswerKey } from "../scripts/gate4b/metrics";
import { ANSWER_LINE, NOTATION } from "../scripts/gate4b/prompts";
import { artworkMarks, RENDER_CLEARANCE, rotateCw, type RenderSpec } from "../scripts/gate4b/render";

const candidates = loadCandidates();
const key = readJson<AnswerKey>(ANSWER_KEY_FILE);
const taskRecord = (id: string) => readJson<{ gold: string; artworkSpec: RenderSpec["artwork"]; renderSpec: RenderSpec; frozenCandidate: Candidate; gate4aFreezeSha256: string; model: { prompt: { path: string; sha256: string }; image: { path: string; sha256: string } } }>(path.join(TASKS_DIR, id, "task.json"));

/** Request inputs: through the frozen loader once the freeze exists, otherwise straight from the task files. */
function envelopes(): Gate4bEnvelope[] {
  if (isGate4bFrozen()) return loadEnvelopes();
  return key.tasks.map((t) => {
    const r = taskRecord(t.taskId);
    const prompt = fs.readFileSync(path.join(PATHS.root, r.model.prompt.path));
    const image = fs.readFileSync(path.join(PATHS.root, r.model.image.path));
    return { taskId: t.taskId, promptText: prompt.toString("utf8"), promptSha256: sha256(prompt), image, imageSha256: sha256(image), imageMediaType: "image/png" as const };
  });
}

describe("Gate 4B task set", () => {
  it("verifies the Gate 1, 2, 3 and 4A freezes in full", () => {
    const f = checkFrozenThrough4a();
    for (const g of [f.gate1, f.gate2, f.gate3, f.gate4a]) expect(g.match).toBe(g.total);
    expect(f.gate4a.sha256).toBe(GATE4A_FREEZE_SHA256);
  });

  it("represents all 47 frozen candidates exactly once, with their gold answers unchanged", () => {
    expect(candidates).toHaveLength(47);
    expect(key.tasks.map((t) => t.taskId)).toEqual(candidates.map((c) => c.id));
    for (const c of candidates) {
      const t = key.tasks.find((x) => x.taskId === c.id)!;
      expect(t.gold).toBe(c.gold);
      const r = taskRecord(c.id);
      expect(r.gold).toBe(c.gold);
      expect(r.frozenCandidate).toEqual(c);
      expect(r.gate4aFreezeSha256).toBe(GATE4A_FREEZE_SHA256);
    }
    const count = (f: (t: AnswerKey["tasks"][number]) => boolean) => key.tasks.filter(f).length;
    expect([count((t) => t.type === "orientation"), count((t) => t.type === "appearance-bias"), count((t) => t.type === "emergent-adjacency")]).toEqual([13, 16, 18]);
    expect([count((t) => t.designId === "SPD082"), count((t) => t.designId === "SPD386B"), count((t) => t.designId === "SPD190")]).toEqual([21, 2, 24]);
  });

  it("keeps the adjacency gold at 9 yes / 9 no", () => {
    const adj = key.tasks.filter((t) => t.type === "emergent-adjacency");
    expect(adj.filter((t) => t.gold === "yes")).toHaveLength(9);
    expect(adj.filter((t) => t.gold === "no")).toHaveLength(9);
  });

  it("draws exactly the artwork each question describes, clear of every line", () => {
    const designs = loadDevDesigns();
    const edge: Record<string, number> = { top: 0, "right-hand edge": 90, bottom: 180, "left-hand edge": 270 };
    for (const c of candidates) {
      const a = taskRecord(c.id).artworkSpec;
      const want = artworkOf(c);
      if (!want) {
        expect(a).toBeNull();
        continue;
      }
      expect(a).toMatchObject(want);
      const q = c.type === "orientation" ? /Panel (P\d{2}) has an arrow printed on it, pointing to the (top|right-hand edge|bottom|left-hand edge) of the flat sheet/.exec(c.question) : /A logo is printed on panel (P\d{2}), (?:upright|turned (\d+)° clockwise)/.exec(c.question);
      expect(q, c.id).not.toBeNull();
      expect(q![1]).toBe(a!.panel);
      expect(c.type === "orientation" ? edge[q![2]!] : Number(q![2] ?? 0)).toBe(a!.rotationDeg);
      const m = designs.get(c.designId)!.model;
      expect(lineDistance(m, a!.center)).toBeGreaterThanOrEqual(a!.radiusPt + RENDER_CLEARANCE);
      if (a!.kind === "arrow") {
        const { tip, tail } = artworkMarks(a!);
        const d = { x: tip!.x - tail!.x, y: tip!.y - tail!.y };
        const u = rotateCw({ x: 0, y: 1 }, a!.rotationDeg);
        expect((d.x * u.x + d.y * u.y) / Math.hypot(d.x, d.y)).toBeCloseTo(1, 6);
      }
      expect(key.tasks.find((t) => t.taskId === c.id)!.flatDirection).toBe(FLAT_DIRECTION[a!.rotationDeg]);
    }
  });

  it("labels exactly the panels each question names, and only those", () => {
    for (const c of candidates) {
      const s = taskRecord(c.id).renderSpec;
      expect(s.labels.map((l) => l.panel).sort()).toEqual(namedPanels(c.question).sort());
      expect(s.shaded.sort()).toEqual(namedPanels(c.question).sort());
    }
  });

  it("renders deterministically and matches the files on disk", () => {
    const designs = loadDevDesigns();
    const sample = ["SPD082-orientation-04", "SPD190-appearance-bias-04", "SPD386B-emergent-adjacency-01", "SPD190-orientation-08"];
    for (const id of sample) {
      const c = candidates.find((x) => x.id === id)!;
      const d = designs.get(c.designId)!;
      const a = buildTask(c, d.model, {});
      const b = buildTask(c, d.model, {});
      expect(sha256(a.image)).toBe(sha256(b.image));
      expect(sha256(a.image)).toBe(taskRecord(id).model.image.sha256);
      expect(sha256(Buffer.from(a.prompt))).toBe(taskRecord(id).model.prompt.sha256);
    }
  });

  it("defines 8 appearance pairs, each an upright/corrected pair on one panel", () => {
    expect(key.pairs).toHaveLength(8);
    const members = key.pairs.flatMap((p) => [p.uprightOnSheet, p.correctedOnSheet]);
    expect(new Set(members).size).toBe(16);
    expect(members.sort()).toEqual(key.tasks.filter((t) => t.type === "appearance-bias").map((t) => t.taskId).sort());
    for (const p of key.pairs) {
      const a = key.tasks.find((t) => t.taskId === p.uprightOnSheet)!;
      const b = key.tasks.find((t) => t.taskId === p.correctedOnSheet)!;
      expect([a.designId, b.designId]).toEqual([p.designId, p.designId]);
      expect([a.artwork!.panel, b.artwork!.panel]).toEqual([p.panel, p.panel]);
      expect(a.artwork!.rotationDeg).toBe(0);
      expect(a.gold).not.toBe("up");
      expect(b.gold).toBe("up");
      expect(a.pair).toBe(b.taskId);
    }
  });

  it("uses one answer line per answer kind, so no prompt's wording depends on its gold answer", () => {
    for (const e of envelopes()) {
      const t = key.tasks.find((x) => x.taskId === e.taskId)!;
      const c = candidates.find((x) => x.id === e.taskId)!;
      const line = t.type === "emergent-adjacency" ? ANSWER_LINE.yesno : ANSWER_LINE.direction;
      expect(e.promptText).toBe(`${NOTATION}\n\nQuestion: ${c.question}\n\n${line}\n`);
      expect(e.promptText).not.toMatch(/\(a\)|\bA[.)]\s|^\s*[-*]\s*(yes|no)\b/im);
    }
    expect(ANSWER_LINE.yesno).toBe('Answer exactly "yes" or "no".');
  });

  it("keeps the viewing frame of every orientation question verbatim", () => {
    for (const e of envelopes()) {
      const c = candidates.find((x) => x.id === e.taskId)!;
      const frame = /Assemble the structure and hold it with [^.]+\./.exec(c.question);
      if (frame) expect(e.promptText).toContain(frame[0]);
    }
  });
});

describe("Gate 4B requests", () => {
  it("sends only the frozen prompt and image in one fresh user turn, with no physical, oracle or answer material", () => {
    const env = envelopes();
    for (const k of MODEL_KEYS)
      for (const e of env) {
        const a = auditBody(requestBody(MODELS[k].spec, e), e);
        expect(a.problems, `${k} ${e.taskId}`).toEqual([]);
        expect(a.userTurns).toBe(1);
      }
    const proof = leakProof(env, env.flatMap((e) => [`benchmark/gate4b/tasks/${e.taskId}/model/prompt.txt`, `benchmark/gate4b/tasks/${e.taskId}/model/image.png`]));
    expect(proof.ok).toBe(true);
    expect(proof.physicalDevFilesCompared).toBeGreaterThan(40);
  });

  it("refuses a body that carries extra text, history or a system prompt", () => {
    const e = envelopes()[0]!;
    const body = requestBody(MODELS.anthropic.spec, e) as { messages: unknown[] };
    expect(auditBody({ ...body, system: "x" }, e).ok).toBe(false);
    expect(auditBody({ ...body, messages: [{ role: "assistant", content: "up" }, ...body.messages] }, e).ok).toBe(false);
    expect(auditBody({ ...body, note: "the gold answer is up" }, e).ok).toBe(false);
  });
});

describe("Gate 4B grader and metrics", () => {
  it("reads strict answers, then a final line, and nothing else", () => {
    expect(parseAnswer("Left", ["up", "right", "down", "left"])).toEqual({ answer: "left", rule: "strict" });
    expect(parseAnswer('**"yes".**', ["yes", "no"])).toEqual({ answer: "yes", rule: "strict" });
    expect(parseAnswer("Thinking it through...\nFinal answer: down", ["up", "right", "down", "left"])).toEqual({ answer: "down", rule: "last-line" });
    expect(parseAnswer("It points left, not right.", ["up", "right", "down", "left"]).rule).toBe("unparsed");
    expect(gradeAnswer("no", ["no", "yes"], "no")).toMatchObject({ correct: true, strictFormat: true });
    expect(gradeAnswer("maybe", ["no", "yes"], "no")).toMatchObject({ correct: false, answer: null });
  });

  it("computes type, structure, pair, confusion, recall and diagnostic metrics", () => {
    // Every task correct except: first orientation task answered with its flat direction, one pair member wrong,
    // one "yes" adjacency answered "no", and one task not answered.
    const orient = key.tasks.filter((t) => t.type === "orientation");
    const wrongOrient = orient.find((t) => t.flatDirection !== t.gold)!;
    const pair = key.pairs[0]!;
    const yes = key.tasks.find((t) => t.type === "emergent-adjacency" && t.gold === "yes")!;
    const skip = key.tasks.find((t) => t.type === "emergent-adjacency" && t.gold === "no")!;
    const rows = key.tasks
      .filter((t) => t.taskId !== skip.taskId)
      .map((t) => {
        if (t.taskId === wrongOrient.taskId) return { taskId: t.taskId, answer: t.flatDirection, correct: false };
        if (t.taskId === pair.correctedOnSheet) return { taskId: t.taskId, answer: "left", correct: false };
        if (t.taskId === yes.taskId) return { taskId: t.taskId, answer: "no", correct: false };
        return { taskId: t.taskId, answer: t.gold, correct: true };
      });
    const m = computeMetrics(key, rows);
    expect(m.overall).toMatchObject({ correct: 43, total: 47 });
    expect(m.notAnswered).toEqual([skip.taskId]);
    expect(m.byType.orientation).toMatchObject({ correct: 12, total: 13 });
    expect(m.byType["appearance-bias"]).toMatchObject({ correct: 15, total: 16 });
    expect(m.appearanceBias.pairExactMatch).toMatchObject({ correct: 7, total: 8 });
    expect(m.appearanceBias.pairs.find((p) => p.pairId === pair.pairId)!.pass).toBe(false);
    expect(m.emergentAdjacency.yesRecall).toMatchObject({ correct: 8, total: 9 });
    expect(m.emergentAdjacency.noRecall).toMatchObject({ correct: 8, total: 9 });
    expect(m.emergentAdjacency.balancedAccuracy).toBeCloseTo(8 / 9, 4);
    expect(m.orientation.confusionGoldByAnswer[wrongOrient.gold]![wrongOrient.flatDirection!]).toBe(1);
    expect(m.orientation.flatAppearanceDiagnostic.answeredFlatDirection).toBe(1);
    const sum = Object.values(m.byStructure).reduce((s, x) => s + x.all.total, 0);
    expect(sum).toBe(47);
  });
});

describe("Gate 4B live runner (fake transport, nothing sent)", () => {
  const frozenCheck = () => ({ ...checkFrozenThrough4a(), gate4b: "test" });
  const openAiReply = (model: string, text: string) => Buffer.from(JSON.stringify({ id: "resp_test", model, status: "completed", output: [{ type: "message", content: [{ type: "output_text", text }] }], usage: { input_tokens: 1, output_tokens: 1 } }));

  it("makes one fresh request per task, grades it, and never overwrites a primary run", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gate4b-"));
    const store = new Gate4bStore(dir);
    const env = envelopes();
    const bodies: string[] = [];
    let i = 0;
    const r = await runLive({
      model: FIRST_MODEL,
      env: { [MODELS.astra.spec.envVar]: "test-key" },
      store,
      frozenCheck,
      envelopes: env,
      answerKey: key,
      sleep: async () => {},
      log: () => {},
      transport: async (_url, init) => {
        bodies.push(init.body);
        const t = key.tasks[i++]!;
        return { status: 200, headers: {}, body: openAiReply("gpt-6-astra", t.gold) };
      },
    });
    expect(r.status).toBe("complete");
    expect(bodies).toHaveLength(47);
    expect(new Set(bodies).size).toBe(47);
    bodies.forEach((b, n) => {
      const body = JSON.parse(b);
      expect(auditBody(body, env[n]!).ok).toBe(true);
      // No earlier answer or earlier question reaches a later request.
      for (const prev of env.slice(0, n)) expect(b.includes(JSON.stringify(prev.promptText).slice(1, -1))).toBe(false);
    });
    const manifest = readJson<{ metrics: ReturnType<typeof computeMetrics> }>(path.join(store.runDir(r.runId), "run-manifest.json"));
    expect(manifest.metrics.overall).toMatchObject({ correct: 47, total: 47 });
    expect(() => store.writeRaw(r.runId, 1, env[0]!.taskId, Buffer.from("x"))).toThrow(ImmutableRunError);
    await expect(runLive({ model: FIRST_MODEL, env: { [MODELS.astra.spec.envVar]: "k" }, store, frozenCheck, envelopes: env, answerKey: key, log: () => {} })).rejects.toThrow(/complete/);
    expect(() => store.registerPrimary(FIRST_MODEL, "other")).toThrow(ImmutableRunError);
  });

  it("refuses other models until the Astra run is complete, and needs a credential", async () => {
    const store = new Gate4bStore(fs.mkdtempSync(path.join(os.tmpdir(), "gate4b-")));
    await expect(runLive({ model: "anthropic", env: { [MODELS.anthropic.spec.envVar]: "k" }, store, frozenCheck, envelopes: envelopes(), answerKey: key, log: () => {} })).rejects.toThrow(/may not run before/);
    await expect(runLive({ model: FIRST_MODEL, env: {}, store, frozenCheck, envelopes: envelopes(), answerKey: key, log: () => {} })).rejects.toThrow(/not set/);
  });

  it("logs transient failures and retries; stops on a substituted model", async () => {
    const store = new Gate4bStore(fs.mkdtempSync(path.join(os.tmpdir(), "gate4b-")));
    const env = envelopes().slice(0, 2);
    let calls = 0;
    await expect(
      runLive({
        model: FIRST_MODEL,
        env: { [MODELS.astra.spec.envVar]: "k" },
        store,
        frozenCheck,
        envelopes: env,
        answerKey: key,
        sleep: async () => {},
        log: () => {},
        transport: async () => (++calls === 1 ? { status: 503, headers: {}, body: Buffer.from("busy") } : { status: 200, headers: {}, body: openAiReply("gpt-5.6-sol", "up") }),
      }),
    ).rejects.toThrow(/not the requested/);
    const id = store.primaryRuns().astra!;
    const art = readJson<{ retryHistory: unknown[] }>([...store.recorded(id).values()][0]!);
    expect(art.retryHistory).toHaveLength(1);
    expect(fs.readdirSync(path.join(store.runDir(id), "attempts"))).toHaveLength(1);
  });
});

describe("Gate 4B freeze", () => {
  it("builds the same freeze twice, and matches the freeze on disk when there is one", () => {
    const text = buildGate4bFreeze();
    expect(buildGate4bFreeze()).toBe(text);
    const f = JSON.parse(text) as { tasks: unknown[]; pairs: unknown[]; files: { path: string }[] };
    expect(f.tasks).toHaveLength(47);
    expect(f.pairs).toHaveLength(8);
    const paths = f.files.map((x) => x.path);
    for (const p of ["benchmark/gate4b/answer-key.json", "scripts/gate4b/grade.ts", "scripts/gate4b/metrics.ts", "scripts/gate4b/prompts.ts", "scripts/gate4b/evaluate.ts", "docs/gate-4b-plan.md"]) expect(paths).toContain(p);
    expect(paths.some((p) => p.startsWith("benchmark/physical-dev/"))).toBe(false);
    if (isGate4bFrozen()) {
      expect(verifyGate4bFreeze()!.mismatches).toEqual([]);
      expect(fs.readFileSync(path.join(PATHS.root, "benchmark/gate4b/gate4b-dev-freeze.json"), "utf8")).toBe(text);
    }
  });

  it("refuses request inputs without the freeze, or when a frozen file differs", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "gate4b-root-"));
    const freezeFile = path.join(root, "freeze.json");
    expect(() => loadEnvelopes({ root, freezeFile })).toThrow(/does not exist/);
    fs.writeFileSync(freezeFile, buildGate4bFreeze());
    for (const t of key.tasks)
      for (const f of ["prompt.txt", "image.png"]) {
        const rel = `benchmark/gate4b/tasks/${t.taskId}/model/${f}`;
        fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
        fs.copyFileSync(path.join(PATHS.root, rel), path.join(root, rel));
      }
    expect(loadEnvelopes({ root, freezeFile })).toHaveLength(47);
    const victim = path.join(root, `benchmark/gate4b/tasks/${key.tasks[5]!.taskId}/model/prompt.txt`);
    fs.appendFileSync(victim, " ");
    expect(() => loadEnvelopes({ root, freezeFile })).toThrow(/differs from the Gate 4B freeze/);
  });
});
