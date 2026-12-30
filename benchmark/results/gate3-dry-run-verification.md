# Gate 3 pre-live verification (dry run; no model API call)

Captured 2026-10-30T20:49:48Z. Output is exact (colour disabled). Vitest durations vary between runs.

## `pnpm typecheck` (exit code 0)

```text

> dielinebench@0.0.0 typecheck C:\Users\Haz\Desktop\ubers\DielineBench\dielinebench
> tsc -p tsconfig.json --noEmit
```

## `pnpm test` (exit code 0)

```text

> dielinebench@0.0.0 test C:\Users\Haz\Desktop\ubers\DielineBench\dielinebench
> vitest run


 RUN  v2.1.8 C:/Users/Haz/Desktop/ubers/DielineBench/dielinebench

 ✓ tests/inventory.test.ts (3 tests) 5ms
 ✓ tests/parser.test.ts (9 tests) 11ms
 ✓ tests/classify-geometry.test.ts (12 tests) 59ms
 ✓ tests/gate3.test.ts (11 tests) 767ms
 ✓ tests/corpus.test.ts (9 tests) 2375ms
   ✓ corpus > parses all 196 EPS files without an unhandled exception 1645ms
   ✓ corpus > leaves source hashes unchanged after analysis 342ms
   ✓ corpus > pixel correspondence detects a missing crease and a shifted cut 355ms
 ✓ tests/oracles.test.ts (31 tests) 7817ms
   ✓ committed human-probe selection > has exactly 4 probes per pool design and still equals the algorithm's output 4058ms
   ✓ pool designs > SPD082: independent checks pass and oracles agree with brute-force sampling 505ms
   ✓ pool designs > SPD134: independent checks pass and oracles agree with brute-force sampling 469ms
   ✓ pool designs > SPD190: independent checks pass and oracles agree with brute-force sampling 359ms
   ✓ pool designs > SPD256: independent checks pass and oracles agree with brute-force sampling 384ms
   ✓ pool designs > SPD156: independent checks pass and oracles agree with brute-force sampling 482ms
   ✓ pool designs > SPD212: independent checks pass and oracles agree with brute-force sampling 373ms
 ✓ tests/pilot5.test.ts (20 tests) 8245ms
   ✓ determinism > 1. places artwork identically on every build 3712ms

 Test Files  7 passed (7)
      Tests  95 passed (95)
   Start at  13:49:51
   Duration  9.28s (transform 950ms, setup 0ms, collect 2.71s, tests 19.28s, environment 2ms, prepare 1.20s)
```

## `pnpm gate1:freeze --check` (exit code 0)

```text

> dielinebench@0.0.0 gate1:freeze C:\Users\Haz\Desktop\ubers\DielineBench\dielinebench
> tsx scripts/gate1/freeze.ts "--check"

corpus/pool/gate1-freeze.json: 19/19 hashes match
```

## `pnpm gate2:freeze --check` (exit code 0)

```text

> dielinebench@0.0.0 gate2:freeze C:\Users\Haz\Desktop\ubers\DielineBench\dielinebench
> tsx scripts/gate2/freeze.ts "--check"

benchmark/pilot5/pilot5-freeze.json: 78/78 hashes match
```

## `pnpm gate3` (exit code 0)

