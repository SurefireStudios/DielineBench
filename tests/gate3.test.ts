/**
 * Gate 3 harness tests. No network: every live-run test injects a fake transport and a
 * temporary results directory. Nothing here touches benchmark/results.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PATHS, sha256 } from "@dielinebench/corpus-analyzer";
import { gradeResponse } from "../scripts/gate2/grader";
import { auditBody, MissingCredentialError, ModelMismatchError, planRequests, runLive, type Transport } from "../scripts/gate3/evaluate";
import { checkFrozenInputs, FrozenInputError, loadEnvelopes } from "../scripts/gate3/frozen";
import { loadGold } from "../scripts/gate3/grading";
import { canonicalMetrics, scorePair } from "../scripts/gate3/metrics";
import { modelMatches, PROVIDERS } from "../scripts/gate3/providers";
import { buildReport } from "../scripts/gate3/report";
import { ImmutableRunError, RunStore, writeOnce } from "../scripts/gate3/store";

const SECRET = "sk-test-NEVER-STORE-ME-123";
const tmpStore = () => new RunStore(fs.mkdtempSync(path.join(os.tmpdir(), "gate3-")));
const ORDER = loadEnvelopes().map((e) => e.variantId);
const noSleep = async () => {};
const quiet = () => {};

/** A fake Anthropic endpoint answering each request in run order; `answer` picks the reply text. */
function fakeAnthropic(answer: (variant: string) => string, opts: { model?: (v: string) => string; raw?: (v: string) => string | null } = {}) {
  let i = 0;
  const calls: { headers: Record<string, string>; body: string }[] = [];
  const transport: Transport = async (_url, init) => {
    const v = ORDER[i++]!;
    calls.push({ headers: init.headers, body: init.body });
    const raw = opts.raw?.(v) ?? JSON.stringify({ id: `msg_${v}`, model: opts.model?.(v) ?? "claude-opus-5-5", content: [{ type: "thinking", thinking: "" }, { type: "text", text: answer(v) }], stop_reason: "end_turn", usage: { input_tokens: 1700, output_tokens: 900 } });
    return { status: 200, headers: { "request-id": `req_${v}` }, body: Buffer.from(raw, "utf8") };
  };
  return { transport, calls };
}
const goldText = (v: string) => JSON.stringify(loadGold(v).expectedResponse);

describe("Gate 3 frozen inputs", () => {
  it("refuses on any freeze mismatch, before anything else", async () => {
    expect(checkFrozenInputs().gate2.match).toBe(78);
    expect(() => checkFrozenInputs({ gate1: "0".repeat(64), gate2: "2534b4dfb046ae909df11883de2c9476bec91ba310d4d59a42977c79ab851a46" })).toThrow(FrozenInputError);
    expect(() => checkFrozenInputs({ gate1: "eb0faa4c1a2e76aaf076749bd675553ec8643533c5e0a34061651ab32f83c242", gate2: "0".repeat(64) })).toThrow(FrozenInputError);
    const f = fakeAnthropic(goldText);
    const store = tmpStore();
    await expect(
      runLive({ provider: "anthropic", env: { DIELINEBENCH_ANTHROPIC_API_KEY: SECRET }, transport: f.transport, store, log: quiet, frozenCheck: () => { throw new FrozenInputError("changed"); } }),
    ).rejects.toThrow(FrozenInputError);
    expect(f.calls.length).toBe(0);
    expect(fs.existsSync(path.join(store.resultsDir, "runs"))).toBe(false);
  });

  it("requests carry only the frozen prompt and image (all providers, all 11 variants)", () => {
    const read: string[] = [];
    const envs = loadEnvelopes((r) => read.push(r));
    expect(read.length).toBe(22);
    expect(read.every((r) => /^benchmark\/pilot5\/(cases|counterfactuals)\/DB-P0\d(-CF\d)?\/model\/(prompt\.txt|image\.png)$/.test(r))).toBe(true);
    expect(envs.map((e) => e.phase)).toEqual([...Array(5).fill("canonical"), ...Array(6).fill("counterfactual")]);
    for (const spec of Object.values(PROVIDERS)) {
      const plan = planRequests(spec, envs);
      expect(plan.length).toBe(11);
      for (const r of plan) expect(r.audit.problems, `${spec.id} ${r.variantId}`).toEqual([]);
    }
    // The audit catches leaked material.
    const e = envs[0]!;
    const leaked = PROVIDERS.anthropic.body(e) as { messages: { content: unknown[] }[] };
    leaked.messages[0]!.content.push({ type: "text", text: "hint DB-P01" });
    expect(auditBody(leaked, e).ok).toBe(false);
    const extra = PROVIDERS.openai.body(e) as Record<string, unknown>;
    extra.instructions = "Think about which panel each dot is on before answering carefully.";
    expect(auditBody(extra, e).ok).toBe(false);
    // The request side never touches grading material.
    for (const f of ["frozen.ts", "providers.ts"]) expect(fs.readFileSync(path.join(PATHS.root, "scripts/gate3", f), "utf8"), f).not.toMatch(/gold|grader\/|grading/);
  });
});

