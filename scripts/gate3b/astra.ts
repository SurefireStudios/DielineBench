/**
 * Gate 3B: the GPT-6 Astra request spec and a long-request HTTPS transport.
 * The spec is the frozen Gate 3 OpenAI adapter with only the documented differences
 * (docs/gate-3b-plan.md): model, reasoning effort and output cap. Response parsing is the Gate 3 one.
 */
import https from "node:https";
import type { Transport } from "../gate3/evaluate";
import { PROVIDERS, type ProviderSpec } from "../gate3/providers";

const MODEL = "gpt-6-astra";
const EFFORT = "max";
const MAX_OUTPUT_TOKENS = 128000;
const base = PROVIDERS.openai;

export const ASTRA: ProviderSpec = {
  ...base,
  displayName: "OpenAI GPT-6 Astra",
  model: MODEL,
  config: {
    ...base.config,
    temperature: "not sent: not documented for GPT-6 Astra with reasoning; provider default sampling",
    reasoning: `reasoning.effort ${EFFORT} (highest documented level for ${MODEL}); no reasoning summary requested`,
    effort: EFFORT,
    maxOutputTokens: MAX_OUTPUT_TOKENS,
    maxOutputTokensNote: "documented maximum for gpt-6-astra; caps reasoning and visible output together",
    imageResolution: "input_image detail \"original\" (documented for gpt-6-astra as preserving the image's dimensions)",
    transport: "node:https, 60 min timeout, no response-header timeout",
  },
  body: (e) => ({ ...base.body(e), model: MODEL, reasoning: { effort: EFFORT }, max_output_tokens: MAX_OUTPUT_TOKENS }),
};

const TIMEOUT_MS = 60 * 60 * 1000;

/** POST over node:https. Unlike fetch, it has no 300 s limit on waiting for response headers. */
export const httpsTransport: Transport = (url, init) =>
  new Promise((resolve, reject) => {
    const req = https.request(url, { method: init.method, headers: { ...init.headers, "content-length": Buffer.byteLength(init.body) }, timeout: TIMEOUT_MS }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c: Buffer) => chunks.push(c));
      res.on("end", () => {
        const headers: Record<string, string> = {};
        for (const [k, v] of Object.entries(res.headers)) if (v !== undefined) headers[k.toLowerCase()] = Array.isArray(v) ? v.join(", ") : v;
        resolve({ status: res.statusCode ?? 0, headers, body: Buffer.concat(chunks) });
      });
      res.on("error", reject);
    });
    req.on("timeout", () => req.destroy(new Error(`no response within ${TIMEOUT_MS / 60000} min`)));
    req.on("error", reject);
    req.end(init.body);
  });
