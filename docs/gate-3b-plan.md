# Gate 3B plan: GPT-6 Astra supplemental frontier check

This is a supplemental check, run **after** the original three-model Gate 3 evaluation was completed and frozen. Its results are recorded and reported separately. It does not change, extend or re-rank the original experiment.

This document was written before any GPT-6 Astra output existed. Its sha256 is recorded in the run's `run.json`.

## What is identical to Gate 3

| Fixed element | Source |
|---|---|
| The frozen inputs: five canonical prompts and images, then six counterfactual prompts and images, in the Gate 3 order | Gate 2 freeze `2534b4df…1a46`, verified before every command |
| Frozen grader and gold answers | `dielinebench.pilot5.grader/2`, via the unchanged `scripts/gate3/grading.ts` |
| Request audit | the unchanged `auditBody` from `scripts/gate3/evaluate.ts` |
| Metric definitions | `docs/gate-3-plan.md`, unchanged; computed by the unchanged `metricsFor` |
| Run policy | one primary request per variant; every HTTP 200 kept byte-for-byte and graded as-is, never re-requested; retries only for network errors, 408, 429 and 5xx (after 15 s, 60 s, 180 s); any other status stops the run; a response from another model stops the run |
| User-visible task | one user turn (frozen image, then frozen prompt text); no system prompt, no instructions field, no history, no tools, no added words; `store: false` |

**Before every command** the Gate 3B harness also verifies the Gate 1 freeze, the Gate 2 freeze and the Gate 3 results freeze (`benchmark/results/gate3-freeze.json`, sha256 `84f82c0dd353b2ed1accb267e897eb4d54ce812e19a3dc76c465251ad2133bd1`). It refuses to run on any mismatch.

## What differs, and why

| Setting | Gate 3 (GPT-5.6 Sol) | Gate 3B (GPT-6 Astra) | Reason |
|---|---|---|---|
| Model | `gpt-5.6-sol` | `gpt-6-astra` (exact; a dated snapshot of it is accepted, nothing else) | the owner's instruction |
| `reasoning.effort` | `high` | `max` (highest documented level for `gpt-6-astra`) | the owner's instruction |
| `max_output_tokens` | 32000 | 128000 (the documented maximum for `gpt-6-astra`) | At `max` effort, reasoning may exceed 32000 tokens. The cap is the model's maximum so that a truncated answer cannot be mistaken for a reasoning failure. |
| Image | `detail: "original"` | `detail: "original"` (documented as supported for `gpt-6-astra`) | unchanged |
| Transport timeout | 20 min via `fetch` | 60 min via `node:https`, with no 5-minute response-header limit | A `max`-effort request may think longer than `fetch`'s default 300 s header timeout. |

## Storage

Everything goes under `benchmark/results/gate3b/`:
- its own `primary-runs.json`;
- the run directory `runs/RUN-gate3b-pilot5-openai-gpt-6-astra-<timestamp>/`, with the same write-once layout as Gate 3.

Nothing under the original Gate 3 results is written.

## Report

`pnpm gate3b:report` writes `benchmark/results/gate3b/gate3b-astra-report.md`, titled "Gate 3B — GPT-6 Astra Supplemental Frontier Check". It uses the same metrics, and states where it sits in the timeline: after the Gate 3 freeze, separately from the original three models.

**Interpretation rule, fixed before the run.** If GPT-6 Astra also scores 100%, the report records:

> Pilot-5 is saturated across all tested frontier models. It validates the evaluation pipeline and demonstrates that the tested 2D structural-reading tasks are within current frontier capability, but it does not expose a frontier failure.

Otherwise, it lists exactly which frozen units failed, and nothing more general.
