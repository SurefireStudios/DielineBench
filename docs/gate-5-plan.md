# Gate 5 — final held-out benchmark

**Status (2026-11-06):** Steps 1–9 done: the owner reviewed all eight tasks on task set `bd6ac188…da66` and confirmed them from pictures. The owner gave the go for the final freeze and live runs on 2026-11-06. No physical spot check was done.

The owner's brief of 2026-11-05 replaces the earlier draft of this plan. Its steps are summarised below.

**Capability:** Physical Orientation Reasoning. Given a flat dieline and directional artwork, the model determines which way the artwork faces on the assembled physical package.

## Steps

| # | Step | Status |
|---|---|---|
| 1 | Freeze the completed Gate 4B results | **done**: `benchmark/gate4b/gate4b-results-freeze.json`, sha256 `d339a1ecdb5f7093ce50ebc147813234b86717aea40552346baf3261604430f4` (407 files) |
| 2 | Verify SPD134 and SPD256 were never sent to an evaluated model; record them as held out | **done**: clean. Recorded in `benchmark/heldout/heldout-structures.json` |
| 3 | Build the physical-review kits | **done**: `benchmark/heldout/SPD134/`, `benchmark/heldout/SPD256/`, review page `pnpm gate5:review` |
| 4 | Review by the owner. Changed 2026-11-05 at the owner's request: software proposes, the owner confirms or rejects each statement from a 3D picture (no physical sample) | **done**: SPD134 proposal v2 and SPD256 v1, every statement answered yes |
| 5 | Determinacy analysis: every candidate task needs `determinacy: proven` | **done**: 12 of 12 candidate panels proven (`benchmark/heldout/final/determinacy.json`) |
| 6 | Build exactly 8 tasks: 4 from SPD134 and 4 from SPD256; 6 arrow-orientation tasks and 1 appearance pair | **done**: `pnpm gate5:tasks`, `benchmark/heldout/final/tasks/H01–H08` |
| 7 | Balance gold directions; record the balancing rule before any model call | **done**: two of each direction, one of each per structure (`scripts/gate5/tasks.ts`, `selection.json`) |
| 8 | Robust grader: one unambiguous final direction accepted with prose around it; conflicting directions invalid; formatting reported separately; frozen before evaluation | **done, not yet frozen**: `scripts/gate5/grade.ts`, with `scripts/gate5/metrics.ts` |
| 9 | Final human review page for the 8 tasks | **page built; waiting for the owner** |
| 10 | One immutable final benchmark manifest, made before any model sees a task | not started |

**Metrics.**
- **Primary:** Held-Out Physical Orientation Accuracy, correct / 8.
- **Secondary:**
  - complete set (8/8 or not);
  - SPD134 /4 and SPD256 /4;
  - direction confusion matrix;
  - appearance-pair exact match (if the pair exists);
  - flat-appearance diagnostic.
- The aggregate is never reported without the per-task and per-structure results.

## Step 1 — Gate 4B results freeze

`pnpm gate4b:results-freeze` (`--check` verifies) hashes:
- every file under `benchmark/gate4b/` that the development freeze does not already cover: the four primary runs (manifests, request artifacts with parsed answers and frozen grades, raw responses, attempt logs), `primary-runs.json`, results JSON/Markdown, task flags, `defects.md` (D1, D2), and the clean interpretation;
- the grader, metric and results code, and the Gate 4B plan and close-out.

It records the development-freeze reference (`91369a9a…0b46`).

Both views are kept:
- **frozen/raw**, unchanged: Claude Opus 5.5 5/47, GPT-6 Astra 44/47, GPT-5.6 Sol 42/47, Gemini 4 Argon 46/47;
- **clean**, recomputed from the recorded text and checked against the approved numbers before the freeze was written:

| Model | Overall /45 | Orientation family /29 | Valid adjacency /16 |
|---|---|---|---|
| Gemini 4 Argon | 45 | 29 | 16 |
| GPT-6 Astra | 44 | 28 | 16 |
| GPT-5.6 Sol | 41 | 25 | 16 |
| Claude Opus 5.5 | 41 | 25 | 16 |

A new file under `results/` fails the check. `pnpm gate4b:results` now refuses to rewrite the frozen reports.

## Step 2 — Exposure proof (`pnpm gate5:exposure`, `scripts/gate5/exposure.ts`)

The check works through these sources:
- **Requests:** every request artifact and failed-attempt record in every `requests/` and `attempts/` folder under `benchmark/`:
  - Gate 3: 4 runs, 33 requests and 13 failed attempts;
  - Gate 3B: 1 run, 11 requests;
  - Gate 4B: 4 runs, 188 requests and 4 failed attempts.

  Each one resolves to exactly one catalogued model-facing input (the 11 Pilot-5 inputs and the 47 Gate 4B tasks). For request artifacts, the image and prompt hashes that were sent must also match.
