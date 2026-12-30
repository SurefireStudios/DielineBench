# Gate 3 · Pilot-5 frontier model evaluation

Frozen benchmark: `benchmark/pilot5/pilot5-freeze.json`, sha256 `2534b4dfb046ae909df11883de2c9476bec91ba310d4d59a42977c79ab851a46`. One primary request per model and variant; the canonical cases ran before any counterfactual. Metric definitions: `docs/gate-3-plan.md` (fixed before any model output).

These are results on five frozen cases and six placement counterfactuals. They describe which frozen structural requirements each model got right or wrong here; they do not establish general capabilities.

## Models and configuration

| Provider | Requested model | Resolved model(s) | Run | Status |
|---|---|---|---|---|
| Anthropic Claude Opus 5.5 | `claude-opus-5-5` | `claude-opus-5-5` | `RUN-gate3-pilot5-anthropic-20261102T191407Z` | complete (11/11) |
| OpenAI GPT-5.6 Sol | `gpt-5.6-sol` | `gpt-5.6-sol` | `RUN-gate3-pilot5-openai-20261102T191524Z` | complete (11/11) |
| Google Gemini 4 Argon | `gemini-4-argon` | `gemini-4-argon` | `RUN-gate3-pilot5-google-20261102T192754Z` | complete (11/11) |

- **Anthropic Claude Opus 5.5:** api: Messages API, anthropic-version 2026-10-21, non-streaming; temperature: not settable: Claude Opus 5.5 rejects temperature/top_p/top_k (400); provider default sampling; topP: not settable (see temperature); reasoning: adaptive thinking is always on for this model and cannot be disabled; thinking parameter omitted; thinking display left at its default (omitted), so no reasoning text is requested or returned; effort: high; maxOutputTokens: 32000; maxOutputTokensNote: max_tokens caps thinking and visible output together; imageResolution: not exposed; PNG sent at native size (largest frozen image 1311x1332 px); refusalFallbacks: not enabled: a server-side fallback would answer with a different model; system: none
- **OpenAI GPT-5.6 Sol:** api: Responses API, non-streaming, store: false (no server-side conversation state); temperature: not sent: not documented as supported for GPT-5.6 Sol with reasoning; provider default sampling; topP: not sent; reasoning: reasoning.effort high; no reasoning summary requested; effort: high; maxOutputTokens: 32000; maxOutputTokensNote: max_output_tokens caps reasoning and visible output together; imageResolution: input_image detail "original" (full resolution, as documented for GPT-5.6); system: none (no instructions field)
- **Google Gemini 4 Argon:** api: Gemini API generateContent (v1beta), non-streaming; temperature: not sent: Google says sampling parameters are ignored for Gemini 4 Argon; provider default; topP: not sent (ignored by this model); reasoning: thinkingConfig.thinkingLevel high (the highest documented level); includeThoughts false, so no thought summaries are requested; effort: high; maxOutputTokens: 32000; maxOutputTokensNote: maxOutputTokens as documented; thinking-token accounting follows the provider; imageResolution: per-part mediaResolution.level MEDIA_RESOLUTION_HIGH; system: none (no systemInstruction)

## Canonical Pilot-5

| Metric | Anthropic Claude Opus 5.5 | OpenAI GPT-5.6 Sol | Google Gemini 4 Argon |
|---|---|---|---|
| Complete Case Rate (5 cases, equal weight) | 100.0% | 100.0% | 100.0% |
| Macro Requirement Accuracy (per-case, then averaged) | 100.0% | 100.0% | 100.0% |
| Micro Requirement Accuracy (secondary, 41 units) | 100.0% (41/41) | 100.0% (41/41) | 100.0% (41/41) |
| False Finding Rate | 0.0% | 0.0% | 0.0% |
| Miss Rate | 0.0% | 0.0% | 0.0% |
| Strict Format Compliance (diagnostic only) | 100.0% | 100.0% | 100.0% |

### Per case

