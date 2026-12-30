# Gate 3 plan: frontier model evaluation of the frozen Pilot-5

Status: **harness built and dry-run verified. No live request has been made.** Live calls wait for explicit owner approval.

This document fixes the run protocol and every metric **before any model output exists**. Its sha256 is recorded in every run's `run.json`, and a run cannot be resumed if this document changes.

## Frozen inputs

**Before every command** (dry run, each live run, report):
- the Gate 1 freeze must verify 19/19 and have hash `eb0faa4c…c242`;
- the Gate 2 freeze must verify 78/78 and have hash `2534b4dfb046ae909df11883de2c9476bec91ba310d4d59a42977c79ab851a46`.

Otherwise the command refuses.

**What goes into a request.** The request side reads only each variant's `model/prompt.txt` and `model/image.png`. Each file is re-hashed against the Gate 2 freeze. Grading reads `grader/gold.json` separately, also hash-checked, and never builds a request.

**Request audit.** Each request body is audited before sending:
- the frozen prompt appears exactly once;
- the frozen image appears exactly once;
- every other string is a short protocol identifier;
- no grading or provenance marker appears (case ids, design ids, panel/line/piece ids, "gold", "evidence", "counterfactual", "requirements", hashes).

## Evaluated models and configuration

| Provider | Model (requested, exact) | API | Reasoning | Sampling | Max output | Image |
|---|---|---|---|---|---|---|
| Anthropic | `claude-opus-5-5` | Messages, `anthropic-version: 2026-10-21` | adaptive thinking (always on for this model), `output_config.effort: high`; thinking display left at default (omitted) | not settable: the model rejects `temperature`/`top_p` | `max_tokens` 32000 (thinking + text) | base64 PNG, native size |
| OpenAI | `gpt-5.6-sol` | Responses, `store: false` | `reasoning.effort: high`; no summary requested | not sent (not documented as supported with reasoning) | `max_output_tokens` 32000 | `input_image`, `detail: "original"` |
| Google | `gemini-4-argon` | `generateContent` v1beta | `thinkingConfig.thinkingLevel: high` (highest documented); `includeThoughts: false` | not sent (documented as ignored) | `maxOutputTokens` 32000 | inline PNG, per-part `mediaResolution.level: MEDIA_RESOLUTION_HIGH` |

**Same user-visible task for every model.** One user turn: the frozen image, then the frozen prompt text. There is no system prompt, no prior history, no tools and no added words. The wrappers differ only as each API requires. No chain-of-thought is requested; only the visible answer is graded.

**Not enabled: Anthropic's refusal fallback.** It would answer with a different model.

**Credentials** come only from `DIELINEBENCH_ANTHROPIC_API_KEY`, `DIELINEBENCH_OPENAI_API_KEY` and `DIELINEBENCH_GEMINI_API_KEY`.
- These names are namespaced so they never change how Claude Code itself authenticates. Claude Code reads `ANTHROPIC_API_KEY`, which is deliberately not used.
- Keys are never printed, stored, or written into artifacts. Only non-secret headers are recorded.

**Model identity.** A response whose reported model is neither the requested id nor a dated or numbered snapshot of it stops that provider's run. Nothing is substituted.

**Unverified wire details** (taken from provider documentation; never sent yet):
- OpenAI `detail: "original"`;
- Gemini per-part `mediaResolution`;
- Gemini `thinkingLevel` value casing.

A rejected request (HTTP 4xx) produces no model output and stops that provider for a decision. A corrected configuration would be a new, documented run definition.

## Run protocol

1. **Run order.** One primary run per provider:
   - DB-P01 to DB-P05;
   - then DB-P01-CF1, DB-P02-CF1, DB-P02-CF2, DB-P03-CF1, DB-P04-CF1, DB-P05-CF1.

   Each variant gets one request, a fresh API request with no history.
2. **Every HTTP 200 is a model response.**
   - Its raw bytes are stored exactly as received and hashed.
   - It is graded immediately by the frozen grader (`dielinebench.pilot5.grader/2`, including its frozen JSON extraction), with no manual correction.
   - It is never re-requested, whatever it contains: malformed, refusal or truncated.
3. **Failures without a model response.**
   - Network errors, 408, 429 and 5xx are retried up to 3 times (after 15 s, 60 s and 180 s), and every attempt is logged.
   - Any other HTTP status stops the provider.
4. **Primary run.**
   - A run becomes its provider's primary run when its first model response is recorded (`benchmark/results/primary-runs.json`). That entry is never replaced.
   - An unfinished primary run may resume only if its run definition (configuration, harness code, this document, frozen hashes) is unchanged. Resuming continues only the variants that have no response yet.
   - A completed primary run can never be re-run or extended.
5. **Storage.** All artifacts are created write-once:
   - `run.json`;
   - `raw/*.response.raw`;
   - `requests/*.json`;
   - `attempts/*.json`;
   - `run-manifest.json`, with the hashes of every artifact and raw response.
6. **Repetitions.** None in this primary run. A bounded repeat study needs a separate decision.
7. **Benchmark defects.** If a genuine benchmark defect appears, stop and record it. Pilot-5 is never edited inside Gate 3.

## Metrics (defined before outputs)

### Canonical Pilot-5 (five cases)

| Metric | Definition | Role |
|---|---|---|
| Complete Case Rate | cases with every graded unit correct ÷ 5; each case weighted equally | headline |
| Macro Requirement Accuracy | requirement accuracy within each case, averaged over the five cases with equal weight | headline |
| Micro Requirement Accuracy | correct units ÷ 41, pooled | secondary diagnostic only (P05 holds 21 of 41) |
| Per-case results | P01–P05, individually | always reported |
| False Finding Rate | finding conditions asserted that are not true ÷ all conditions that are not true. Shared P05 units (`B.cut+off_material`, `F.cut+off_material`) count once. | diagnostic |
| Miss Rate | true conditions not asserted (missing or invalid included) ÷ all true conditions | diagnostic |
| Strict Format Compliance | replies consisting solely of the JSON object | diagnostic only, never mixed into accuracy |

### Placement counterfactual sensitivity

These are computed for each of the six canonical/counterfactual pairs: the same structure and prompt, with one mark moved.

**Units.**
- **Changed units D:** graded units whose frozen gold answer differs between the two (the manifest's `answersThatFlip`).
- **Unchanged units S:** all other units.

**Per-pair measures.**
- **Followed:** share of D where the model's answer differs between the two images.
- **Correct flip:** share of D answered correctly on both images.
- **Stability:** share of S where the model gives the same valid answer on both images.
- **Pair consistent:** correct flip = 100% and stability = 100%.
- **Counterfactual accuracy:** the frozen grader's requirement accuracy (and completeness) on the counterfactual case alone.

**Aggregates.**
- Pair consistency rate, and the means of followed, correct flip and stability, over the six pairs.
- Counterfactual Complete Case Rate and Macro Requirement Accuracy over the six counterfactual cases, each weighted equally.

**Missing or invalid answers** never count as changed, unchanged or correct.

## Report

`pnpm gate3:report` writes `benchmark/results/gate3-pilot5-report.md`. It includes:
- the frozen hash, the models and their configurations;
- the canonical per-case table, macro and micro accuracy, Complete Case Rate, false findings and misses;
- strict-format compliance, reported separately;
- counterfactual sensitivity;
- latency and tokens;
- every failed frozen unit;
- paths to the raw responses.

Interpretation stays at "on this frozen Pilot-5, model X got these specific requirements right or wrong". The SPD082 3D feasibility track is not part of these results.
