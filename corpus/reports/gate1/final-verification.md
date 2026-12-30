# Gate 1 final verification

Captured on 2026-10-30T17:20:49Z in `dielinebench` after the Gate 1 closure/freeze pass. Command output is reproduced exactly (colour disabled with `FORCE_COLOR=0 NO_COLOR=1`); vitest's durations and start time vary between runs.

Freeze manifest: `corpus/pool/gate1-freeze.json`, sha256 `eb0faa4c1a2e76aaf076749bd675553ec8643533c5e0a34061651ab32f83c242`.

## `pnpm typecheck` (exit code 0)

```text

> dielinebench@0.0.0 typecheck <repo>
> tsc -p tsconfig.json --noEmit
```

## `pnpm test` (exit code 0)

```text

> dielinebench@0.0.0 test <repo>
> vitest run


 RUN  v2.1.8 C:/Users/Haz/Desktop/ubers/DielineBench/dielinebench

 ✓ tests/inventory.test.ts (3 tests) 5ms
 ✓ tests/parser.test.ts (9 tests) 9ms
 ✓ tests/classify-geometry.test.ts (12 tests) 79ms
 ✓ tests/corpus.test.ts (9 tests) 2558ms
   ✓ corpus > parses all 196 EPS files without an unhandled exception 1680ms
   ✓ corpus > leaves source hashes unchanged after analysis 372ms
   ✓ corpus > pixel correspondence detects a missing crease and a shifted cut 451ms
 ✓ tests/oracles.test.ts (31 tests) 10570ms
   ✓ committed human-probe selection > has exactly 4 probes per pool design and still equals the algorithm's output 4988ms
   ✓ pool designs > SPD404A: independent checks pass and oracles agree with brute-force sampling 313ms
   ✓ pool designs > SPD082: independent checks pass and oracles agree with brute-force sampling 828ms
   ✓ pool designs > SPD134: independent checks pass and oracles agree with brute-force sampling 717ms
   ✓ pool designs > SPD190: independent checks pass and oracles agree with brute-force sampling 469ms
   ✓ pool designs > SPD256: independent checks pass and oracles agree with brute-force sampling 571ms
   ✓ pool designs > SPD156: independent checks pass and oracles agree with brute-force sampling 745ms
   ✓ pool designs > SPD212: independent checks pass and oracles agree with brute-force sampling 533ms

 Test Files  5 passed (5)
      Tests  64 passed (64)
   Start at  10:20:53
   Duration  11.80s (transform 639ms, setup 0ms, collect 1.94s, tests 13.22s, environment 1ms, prepare 1.05s)
```

## `pnpm gate1` (exit code 0)

```text

> dielinebench@0.0.0 gate1 <repo>
> tsx scripts/gate1/run.ts

SPD372A: pass · 3 panels · 1 piece(s) · 11 probes · 0 closed gaps
SPD388B: pass · 3 panels · 1 piece(s) · 13 probes · 2 closed gaps
SPD384A: pass · 7 panels · 1 piece(s) · 11 probes · 0 closed gaps
SPD404A: pass · 10 panels · 1 piece(s) · 13 probes · 2 closed gaps
SPD082: pass · 13 panels · 1 piece(s) · 12 probes · 0 closed gaps
SPD134: pass · 15 panels · 1 piece(s) · 14 probes · 4 closed gaps
SPD386B: pass · 8 panels · 1 piece(s) · 11 probes · 0 closed gaps
SPD380B: pass · 13 panels · 1 piece(s) · 11 probes · 0 closed gaps
SPD190: pass · 23 panels · 1 piece(s) · 11 probes · 0 closed gaps
SPD256: pass · 27 panels · 1 piece(s) · 12 probes · 0 closed gaps
SPD156: pass · 13 panels · 1 piece(s) · 14 probes · 3 closed gaps
SPD358A: pass · 12 panels · 3 piece(s) · 12 probes · 1 closed gaps
SPD212: pass · 15 panels · 3 piece(s) · 11 probes · 0 closed gaps

13/13 pool designs pass · grid 61996/61996 · automated probes vs raster 96/96 (of 156)
human review: structure signed off 13/13 (every item agreed 13/13) · precommitted probes labelled 52/52 · unresolved disagreements 0 · Gate 1 exit READY
freeze corpus/pool/gate1-freeze.json: 19/19 hashes match
```

## `pnpm gate1:freeze --check` (exit code 0)

```text

> dielinebench@0.0.0 gate1:freeze <repo>
> tsx scripts/gate1/freeze.ts "--check"

corpus/pool/gate1-freeze.json: 19/19 hashes match
```