| Case | Anthropic Claude Opus 5.5 | OpenAI GPT-5.6 Sol | Google Gemini 4 Argon |
|---|---|---|---|
| DB-P01 | 4/4 ✓ | 4/4 ✓ | 4/4 ✓ |
| DB-P02 | 4/4 ✓ | 4/4 ✓ | 4/4 ✓ |
| DB-P03 | 5/5 ✓ | 5/5 ✓ | 5/5 ✓ |
| DB-P04 | 7/7 ✓ | 7/7 ✓ | 7/7 ✓ |
| DB-P05 | 21/21 ✓ | 21/21 ✓ | 21/21 ✓ |

## Placement counterfactual sensitivity

Per pair: followed = share of changed units where the answer changed; correct flip = changed units right on both images; stability = unchanged units answered identically; consistent = correct flip 100% and stability 100%.

**Anthropic Claude Opus 5.5:** pair consistency 100.0%, mean followed 100.0%, mean correct flip 100.0%, mean stability 100.0%; counterfactual cases: complete 100.0%, macro accuracy 100.0%.

| Pair | Changed units | Followed | Correct flip | Stability | Consistent | CF accuracy |
|---|---|---|---|---|---|---|
| DB-P01 → DB-P01-CF1 | X | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P02 → DB-P02-CF1 | A | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P02 → DB-P02-CF2 | D | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P03 → DB-P03-CF1 | C-D | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P04 → DB-P04-CF1 | E-G | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P05 → DB-P05-CF1 | C.crease | 100.0% | 100.0% | 100.0% | yes | 100.0% |

**OpenAI GPT-5.6 Sol:** pair consistency 100.0%, mean followed 100.0%, mean correct flip 100.0%, mean stability 100.0%; counterfactual cases: complete 100.0%, macro accuracy 100.0%.

| Pair | Changed units | Followed | Correct flip | Stability | Consistent | CF accuracy |
|---|---|---|---|---|---|---|
| DB-P01 → DB-P01-CF1 | X | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P02 → DB-P02-CF1 | A | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P02 → DB-P02-CF2 | D | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P03 → DB-P03-CF1 | C-D | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P04 → DB-P04-CF1 | E-G | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P05 → DB-P05-CF1 | C.crease | 100.0% | 100.0% | 100.0% | yes | 100.0% |

**Google Gemini 4 Argon:** pair consistency 100.0%, mean followed 100.0%, mean correct flip 100.0%, mean stability 100.0%; counterfactual cases: complete 100.0%, macro accuracy 100.0%.

| Pair | Changed units | Followed | Correct flip | Stability | Consistent | CF accuracy |
|---|---|---|---|---|---|---|
| DB-P01 → DB-P01-CF1 | X | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P02 → DB-P02-CF1 | A | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P02 → DB-P02-CF2 | D | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P03 → DB-P03-CF1 | C-D | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P04 → DB-P04-CF1 | E-G | 100.0% | 100.0% | 100.0% | yes | 100.0% |
| DB-P05 → DB-P05-CF1 | C.crease | 100.0% | 100.0% | 100.0% | yes | 100.0% |

## Latency and tokens