describe("Gate 3 live run (fake transport)", () => {
  it("persists raw responses byte-for-byte, grades with the frozen grader, and never stores the key", async () => {
    const store = tmpStore();
    const f = fakeAnthropic(goldText);
    const r = await runLive({ provider: "anthropic", env: { DIELINEBENCH_ANTHROPIC_API_KEY: SECRET }, transport: f.transport, store, log: quiet, sleep: noSleep });
    expect(r.status).toBe("complete");
    expect(f.calls.length).toBe(11);
    expect(f.calls[0]!.headers["x-api-key"]).toBe(SECRET);
    const dir = store.runDir(r.runId);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "run-manifest.json"), "utf8"));
    expect(manifest.artifacts.map((a: { variantId: string }) => a.variantId)).toEqual(ORDER);
    for (const a of manifest.artifacts) {
      const art = JSON.parse(fs.readFileSync(path.join(dir, a.file), "utf8"));
      expect(sha256(fs.readFileSync(path.join(dir, a.file)))).toBe(a.sha256);
      const raw = fs.readFileSync(path.join(dir, art.rawResponse.file));
      expect(sha256(raw)).toBe(art.rawResponse.sha256);
      expect(JSON.parse(raw.toString("utf8")).id).toBe(`msg_${a.variantId}`);
      expect(art.grade).toEqual(gradeResponse(a.variantId, loadGold(a.variantId), art.visibleText));
      expect(art.providerRequestId).toEqual({ "request-id": `req_${a.variantId}` });
      expect(art.counterfactual).toBe(a.variantId.includes("-CF"));
    }
    expect(manifest.metrics.canonical.completeCaseRate).toBe(1);
    expect(manifest.metrics.counterfactual.pairConsistencyRate).toBe(1);
    // The key appears in no stored file.
    const all = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? all(path.join(d, x.name)) : [path.join(d, x.name)]));
    for (const file of all(store.resultsDir)) expect(fs.readFileSync(file, "utf8").includes(SECRET), file).toBe(false);
  });

  it("keeps the primary run immutable", async () => {
    const store = tmpStore();
    const r = await runLive({ provider: "anthropic", env: { DIELINEBENCH_ANTHROPIC_API_KEY: SECRET }, transport: fakeAnthropic(goldText).transport, store, log: quiet });
    expect(store.primaryRuns().anthropic).toBe(r.runId);
    const again = fakeAnthropic(goldText);
    await expect(runLive({ provider: "anthropic", env: { DIELINEBENCH_ANTHROPIC_API_KEY: SECRET }, transport: again.transport, store, log: quiet })).rejects.toThrow(ImmutableRunError);
    expect(again.calls.length).toBe(0);
    expect(() => store.registerPrimary("anthropic", "RUN-other")).toThrow(ImmutableRunError);
    expect(() => writeOnce(path.join(store.runDir(r.runId), "run.json"), "x")).toThrow(ImmutableRunError);
  });

  it("refuses to run without credentials, before any request", async () => {
    const store = tmpStore();
    const f = fakeAnthropic(goldText);
    await expect(runLive({ provider: "openai", env: {}, transport: f.transport, store, log: quiet })).rejects.toThrow(MissingCredentialError);
    expect(f.calls.length).toBe(0);
    expect(fs.existsSync(path.join(store.resultsDir, "runs"))).toBe(false);
  });

  it("stops on a substituted model and never sends the remaining requests", async () => {
    expect(modelMatches("gpt-5.6-sol", "gpt-5.6-sol")).toBe(true);
    expect(modelMatches("gpt-5.6-sol", "gpt-5.6-sol-2026-10-01")).toBe(true);
    expect(modelMatches("gemini-4-argon", "gemini-4-argon-001")).toBe(true);
    expect(modelMatches("gpt-5.6-sol", "gpt-5.6-sol-fast")).toBe(false);
    expect(modelMatches("gpt-5.6-sol", "gpt-6-sol")).toBe(false);
    expect(modelMatches("claude-opus-5-5", "claude-opus-5")).toBe(false);
    const store = tmpStore();
    const f = fakeAnthropic(goldText, { model: (v) => (v === "DB-P02" ? "claude-opus-5" : "claude-opus-5-5") });
    await expect(runLive({ provider: "anthropic", env: { DIELINEBENCH_ANTHROPIC_API_KEY: SECRET }, transport: f.transport, store, log: quiet })).rejects.toThrow(ModelMismatchError);
    expect(f.calls.length).toBe(2);
    const id = store.primaryRuns().anthropic!;
    const m = JSON.parse(fs.readFileSync(path.join(store.runDir(id), "run-manifest.json"), "utf8"));
    expect(m.status).toBe("stopped");
  });

  it("records malformed provider and model responses as-is and grades them invalid", async () => {
    const store = tmpStore();
    const f = fakeAnthropic((v) => (v === "DB-P03" ? "I think A and B are on the same panel." : goldText(v)), { raw: (v) => (v === "DB-P01" ? "<html>gateway hiccup</html>" : null) });
    const r = await runLive({ provider: "anthropic", env: { DIELINEBENCH_ANTHROPIC_API_KEY: SECRET }, transport: f.transport, store, log: quiet });
    expect(r.status).toBe("complete");
    const arts = [...store.recorded(r.runId).values()].map((x) => JSON.parse(fs.readFileSync(x, "utf8")));
    const p01 = arts.find((a) => a.caseId === "DB-P01");
    expect(p01.rawResponse.json).toBe(false);
    expect(p01.modelMatchesRequest).toBe(null);
    expect(fs.readFileSync(path.join(store.runDir(r.runId), p01.rawResponse.file), "utf8")).toBe("<html>gateway hiccup</html>");
    expect(p01.grade.responseStatus).toBe("malformed");
    const p03 = arts.find((a) => a.caseId === "DB-P03");
    expect([p03.grade.responseStatus, p03.grade.counts.invalid]).toEqual(["malformed", 5]);
  });

  it("retries transient failures without a model response, and stops on other errors", async () => {
    const store = tmpStore();
    let n = 0;
    const base = fakeAnthropic(goldText);
    const flaky: Transport = async (url, init) => (n++ === 0 ? { status: 429, headers: {}, body: Buffer.from("rate limited") } : base.transport(url, init));
    const r = await runLive({ provider: "anthropic", env: { DIELINEBENCH_ANTHROPIC_API_KEY: SECRET }, transport: flaky, store, log: quiet, sleep: noSleep });
    expect(r.status).toBe("complete");
    expect(fs.readdirSync(path.join(store.runDir(r.runId), "attempts"))).toEqual(["01-DB-P01-attempt1.json"]);

    const store2 = tmpStore();
    const bad: Transport = async () => ({ status: 400, headers: {}, body: Buffer.from('{"error":"invalid field"}') });
    const s = await runLive({ provider: "google", env: { DIELINEBENCH_GEMINI_API_KEY: SECRET }, transport: bad, store: store2, log: quiet });
    expect(s.status).toBe("stopped");
    expect(store2.primaryRuns().google).toBeUndefined();
    expect(store2.recorded(s.runId).size).toBe(0);
  });
});

