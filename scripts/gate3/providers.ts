/**
 * Provider adapters for Gate 3. Raw HTTPS (no SDKs): the raw response bytes must be kept
 * byte-for-byte, and the exact request body must be auditable before anything is sent.
 *
 * Every adapter sends the same user-visible task: one user turn holding the frozen image,
 * then the frozen prompt text, with no system prompt, no history, no added text and no
 * tools. Only the provider's wrapper differs (documented in docs/gate-3-plan.md).
 * Requested model ids are exact; a response from any other model is refused, never substituted.
 */
import type { Envelope } from "./frozen";

export type ProviderId = "anthropic" | "openai" | "google";

export interface ParsedResponse {
  /** The model's visible text answer (thinking/reasoning content is never requested or kept as answer text). */
  text: string;
  resolvedModel: string | null;
  responseId: string | null;
  finish: string | null;
  usage: Record<string, unknown> | null;
}

export interface ProviderSpec {
  id: ProviderId;
  displayName: string;
  /** Exact API model identifier requested. */
  model: string;
  /** Environment variable holding the key. Namespaced so it never changes how Claude Code itself authenticates. */
  envVar: string;
  endpoint: string;
  /** Everything about the configuration that is recorded with each run. */
  config: Record<string, unknown>;
  /** Response headers worth keeping (request ids only; nothing else is stored). */
  requestIdHeaders: string[];
  /** Headers without the credential, recorded as they are sent. */
  publicHeaders: Record<string, string>;
  /** The credential header, built only at send time and never recorded. */
  authHeaders: (key: string) => Record<string, string>;
  body: (e: Envelope) => Record<string, unknown>;
  parse: (json: unknown) => ParsedResponse;
}

const MAX_OUTPUT_TOKENS = 32000;
const b64 = (e: Envelope) => e.image.toString("base64");
const asObj = (v: unknown) => (v && typeof v === "object" ? (v as Record<string, unknown>) : {});
const str = (v: unknown) => (typeof v === "string" ? v : null);

