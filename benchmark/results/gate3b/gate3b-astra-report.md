# Gate 3B — GPT-6 Astra Supplemental Frontier Check

**Chronology.** This check ran after the original three-model Gate 3 evaluation (Claude Opus 5.5, GPT-5.6 Sol, Gemini 4 Argon) was completed and frozen in `benchmark/results/gate3-freeze.json` (sha256 `84f82c0dd353b2ed1accb267e897eb4d54ce812e19a3dc76c465251ad2133bd1`). It is a separate, supplemental run. It is not part of the original primary experiment, and it is not merged into the original report.

**Inputs.** Frozen Pilot-5 (`benchmark/pilot5/pilot5-freeze.json`, sha256 `2534b4dfb046ae909df11883de2c9476bec91ba310d4d59a42977c79ab851a46`): the same five canonical prompts and images, then the same six counterfactuals, the same frozen grader and gold answers, and the same metric definitions (`docs/gate-3-plan.md`). Protocol and settings: `docs/gate-3b-plan.md`.

## Model and configuration

- Run: `RUN-gate3b-pilot5-openai-gpt-6-astra-20261102T201835Z` (complete, 11/11 responses)
- Requested model: `gpt-6-astra`; resolved: `gpt-6-astra`
- api: Responses API, non-streaming, store: false (no server-side conversation state); temperature: not sent: not documented for GPT-6 Astra with reasoning; provider default sampling; topP: not sent; reasoning: reasoning.effort max (highest documented level for gpt-6-astra); no reasoning summary requested; effort: max; maxOutputTokens: 128000; maxOutputTokensNote: documented maximum for gpt-6-astra; caps reasoning and visible output together; imageResolution: input_image detail "original" (documented for gpt-6-astra as preserving the image's dimensions); system: none (no instructions field); transport: node:https, 60 min timeout, no response-header timeout

## Canonical Pilot-5

| Metric | GPT-6 Astra |
|---|---|
| Complete Case Rate (5 cases, equal weight) | 100.0% |
| Macro Requirement Accuracy | 100.0% |
| Micro Requirement Accuracy (secondary) | 100.0% (41/41) |
| False Finding Rate | 0.0% |
| Miss Rate | 0.0% |
| Strict Format Compliance (diagnostic only) | 100.0% |

| Case | Result |
|---|---|
| DB-P01 | 4/4 ✓ |
| DB-P02 | 4/4 ✓ |
| DB-P03 | 5/5 ✓ |
| DB-P04 | 7/7 ✓ |
| DB-P05 | 21/21 ✓ |

## Placement counterfactual sensitivity

Pair consistency 100.0%, mean followed 100.0%, mean correct flip 100.0%, mean stability 100.0%; counterfactual cases: complete 100.0%, macro accuracy 100.0%.

| Pair | Changed units | Followed | Correct flip | Stability | Consistent | CF accuracy |
|---|---|---|---|---|---|---|
| DB-P01 → DB-P01-CF1 | X | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P02 → DB-P02-CF1 | A | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P02 → DB-P02-CF2 | D | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P03 → DB-P03-CF1 | C-D | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P04 → DB-P04-CF1 | E-G | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P05 → DB-P05-CF1 | C.crease | 100.0% | 100.0% | 100.0% | yes | 100.0% |

## Latency and tokens

| Variant | Latency (ms) | Usage | Finish |
|---|---|---|---|
| DB-P01 | 4926 | `{"input_tokens":1306,"input_tokens_details":{"cache_write_tokens":1303,"cached_tokens":0},"output_tokens":90,"output_tokens_details":{"reasoning_tokens":66},"total_tokens":1396}` | completed |
| DB-P02 | 5729 | `{"input_tokens":1413,"input_tokens_details":{"cache_write_tokens":1410,"cached_tokens":0},"output_tokens":218,"output_tokens_details":{"reasoning_tokens":187},"total_tokens":1631}` | completed |
| DB-P03 | 40538 | `{"input_tokens":2284,"input_tokens_details":{"cache_write_tokens":2281,"cached_tokens":0},"output_tokens":1410,"output_tokens_details":{"reasoning_tokens":1369},"total_tokens":3694}` | completed |
| DB-P04 | 12116 | `{"input_tokens":1921,"input_tokens_details":{"cache_write_tokens":1918,"cached_tokens":0},"output_tokens":415,"output_tokens_details":{"reasoning_tokens":373},"total_tokens":2336}` | completed |
| DB-P05 | 12555 | `{"input_tokens":2410,"input_tokens_details":{"cache_write_tokens":2407,"cached_tokens":0},"output_tokens":440,"output_tokens_details":{"reasoning_tokens":390},"total_tokens":2850}` | completed |
| DB-P01-CF1 | 4361 | `{"input_tokens":1306,"input_tokens_details":{"cache_write_tokens":1303,"cached_tokens":0},"output_tokens":90,"output_tokens_details":{"reasoning_tokens":59},"total_tokens":1396}` | completed |
| DB-P02-CF1 | 4689 | `{"input_tokens":1413,"input_tokens_details":{"cache_write_tokens":1410,"cached_tokens":0},"output_tokens":167,"output_tokens_details":{"reasoning_tokens":142},"total_tokens":1580}` | completed |
| DB-P02-CF2 | 4866 | `{"input_tokens":1413,"input_tokens_details":{"cache_write_tokens":1410,"cached_tokens":0},"output_tokens":179,"output_tokens_details":{"reasoning_tokens":156},"total_tokens":1592}` | completed |
| DB-P03-CF1 | 80860 | `{"input_tokens":2284,"input_tokens_details":{"cache_write_tokens":2281,"cached_tokens":0},"output_tokens":2597,"output_tokens_details":{"reasoning_tokens":2565},"total_tokens":4881}` | completed |
| DB-P04-CF1 | 8224 | `{"input_tokens":1921,"input_tokens_details":{"cache_write_tokens":1918,"cached_tokens":0},"output_tokens":307,"output_tokens_details":{"reasoning_tokens":265},"total_tokens":2228}` | completed |
| DB-P05-CF1 | 7527 | `{"input_tokens":2410,"input_tokens_details":{"cache_write_tokens":2407,"cached_tokens":0},"output_tokens":361,"output_tokens_details":{"reasoning_tokens":309},"total_tokens":2771}` | completed |

Failed attempts logged before a model response (infrastructure, not scored): 0.

## Every failed requirement

None.

## Raw responses

- DB-P01: `benchmark/results/gate3b/runs/RUN-gate3b-pilot5-openai-gpt-6-astra-20261102T201835Z/raw/01-DB-P01.response.raw` (sha256 `5ac48ee2f17a0ef670a3853340b46ba9cf28b65fe75186a5cb34e7803b41225d`)
- DB-P02: `benchmark/results/gate3b/runs/RUN-gate3b-pilot5-openai-gpt-6-astra-20261102T201835Z/raw/02-DB-P02.response.raw` (sha256 `145b8a127b9332f64661c190401bb49e15c82268669f12b7538cf4ddbba92041`)
- DB-P03: `benchmark/results/gate3b/runs/RUN-gate3b-pilot5-openai-gpt-6-astra-20261102T201835Z/raw/03-DB-P03.response.raw` (sha256 `1d03a9be698d658c3945af73d7b46a2cd265afb6684e72e9b2e416a49715291a`)
- DB-P04: `benchmark/results/gate3b/runs/RUN-gate3b-pilot5-openai-gpt-6-astra-20261102T201835Z/raw/04-DB-P04.response.raw` (sha256 `72ed485d9f70585bbb6609b381813ce2f773954c0d6c61d7a6a23c60f4db5154`)
- DB-P05: `benchmark/results/gate3b/runs/RUN-gate3b-pilot5-openai-gpt-6-astra-20261102T201835Z/raw/05-DB-P05.response.raw` (sha256 `5a567d3d2002cd415661187adc64c8090839a993c42f98efe34d8b8e02def2bc`)
- DB-P01-CF1: `benchmark/results/gate3b/runs/RUN-gate3b-pilot5-openai-gpt-6-astra-20261102T201835Z/raw/06-DB-P01-CF1.response.raw` (sha256 `e9d907097c2f39959adc586bfb33ba1cf5b0d579d7a053192df5f4776f550ed0`)
- DB-P02-CF1: `benchmark/results/gate3b/runs/RUN-gate3b-pilot5-openai-gpt-6-astra-20261102T201835Z/raw/07-DB-P02-CF1.response.raw` (sha256 `cb42ade4ba09e504b4d73f8ae0b0e32cf3acfbadf3506ba05696702d6bc5c9fb`)
- DB-P02-CF2: `benchmark/results/gate3b/runs/RUN-gate3b-pilot5-openai-gpt-6-astra-20261102T201835Z/raw/08-DB-P02-CF2.response.raw` (sha256 `9880d8a44eb26d099b63e25be7f14964250baff36cd2ab63bb3b094c363fb86d`)
- DB-P03-CF1: `benchmark/results/gate3b/runs/RUN-gate3b-pilot5-openai-gpt-6-astra-20261102T201835Z/raw/09-DB-P03-CF1.response.raw` (sha256 `a529476eb9f765dbeeac82492072f0ac78d43f344a54ad0856aba18c390ed806`)
- DB-P04-CF1: `benchmark/results/gate3b/runs/RUN-gate3b-pilot5-openai-gpt-6-astra-20261102T201835Z/raw/10-DB-P04-CF1.response.raw` (sha256 `5a2c325695906cd711cfa33872a96010cc8ab98bf3ef92eca1b31af0fe37f4d8`)
- DB-P05-CF1: `benchmark/results/gate3b/runs/RUN-gate3b-pilot5-openai-gpt-6-astra-20261102T201835Z/raw/11-DB-P05-CF1.response.raw` (sha256 `d11f46190f44c6c8d7378ef06eee57e02a45172c7ae4b7a4d7319cdc119950d4`)

## Interpretation

Pilot-5 is saturated across all tested frontier models. It validates the evaluation pipeline and demonstrates that the tested 2D structural-reading tasks are within current frontier capability, but it does not expose a frontier failure.

