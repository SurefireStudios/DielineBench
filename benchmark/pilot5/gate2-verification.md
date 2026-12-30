# Gate 2 verification (pre-freeze, after the P05 neutral-wording clarification)

Captured 2026-10-30T19:29:08Z. Output is exact (colour disabled), except that Node stack-trace frames are removed from the expected freeze refusal. `pnpm gate2:freeze` is expected to refuse: the non-blind re-check of the reworded DB-P05 prompt has not happened. Vitest durations vary between runs.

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

 ✓ tests/inventory.test.ts (3 tests) 4ms
 ✓ tests/parser.test.ts (9 tests) 8ms
 ✓ tests/classify-geometry.test.ts (12 tests) 58ms
 ✓ tests/corpus.test.ts (9 tests) 2383ms
   ✓ corpus > parses all 196 EPS files without an unhandled exception 1573ms
   ✓ corpus > leaves source hashes unchanged after analysis 371ms
   ✓ corpus > pixel correspondence detects a missing crease and a shifted cut 410ms
 ✓ tests/oracles.test.ts (31 tests) 10082ms
   ✓ committed human-probe selection > has exactly 4 probes per pool design and still equals the algorithm's output 4834ms
   ✓ pool designs > SPD082: independent checks pass and oracles agree with brute-force sampling 693ms
   ✓ pool designs > SPD134: independent checks pass and oracles agree with brute-force sampling 596ms
   ✓ pool designs > SPD190: independent checks pass and oracles agree with brute-force sampling 491ms
   ✓ pool designs > SPD256: independent checks pass and oracles agree with brute-force sampling 588ms
   ✓ pool designs > SPD156: independent checks pass and oracles agree with brute-force sampling 728ms
   ✓ pool designs > SPD212: independent checks pass and oracles agree with brute-force sampling 522ms
 ✓ tests/pilot5.test.ts (20 tests) 10656ms
   ✓ determinism > 1. places artwork identically on every build 5465ms
   ✓ oracle-derived answers > 8. rejects ambiguous or borderline items instead of grading them 420ms

 Test Files  6 passed (6)
      Tests  84 passed (84)
   Start at  12:29:12
   Duration  11.62s (transform 693ms, setup 0ms, collect 1.94s, tests 23.19s, environment 1ms, prepare 1.00s)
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

## `pnpm gate2` (exit code 0)

```text

> dielinebench@0.0.0 gate2 <repo>
> tsx scripts/gate2/run.ts

DB-P01 SPD372A structural_reading: 4 graded units · image 1004x848 · placement counterfactuals DB-P01-CF1 (flips X)
DB-P02 SPD404A region_crossings: 4 graded units · image 1311x711 · placement counterfactuals DB-P02-CF1 (flips A), DB-P02-CF2 (flips D)
DB-P03 SPD156 panel_membership: 5 graded units · image 1311x1311 · placement counterfactuals DB-P03-CF1 (flips C-D)
DB-P04 SPD082 adjacency_topology: 7 graded units · image 1013x1311 · placement counterfactuals DB-P04-CF1 (flips E-G)
DB-P05 SPD212 structural_preflight: 21 graded units · image 1311x1332 · placement counterfactuals DB-P05-CF1 (flips C.crease)

manifest benchmark/pilot5/pilot5-manifest.json sha256 6fadb0bb0763b3738d36df41d5dec9b7c653eacdc20fb8c04bfb84777a6b2a86
review packet: pnpm gate2:review · 3D feasibility kit: benchmark/feasibility-3d/SPD082
human sanity review: 4/5 cases accepted (re-check of reworded prompt pending: DB-P05) · Pilot-5 not frozen
```

## `pnpm gate2:freeze` (exit code 1)

```text

> dielinebench@0.0.0 gate2:freeze <repo>
> tsx scripts/gate2/freeze.ts

<repo>\scripts\gate2\freezeFile.ts:41
  if (rejected.length) throw new Error(`human sanity review not complete for ${rejected.join(", ")}`);
                             ^

Error: human sanity review not complete for DB-P05

 ELIFECYCLE  Command failed with exit code 1.
```