| Provider | Variant | Latency (ms) | Usage | Finish |
|---|---|---|---|---|
| anthropic | DB-P01 | 1690 | `{"input_tokens":1505,"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":0},"output_tokens":34,"output_tokens_details":{"thinking_tokens":0},"service_tier":"standard","inference_geo":"global","speed":"standard"}` | end_turn |
| anthropic | DB-P02 | 5632 | `{"input_tokens":1602,"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":0},"output_tokens":227,"output_tokens_details":{"thinking_tokens":196},"service_tier":"standard","inference_geo":"global","speed":"standard"}` | end_turn |
| anthropic | DB-P03 | 17668 | `{"input_tokens":2575,"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":0},"output_tokens":1361,"output_tokens_details":{"thinking_tokens":1317},"service_tier":"standard","inference_geo":"global","speed":"standard"}` | end_turn |
| anthropic | DB-P04 | 6282 | `{"input_tokens":2215,"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":0},"output_tokens":364,"output_tokens_details":{"thinking_tokens":298},"service_tier":"standard","inference_geo":"global","speed":"standard"}` | end_turn |
| anthropic | DB-P05 | 4778 | `{"input_tokens":2767,"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":0},"output_tokens":398,"output_tokens_details":{"thinking_tokens":318},"service_tier":"standard","inference_geo":"global","speed":"standard"}` | end_turn |
| anthropic | DB-P01-CF1 | 1377 | `{"input_tokens":1505,"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":0},"output_tokens":34,"output_tokens_details":{"thinking_tokens":0},"service_tier":"standard","inference_geo":"global","speed":"standard"}` | end_turn |
| anthropic | DB-P02-CF1 | 3319 | `{"input_tokens":1602,"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":0},"output_tokens":243,"output_tokens_details":{"thinking_tokens":212},"service_tier":"standard","inference_geo":"global","speed":"standard"}` | end_turn |
| anthropic | DB-P02-CF2 | 3572 | `{"input_tokens":1602,"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":0},"output_tokens":252,"output_tokens_details":{"thinking_tokens":221},"service_tier":"standard","inference_geo":"global","speed":"standard"}` | end_turn |
| anthropic | DB-P03-CF1 | 13620 | `{"input_tokens":2575,"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":0},"output_tokens":1170,"output_tokens_details":{"thinking_tokens":1126},"service_tier":"standard","inference_geo":"global","speed":"standard"}` | end_turn |
| anthropic | DB-P04-CF1 | 2666 | `{"input_tokens":2215,"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":0},"output_tokens":236,"output_tokens_details":{"thinking_tokens":171},"service_tier":"standard","inference_geo":"global","speed":"standard"}` | end_turn |
| anthropic | DB-P05-CF1 | 4306 | `{"input_tokens":2767,"cache_creation_input_tokens":0,"cache_read_input_tokens":0,"cache_creation":{"ephemeral_5m_input_tokens":0,"ephemeral_1h_input_tokens":0},"output_tokens":396,"output_tokens_details":{"thinking_tokens":312},"service_tier":"standard","inference_geo":"global","speed":"standard"}` | end_turn |
| openai | DB-P01 | 2563 | `{"input_tokens":1306,"input_tokens_details":{"cache_write_tokens":1303,"cached_tokens":0},"output_tokens":22,"output_tokens_details":{"reasoning_tokens":0},"total_tokens":1328}` | completed |
| openai | DB-P02 | 3017 | `{"input_tokens":1413,"input_tokens_details":{"cache_write_tokens":1410,"cached_tokens":0},"output_tokens":142,"output_tokens_details":{"reasoning_tokens":118},"total_tokens":1555}` | completed |
| openai | DB-P03 | 30549 | `{"input_tokens":2284,"input_tokens_details":{"cache_write_tokens":2281,"cached_tokens":0},"output_tokens":2558,"output_tokens_details":{"reasoning_tokens":2526},"total_tokens":4842}` | completed |
| openai | DB-P04 | 7972 | `{"input_tokens":1921,"input_tokens_details":{"cache_write_tokens":1918,"cached_tokens":0},"output_tokens":516,"output_tokens_details":{"reasoning_tokens":474},"total_tokens":2437}` | completed |
| openai | DB-P05 | 6460 | `{"input_tokens":2410,"input_tokens_details":{"cache_write_tokens":2407,"cached_tokens":0},"output_tokens":476,"output_tokens_details":{"reasoning_tokens":426},"total_tokens":2886}` | completed |
| openai | DB-P01-CF1 | 1257 | `{"input_tokens":1306,"input_tokens_details":{"cache_write_tokens":1303,"cached_tokens":0},"output_tokens":22,"output_tokens_details":{"reasoning_tokens":0},"total_tokens":1328}` | completed |
| openai | DB-P02-CF1 | 3817 | `{"input_tokens":1413,"input_tokens_details":{"cache_write_tokens":1410,"cached_tokens":0},"output_tokens":145,"output_tokens_details":{"reasoning_tokens":120},"total_tokens":1558}` | completed |
| openai | DB-P02-CF2 | 1675 | `{"input_tokens":1413,"input_tokens_details":{"cache_write_tokens":1410,"cached_tokens":0},"output_tokens":118,"output_tokens_details":{"reasoning_tokens":95},"total_tokens":1531}` | completed |
| openai | DB-P03-CF1 | 71758 | `{"input_tokens":2284,"input_tokens_details":{"cache_write_tokens":2281,"cached_tokens":0},"output_tokens":6341,"output_tokens_details":{"reasoning_tokens":6309},"total_tokens":8625}` | completed |
| openai | DB-P04-CF1 | 11963 | `{"input_tokens":1921,"input_tokens_details":{"cache_write_tokens":1918,"cached_tokens":0},"output_tokens":856,"output_tokens_details":{"reasoning_tokens":814},"total_tokens":2777}` | completed |
| openai | DB-P05-CF1 | 7845 | `{"input_tokens":2410,"input_tokens_details":{"cache_write_tokens":2407,"cached_tokens":0},"output_tokens":511,"output_tokens_details":{"reasoning_tokens":459},"total_tokens":2921}` | completed |
| google | DB-P01 | 13766 | `{"promptTokenCount":1385,"candidatesTokenCount":28,"totalTokenCount":1864,"promptTokensDetails":[{"modality":"TEXT","tokenCount":305},{"modality":"IMAGE","tokenCount":1080}],"candidatesTokensDetails":[{"modality":"TEXT","tokenCount":28}],"thoughtsTokenCount":451}` | STOP |
| google | DB-P02 | 8580 | `{"promptTokenCount":1391,"candidatesTokenCount":28,"totalTokenCount":1734,"promptTokensDetails":[{"modality":"TEXT","tokenCount":311},{"modality":"IMAGE","tokenCount":1080}],"candidatesTokensDetails":[{"modality":"TEXT","tokenCount":28}],"thoughtsTokenCount":315}` | STOP |
| google | DB-P03 | 11726 | `{"promptTokenCount":1400,"candidatesTokenCount":44,"totalTokenCount":2209,"promptTokensDetails":[{"modality":"TEXT","tokenCount":311},{"modality":"IMAGE","tokenCount":1089}],"candidatesTokensDetails":[{"modality":"TEXT","tokenCount":44}],"thoughtsTokenCount":765}` | STOP |
| google | DB-P04 | 10097 | `{"promptTokenCount":1498,"candidatesTokenCount":60,"totalTokenCount":2419,"promptTokensDetails":[{"modality":"TEXT","tokenCount":396},{"modality":"IMAGE","tokenCount":1102}],"candidatesTokensDetails":[{"modality":"TEXT","tokenCount":60}],"thoughtsTokenCount":861}` | STOP |
| google | DB-P05 | 12828 | `{"promptTokenCount":1477,"candidatesTokenCount":63,"totalTokenCount":2422,"promptTokensDetails":[{"modality":"TEXT","tokenCount":388},{"modality":"IMAGE","tokenCount":1089}],"candidatesTokensDetails":[{"modality":"TEXT","tokenCount":63}],"thoughtsTokenCount":882}` | STOP |
| google | DB-P01-CF1 | 67498 | `{"promptTokenCount":1385,"candidatesTokenCount":28,"totalTokenCount":1700,"promptTokensDetails":[{"modality":"TEXT","tokenCount":305},{"modality":"IMAGE","tokenCount":1080}],"candidatesTokensDetails":[{"modality":"TEXT","tokenCount":28}],"thoughtsTokenCount":287}` | STOP |
| google | DB-P02-CF1 | 20846 | `{"promptTokenCount":1391,"candidatesTokenCount":28,"totalTokenCount":1766,"promptTokensDetails":[{"modality":"TEXT","tokenCount":311},{"modality":"IMAGE","tokenCount":1080}],"candidatesTokensDetails":[{"modality":"TEXT","tokenCount":28}],"thoughtsTokenCount":347}` | STOP |
| google | DB-P02-CF2 | 7052 | `{"promptTokenCount":1391,"candidatesTokenCount":28,"totalTokenCount":1927,"promptTokensDetails":[{"modality":"TEXT","tokenCount":311},{"modality":"IMAGE","tokenCount":1080}],"candidatesTokensDetails":[{"modality":"TEXT","tokenCount":28}],"thoughtsTokenCount":508}` | STOP |
| google | DB-P03-CF1 | 20383 | `{"promptTokenCount":1400,"candidatesTokenCount":44,"totalTokenCount":2790,"promptTokensDetails":[{"modality":"TEXT","tokenCount":311},{"modality":"IMAGE","tokenCount":1089}],"candidatesTokensDetails":[{"modality":"TEXT","tokenCount":44}],"thoughtsTokenCount":1346}` | STOP |
| google | DB-P04-CF1 | 12289 | `{"promptTokenCount":1498,"candidatesTokenCount":60,"totalTokenCount":2552,"promptTokensDetails":[{"modality":"TEXT","tokenCount":396},{"modality":"IMAGE","tokenCount":1102}],"candidatesTokensDetails":[{"modality":"TEXT","tokenCount":60}],"thoughtsTokenCount":994}` | STOP |
| google | DB-P05-CF1 | 82427 | `{"promptTokenCount":1477,"candidatesTokenCount":65,"totalTokenCount":2363,"promptTokensDetails":[{"modality":"TEXT","tokenCount":388},{"modality":"IMAGE","tokenCount":1089}],"candidatesTokensDetails":[{"modality":"TEXT","tokenCount":65}],"thoughtsTokenCount":821}` | STOP |

