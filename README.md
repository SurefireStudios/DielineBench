# DielineBench

Can a multimodal model look at a flat packaging dieline and work out how printed artwork ends up on the folded box? DielineBench asks that with questions whose answers come from exact geometry and a rigid fold calculation, not from another model's judgement.

The work runs through frozen gates, each reviewed by a human packaging designer before the next began:

| Gate | What it is | Where |
|---|---|---|
| 0 | 196 licensed designs parsed into cut and crease geometry | `docs/gate-0-method.md` |
| 1 | 13-design pool with geometry oracles | `docs/gate-1-plan.md` |
| 2–3 | Pilot-5 flat-reading test, four frontier models | `docs/gate-2-pilot5.md`, `docs/gate-3-plan.md`, `docs/gate-3b-plan.md` |
| 4A | Physical ground truth on three development structures | `docs/gate-4a-plan.md` |
| 4B | 47 folded-object questions, four models | `docs/gate-4b-plan.md`, `docs/gate-4b-closeout.md` |
| 5 | Final held-out benchmark, eight questions on two unseen structures | `docs/gate-5-plan.md` |

Current status is at the top of `docs/progress.md`. What is left before submission is in `docs/submission-checklist.md`.

The corpus is licensed and private: it is never committed or redistributed, and renders of it stay local.

## Gate 5 commands

| Command | What it does |
|---|---|
| `pnpm gate5:review` | Local pages: `/confirm` (fold statements), `/final` (the eight questions), `/` (full physical record) |
| `pnpm gate5:tasks` | Proves determinacy, selects and balances the eight tasks |
| `pnpm gate5:freeze` | Writes the final manifest once, after the owner confirms all eight; `--check` verifies it |
| `pnpm gate5:run` | Builds and audits every request and sends nothing; `--live --model <m>` runs one model after the freeze |
| `pnpm gate5:results` | Writes the results; `--freeze` freezes them; `--check` verifies them |
| `pnpm submission:fill` | Writes `docs/submission.md` from its template and the frozen results |
| `pnpm gate5:grader-check` | Tests the grader on reference, wrong and hedged answers, with no model output |
| `pnpm submission:bundle` | Builds the submission ZIP in `dist/`, after the results are frozen |
| `pnpm submission:verify` | Rebuilds every published score from the recorded replies in `evidence/`, with no corpus or keys |
| `pnpm submission:rerun` | Asks one model, or `--model all`, the eight questions again from `evidence/`, with your own keys; `--trials n` repeats them |

## Quick start

```bash
pnpm install
pnpm typecheck
pnpm test
pnpm gate0
```

`pnpm gate0` runs these stages in order:

| Command | Output |
|---|---|
| `pnpm corpus:inventory` | reads `../Structural Package Designs/{EPS.zip,200dpi JPG.zip}` (read-only), writes working copies to `corpus/raw/`, then `corpus/reports/corpus-inventory.{json,md}` |
| `pnpm corpus:parse` | `corpus/normalized/<id>.json`, `corpus/reports/parse-summary.{json,md}` |
| `pnpm corpus:analyze` | features and panels written into the normalized JSON; `classification-summary.json`, `features.json`, `candidate-rankings.{json,md}` |
| `pnpm corpus:previews` | `corpus/previews/<id>.{svg,png}`, `corpus/reports/contact-sheets/*.png` |
| `pnpm corpus:validate` | `eps-jpg-correspondence.{json,md}`, `corpus/reports/manual-validation/*.md` |
| `pnpm corpus:report` | `anomalies.{json,md}`, `candidate-shortlist.{json,md}`, `dataset-index.json`, `gate-0-report.md` |

`pnpm gate1` (after `pnpm gate0`) builds the oracle models for the pool (`corpus/pool/`), runs the independent checks, writes the local review packet (`corpus/reports/gate1/review-packet/`, gitignored) and scores any human labels in `docs/manual-review/`. It exits non-zero if a pool design fails a check, and prints the Gate 1 human-review exit status.

`pnpm gate1:review` starts the local-only review utility on http://127.0.0.1:4317/. Use it to sign off the structure checklists and label the 52 precommitted probes.

To point at archives elsewhere: `pnpm corpus:inventory --eps-zip <path> --jpg-zip <path>`.

## Layout

```
packages/eps-parser       narrow Illustrator-8 EPS reader (tokenizer, operator table, DOS EPS container)
packages/geometry         planar arrangement, faces/holes, gap closing, collinear grouping, symmetry
packages/corpus-analyzer  inventory, classification, features, complexity, rendering, correspondence, anomalies, shortlist, JPG region labelling
packages/oracles          Gate 1 geometry oracles (panelAt, regionCrossings, adjacentPanels, pieceOf, pieceCount, panelCount, lineKind)
scripts/                  one CLI per stage + gate0; scripts/gate1/ for Gate 1
tests/                    vitest (synthetic EPS + real-corpus tests, which skip when corpus/raw is absent)
docs/                     hypothesis, method, corpus notes, complexity score, progress, manual-review notes
corpus/raw                local-only source working copies (gitignored)
corpus/normalized         one JSON per design, exact source coordinates (gitignored: the
                          coordinates reproduce the licensed designs; rebuild with `pnpm gate0`)
corpus/previews           SVG/PNG renders (gitignored: derived from licensed designs)
corpus/reports            reports, rankings, shortlist, dataset index, contact sheets, gate1/
corpus/pool               Gate 1 pool, oracle models, fold-annotation templates (gitignored:
                          derived from the private corpus)
```

## Conventions

- **Coordinates.** PostScript points (1/72 in), copied verbatim; physical scale is not verified. `normalizedFrame` gives a 0–1 frame for visualization.
- **Render key.** CUT is black solid, CREASE is blue dashed, UNCLASSIFIED is orange dash-dot.
- **Classified paths.** Every classified path keeps its EPS line range and paint operator, so it can be traced back to the source.
- **Licensing.** The source corpus is licensed material: do not commit or redistribute `corpus/raw`, the archives, or the renders.

## Licence

The code in this repository is MIT licensed; see [LICENSE](LICENSE).

That covers the parser, the oracles, the harness and the published results. It
does **not** cover the source corpus, which is separately licensed third-party
material and is not distributed here. Reproducing Gate 0 onward needs your own
licensed copy of the archives; verifying the published scores does not, and
`pnpm submission:verify` rebuilds every one of them from `evidence/` with no
corpus and no API keys.