```text

> dielinebench@0.0.0 gate3 C:\Users\Haz\Desktop\ubers\DielineBench\dielinebench
> tsx scripts/gate3/run.ts

Gate 3 DRY RUN: no network request is made and no credential is used.
Gate 1 freeze corpus/pool/gate1-freeze.json sha256 eb0faa4c1a2e76aaf076749bd675553ec8643533c5e0a34061651ab32f83c242: 19/19 hashes match
Gate 2 freeze benchmark/pilot5/pilot5-freeze.json sha256 2534b4dfb046ae909df11883de2c9476bec91ba310d4d59a42977c79ab851a46: 78/78 hashes match
Benchmark files read to build requests (22, each checked against its Gate 2 freeze hash):
  benchmark/pilot5/cases/DB-P01/model/prompt.txt
  benchmark/pilot5/cases/DB-P01/model/image.png
  benchmark/pilot5/cases/DB-P02/model/prompt.txt
  benchmark/pilot5/cases/DB-P02/model/image.png
  benchmark/pilot5/cases/DB-P03/model/prompt.txt
  benchmark/pilot5/cases/DB-P03/model/image.png
  benchmark/pilot5/cases/DB-P04/model/prompt.txt
  benchmark/pilot5/cases/DB-P04/model/image.png
  benchmark/pilot5/cases/DB-P05/model/prompt.txt
  benchmark/pilot5/cases/DB-P05/model/image.png
  benchmark/pilot5/counterfactuals/DB-P01-CF1/model/prompt.txt
  benchmark/pilot5/counterfactuals/DB-P01-CF1/model/image.png
  benchmark/pilot5/counterfactuals/DB-P02-CF1/model/prompt.txt
  benchmark/pilot5/counterfactuals/DB-P02-CF1/model/image.png
  benchmark/pilot5/counterfactuals/DB-P02-CF2/model/prompt.txt
  benchmark/pilot5/counterfactuals/DB-P02-CF2/model/image.png
  benchmark/pilot5/counterfactuals/DB-P03-CF1/model/prompt.txt
  benchmark/pilot5/counterfactuals/DB-P03-CF1/model/image.png
  benchmark/pilot5/counterfactuals/DB-P04-CF1/model/prompt.txt
  benchmark/pilot5/counterfactuals/DB-P04-CF1/model/image.png
  benchmark/pilot5/counterfactuals/DB-P05-CF1/model/prompt.txt
  benchmark/pilot5/counterfactuals/DB-P05-CF1/model/image.png

== Anthropic Claude Opus 5.5: model "claude-opus-5-5" · https://api.anthropic.com/v1/messages
   credential variable DIELINEBENCH_ANTHROPIC_API_KEY: not set (only presence checked; the value is not used or shown)
   config: {"api":"Messages API, anthropic-version 2026-10-21, non-streaming","temperature":"not settable: Claude Opus 5.5 rejects temperature/top_p/top_k (400); provider default sampling","topP":"not settable (see temperature)","reasoning":"adaptive thinking is always on for this model and cannot be disabled; thinking parameter omitted; thinking display left at its default (omitted), so no reasoning text is requested or returned","effort":"high","maxOutputTokens":32000,"maxOutputTokensNote":"max_tokens caps thinking and visible output together","imageResolution":"not exposed; PNG sent at native size (largest frozen image 1311x1332 px)","refusalFallbacks":"not enabled: a server-side fallback would answer with a different model","system":"none"}
   #  variant      phase           prompt sha256 (12)  image sha256 (12)  body sha256 (12)  body bytes  audit
    1 DB-P01       canonical       79e0b3a6152a        28ba05948cdc       3630524d2d97           24827  ok
    2 DB-P02       canonical       a404f7a79092        c7f9aa93c59b       a250e6d62add           35053  ok
    3 DB-P03       canonical       7427745dca8f        ce55df1cc596       1c5fa3ef4599          103413  ok
    4 DB-P04       canonical       0b10b9a371e5        56a52f709e43       a19a002226f7           58760  ok
    5 DB-P05       canonical       424e7f2d4cbf        7373706f8ddc       7b383a0843ce           57169  ok
    6 DB-P01-CF1   counterfactual  79e0b3a6152a        fa1fe7535ae2       70dedfd54d29           24771  ok
    7 DB-P02-CF1   counterfactual  a404f7a79092        7908e92e325c       c3ad6cadae09           34913  ok
    8 DB-P02-CF2   counterfactual  a404f7a79092        562071c846d0       2d7111fc2bd5           34965  ok
    9 DB-P03-CF1   counterfactual  7427745dca8f        add38c0110b7       a89b04872e99          103437  ok
   10 DB-P04-CF1   counterfactual  0b10b9a371e5        3c91275ba846       d0b726ed0bae           57344  ok
   11 DB-P05-CF1   counterfactual  424e7f2d4cbf        ad548e6d6ec5       588016a31285           57409  ok
   protocol strings in every body besides the frozen prompt and image: base64, claude-opus-5-5, high, image, image/png, text, user

== OpenAI GPT-5.6 Sol: model "gpt-5.6-sol" · https://api.openai.com/v1/responses
   credential variable DIELINEBENCH_OPENAI_API_KEY: not set (only presence checked; the value is not used or shown)
   config: {"api":"Responses API, non-streaming, store: false (no server-side conversation state)","temperature":"not sent: not documented as supported for GPT-5.6 Sol with reasoning; provider default sampling","topP":"not sent","reasoning":"reasoning.effort high; no reasoning summary requested","effort":"high","maxOutputTokens":32000,"maxOutputTokensNote":"max_output_tokens caps reasoning and visible output together","imageResolution":"input_image detail \"original\" (full resolution, as documented for GPT-5.6)","system":"none (no instructions field)"}
   #  variant      phase           prompt sha256 (12)  image sha256 (12)  body sha256 (12)  body bytes  audit
    1 DB-P01       canonical       79e0b3a6152a        28ba05948cdc       3ab7977596ad           24844  ok
    2 DB-P02       canonical       a404f7a79092        c7f9aa93c59b       7b82b8870322           35070  ok
    3 DB-P03       canonical       7427745dca8f        ce55df1cc596       543301067076          103430  ok
    4 DB-P04       canonical       0b10b9a371e5        56a52f709e43       5147c81b15de           58777  ok
    5 DB-P05       canonical       424e7f2d4cbf        7373706f8ddc       79adb9a5fcd1           57186  ok
    6 DB-P01-CF1   counterfactual  79e0b3a6152a        fa1fe7535ae2       063b06afef55           24788  ok
    7 DB-P02-CF1   counterfactual  a404f7a79092        7908e92e325c       82d40fd16f7c           34930  ok
    8 DB-P02-CF2   counterfactual  a404f7a79092        562071c846d0       dad9beae0ace           34982  ok
    9 DB-P03-CF1   counterfactual  7427745dca8f        add38c0110b7       f2597b8503f7          103454  ok
   10 DB-P04-CF1   counterfactual  0b10b9a371e5        3c91275ba846       c3dc58ad60e9           57361  ok
   11 DB-P05-CF1   counterfactual  424e7f2d4cbf        ad548e6d6ec5       c4946ee0cf95           57426  ok
   protocol strings in every body besides the frozen prompt and image: gpt-5.6-sol, high, input_image, input_text, original, user

== Google Gemini 4 Argon: model "gemini-4-argon" · https://generativelanguage.googleapis.com/v1beta/models/gemini-4-argon:generateContent
   credential variable DIELINEBENCH_GEMINI_API_KEY: not set (only presence checked; the value is not used or shown)
   config: {"api":"Gemini API generateContent (v1beta), non-streaming","temperature":"not sent: Google says sampling parameters are ignored for Gemini 4 Argon; provider default","topP":"not sent (ignored by this model)","reasoning":"thinkingConfig.thinkingLevel high (the highest documented level); includeThoughts false, so no thought summaries are requested","effort":"high","maxOutputTokens":32000,"maxOutputTokensNote":"maxOutputTokens as documented; thinking-token accounting follows the provider","imageResolution":"per-part mediaResolution.level MEDIA_RESOLUTION_HIGH","system":"none (no systemInstruction)"}
   #  variant      phase           prompt sha256 (12)  image sha256 (12)  body sha256 (12)  body bytes  audit
    1 DB-P01       canonical       79e0b3a6152a        28ba05948cdc       720468cd5c34           24866  ok
    2 DB-P02       canonical       a404f7a79092        c7f9aa93c59b       1d0d2808d165           35092  ok
    3 DB-P03       canonical       7427745dca8f        ce55df1cc596       83f3281319b8          103452  ok
    4 DB-P04       canonical       0b10b9a371e5        56a52f709e43       22cc778fc118           58799  ok
    5 DB-P05       canonical       424e7f2d4cbf        7373706f8ddc       6d1e95e11e46           57208  ok
    6 DB-P01-CF1   counterfactual  79e0b3a6152a        fa1fe7535ae2       fc1cb742faa6           24810  ok
    7 DB-P02-CF1   counterfactual  a404f7a79092        7908e92e325c       a72f99dbe692           34952  ok
    8 DB-P02-CF2   counterfactual  a404f7a79092        562071c846d0       88f06f57240b           35004  ok
    9 DB-P03-CF1   counterfactual  7427745dca8f        add38c0110b7       2bb816d4ff65          103476  ok
   10 DB-P04-CF1   counterfactual  0b10b9a371e5        3c91275ba846       480bb94399bb           57383  ok
   11 DB-P05-CF1   counterfactual  424e7f2d4cbf        ad548e6d6ec5       176aa9c06e79           57448  ok
   protocol strings in every body besides the frozen prompt and image: MEDIA_RESOLUTION_HIGH, high, image/png, user

Planned requests: 33 (3 provider(s) x 11: 5 canonical cases, then 6 counterfactuals). Request audit: all passed.
```