## Every failed requirement

Exact frozen graded units that were not correct (missing and invalid answers included).

### Anthropic Claude Opus 5.5

None.

### OpenAI GPT-5.6 Sol

None.

### Google Gemini 4 Argon

None.

## Raw responses

- anthropic DB-P01: `benchmark/results/runs/RUN-gate3-pilot5-anthropic-20261102T191407Z/raw/01-DB-P01.response.raw` (sha256 `e4941ebdc37423cb6b944331ac25710fb95c49d0c6771f0f23816080e4da79dc`)
- anthropic DB-P02: `benchmark/results/runs/RUN-gate3-pilot5-anthropic-20261102T191407Z/raw/02-DB-P02.response.raw` (sha256 `1b5dde43318c5968f6ef4c3d72c2ab13d553f854a3edff8d73c998f06432112c`)
- anthropic DB-P03: `benchmark/results/runs/RUN-gate3-pilot5-anthropic-20261102T191407Z/raw/03-DB-P03.response.raw` (sha256 `99c46ff68b8ebd41333b29687be8f8358e5a422a4c30bc2abf4c6ff8dca8476f`)
- anthropic DB-P04: `benchmark/results/runs/RUN-gate3-pilot5-anthropic-20261102T191407Z/raw/04-DB-P04.response.raw` (sha256 `90f3ed0491f765eae0f9118be5b01fad134085efb1c822efdd7bd01256dc4bd8`)
- anthropic DB-P05: `benchmark/results/runs/RUN-gate3-pilot5-anthropic-20261102T191407Z/raw/05-DB-P05.response.raw` (sha256 `29c9ade7529da3831bd995b7ca21181f4912a309544151e7e14e0c64b76e3456`)
- anthropic DB-P01-CF1: `benchmark/results/runs/RUN-gate3-pilot5-anthropic-20261102T191407Z/raw/06-DB-P01-CF1.response.raw` (sha256 `42d094bee05e203aec06c2b804ed61fb5838f65d54a3582fb23abb8d7b2db6a2`)
- anthropic DB-P02-CF1: `benchmark/results/runs/RUN-gate3-pilot5-anthropic-20261102T191407Z/raw/07-DB-P02-CF1.response.raw` (sha256 `ed55e9e333d075713e907180c9cc7fff92db6218cbc749bc349b551ad9efcf42`)
- anthropic DB-P02-CF2: `benchmark/results/runs/RUN-gate3-pilot5-anthropic-20261102T191407Z/raw/08-DB-P02-CF2.response.raw` (sha256 `b7f829391b202dedcbdb24274d718226773917ddc34cd1a8d86c385f6f69fb21`)
- anthropic DB-P03-CF1: `benchmark/results/runs/RUN-gate3-pilot5-anthropic-20261102T191407Z/raw/09-DB-P03-CF1.response.raw` (sha256 `eba45ada2110962eff991fc70f1fe69798b7ec0c0e788aaeefebece2489b3eec`)
- anthropic DB-P04-CF1: `benchmark/results/runs/RUN-gate3-pilot5-anthropic-20261102T191407Z/raw/10-DB-P04-CF1.response.raw` (sha256 `f783b81e002a4ffeacb1359791289f0de809f1d559efb070bf090bff77d8cdb4`)
- anthropic DB-P05-CF1: `benchmark/results/runs/RUN-gate3-pilot5-anthropic-20261102T191407Z/raw/11-DB-P05-CF1.response.raw` (sha256 `f1e088638e7ffd42573f66af59bf2d7ae6d4116cc51ee0bc518f017f073c27f8`)
- openai DB-P01: `benchmark/results/runs/RUN-gate3-pilot5-openai-20261102T191524Z/raw/01-DB-P01.response.raw` (sha256 `4ebb5d4800e298a722dab72bc2b1aa40f7b775a89f60c69c67c48bebf901a23d`)
- openai DB-P02: `benchmark/results/runs/RUN-gate3-pilot5-openai-20261102T191524Z/raw/02-DB-P02.response.raw` (sha256 `ab636479c70c8ad40010d4b3f2f0c6b35608723a0df5c950b08c41a555807795`)
- openai DB-P03: `benchmark/results/runs/RUN-gate3-pilot5-openai-20261102T191524Z/raw/03-DB-P03.response.raw` (sha256 `f8baa5b8d12e19c2ec3b5ba77380fbfdcfa51a3310b3224970ecaab56d9d14f3`)
- openai DB-P04: `benchmark/results/runs/RUN-gate3-pilot5-openai-20261102T191524Z/raw/04-DB-P04.response.raw` (sha256 `b1c694ade3086ea29289e6e4c6ff77c82a2999333f392366377415856cb89395`)
- openai DB-P05: `benchmark/results/runs/RUN-gate3-pilot5-openai-20261102T191524Z/raw/05-DB-P05.response.raw` (sha256 `4612864a5a695728176e1184f55d223f941a7fa733bf405c429ff480b2bd3186`)
- openai DB-P01-CF1: `benchmark/results/runs/RUN-gate3-pilot5-openai-20261102T191524Z/raw/06-DB-P01-CF1.response.raw` (sha256 `0abb3991dcb1888f31d8d8e62c86b7e67ce384a98be247619f8f26a7c89169cc`)
- openai DB-P02-CF1: `benchmark/results/runs/RUN-gate3-pilot5-openai-20261102T191524Z/raw/07-DB-P02-CF1.response.raw` (sha256 `b032ebb0adceefd00ad8cac328b3e43288f7cda0881585127aef9b0153558541`)
- openai DB-P02-CF2: `benchmark/results/runs/RUN-gate3-pilot5-openai-20261102T191524Z/raw/08-DB-P02-CF2.response.raw` (sha256 `8f2dc0d02d8e9edfe53abf1f67f052bd057b85c4ed31c92991a762a9cb265dc6`)
- openai DB-P03-CF1: `benchmark/results/runs/RUN-gate3-pilot5-openai-20261102T191524Z/raw/09-DB-P03-CF1.response.raw` (sha256 `5b47882fe158544e65af225b4d556b80618243dfe0aa25968a9eb0591ec2973f`)
- openai DB-P04-CF1: `benchmark/results/runs/RUN-gate3-pilot5-openai-20261102T191524Z/raw/10-DB-P04-CF1.response.raw` (sha256 `861e4da06857a33b9047c816c003f90a43f231a4d5363e53bebaba5973c7f72b`)
- openai DB-P05-CF1: `benchmark/results/runs/RUN-gate3-pilot5-openai-20261102T191524Z/raw/11-DB-P05-CF1.response.raw` (sha256 `006936a06f736d40029cf5d05093cabd3ff26a2d8ff58dafe4192bd7e22abfbd`)
- google DB-P01: `benchmark/results/runs/RUN-gate3-pilot5-google-20261102T192754Z/raw/01-DB-P01.response.raw` (sha256 `f90230216a9954da3404f082b649af20f776c683c40459aa21c68fc9b93803a9`)
- google DB-P02: `benchmark/results/runs/RUN-gate3-pilot5-google-20261102T192754Z/raw/02-DB-P02.response.raw` (sha256 `c93005466f35e95fe12ba0bfadf138bda0f4d628304df37c13d721dbaa79a5aa`)
- google DB-P03: `benchmark/results/runs/RUN-gate3-pilot5-google-20261102T192754Z/raw/03-DB-P03.response.raw` (sha256 `af08bfade41eb09aedd4af37623c21fa65feaed1dc3466f4a98b941878492365`)
- google DB-P04: `benchmark/results/runs/RUN-gate3-pilot5-google-20261102T192754Z/raw/04-DB-P04.response.raw` (sha256 `30d73e6a4a86b14504a3058fb4b72c0642748937506c0c291ff868e29895ce33`)
- google DB-P05: `benchmark/results/runs/RUN-gate3-pilot5-google-20261102T192754Z/raw/05-DB-P05.response.raw` (sha256 `6c6e1cc36e3efcb26050dc375401ad7506b19c5b15dbb218816216e184f425da`)
- google DB-P01-CF1: `benchmark/results/runs/RUN-gate3-pilot5-google-20261102T192754Z/raw/06-DB-P01-CF1.response.raw` (sha256 `30fef2ed9c2365bb7b3f65840fe7a42b2e5018e9f61995ab95bae82bdd5f0f7c`)
- google DB-P02-CF1: `benchmark/results/runs/RUN-gate3-pilot5-google-20261102T192754Z/raw/07-DB-P02-CF1.response.raw` (sha256 `c2d45e2fc81b7da0fe0026fdcd302cd76b0706a50d30067bc50ee5a1fc4b1a36`)
- google DB-P02-CF2: `benchmark/results/runs/RUN-gate3-pilot5-google-20261102T192754Z/raw/08-DB-P02-CF2.response.raw` (sha256 `966bc2c1dda28528a03494d5bcd795493a7cc8c7f5474e3e8113ad159183a381`)
- google DB-P03-CF1: `benchmark/results/runs/RUN-gate3-pilot5-google-20261102T192754Z/raw/09-DB-P03-CF1.response.raw` (sha256 `a8de7f92b049faeb9dcc8c24f205793d73417483b484236bf0dddfb44b8527cd`)
- google DB-P04-CF1: `benchmark/results/runs/RUN-gate3-pilot5-google-20261102T192754Z/raw/10-DB-P04-CF1.response.raw` (sha256 `01c4d7f001a809b777ca7c7b9d5f0af4acd80ff9752db01ef79e968cc03119f1`)
- google DB-P05-CF1: `benchmark/results/runs/RUN-gate3-pilot5-google-20261102T192754Z/raw/11-DB-P05-CF1.response.raw` (sha256 `2cdf71770b5262823ed84fde08ba3b4ccea28b1e3356504884ec891339d396e3`)