- **Designs ever sent:** SPD082, SPD156, SPD190, SPD212, SPD372A, SPD386B, SPD404A.
- **Derived files:** every repository file whose path names SPD134 or SPD256 was hashed: EPS, JPG, previews, normalized JSON, oracle models, template and Gate 1 review-packet images. None matches any sent or model-facing hash.
- **Prompts:** no model-facing prompt names either structure.

Verdict: **clean**. The record is written once. If either structure had been exposed, the command would have stopped without substituting another.

## Step 3 — Kits (`pnpm gate5`, `scripts/gate5/`)

Each kit folder contains `print-letter.pdf`, `print-a4.pdf`, `print.svg`, `preview.png`, `README.md`, `kit-manifest.json`, a blank `annotation.json` (every semantic field `unknown`), `saves.log` on the first save, and `photos/`. The review page (`pnpm gate5:review`, http://127.0.0.1:4321/) is the frozen Gate 4A page served read-only, with only its title and folder names changed. It covers:
- fold folded/direction/angle/confidence;
- per-panel inked face, final arrow direction and final face;
- relations and assembly steps;
- scale, material and notes;
- photo upload;
- the save history.

The layout (`scripts/gate5/layout.ts`) follows the frozen Gate 4A rules, with these held-out adjustments:
- **Title:** the sheet title names the held-out kit.
- **Panel ids:** SPD256's eight lock tabs (3–4 mm wide) cannot hold an id 3 pt clear of the lines, so their ids sit on the waste paper beside each tab.
- **Fold ids:** four tab fold ids also sit on the waste paper beside their hinges. Four corner contacts (F12B, F12D, F13B and F13D, 1.3–1.9 pt long) have no printed id but are on the review page.
- **Placement tie-break:** among equally clear spots, a panel id takes the one nearest the panel's middle.

No mark touches a line, and tests enforce this.

**Known limit for Step 5.** The frozen Gate 4A fold engine cannot fold closed hinge loops. SPD256's four corner gussets make 8 loops, so the live fold picture flags them, and the SPD256 README explains this. The physical record is unaffected. Determinacy analysis for SPD256 will need loop-aware folding, built and tested before any SPD256 task is derived.

## Step 4 as changed by the owner (2026-11-05)

The owner asked for software to do the review work, with the owner only confirming or rejecting. The physical kits stay available, but no sample is required.

- **Proposals** (`scripts/gate5/proposals.ts`) are a few plain-word statements per box, each with the fold values it implies:
  - **SPD134** (3 statements, proposal v2): printed side out, all folds 90°, closed tuck-top box; the bottom flaps P05 and P14 tuck into each other, not glued (recorded as an assembly step with a tuck join; they overlap only 3.5%, so the Gate 4A overlap check does not apply); natural position on that bottom with lid P12 on top and P06 at the front. The corner triangles P04 and P10 are left unknown. v1 proposed a glued crash-lock; the owner corrected it on 2026-11-05 after saving, so the v1 answers in `confirmations.log` do not count.
  - **SPD256** (4 statements): printed side out, open tray with walls at 90°; long walls doubled (P14 and P16 at 180° inside); sloped (triangular) end walls, because P04 and P24 are longer than the walls are high (F04 154.52°, F19 156.83°); natural position on base P12 with P23 at the front.
  - **Left unknown on purpose:** the corner webs (they can lie against either wall), the small lock tabs and feet, and the four corner contacts under 3 pt.
- **Confirm page:** http://127.0.0.1:4321/confirm. It shows a rotatable 3D fold and the flat sheet, with Yes/No for each statement. Saving writes `annotation.json`:
  - a confirmed statement's folds and faces get confidence **probable**, with a note saying no sample was made;
  - a rejected statement's folds stay unknown;
  - nothing is ever marked physically established;
  - answers are appended to `confirmations.log`;
  - a record filled in by hand on the main page is never overwritten.
- **Loop-aware folding** (`scripts/gate5/fold.ts`):
  - A loop-closing hinge is checked by re-deriving the far panel; it must close within 6 pt. That is the board-thickness allowance: SPD256's flat corner webs land 1.8–5.8 pt off at zero thickness.
  - Creases under 3 pt (SPD256's F12B, F12D, F13B, F13D) are corner contacts and are left out of the fold.
- **Consequence for the write-up:** the held-out golds will rest on software geometry from owner-confirmed rules, not on built samples. They will be reported that way.
- **Proposal versions:** a proposal's version goes up whenever its wording or values change. The page flags answers saved for an older version, and Step 5 must refuse them.
- **Step 5 rule:** a panel can be a target only if every fold on its path is confirmed, and its answer does not change under any left-unknown part.

## Steps 5–8 (`pnpm gate5:tasks`)

**Determinacy** (`scripts/gate5/determinacy.ts`). A panel is proven when two things hold:
- every fold from the anchors to the panel is owner-confirmed;
- an exhaustive search finds no other assembly that fits the prompt and gives a different direction.

The search tries flat, mountain or valley at 90° or 180°, plus the confirmed angle either way, on every shell fold and path fold. It keeps the combinations that satisfy the assembly sentence and the two anchors, tested on the folded geometry. The confirmed folds must then be among the survivors. A test shows the search can fail: without "down inside", P14 of SPD256 is not proven.

The proof covers that search space and the stated sentence. It does not prove the owner-confirmed rules themselves.

**Added model-facing assembly sentences** (the minimum the proof needs; each is identical for all tasks of its structure):
- SPD134: "The finished object is a closed rectangular box with the printed side on the outside."
- SPD256: "The finished object is an open-top tray. The printed side is on the outside of its base and four walls. Any panel beyond a wall folds over that wall's top edge and goes down inside the tray."

**Selection and balance** (`scripts/gate5/tasks.ts`, fixed before any model call; no model output is an input):
- Eligible panels rank by folds from the nearest anchor (more first), then id.
- Artwork avoids any overlap whose stacking order the sentence leaves open. On P14 and P05 of SPD134 it moves to the largest clear circle.
- The pair goes on the best-ranked upright-viewed panel whose upright artwork does not end up. That is P04 of SPD256.
- The six arrow tasks take their golds from a fixed sequence.

| Task | Structure | Panel | Type | Artwork on the sheet | Gold |
|---|---|---|---|---|---|
| H01 | SPD134 | P14 | arrow | right | up |
| H02 | SPD134 | P02 | arrow | up | left |
| H03 | SPD134 | P05 | arrow | right | down |
| H04 | SPD134 | P07 | arrow | down | right |
| H05 | SPD256 | P14 | arrow | up | left |
| H06 | SPD256 | P16 | arrow | up | right |
| H07 | SPD256 | P04 | logo (pair) | up | down |
| H08 | SPD256 | P04 | logo (pair) | down | up |

**Grader** (`scripts/gate5/grade.ts`): strong signals are an explicit answer marker and a first or last line that is exactly a direction. Two strong signals that disagree are invalid, and a side remark never overrides one. It matches the approved clean reading on all 116 recorded Gate 4B direction responses.

**Rendering:** the frozen Gate 4B renderer rejects `gap-crease` lines, which SPD134 has. They are drawn as creases, as the kit and Gate 2 draw them.

## After the owner's review

Everything Step 10 needs is built and tested on simulated replies; nothing has been sent:

- **Manifest** (`pnpm gate5:freeze`, `scripts/gate5/final-set.ts`). It refuses unless the owner's saved review covers this exact task set with all eight confirmed, every earlier freeze verifies and the exposure proof is clean. `--check` verifies it, and `--rehearse` builds it in memory, writing nothing.
- **Runner** (`pnpm gate5:run`, `scripts/gate5/evaluate.ts`). Same model configurations, adapters, retry policy and immutability rules as Gate 4B, and GPT-6 Astra first. `--live` refuses without a verified manifest. The dry run needs no credentials: all 32 request bodies pass the audit.
- **Trials** (added 2026-11-06, before any request). micro1's rubric asks for several trials per task with the spread reported, so each task is asked `TRIALS` = 5 times per model, 160 requests in all. The number is fixed in `scripts/gate5/metrics.ts` and frozen with the manifest. Trial 1 is the primary run and keeps the brief's primary metric, correct out of 8. Later trials run in order, each its own immutable run in `results/trial-n/`, and every one is reported. This is not repeated sampling for a desired result: nothing is chosen after seeing an answer, and nothing is replaced.
- **Answer line** (changed 2026-11-06 on the owner's instruction, before the review and before any request). In Gate 4B three of the four models replied with one word, 47 times out of 47, so their failures could not be read. The eight prompts now ask for brief reasoning, then a last line `Final answer: <direction>`. Only that line changed: the images, answer key and proofs are byte-identical, and the task set is now `bd6ac188…da66`. Grader `/2` reads the closing line, so a corrected first thought in the reasoning is not held against a reply. Strict format now means the reply ended as asked.
- **Grader check** (`pnpm gate5:grader-check`). Every reference answer must pass in 23 written forms, and every wrong direction, hedge, conflict and empty answer must fail: 184/184 and 648/648. It caught a real false pass, `Final answer: up or left`, read as up by grader `/1`; that is now refused. `pnpm submission:verify` repeats it.
- **Audit change.** The Gate 4B audit searches the whole body for the task id. Gate 5's three-character ids occur by chance in base64 image text, so the id test runs outside the image. A test shows it still catches a real leak.
- **Results** (`pnpm gate5:results`, `scripts/gate5/results.ts`): the metrics above, a report, and a results freeze.
- **Exposure proof** now skips `benchmark/heldout/final/results/`, because the final evaluation sends these structures by design. The proof covers everything before it.

`pnpm submission:verify` rebuilds every score from the raw replies with no corpus, so judges can check the results from the ZIP. `benchmark/heldout/final/physical-spot-check.md` is an optional check of each task's direction on a real sample, before the freeze.

`scripts/submission/finish.ps1` runs the freeze, the dry run, the four live runs and the results in order, and stops at the first failure. Live evaluation needs the owner's go.
