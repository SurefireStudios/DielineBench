# Gate 3 · Gemini infrastructure note

This note records two infrastructure events on the Gemini API during Gate 3, taken from the attempt logs (`attempts/*.json`) of each run. Neither event is a reasoning failure. The attempt logs produced no model output, and none of it was graded.

## 1. Aborted run with no model output: `RUN-gate3-pilot5-google-20261102T191803Z`

**What the logs show:** four attempts for the first variant, DB-P01, each returning **HTTP 429 `RESOURCE_EXHAUSTED`**.

**Cause:** the API key's project was on the Gemini Free Tier, where `gemini-4-argon` has a quota of 0. The error text names `generate_content_free_tier_requests, limit: 0`.

**How the harness handled it:**
- It retried after 15 s, 60 s and 180 s, under the transient-retry policy fixed in `docs/gate-3-plan.md`.
- It then stopped the run, so no request for DB-P02 or any later variant was sent.

**Status:**
- The run has **zero model responses**, so nothing was graded. It is excluded from model-quality scoring and was never registered as a primary run.
- It is kept unchanged, as a record.

**Correction to the owner's brief:** these four responses were HTTP **429** (quota exhausted), not 503.

## 2. Scored primary run: `RUN-gate3-pilot5-google-20261102T192754Z`

**When it ran:** after the owner enabled paid billing on the project.

**What the logs show:** **9 HTTP 503 `UNAVAILABLE`** responses ("This model is currently experiencing high demand"), each received before any model response for that variant:

| Variant | 503 attempts before the successful response |
|---|---|
| DB-P01 | 1 |
| DB-P02 | 3 |
| DB-P03 | 1 |
| DB-P01-CF1 | 1 |
| DB-P02-CF2 | 1 |
| DB-P03-CF1 | 1 |
| DB-P04-CF1 | 1 |

**How the harness handled them:**
- It retried each one under the same transient-retry policy. The policy existed before any run.
- No variant used up its retries.
- A 503 carries no model output, so nothing was graded from it.

**Result:** every variant then received exactly one HTTP 200 model response. That response is the only one recorded and graded for the variant: 11/11 answered, 41/41 canonical units correct.

**Status:** this run is the designated primary run for Google (`benchmark/results/primary-runs.json`).

## Accounting

| | HTTP 503 | HTTP 429 | Model responses | Scored |
|---|---|---|---|---|
| Aborted run `…191803Z` | 0 | 4 | 0 | no |
| Primary run `…192754Z` | 9 | 0 | 11 | yes |
| **All Gemini attempts** | **9** | **4** | **11** | |

- **13** transient failures are logged across all Gemini attempts: 9 × 503 in the scored run and 4 × 429 in the aborted run.
- No failure was a model error, and none affects the scored results.
- The Anthropic and OpenAI primary runs logged no failed attempts.