export const PROVIDERS: Record<ProviderId, ProviderSpec> = {
  anthropic: {
    id: "anthropic",
    displayName: "Anthropic Claude Opus 5.5",
    model: "claude-opus-5-5",
    envVar: "DIELINEBENCH_ANTHROPIC_API_KEY",
    endpoint: "https://api.anthropic.com/v1/messages",
    config: {
      api: "Messages API, anthropic-version 2026-10-21, non-streaming",
      temperature: "not settable: Claude Opus 5.5 rejects temperature/top_p/top_k (400); provider default sampling",
      topP: "not settable (see temperature)",
      reasoning: "adaptive thinking is always on for this model and cannot be disabled; thinking parameter omitted; thinking display left at its default (omitted), so no reasoning text is requested or returned",
      effort: "high",
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      maxOutputTokensNote: "max_tokens caps thinking and visible output together",
      imageResolution: "not exposed; PNG sent at native size (largest frozen image 1311x1332 px)",
      refusalFallbacks: "not enabled: a server-side fallback would answer with a different model",
      system: "none",
    },
    requestIdHeaders: ["request-id"],
    publicHeaders: { "content-type": "application/json", "anthropic-version": "2026-10-21" },
    authHeaders: (key) => ({ "x-api-key": key }),
    body: (e) => ({
      model: "claude-opus-5-5",
      max_tokens: MAX_OUTPUT_TOKENS,
      output_config: { effort: "high" },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: e.imageMediaType, data: b64(e) } },
            { type: "text", text: e.promptText },
          ],
        },
      ],
    }),
    parse: (json) => {
      const j = asObj(json);
      const content = Array.isArray(j.content) ? (j.content as Record<string, unknown>[]) : [];
      return {
        text: content.filter((b) => b.type === "text").map((b) => String(b.text ?? "")).join(""),
        resolvedModel: str(j.model),
        responseId: str(j.id),
        finish: str(j.stop_reason),
        usage: j.usage ? asObj(j.usage) : null,
      };
    },
  },
  openai: {
    id: "openai",
    displayName: "OpenAI GPT-5.6 Sol",
    model: "gpt-5.6-sol",
    envVar: "DIELINEBENCH_OPENAI_API_KEY",
    endpoint: "https://api.openai.com/v1/responses",
    config: {
      api: "Responses API, non-streaming, store: false (no server-side conversation state)",
      temperature: "not sent: not documented as supported for GPT-5.6 Sol with reasoning; provider default sampling",
      topP: "not sent",
      reasoning: "reasoning.effort high; no reasoning summary requested",
      effort: "high",
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      maxOutputTokensNote: "max_output_tokens caps reasoning and visible output together",
      imageResolution: "input_image detail \"original\" (full resolution, as documented for GPT-5.6)",
      system: "none (no instructions field)",
    },
    requestIdHeaders: ["x-request-id"],
    publicHeaders: { "content-type": "application/json" },
    authHeaders: (key) => ({ authorization: `Bearer ${key}` }),
    body: (e) => ({
      model: "gpt-5.6-sol",
      input: [
        {
          role: "user",
          content: [
            { type: "input_image", image_url: `data:${e.imageMediaType};base64,${b64(e)}`, detail: "original" },
            { type: "input_text", text: e.promptText },
          ],
        },
      ],
      reasoning: { effort: "high" },
      max_output_tokens: MAX_OUTPUT_TOKENS,
      store: false,
    }),
    parse: (json) => {
      const j = asObj(json);
      const output = Array.isArray(j.output) ? (j.output as Record<string, unknown>[]) : [];
      const text = output
        .filter((o) => o.type === "message")
        .flatMap((o) => (Array.isArray(o.content) ? (o.content as Record<string, unknown>[]) : []))
        .filter((c) => c.type === "output_text")
        .map((c) => String(c.text ?? ""))
        .join("");
      const incomplete = asObj(j.incomplete_details).reason;
      return { text, resolvedModel: str(j.model), responseId: str(j.id), finish: str(incomplete) ?? str(j.status), usage: j.usage ? asObj(j.usage) : null };
    },
  },
  google: {
    id: "google",
    displayName: "Google Gemini 4 Argon",
    model: "gemini-4-argon",
    envVar: "DIELINEBENCH_GEMINI_API_KEY",
    endpoint: "https://generativelanguage.googleapis.com/v1beta/models/gemini-4-argon:generateContent",
    config: {
      api: "Gemini API generateContent (v1beta), non-streaming",
      temperature: "not sent: Google says sampling parameters are ignored for Gemini 4 Argon; provider default",
      topP: "not sent (ignored by this model)",
      reasoning: "thinkingConfig.thinkingLevel high (the highest documented level); includeThoughts false, so no thought summaries are requested",
      effort: "high",
      maxOutputTokens: MAX_OUTPUT_TOKENS,
      maxOutputTokensNote: "maxOutputTokens as documented; thinking-token accounting follows the provider",
      imageResolution: "per-part mediaResolution.level MEDIA_RESOLUTION_HIGH",
      system: "none (no systemInstruction)",
    },
    requestIdHeaders: [],
    publicHeaders: { "content-type": "application/json" },
    authHeaders: (key) => ({ "x-goog-api-key": key }),
    body: (e) => ({
      contents: [
        {
          role: "user",
          parts: [{ inlineData: { mimeType: e.imageMediaType, data: b64(e) }, mediaResolution: { level: "MEDIA_RESOLUTION_HIGH" } }, { text: e.promptText }],
        },
      ],
      generationConfig: { maxOutputTokens: MAX_OUTPUT_TOKENS, thinkingConfig: { thinkingLevel: "high", includeThoughts: false } },
    }),
    parse: (json) => {
      const j = asObj(json);
      const cand = Array.isArray(j.candidates) ? asObj(j.candidates[0]) : {};
      const parts = Array.isArray(asObj(cand.content).parts) ? (asObj(cand.content).parts as Record<string, unknown>[]) : [];
      return {
        text: parts.filter((p) => p.thought !== true && typeof p.text === "string").map((p) => p.text as string).join(""),
        resolvedModel: str(j.modelVersion),
        responseId: str(j.responseId),
        finish: str(cand.finishReason),
        usage: j.usageMetadata ? asObj(j.usageMetadata) : null,
      };
    },
  },
};

/**
 * Same model: the exact id, or a dated/numbered snapshot of it (`-2026-10-01`, `-20261001`, `-001`).
 * Anything else, including a differently named tier such as `-fast`, counts as a substitution.
 */
export function modelMatches(requested: string, resolved: string | null): boolean {
  if (!resolved) return false;
  if (resolved === requested) return true;
  return resolved.startsWith(`${requested}-`) && /^(\d{4}-\d{2}-\d{2}|\d{8}|\d{3})$/.test(resolved.slice(requested.length + 1));
}
