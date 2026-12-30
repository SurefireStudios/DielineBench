# Gate 4B — close-out

**Status:** complete on 2026-11-05. All four primary runs are complete and immutable, and the frozen set verifies (`pnpm gate4b:freeze --check`, 163/163).

This file closes Gate 4B. It does not edit the Gate 4B freeze or any run. Results are in `benchmark/gate4b/gate4b-results.md`, defects in `benchmark/gate4b/defects.md`, and the owner's decisions in `benchmark/gate4b/task-flags.json`.

## Runs

| Model | Run | Frozen grader | First-line reading (D2) |
|---|---|---|---|
| GPT-6 Astra | `RUN-gate4b-dev-astra-20261104T211813Z` | 44/47 | 44/47 |
| Claude Opus 5.5 | `RUN-gate4b-dev-anthropic-20261105T172637Z` | 5/47 | 41/47 |
| GPT-5.6 Sol | `RUN-gate4b-dev-openai-20261105T175256Z` | 42/47 | 42/47 |
| Gemini 4 Argon | `RUN-gate4b-dev-google-20261105T182154Z` | 46/47 | 46/47 |

The GPT-5.6 Sol run paused at 41/47 when the OpenAI credit balance ran out (HTTP 429 `insufficient_quota`). It resumed the same primary run once the owner added credits. The 4 failed attempts are kept in its `attempts/` folder.

## Interpretation (owner's text, 2026-11-05)

On 2026-11-05 the owner approved the "DielineBench First Results" Gate 4B interpretation section as written. Gate 4B is not revised or reinterpreted further unless the freeze audit finds a factual inconsistency. The clean view is recomputed from the runs and frozen with them in `benchmark/gate4b/clean-interpretation.{json,md}`.

The frozen raw scores stay exactly as the pre-registered grader produced them. They are read in light of two known issues:

- **D1.** The two SPD386B adjacency tasks are underdetermined by the flat dieline. They stay in the frozen record but are left out of clean interpretation.
- **D2.** The frozen grader rejects an answer given first and followed by an explanation. The first-line reading is used only for secondary analysis.

**Clean development results** (45 tasks, without D1):

| Model | Overall /45 | Physical-orientation family /29 (arrow 13 + appearance 16) | Valid adjacency /16 |
|---|---|---|---|
| Gemini 4 Argon | 45 | 29 | 16 |
| GPT-6 Astra | 44 | 28 | 16 |
| GPT-5.6 Sol | 41 | 25 | 16 |
| Claude Opus 5.5 (first-line) | 41 | 25 | 16 |

## Failing capability category (step 1 of "After Gate 4B")

**Physical orientation after folding:** working out which way directional artwork points once its panel is folded into place.

- It is the only clean category that separates the tested models.
- Claude Opus 5.5 and GPT-5.6 Sol each missed 3 of 13 arrow questions; five of those six misses are on SPD190.
- Only one of each model's three arrow misses was the arrow's flat-sheet direction.
- Valid adjacency is 16/16 for every model, so it does not separate them.

This is a development finding on three structures. It supports no general claim about models or packaging.

## Lessons carried into the held-out gate

1. **Gold invariance (from D1).** Before any held-out task is frozen, its gold must be identical across every valid folding of the structure. A task that fails this check is dropped, not repaired.
2. **Answer format (from D2).** The grader rule for answer-then-explanation replies is fixed before any model call, not decided afterwards.
3. **Ceiling.** Most of the development set is already solved by two models. Held-out effort goes into orientation after folding.
4. **Credits.** Check the provider balances before a live run. A stop on quota is safe, but it delays the run.

## Next (step 2 of "After Gate 4B")

The owner reviews this close-out and `docs/gate-5-plan.md`. Steps 3–5 (select untouched structures, establish their ground truth physically, build and freeze 5–10 held-out tasks) wait for the owner's approval.
