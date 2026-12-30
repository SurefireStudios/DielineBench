/**
 * Gate 3B (GPT-6 Astra supplemental) tests. No network: live-run tests inject a fake transport
 * and a temporary results directory. Nothing here touches benchmark/results.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { gradeResponse } from "../scripts/gate2/grader";
import { ModelMismatchError, planRequests, type Transport } from "../scripts/gate3/evaluate";
import { verifyGate3Freeze } from "../scripts/gate3/freeze";
import { FrozenInputError, loadEnvelopes } from "../scripts/gate3/frozen";
import { loadGold } from "../scripts/gate3/grading";
import { PROVIDERS } from "../scripts/gate3/providers";
import { RunStore } from "../scripts/gate3/store";
import { ASTRA } from "../scripts/gate3b/astra";
import { checkAllFrozen, runGate3b, type Gate3bFrozenCheck } from "../scripts/gate3b/evaluate";
import { buildGate3bReport, SATURATION_STATEMENT } from "../scripts/gate3b/report";

const SECRET = "sk-test-NEVER-STORE-ME-456";
const tmpStore = () => new RunStore(fs.mkdtempSync(path.join(os.tmpdir(), "gate3b-")));
const ORDER = loadEnvelopes().map((e) => e.variantId);
const quiet = () => {};
const goldText = (v: string) => JSON.stringify(loadGold(v).expectedResponse);
const env = { DIELINEBENCH_OPENAI_API_KEY: SECRET };

function fakeOpenAI(answer: (v: string) => string, model: (v: string) => string = () => "gpt-6-astra") {
  let i = 0;
  const calls: { headers: Record<string, string>; body: string }[] = [];
  const transport: Transport = async (_url, init) => {
    const v = ORDER[i++]!;
    calls.push({ headers: init.headers, body: init.body });
    const raw = JSON.stringify({ id: `resp_${v}`, model: model(v), status: "completed", output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: answer(v) }] }], usage: { input_tokens: 1400, output_tokens: 3000 } });
    return { status: 200, headers: { "x-request-id": `req_${v}` }, body: Buffer.from(raw, "utf8") };
  };
  return { transport, calls };
}

describe("Gate 3B GPT-6 Astra", () => {
  it("sends the frozen Gate 3 OpenAI request with only model, effort and output cap changed", () => {
    const envs = loadEnvelopes();
    for (const r of planRequests(ASTRA, envs)) expect(r.audit.problems, r.variantId).toEqual([]);
    for (const e of envs) {
      const a = ASTRA.body(e);
      const b = PROVIDERS.openai.body(e);
      expect(a).toEqual({ ...b, model: "gpt-6-astra", reasoning: { effort: "max" }, max_output_tokens: 128000 });
      expect(Object.keys(a)).not.toContain("instructions");
    }
    expect(PROVIDERS.openai.model).toBe("gpt-5.6-sol");
  });

  it("verifies the Gate 1, Gate 2 and Gate 3 results freezes", () => {
    const f = checkAllFrozen();
    expect(f.gate2.match).toBe(78);
    expect(f.gate3.match).toBe(f.gate3.total);
    expect(verifyGate3Freeze()!.mismatches).toEqual([]);
  });

  it("runs into its own results directory, grades with the frozen grader and never stores the key", async () => {
    const store = tmpStore();
    const f = fakeOpenAI(goldText);
    const frozen = checkAllFrozen();
    const r = await runGate3b({ env, transport: f.transport, store, log: quiet, frozenCheck: () => frozen });
    expect(r.status).toBe("complete");
    expect(r.runId).toMatch(/^RUN-gate3b-pilot5-openai-gpt-6-astra-\d{8}T\d{6}Z$/);
    expect(f.calls.length).toBe(11);
    expect(JSON.parse(f.calls[0]!.body).reasoning).toEqual({ effort: "max" });
    expect(store.primaryRuns()).toEqual({ openai: r.runId });
    const dir = store.runDir(r.runId);
    const run = JSON.parse(fs.readFileSync(path.join(dir, "run.json"), "utf8"));
    expect(run.gate3FreezeSha256).toBe(frozen.gate3.sha256);
    const manifest = JSON.parse(fs.readFileSync(path.join(dir, "run-manifest.json"), "utf8"));
    for (const a of manifest.artifacts) {
      const art = JSON.parse(fs.readFileSync(path.join(dir, a.file), "utf8"));
      expect(art.grade).toEqual(gradeResponse(a.variantId, loadGold(a.variantId), art.visibleText));
    }
    expect(manifest.metrics.canonical.completeCaseRate).toBe(1);
    const all = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((x) => (x.isDirectory() ? all(path.join(d, x.name)) : [path.join(d, x.name)]));
    for (const file of all(store.resultsDir)) expect(fs.readFileSync(file, "utf8").includes(SECRET), file).toBe(false);
    const report = buildGate3bReport(store, { gate2: frozen.gate2.sha256, gate3: frozen.gate3.sha256 });
    expect(report).toContain("# Gate 3B — GPT-6 Astra Supplemental Frontier Check");
    expect(report).toContain(SATURATION_STATEMENT);
  });

  it("does not claim saturation when a requirement fails", async () => {
    const store = tmpStore();
    const r = await runGate3b({ env, transport: fakeOpenAI((v) => (v === "DB-P03" ? "{}" : goldText(v))).transport, store, log: quiet, frozenCheck: checkAllFrozen });
    expect(r.status).toBe("complete");
    const report = buildGate3bReport(store, { gate2: "x", gate3: "y" });
    expect(report).not.toContain(SATURATION_STATEMENT);
    expect(report).toContain("| DB-P03 |");
  });

  it("stops on a different model and refuses on a changed freeze, before any request", async () => {
    const f = fakeOpenAI(goldText, () => "gpt-6-astra-mini");
    await expect(runGate3b({ env, transport: f.transport, store: tmpStore(), log: quiet, frozenCheck: checkAllFrozen })).rejects.toThrow(ModelMismatchError);
    expect(f.calls.length).toBe(1);
    const g = fakeOpenAI(goldText);
    const changed = (): Gate3bFrozenCheck => {
      throw new FrozenInputError("changed");
    };
    await expect(runGate3b({ env, transport: g.transport, store: tmpStore(), log: quiet, frozenCheck: changed })).rejects.toThrow(FrozenInputError);
    expect(g.calls.length).toBe(0);
  });
});