describe("Gate 3 report", () => {
  it("builds the report from recorded primary runs only", async () => {
    const store = tmpStore();
    expect(buildReport(store, "x")).toMatch(/No primary run has been recorded yet/);
    const f = fakeAnthropic((v) => (v === "DB-P05" ? JSON.stringify({ ...loadGold(v).expectedResponse, B: ["cut"] }) : goldText(v)));
    await runLive({ provider: "anthropic", env: { DIELINEBENCH_ANTHROPIC_API_KEY: SECRET }, transport: f.transport, store, log: quiet });
    const md = buildReport(store, "2534b4df");
    expect(md).toMatch(/Complete Case Rate \(5 cases, equal weight\) \| 80\.0%/);
    expect(md).toMatch(/\| DB-P05 \| `B\.cut\+off_material` \| incorrect/);
    expect(md).toMatch(/Strict Format Compliance \(diagnostic only\)/);
    expect(md).not.toMatch(/cannot understand packaging/);
  });
});

describe("Gate 3 metrics", () => {
  const g = (v: string, ans: unknown) => gradeResponse(v, loadGold(v), JSON.stringify(ans));
  it("weights the five canonical cases equally (macro), with micro as a diagnostic", () => {
    const grades = ["DB-P01", "DB-P02", "DB-P03", "DB-P04"].map((v) => g(v, loadGold(v).expectedResponse));
    grades.push(g("DB-P05", {}));
    const m = canonicalMetrics(grades);
    expect(m.completeCaseRate).toBe(0.8);
    expect(m.macroRequirementAccuracy).toBeCloseTo(0.8);
    expect(m.microRequirementAccuracy).toBeCloseTo(20 / 41);
    expect(m.perCase.map((p) => p.requirementAccuracy)).toEqual([1, 1, 1, 1, 0]);
  });
  it("scores counterfactual pairs: followed, correct flip, stability, consistency", () => {
    const base = loadGold("DB-P02").expectedResponse;
    const cf = loadGold("DB-P02-CF1").expectedResponse;
    const right = scorePair(g("DB-P02", base), g("DB-P02-CF1", cf), ["A"]);
    expect([right.followed, right.correctFlip, right.stability, right.pairConsistent]).toEqual([1, 1, 1, true]);
    // Same answer to both images: ignores the moved mark.
    const stuck = scorePair(g("DB-P02", base), g("DB-P02-CF1", base), ["A"]);
    expect([stuck.followed, stuck.correctFlip, stuck.stability, stuck.pairConsistent]).toEqual([0, 0, 1, false]);
    expect(stuck.counterfactualAccuracy).toBe(0.75);
    // Changes an answer that should not change.
    const drift = scorePair(g("DB-P02", base), g("DB-P02-CF1", { ...cf, D: "crease" }), ["A"]);
    expect([drift.correctFlip, drift.stability, drift.pairConsistent]).toEqual([1, 2 / 3, false]);
  });
});
