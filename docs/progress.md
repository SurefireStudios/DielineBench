# Progress

## 2026-11-06 — Live runs finished

- All 160 requests were answered and the results froze at sha256 `b8cb332941407bfb990e3a7cf38aeada3ccdf84e9c367270255f6dfaa60fe41e`, 376 files. Pass rate: GPT-6 Astra 40/40, Gemini 4 Argon 38/40, Claude Opus 5.5 36/40, GPT-5.6 Sol 31/40. pass^5: 8/8, 7/8, 6/8, 5/8. No reply was invalid.
- All 15 wrong answers were the exact opposite of the right one, and 14 swapped left and right. The answers to H04, H05, H06 and H08 were re-derived by hand, apart from the code, and agreed with the key.
- Gemini passed fetch's 300-second limit in trial 1 (8 failed attempts in all, retried and logged). `pnpm submission:run` runs each trial over Astra's long-request transport through runFinal's transport option, with no frozen file changed. Trials 2 to 5 used it, through a temporary repoint of `gate5:run` in `package.json`, since restored.

## 2026-11-06 — Final freeze and a logging slip

- The owner reviewed all eight tasks and gave the go. Final freeze sha256 `5c0296e5a8c61ffbf6acb8701ecc57b8487a26e11bb003d4997c6914a10614a8`, 93 files.
- **Slip, recorded here:** the first launch wrote its log to `benchmark/heldout/finish-run.log`, inside the folder the freeze hashes. The manifest therefore lists that log at 434 bytes, and the live step refused to start when the log grew past them. No model was contacted. The file was cut back to its exact frozen 434 bytes, which matched the manifest hash, and `pnpm gate5:freeze --check` then passed 93/93. The manifest was not changed. The log holds only start-up text and has no effect on any task, answer or score. Later runs log outside the repository.

## 2026-11-06 — Entry matched to the micro1 rubric

- The owner gave the Participant Guide, which holds the 100-point rubric, and confirmed they hold the rights to all the images. The eight task images now go in the ZIP by default. The owner then gave the challenge's Eval Submission page, which sets the official format: the README now has its eight required items in order, and `pnpm submission:rerun --model all --trials 5` runs the whole eval in one command, with keys from `.env`.
- The rubric asks for several trials per task, so each task is now asked 5 times per model, fixed before any request: 160 requests instead of 32. Trial 1 stays the primary run. Reports give pass rate, pass^5, spread, estimated cost and run dates.
- On the owner's instruction, the eight prompts now ask for brief reasoning and a last line `Final answer: <direction>`, because three of four models gave one word in Gate 4B and their failures could not be read. Only the prompt text changed; images, key and proofs are byte-identical. Task set is now `bd6ac188…da66`. Grader `/2` reads the closing line.
- Added `pnpm gate5:grader-check` (184/184 right accepted, 648/648 wrong or hedged refused; it caught one real false pass, now fixed), `final-transcripts.md`, the task table with reasons for difficulty, `.env.example` and `docs/eval-description.md`. The ZIP now carries the proofs and the owner's review.
- The entry gained Grading, Provenance, AI use, hot take and file-map sections. The checklist has a rubric self-check, and the video script follows micro1's suggested shape.
- The review page at `/final` now opens further back and has zoom buttons and a Whole box view. The owner pointed out that the bottom flaps of the closed box interlock; the page now draws each flap's tongue over the other on its own side of the centre. This changes the picture only: no fold, task or answer moved. The view now turns about the box's centre, with arrow buttons, and underside questions state the answer in box terms too.
- **Open for the owner:** the participant agreement, spot check, review of the eight tasks, the go for live runs, their own analysis after the run, and the video.

## 2026-11-05 — Submission matched to the micro1 Eval Hackathon rules

- The owner gave the hackathon brief and login window (closes November 8, 2026, 9:15 PM PST). micro1's FAQ requires a code ZIP of at most 50 MB with a README, reproducible main results in a clean environment, a video of up to 5 minutes, a short description, and a statement of pre-existing work. Entries are individual.
- Added `pnpm submission:verify` (rebuilds every score from raw replies, no corpus or keys), `pnpm submission:rerun`, a run record in the results report, and the ZIP step in `pnpm submission:bundle`.
- Added `benchmark/heldout/final/physical-spot-check.md`: the brief asks for physical ground truth, and the kit arrows make a quick check possible.
- **Open for the owner:** rights to share the eight task images, the spot check, the review of the eight tasks, the go for live runs, and the video.

## 2026-11-05 — Submission preparation (owner away)

- Built and tested on simulated replies: the Gate 5 runner, dry run, final freeze tool, results report and results freeze. Nothing was sent to any model, and nothing for Gate 5 is frozen.
- The dry run caught a false stop: short task ids occur by chance in base64 image text. Fixed, and all 32 request bodies now pass.
- Added `docs/submission-template.md`, `docs/submission-checklist.md`, `scripts/submission/` (`finish.ps1`, `fill.ts`, `bundle.ts`) and a current README.
- Key check: no real API key value in any of 2,224 repository files.
- **Blocked on the owner:** the review of the eight tasks at http://127.0.0.1:4321/final, then the go for live runs.

## 2026-11-05 — Gate 5 Steps 5–8: eight final tasks built

- The owner confirmed every statement (SPD134 proposal v2 with the tucked bottom, SPD256 v1).
- Determinacy: 12 of 12 candidate panels proven by exhaustive search.
- Eight tasks built, H01–H08: 4 per structure, two golds of each direction, and one appearance pair on SPD256 P04.
- Robust grader and metrics written. The grader matches the clean reading on all 116 recorded Gate 4B direction responses.
- Review page: http://127.0.0.1:4321/final. Tests: 200/200. All earlier freezes verify. Nothing frozen for Gate 5 yet, and no model was queried.

## 2026-11-05 — Gate 5 Step 4 changed: software proposes, owner confirms

- The owner has no time to build samples and asked for software to do the review work, with the owner confirming or rejecting.
- Built the proposals (`scripts/gate5/proposals.ts`), the loop-aware fold (`scripts/gate5/fold.ts`), the 3D scene (`scripts/gate5/proposal-view.ts`) and a Yes/No page at http://127.0.0.1:4321/confirm (`pnpm gate5:review`).
- Confirmed values are recorded as **probable**, never physically established. Rejected or uncovered folds stay unknown.
- Results:
  - SPD134 folds into a closed tuck-top, crash-lock-bottom box.
  - SPD256 folds into an open tray with doubled long walls and sloped end walls.
  - SPD256's corner webs, lock tabs and four sub-3 pt corner contacts are left unknown.
- Tests: 170/170. The real records are still blank; saving was tested on a copy. No model was queried.

## 2026-11-05 — Gate 4B results frozen; SPD134/SPD256 proven unexposed and held out; held-out kits built; stopped for physical review

- **Owner instruction:** the Gate 4B interpretation section is approved as written. Gate 5 runs Steps 1–3, then stops.
- **Gate 4B results freeze:** `benchmark/gate4b/gate4b-results-freeze.json`, sha256 `d339a1ecdb5f7093ce50ebc147813234b86717aea40552346baf3261604430f4`, 407 files.
  - Commands: `pnpm gate4b:results-freeze [--check]`.
  - Recomputing the clean view reproduced the approved numbers exactly, so no inconsistency was found.
- **Held-out structures:** SPD134 and SPD256.
  - `pnpm gate5:exposure` gave a clean verdict. It resolved 232 recorded requests and 17 failed attempts to the 58 model-facing inputs, and checked 29 derived files.
  - Record: `benchmark/heldout/heldout-structures.json`, sha256 `5c29c348…5f77`.
- **Kits:** `benchmark/heldout/SPD134/` (15 panels, 14 folds) and `benchmark/heldout/SPD256/` (27 panels, 34 folds, 8 hinge loops).
  - Built with `pnpm gate5`; review page `pnpm gate5:review` at http://127.0.0.1:4321/. Both records are blank and valid.
  - SPD256 needed layout fallbacks: tab ids are printed off the dieline, and four corner-contact fold ids are not printed. See `docs/gate-5-plan.md`.
- **Known limit:** the Gate 4A fold engine cannot fold hinge loops, which matters for SPD256. Step 5 needs loop-aware folding.
- **Tests:** 162/162. Every freeze verifies: Gate 1 19/19, Gate 2 78/78, Gate 3 101/101, Gate 4A 92/92, Gate 4B dev 163/163, Gate 4B results 407/407.
- **No model was queried.**

## 2026-11-05 — Gate 4B closed; held-out gate (Gate 5) drafted, waiting for owner decisions

- **Launch write-up published** as a private artifact (development results only, no corpus images). The owner added the "Gate 4B interpretation" section with the clean 45-task results.
- **Close-out:** `docs/gate-4b-closeout.md`. The failing capability category is named: physical orientation after folding. The lessons from D1/D2 are carried forward.
- **Draft plan:** `docs/gate-5-plan.md`. Nothing was built, selected or sent to a model.
  - **Untouched Gate 1 pool designs:** SPD256, SPD134, SPD380B, SPD384A, SPD358A and SPD388B. They are shown on a pick sheet (A–F, local only, not saved in the repo).
  - **Recommended:** SPD256 and SPD134, with 10 orientation-family questions.
  - **Software pre-build check:** confirm each structure closes into one shape.
  - **Gold invariance check:** every gold must be the same across all valid foldings.
  - **Grader rule:** fixed before any call (whole reply, first line or last line; conflict counts as unparsed).
- **Waiting for the owner on:** structures, question count, grader rule, plan approval.

## 2026-11-05 — Gate 4B: all four primary runs complete

- **Resume.** The owner added OpenAI credits ("Credits added, resume"). `pnpm gate4b --live --model openai` resumed `RUN-gate4b-dev-openai-20261105T175256Z` and asked only the 6 unanswered tasks. Each succeeded on its first attempt.
- **Run status.** Complete: 47/47 responses from `gpt-5.6-sol`, all bare words.
  - The 4 earlier quota failures stay in `attempts/`.
  - All 94 manifest hashes (requests and raw responses) match.
- **GPT-5.6 Sol.** 42/47 overall.
  - Orientation: 10/13. It missed SPD190-orientation-02, 04 and 08.
  - Appearance: 15/16, pairs 7/8. SPD190-pair-04 failed.
  - Adjacency: 17/18. Its one miss is the D1 task SPD386B-01.
- **Four-model table.** `benchmark/gate4b/gate4b-results.md` (first-line reading):

  | Model | Overall |
  |---|---|
  | Gemini | 46 |
  | Astra | 44 |
  | Sol | 42 |
  | Claude | 41 (5 frozen) |

  - Without D1, adjacency is 16/16 for every model.
  - The only spread is orientation on folded-in panels: Claude and Sol each scored 10/13.
- **Freeze.** Re-verified at 163/163.

## 2026-11-05 — Gate 4B: Claude Opus 5.5 and Gemini 4 Argon complete; GPT-5.6 Sol stopped at 41/47 (OpenAI credits exhausted)

- **Owner decisions recorded before the runs** (`benchmark/gate4b/task-flags.json`):
  - D1 flag ("Yes, flag and run");
  - D2 secondary first-line reading ("Yes, add it"), taken after Claude's first response only.
- **Claude Opus 5.5:** `RUN-gate4b-dev-anthropic-20261105T172637Z`.
  - Complete; 47/47 responses from `claude-opus-5-5`; no failed attempts.
  - Overall: frozen 5/47, first-line reading 41/47. Only 4 responses were a bare word (D2).
  - First-line reading by type: orientation 10/13, appearance 15/16 (pairs 7/8), adjacency 16/18 (16/16 without D1).
- **Gemini 4 Argon:** `RUN-gate4b-dev-google-20261105T182154Z`.
  - Complete; 47/47 responses from `gemini-4-argon`, all bare words; no failed attempts.
  - Overall 46/47. Its only miss is the D1 task SPD386B-emergent-adjacency-02.
- **GPT-5.6 Sol:** `RUN-gate4b-dev-openai-20261105T175256Z`, **stopped**, no manifest.
  - Recorded: 41 responses, all from `gpt-5.6-sol`.
  - Stopped at SPD190-emergent-adjacency-03 after 4 attempts. Each failed with HTTP 429 `insufficient_quota` / `credit_balance_exhausted`; all 4 are on disk in `attempts/`.
  - Interim score over the 41 recorded answers (not a result): orientation 10/13, appearance 15/16, adjacency 11/12.
  - Resuming needs OpenAI credits. `pnpm gate4b --live --model openai` resumes the same primary run and asks only the 6 unanswered tasks; the configuration check refuses a changed setup.
  - Caveat: if the first resumed attempt fails again, `attempt1` already exists for that task, so the write-once store refuses and the run stops. Nothing is overwritten.
- **Results:** `benchmark/gate4b/gate4b-results.{json,md}` (`pnpm gate4b:results`) cover Astra, Claude and Gemini. GPT-5.6 Sol is excluded until its run is complete.
- **Freeze:** re-verified 163/163.

## 2026-11-04 — Gate 4B: GPT-6 Astra run complete (44/47); defect D1 found; other models not started

- **Run.** `RUN-gate4b-dev-astra-20261104T211813Z`: primary, complete and immutable.
  - 47/47 responses, all from `gpt-6-astra`, all strictly one word, with no infrastructure retries.
  - All evidence hashes match its manifest.
- **Results.** Report: `benchmark/gate4b/astra-results.md`.
  - **Overall:** 44/47.
  - **Orientation:** 13/13; flat-appearance diagnostic 0/13.
  - **Appearance bias:** 15/16, pair exact-match 7/8. SPD190-pair-02 failed: the logo turned 90° on P04 was answered "right", its flat-sheet direction.
  - **Adjacency:** 16/18, yes recall 8/9, no recall 8/9. Both misses are SPD386B.
- **Defect D1** (`benchmark/gate4b/defects.md`): the two SPD386B adjacency golds are not determined by the flat dieline.
  - Across the 51 valid closed-tube foldings in the frozen Gate 4A fold sheet, P06/P07 meet in 25 and P05/P07 meet in 27.
  - Documented, not repaired; the frozen set is unchanged.
  - Proposed handling, which needs owner approval: keep the two tasks, but flag them "underdetermined" in every report.
- **Stopped** before the other three models, as instructed: inspect after Astra, then wait.

## 2026-11-04 — Gate 4B: frozen files overwritten by a stale build, restored by hash; Astra run started

- **What happened.** The first `pnpm gate4b --live --model astra` refused before sending anything: the Gate 4B freeze no longer verified.
- **Cause.** A pre-freeze build had been stopped by its background-task handle when it ran too slowly. On Windows that killed only the shell, not the node process under it. That process kept the old in-memory code (the "LOGO" word logo and the "Labels such as P11" wording) and finished at 12:16, about 13 minutes after the freeze. It overwrote all 47 tasks, the answer key and the contact sheets with that earlier version.
- **Fix.**
  - The frozen files were regenerated from the frozen code by a one-off script, since deleted. Rendering is deterministic.
  - Afterwards the freeze verified 163/163, with no extra files.
  - No frozen code, prompt or image definition changed, and no model saw any task.
- **Lesson.** Before any check or freeze, confirm that no stray build process is still running.

## 2026-11-04 — Gate 4B: development task set built and frozen; dry run done; no model called

- **Scope.** The owner's Gate 4B brief: all 47 frozen Gate 4A candidates become model-facing tasks.
  - 13 orientation, 16 appearance-bias (8 pairs), 18 adjacency.
  - SPD082 21, SPD386B 2, SPD190 24.
  - The plan, metrics, grader and wrapper are in `docs/gate-4b-plan.md`.
- **Freeze.** `benchmark/gate4b/gate4b-dev-freeze.json`, sha256 `91369a9a9ea4741f204bf45ce9b77ee86173d0f4ab54c187fa02b303a5770b46`, 163 files.
  - **Deviation:** the requested path under `benchmark/physical-dev/` would break the frozen Gate 4A test, which rebuilds the 4A freeze from every file in that folder.
- **Assets.**
  - **Images:** frozen dieline lines only, cuts solid and creases dashed (the models have only those two kinds). The panels each question names are shaded and labelled.
  - **Artwork:** the question's arrow, or a shared "F" badge logo, at the frozen rotation.
    - The first logo, the word LOGO, was replaced before freezing: it was about 7 px tall on SPD190's small corner panels.
    - The notation's example label "P11" was replaced by a description of the label format before freezing, because P11 is a real unlabelled panel on SPD190.
  - **Prompts:** a fixed notation block, the frozen question verbatim, and one fixed answer line per answer kind. Adjacency uses `Answer exactly "yes" or "no".` with no choice list.
- **Owner decisions applied.** Pair Exact-Match Rate, with each member a separate request. Adjacency order is fixed by having no list at all.
- **Runner.** Built and tested with a fake transport only.
  - Astra runs first, and the code refuses other models until its run is complete.
  - Gate 3 retry policy; write-once evidence.
- **Dry run** (`pnpm gate4b`, no credentials read):
  - 4 models × 47 bodies all pass the audit;
  - 94 files read, all `model/` files;
  - 0 inputs identical to any Gate 4A file, and 0 forbidden markers.
- **Checks.** 142 tests pass; Gate 1/2/3/4A/4B freezes verify (19, 78, 101, 92, 163).
- **Stopped before live evaluation**, as instructed.

## 2026-11-04 — Gate 4A FROZEN (owner: "Reviewed, freeze it")

- **Freeze.** `benchmark/physical-dev/gate4a-freeze.json`, sha256 `4cfef51faf980e6d9c677c6fad96526990a288a3f4da640bf20ab511caac7d9f`, 92 file hashes. Verify with `pnpm gate4a:freeze --check`.
- **Contents.**
  - Every file under `benchmark/physical-dev/`: kits, records, `saves.log`, photos, fold results, answer keys, task candidates, accepted limits and retired readings.
  - All of `scripts/gate4a/`, `tests/gate4a.test.ts`, `docs/gate-4a-plan.md`, and the three oracle models.
  - The Gate 1/2/3 freeze references, the owner's approval verbatim, and per-structure summaries.
  - No clock time.
- **Readiness confirmed by the script.** All three records are valid, ready and complete. The only open check result is the owner-accepted SPD082 tuck gap. The fold results and answer keys were built from the current records.
- **Lock.**
  - `pnpm gate4a`, `gate4a:fold`, `gate4a:oracles` and `gate4a:candidates` now refuse to run.
  - The review page answers 409 to any record or photo save. This was tested; the freeze still verifies 92/92 afterwards.
- **Gotcha.** The command line lives in `scripts/gate4a/freeze-cli.ts`. Any script whose name ends in `freeze.ts` also triggers the frozen Gate 3 freeze script's command line, which correctly refused and wrote nothing.
- **Checks.** 124 tests pass, typecheck is clean, and Gate 1/2/3 verify (19/19, 78/78, 101/101).
- **Not done (by rule).**
  - No model has been queried.
  - No task is selected for the benchmark.
  - Pair scoring for appearance-bias and the order of adjacency questions are still to be decided before any selection.

## 2026-11-04 — Gate 4A: all three records Complete

- **What happened.** The owner said "Done, all Complete", but the change never reached disk: no save hit the review server. On the owner's instruction ("Yes, set them"), a one-off script set `status` from in-progress to complete on SPD082, SPD386B and SPD190.
- **Checks.** The script validated each record first and refused if anything was missing; nothing was. Each change is logged in that structure's `saves.log` with the previous sha. No other field changed.
- **Re-run.** Fold checks and the answer key were re-run against the new record hashes, with the same results and the same 47 candidates. 122 tests pass, typecheck is clean, and the Gate 1/2/3 freezes verify. The open review pages were reloaded, so a stale page can't save "in-progress" over them.
- **Left before the freeze (Part 10):** the owner reviews `task-candidates.md` and explicitly approves the freeze.

## 2026-11-04 — Gate 4A: orientation answers balanced (owner: "Yes, balance them")

- **Change.** `scripts/gate4a/tasks.ts` now turns each orientation question's arrow on the flat sheet (toward the top, right-hand edge, bottom or left-hand edge). The turn is chosen so the answers cycle up, right, down, left across panels. Each gold answer is still `finalOrientation(panel, turn)`, from the owner's record and the transform.
- **Answers now.**
  - SPD082: up, right, down, left, up (was left ×5).
  - SPD190: up, right, down, left, up, right, down, left.
- **New test.** No orientation answer may appear more than a quarter of the time (rounded up). 122 tests pass, typecheck is clean, and the freezes verify.
- **Still to note.**
  - Appearance-bias pairs are built so the second half's answer is always "up". On SPD082 the first halves are all "left". These should be scored as pairs, both right, which is not yet decided.
  - Adjacency questions are listed yes-first, so the order must be shuffled before any selection.

## 2026-11-04 — Gate 4A: SPD082 arrow spot check — confirmed "left"

- **Resolution.** The owner opened the lid straight up with P11 facing them and confirmed that the sample matches picture B ("Yes, matches B"), where both arrows point left.
  - That agrees with the answer key, so the orientation pipeline is confirmed physically for this case.
  - The first "right" reading was a viewing slip, not a code or record error.
  - Nothing was edited.

What was found while investigating:

- **Result.** Holding SPD082 with P12 on top and P11 facing them, the owner read P11's arrow as **right**. The answer key says **left**.
- **Code checked, no bug found.**
  - The kit draws every arrow toward EPS +y, the top of the sheet. The transform uses the same axes.
  - Valley folds rotate toward the inked side.
  - The right-hand vector in the view rule has the correct sign.
  - In the folded model, every named outer face has its inked side facing outward.
- **Topology alone gives "left".** The lid P12 is joined to P11's right-hand edge on the printed sheet, so standing the box lid-up turns P11 a quarter turn anticlockwise. That holds whatever the fold directions are. Seen from the plain side, or through thin paper, the arrow looks like it points right.
- **Nothing changed.** No code, record or answer was edited.
- **Next.** The owner checks the sample against a picture (`spd082-arrow-check.png`). No orientation or appearance-bias answer is trusted until this is settled.

## 2026-11-04 — Gate 4A: answer key (Part 6) and task candidates (Part 7) built (owner: "Yes, build them")

- **Command.** `pnpm gate4a:oracles` writes `<id>/oracle-answers.json` and `benchmark/physical-dev/task-candidates.{json,md}`. It reads the records and never writes them. No model was queried, and no candidate is selected or shown to a model.
- **Answer key.** All three structures passed the gate; SPD082 passed with its one owner-accepted limit.
  - **SPD082:** arrow direction known on 13/13 panels, face names on 5. Printed side known on 0, because C6 can't judge inside/outside with the tuck gap.
  - **SPD190:** arrow direction known on 23/23 panels, face names on 11, printed side on 19.
  - **SPD386B:** no top or front is named, so no arrow or face answers; adjacency only.
- **Candidates.** 47 in total:
  - SPD082: 21 (orientation, appearance-bias, adjacency);
  - SPD190: 24 (same types);
  - SPD386B: 2 (adjacency).
- **Wording fix.** Orientation questions now name their anchor panels, because "upright" alone does not fix the view.
- **Weakness to note.** Every SPD082 arrow answer is "left", so a model that always says left would score 100% on that type. That type needs balancing (e.g. by artwork rotation) before any selection.
- **Checks.** 121 tests pass, typecheck is clean, and the Gate 1/2/3 freezes verify (19/19, 78/78, 101/101).
- **Open before the freeze:**
  - one physical spot check of the SPD082 arrow (the owner's retired readings said "right" where the answer key says "left");
  - the owner marks each record Complete;
  - the owner reviews the candidates.

## 2026-11-03 — Gate 4A: live fold picture on the review page

- **Why.** The owner found the forms too much and proposed using the book's drawings of each finished shape as the reference. The agreed rule: the book is what the owner checks against. No AI reads fold directions off the drawings, because the benchmark tests exactly that skill and the answer key would become circular.
- **Built.** The review page (`pnpm gate4a:review`) now has a "Folded shape (live)" section.
  - It shows the unsaved draft folded by the same transform engine, with one button per fold. A click flips the fold between mountain and valley, and the picture redraws.
  - Folds that make panels pass through each other are listed in red.
  - Structures whose hinges are all parallel (SPD386B) also get a side profile looking along the folds. `fold-views.svg` from `pnpm gate4a:fold` gets the same profile.
  - The picture endpoint (`POST /api/fold/<id>`) writes nothing. The record changes only when the owner presses Save, through the existing validated save path.
- **Records.** Unchanged; `fold-report.md` results are as below.
- **Waiting on the owner:**
  - choose SPD386B's folds on screen to match the book and their sample;
  - confirm that the SPD082 and SPD190 pictures match the book;
  - decide whether their arrow readings become Unknown.
- **Arrow readings retired (owner: "Yes, set to Unknown").**
  - Every panel's recorded arrow reading in all three records is now Unknown; arrow directions will come from the folded shape.
  - The old values are kept in `benchmark/physical-dev/arrow-readings-retired.json`. Each `saves.log` notes the change and the previous record hash, which matched the owner's last save.
  - Effect on the checks:
    - SPD082 now has 0 inconsistent results.
    - SPD190 has 4 left: its tabs P01, P03, P11 and P13 are recorded "inside" but face out.
- **SPD190 tabs relabelled (owner: "Yes, Mixed / hidden").** P01, P03, P11 and P13 changed from printed face interior to mixed-occluded; `saves.log` has the previous hash. All three structures now have 0 fail and 0 inconsistent results. The warnings left (8 on SPD082, 41 on SPD190) are panels lying on each other with no recorded relationship.
- **SPD386B folds settled (owner picked "AI").**
  - The owner said SPD386B was wrong and shared their sample and the book page. `pnpm gate4a:candidates` (new) lists every fold set (each fold mountain 90°, valley 90° or flat) that folds without collision into a closed tube held by a flap: 234 sets. It draws the 51 with the printed side outside as end-on profiles labelled A–AY (`SPD386B/fold-candidates.{svg,png,json}`).
  - Nothing was read from the photos or the book. The owner compared the shapes with both and picked AI.
  - Applied with the printed side inside, the mirror of the drawn AI. This matches the owner's recorded printed faces, all "inside". Only F05 and F06 changed (mountain → valley); `saves.log` has the previous hash.
  - Result: a floor with an end lip, and a closed tube beside it whose flap P06 lies inside on P02. 0 fail and 0 inconsistent results; C6 is not checkable because the shape isn't convex.
  - The owner confirmed on the sample that the printed side is inside the tube and under the floor ("Yes, that's right").
- **SPD082 tuck (owner: "the lid should be tucked inside the box and not outside").**
  - Recorded as the relationship "P13 tucks into P06"; no fold changed.
  - C4 reports it inconsistent, correctly: the lid (P12) is 99.9 pt deep from its hinge, but the box opening is 93.7 pt. With rigid zero-thickness panels, the tuck hinge sits 6.2 pt (2.2 mm) outside the back wall, so the model cannot place the tuck inside. On paper the lid bows slightly to take up the extra length.
  - The C4 message now gives the gap when two panels are parallel but apart; tolerances are unchanged.
  - The owner accepted it as a known model limit ("Yes, known limit"). It is recorded in `benchmark/physical-dev/accepted-limits.json`; `pnpm gate4a:fold` leaves the result as computed and marks it accepted in the report.
- **SPD190 (owner: "hard to tell but this one also looks correct").** Tentatively confirmed against the book.
- **Zip question answered.** The owner says `dielinebench(8).zip`, given to the outside AI assistant, contained only SPD082, SPD386B and SPD190, so no held-out structure was exposed.
- **Owner notes saved (02:52Z).** All three records now carry the owner's note: "Built on 80 gsm paper, printed oversize. Folds checked on my sample; shape matches the book." They adopted the wording suggested on the review page. No AI-written text remains in any record. The earlier changes (arrows Unknown, SPD386B folds, SPD082 tuck, SPD190 tabs) survived the save, and the records remain "in-progress" until the owner marks them complete.
- **Next (owner approval needed):** Part 6 oracles and Part 7 task candidates, then the owner's final review and the freeze.
- **No oracle, task or freeze; no model queried.**

## 2026-11-03 — Gate 4A: transform engine and consistency checks built (owner: move forward)

- **Owner decision.** Assembly steps are now optional for readiness; without them the assembly sequence is unknown.
- **Engine** (`scripts/gate4a/transform.ts`, `pnpm gate4a:fold`). It folds the frozen panels by the recorded angles exactly, and unknown folds leave panels unknown. Checks C1–C8 are in `scripts/gate4a/checks.ts`, with the tolerances fixed earlier and unchanged.
- **Outputs:**
  - `<id>/fold-result.json` and `<id>/fold-views.svg` (pictures of the folded shape);
  - `benchmark/physical-dev/fold-report.md`.
- **Results:** no engine faults and no panels passing through each other.
  - **SPD082:** a closed box. The 5 recorded arrows (P03, P06, P08, P11, P12) disagree with the folds and face names, which agree with each other.
  - **SPD190:** a closed box with lid.
    - P07's arrow disagrees with P04 and P10, which lie in the same plane.
    - P01, P03, P11 and P13 are recorded "interior", but their printed side faces outward.
  - **SPD386B:** the recorded folds give a zig-zag strip, not a closed shape, so faces and arrows can't be checked. The owner should confirm the picture.
  - Many "lie on each other" warnings: the records hold no relationships.
- **Not built.** Oracles (Part 6), tasks (Part 7) and the freeze wait until the owner resolves these. No record was edited and no model was queried.
- **Checks:** all tests pass, typecheck is clean, and the Gate 1–3 freezes match.

## 2026-11-03 — Gate 4A: samples built; records under review; scale rule relaxed

- **Samples.** The owner built all three samples (80 gsm paper on Letter) and uploaded 8–11 photos per structure. All three records validate with no errors, and every fold is now marked physically established.
- **Provenance.** The first saves were filled from photos by an outside AI assistant, as their notes say. This was flagged under the Gate 4A no-LLM rule. The owner then re-marked every fold as physically established, but the record-level notes still carry the AI text and must be replaced before the freeze.
- **Scale deviation (owner decision).** All prints came out larger than actual size: SPD386B about 160%, SPD190 about 113%, and SPD082 unresolved. Readiness now needs "printed at actual size" answered yes or no, instead of yes; mis-scaled measurements still warn. Rationale is in `docs/gate-4a-plan.md`: fold semantics and the planned checks do not use measured size.
- **Still open before the freeze:**
  - assembly steps and relationships, all empty;
  - owner-written notes;
  - the label contradictions raised in review (SPD190 P14–P23, SPD386B face vs mountain folds, SPD082 bottom panel and scale values);
  - SPD386B back and bottom sharing one photo.
- **No transform engine, oracle or task built; no model queried.**

## 2026-11-02 — Gate 4A started: physical ground-truth infrastructure (awaiting physical review)

- **Started on the owner's instruction.** Development structures: SPD082, SPD386B and SPD190 only. No held-out structures are selected, and SPD256 and SPD212 are not used. Plan: `docs/gate-4a-plan.md`.
- **Print kits.** `pnpm gate4a` writes them to `benchmark/physical-dev/<id>/`:
  - Letter and A4 PDFs, an SVG, a preview, a README, `kit-manifest.json`, a blank `annotation.json` and a `photos/` folder;
  - the frozen Gate 1 lines, unchanged;
  - an id and an up-pointing arrow on every panel (44 of 44), and a fold id per hinge (41 hinges);
  - a 1-inch square and a 50 mm bar, checked in the PDFs at exactly 72 pt and 141.73 pt.
- **Hinges.** Every crease adjacency gets its own fold id (for example F05A–F05D), because the panel pairs on one Gate 1 fold line may fold differently. All three hinge graphs are trees.
- **Annotation schema:** `docs/gate4a-physical-annotation.schema.json` (`dielinebench.gate4a.physical-annotation/1`). Every semantic field starts `unknown`; nothing is inferred.
- **Review page:** `pnpm gate4a:review` (127.0.0.1:4320, local only). Saves are validated and logged in `saves.log`; photo uploads are write-once.
- **Planned, not built:** the transform-engine and consistency-check plans (tolerances fixed in advance) are in the plan. No transform, oracle or task exists yet.
- **Freeze.** None until the physical review is complete.
- **No model was queried.** A test checks the Gate 4A code for network or model use.
- **Checks:**
  - tests: 110 pass (10 new);
  - typecheck clean;
  - Gate 1 19/19, Gate 2 78/78 and Gate 3 101/101 still match.
- **Next:** the owner prints, builds and records the three samples. Stop until then.

## 2026-11-02 — Gate 3 results frozen; Gate 3B GPT-6 Astra supplemental check; Pilot-5 saturated

- **Gate 3 results freeze.** `benchmark/results/gate3-freeze.json` (sha256 `84f82c0dd353b2ed1accb267e897eb4d54ce812e19a3dc76c465251ad2133bd1`) holds 101 file hashes:
  - the report, the primary-runs file, and all run directories (raw responses, graded artifacts, attempt logs, manifests);
  - the harness and the metric definitions;
  - references to the Gate 1 and Gate 2 freezes.
  It was built only after verifying that every manifest hash and harness hash still matched the files the runs used. Check it with `pnpm gate3:freeze --check`.
- **Gemini infrastructure accounting** (`benchmark/results/gate3-gemini-infrastructure-note.md`, read from the attempt logs):
  - scored primary run: 9 × HTTP 503 UNAVAILABLE;
  - aborted run: 4 × HTTP **429** RESOURCE_EXHAUSTED (Free Tier quota 0), not 503 as stated in the owner's brief;
  - 13 transient failures in total, no model output from any of them, nothing scored from them.
- **Gate 3B: GPT-6 Astra.** A separate harness (`scripts/gate3b/`, protocol `docs/gate-3b-plan.md`) and separate results (`benchmark/results/gate3b/`).
  - **Settings:** `gpt-6-astra`, `reasoning.effort: max`, `detail: "original"`, `max_output_tokens` 128000 (the documented maximum, so that answers can't be truncated).
  - **Primary run:** `RUN-gate3b-pilot5-openai-gpt-6-astra-20261102T201835Z`. 11/11 answered, all from `gpt-6-astra`, with no failed attempts.
  - **Results:** 41/41 correct, all 6 counterfactual pairs consistent, 100% strict format.
  - **Report:** `benchmark/results/gate3b/gate3b-astra-report.md`.
- **Conclusion:** Pilot-5 is saturated across all four tested frontier models. Pilot-5 is unchanged, and Gate 4 has not started.
- **Checks:**
  - tests: 100 pass;
  - no key appears in any of the 124 stored files;
  - Gate 1 19/19, Gate 2 78/78 and Gate 3 101/101 all match.

## 2026-11-02 — Gate 3 live runs complete for all three models

- **Google rerun.** The owner enabled billing on the Gemini key's project. Primary run `RUN-gate3-pilot5-google-20261102T192754Z`:
  - 11/11 answered; every response resolved to `gemini-4-argon`.
  - 41/41 canonical units correct, all 6 counterfactual pairs consistent, 100% strict format.
  - 9 transient HTTP 503 errors ("high demand") came before a response. They were retried under the frozen policy, and every attempt is logged in `attempts/`.
- **Stopped first attempt.** `RUN-gate3-pilot5-google-20261102T191803Z` was blocked by the Free Tier quota and returned no response. It stays recorded and is not a primary run.
- **All three models scored 100% on every metric.** Final report: `benchmark/results/gate3-pilot5-report.md`.
- **Checks after the runs:**
  - no API key appears in any of the 94 stored files;
  - Gate 1 19/19 and Gate 2 78/78 still match.

## 2026-11-02 — Gate 3 live runs: Anthropic and OpenAI complete; Google blocked by quota

- **Approval.** The owner approved the live run as configured. That approval was taken to cover the corpus-rights question too; the owner did not object.
- **Freezes.** Gate 1 (19/19) and Gate 2 (78/78) were verified before each run.
- **Anthropic** (primary run `RUN-gate3-pilot5-anthropic-20261102T191407Z`)
  - 11/11 answered; every response resolved to `claude-opus-5-5`.
  - 41/41 canonical units correct, all 6 counterfactual pairs consistent, strict format 100%.
- **OpenAI** (primary run `RUN-gate3-pilot5-openai-20261102T191524Z`)
  - 11/11 answered; every response resolved to `gpt-5.6-sol`.
  - Same result: 41/41, 6/6 pairs consistent, 100% strict format.
- **Google** (`RUN-gate3-pilot5-google-20261102T191803Z`)
  - Stopped: HTTP 429 on all 4 attempts of the first request. The key's project is on the Gemini Free Tier, where `gemini-4-argon` has a quota of 0.
  - No model response was recorded, so no primary run was registered for Google. The next attempt needs paid-tier billing on that project.
- **Interim report** (Anthropic and OpenAI only): `benchmark/results/gate3-pilot5-report.md`.
- **Key check:** no API key appears in any of the 59 stored files.
- **Narrow reading:** both models answered every frozen requirement correctly. Pilot-5 does not separate these two models; this is not a benchmark defect, and Pilot-5 is not modified.

## 2026-10-30 — Gate 3 harness built; dry run passed; waiting for approval before any live call

No model API has been called. Details: `docs/gate-3-plan.md`.

- **Harness** (`scripts/gate3/`, raw HTTPS, no SDK dependency):
  - a frozen-input guard that verifies Gate 1 (19/19) and Gate 2 (78/78) before every command;
  - a request builder that reads only the 22 frozen `model/` files;
  - provider adapters for `claude-opus-5-5`, `gpt-5.6-sol` and `gemini-4-argon`;
  - write-once run storage with an immutable primary run per provider;
  - frozen-grader integration;
  - pre-registered canonical and counterfactual metrics;
  - a report generator.
- **Credentials:** read from namespaced variables `DIELINEBENCH_*_API_KEY`, never `ANTHROPIC_API_KEY`, and never stored. `.env*` is now ignored.
- **Dry run** (`pnpm gate3`):
  - 33 planned requests (3 × 11);
  - all request audits pass;
  - prompt and image hashes match the Gate 2 freeze.

  Output in `benchmark/results/gate3-dry-run-verification.md`.
- **Tests:** 95 pass, including 11 new Gate 3 tests (fake transports, no network).

## 2026-10-30 — Gate 2 complete: Pilot-5 frozen

- **Re-check.** The project owner re-checked the reworded DB-P05 prompt. It is recorded as **not blind** in `docs/manual-review/gate2-review.json` under `rechecks`, tied to prompt sha256 `424e7f2d…e3ff`, and signed off with all five checks agreed. The owner's note was recorded on their instruction in chat, and the original blind review is unchanged.
- **Freeze.** `pnpm gate2:freeze` wrote `benchmark/pilot5/pilot5-freeze.json`, sha256 `2534b4dfb046ae909df11883de2c9476bec91ba310d4d59a42977c79ab851a46`. It holds 78 file hashes:
  - for each of the 11 cases and counterfactuals: the model image, prompt, render spec, artwork and gold answer;
  - the manifest and the Gate 1 freeze;
  - 5 oracle models and 13 code files;
  - the review record, the methodology note, and the P05 prompt as it was at the blind review.

  It records the Gate 1 freeze hash `eb0faa4c…c242` and grader version `dielinebench.pilot5.grader/2`.
- **Verification.** The freeze check passes (78/78), and `pnpm gate2` reports Pilot-5 FROZEN. A second freeze is refused.
- **No model has been queried**, and no model has seen any Pilot-5 image or prompt. Gate 3 has not started.
- **Still open for Gate 3:** confirming that the corpus rights allow sending these derived images to model APIs.

## 2026-10-30 — Gate 2: Pilot-5 built, pre-review corrections applied, awaiting human sanity review (not frozen)

No model has been queried, and no model has seen any Pilot-5 image or prompt. Details are in `docs/gate-2-pilot5.md`.

**Built**

- **Five cases**, DB-P01 to DB-P05, on the frozen Gate 1 Pilot-5 designs (SPD372A, SPD404A, SPD156, SPD082, SPD212):
  - control;
  - cut vs crease under artwork;
  - panel membership;
  - adjacency;
  - full 2D preflight.
- **Six placement counterfactuals.** Each moves one mark while the structure stays fixed, and flips exactly the named answer.
- **Gold answers** come only from the frozen oracles. The build refuses any ambiguous or unclear item.
- **Provenance:** `benchmark/pilot5/pilot5-manifest.json`, tied to the Gate 1 freeze `eb0faa4c…c242`.
- **Review packet:** `pnpm gate2:review`.
- **SPD082 3D feasibility kit:** separate from Pilot-5, with nothing populated.

**Pre-review corrections (owner request, same day)**

1. **Grader version 2 (parsing).** The grader parses the whole reply first, and otherwise extracts exactly one JSON object from prose or a code fence. Zero or several objects make the reply `malformed`. `strictFormatCompliance` is recorded as a diagnostic only.
2. **Metrics.** The grader reports:
   - Complete Case Rate and Macro Requirement Accuracy, with the five cases weighted equally;
   - per-case results, always;
   - Micro Requirement Accuracy as a secondary diagnostic only.
3. **P05 dependent labels.** When a region is partly off the board, `cut` and `off_material` are now one graded unit (regions B and F). P05 goes from 23 to 21 units, and the total from 43 to 41. The expected responses and the geometry are unchanged.
4. **Terminology.** The counterfactuals are now described as placement counterfactuals in the docs, gold files, manifest and packet.
5. **Canonical assets.**
   - The PNGs are the canonical model-facing inputs, and each SVG render spec is stored and hashed.
   - Byte-identical rasters are verified on this Windows machine only.
   - After the freeze, a pixel-only difference on another machine is reported, not fatal.

There were no changes to case difficulty, artwork placement, prompts, source structures or the case list.

**Prompt wording clarification (owner request, same day)**

The shared prompt sentence "The board is the area inside the outermost cut line" was wrong for the multi-piece DB-P05. It now reads: "The board/material is the area inside each separate piece’s outer solid cut boundary. A dieline may contain more than one separate piece. Everything outside all such boundaries is empty space." The same wording is used in all five prompts.

- Only the 11 `prompt.txt` files and their hashes changed.
- The images, render specs, artwork, gold answers, graded units, counterfactuals, evidence and grader are byte-identical.

**Review utility: answer blind first (owner request, same day)**

- For each case, the reviewer now answers the model's question before seeing anything that hints at the answer.
- That answer is graded by the benchmark grader and locked. Only then does the server release the expected answer, evidence, source drawing, "why it matters" and counterfactuals.
- Any difference between the reviewer's answer and the expected one needs a note before sign-off. A case counts as accepted only if it was answered blind, all five checks are agreed and it is signed off.
- No benchmark asset changed.

**Blind review result and P05 rewording (2026-10-30)**

- **Blind review result:** P01–P04 20/20; P05 18/21. The missed labels were B `off_material`, F `off_material` and D `different_piece`.
- **Geometry re-check:** confirmed all three expected answers.
- **Cause:** the P05 prompt's word "problems" was ambiguous. To a designer, artwork bleeding past the edge is not a problem.
- **Fix:** the P05 prompt (shared by DB-P05-CF1) now asks for "every structural condition that applies based only on the dieline geometry", with neutral definitions. The change was made before the freeze and before any model was queried.
- **Unchanged:** images, geometry, artwork, gold answers, graded units, counterfactuals and grader. The existing answer tokens are kept.
- **Review record:** the original blind review is kept unchanged and is now locked. A separate, non-blind re-check of the new P05 wording is required before the freeze.
- Full account: `docs/manual-review/gate2-review-methodology.md`.

**Still needed before Gate 2 can freeze**

1. The project owner's non-blind re-check of the reworded DB-P05 prompt (`pnpm gate2:review`).
2. Confirmation that the corpus rights allow sending these derived images to model APIs in Gate 3.

## 2026-10-30 — Gate 1 complete and approved; pool frozen

Gate 1 was independently reviewed and **approved** after the human design review. Gate 2 has not started, and no model has been queried.

**Final results**

| Measure | Result |
|---|---|
| Pool designs signed off by the human designer reviewer | 13/13 |
| Structure checklist items accepted (all six items on every design) | 13/13 designs |
| Precommitted human probes labelled | 52/52 |
| Panel: determinate agreement | 30/30 |
| Panel: ambiguous accepted | 22/22 |
| Line: determinate agreement | **31/41** |
| Line: ambiguous accepted | 11/11 |
| Line disagreements resolved | 10 |
| Unresolved disagreements | 0 |
| Automated grid agreement (definite `panelAt` answers vs JPG raster) | 61,996/61,996 |

Human line agreement is 31/41 on determinate answers, not 100%. All 10 disagreements are documented with a resolution.

**Review-instrument limitation, found during Gate 1**

- The 10 line disagreements are all "near cut" probes. Each point sits about 6 units inside its panel, and the oracle answers "no line" there.
- In the v1 review utility, the marker's 6-unit tick visually touched the nearby cut, and the "line" question did not say how close counts. The reviewer labelled the cut.
- Kept as recorded:
  - the original human labels;
  - the original oracle answers;
  - all 10 disagreement records and their resolutions.
- These probes were not relabelled or regenerated.
- No human-labelled probe confirms a determinate `cut` answer from `lineKind`. That kind rests on the raster check and unit tests only.
- The reviewer reported the utility was hard to follow. Human line labels are a weak signal; panel labels are the stronger one.
- **If the review utility is reused,** fix the marker and the prompt first so the exact queried coordinate is unambiguous: the marker must not touch nearby lines, and the question must say how close counts. Do not modify Gate 1 evidence retroactively.

**Closure changes**

- **Closed gaps:** `corpus/reports/gate1/gap-review.md` no longer shows `pending`. Each gap's verdict is now "accepted via Gate 1 design sign-off", taken from that design's `closedGaps` checklist item. No separate per-gap review took place.
  - 12 gaps exist across five pool designs.
  - None exceeds 1.5 units; the longest is 1.441 units.
- **Pool status:** `corpus/pool/gate1-pool.json` now has status `frozen` and records the approval date.
  - The approval is recorded by hand in `GATE1_APPROVAL` (`scripts/gate1/pool.ts`).
  - `pnpm gate1` now fails if the exit stops being ready.
- **Freeze manifest:** `corpus/pool/gate1-freeze.json`, written by `pnpm gate1:freeze` (`scripts/gate1/freezeManifest.ts`).
  - It records SHA-256 hashes of the pool file, the 13 oracle models, the three review files, `oracle-validation.json` and the Gate 1 report.
  - It also records the design IDs, the Pilot-5 IDs, probe counts and the unresolved count.
  - It is deterministic and records no clock time.
  - `pnpm gate1` and `pnpm gate1:freeze --check` verify it and fail on any mismatch.
- **Final verification:** `corpus/reports/gate1/final-verification.md`.

## 2026-10-28 — Gate 1 human-review revision (engineering accepted provisionally)

**Done**

- **Human probe burden reduced.** Only 52 probes (4 per design) now need human labels, down from 156.
  - They were chosen by a fixed algorithm before any label existed, and locked in `docs/manual-review/gate1-human-probe-selection.json`.
  - Every run of `pnpm gate1` verifies the lock and fails if the probes or the selection would change.
  - The other 104 probes stay in `corpus/reports/gate1/probes.json` as automated diagnostics.
- **Structure checklist revised** to six items plus sign-off:
  - panels;
  - pieces;
  - line semantics;
  - neighbours;
  - closed gaps;
  - no misleading drafting artifacts.

  A sign-off is refused unless every item is answered, and any "disagree" needs a note.
- **Local review utility:** `pnpm gate1:review` serves one page on 127.0.0.1 and writes the two existing review files.
  - It never serves the oracle's answers, so labels are given blind.
  - It only accepts the 52 precommitted probes and valid label values.
  - It refuses cross-origin writes.
- **Scoring rules:**
  - A definite oracle answer must equal the human label.
  - An ambiguous answer accepts `on-line`, `unsure` or one of its declared candidates.
  - Each disagreement stays unresolved until a `resolution` is written for that probe.
  - Oracle geometry is never changed to make a label pass.
- **Gate 1 report updated.** It separates the 156 automated probes and their raster agreement (96/96 determinate) from the 52 human probes, and shows the exit status.
- **Tests:** `pnpm test` passes, 64 tests.

**Gate 1 exit needs (project owner)**

1. All 13 structure checklists signed off with every item agreed.
2. All 52 precommitted probes labelled.
3. Every disagreement resolved.

`pnpm gate1` prints the exit status. Gate 2 has not been started.

## 2026-10-27 — Gate 1 (narrowed) complete, awaiting human design review

**Done**

- **Decisions D1–D6** recorded in `docs/gate-1-plan.md`, which replaces the earlier 30-design draft.
- **Oracles** (`packages/oracles`), each with an explicit ambiguity state (3-unit band): `panelAt`, `regionCrossings`, `adjacentPanels`, `pieceOf`, `pieceCount`, `panelCount`, `lineKind`.
- **Independent checks** for pool designs (`scripts/gate1/checks.ts`):
  - JPG flood-fill regions, compared against panels and areas;
  - adjacency, compared against Gate 0's lists and the JPG seams;
  - pieces;
  - solid vs dashed for each path in the JPG;
  - a list of closed gaps;
  - grid agreement of `panelAt` with the JPG raster.
- **Pool:** 13 designs (`corpus/pool/gate1-pool.json`). 14 of the 27 shortlisted designs are excluded, each with a reason.
- **Main finding: pinched faces.** In SPD150, SPD258 and SPD260, lines that should meet miss slightly, so separate walls become one geometric face. They are excluded.
- **Review material:**
  - local review packet with per-probe crops (`corpus/reports/gate1/review-packet/`, gitignored);
  - 156 probe points;
  - 12 closed gaps, none over 1.5 units.
- **Fold annotation:** 5 candidate structures, a JSON schema and empty templates. Nothing was populated or inferred.
- **Pilot-5 structure recommendation:** SPD372A, SPD404A, SPD156, SPD082, SPD212. No questions were written.
- `pnpm test` passes: 28 new oracle tests plus the Gate 0 suite (61 in total). Gate 0 outputs are unchanged.

**Waiting on the human reviewer** (superseded on 2026-10-28: see the entry above)

**Not done (by design)**

- No model queried; no prompts, questions or rubrics.
- No artwork created; nothing published.
- Gate 2 not started.

## 2026-10-27 — Gate 0 approved; Gate 1 planned (not started)

- Gate 0 approved by the user.
- Gate 1 plan written: `docs/gate-1-plan.md`. Waiting on decisions D1–D6 and approval of the plan before any Gate 1 work begins.

## 2026-10-27 — Gate 0 complete, awaiting review

**Done**

- TypeScript workspace (strict, pinned dependencies) with three packages: `eps-parser`, `geometry`, `corpus-analyzer`. No API key and no network access are needed after `pnpm install`.
- Inventory: 196 EPS and 196 JPG, all paired and SHA-256 verified, working copies in `corpus/raw` (gitignored).
- Parser: 196/196 parsed, 0 unknown operators, DOS EPS container supported.
- Classification, features, panel segmentation, complexity score, rankings, previews, 15 contact sheets, all-corpus pixel correspondence, 5 manual-validation reports, anomaly report, 27-design shortlist, dataset index.
- 33 tests passing (`pnpm test`), including real-corpus tests and negative controls for the correspondence metric.

**Not done (by design, Gate 0 boundary)**

- No model was queried, no benchmark task or answer rubric was created, and no artwork was generated.
- No fold angles or mountain/valley directions were inferred, and nothing was published.

**Open questions for the reviewer**

1. Sign off the manual-validation reports (`corpus/reports/manual-validation/`); these were reviewed by the AI assistant only.
2. Meaning of the dotted lines (SPD290, 292, 298, 302, 304, 332) and the variant dashes (SPD288, 292, 298, 322).
3. Is the 3-unit drafting-gap tolerance acceptable, or should gap closing be reviewed per file?
4. Should knockout-fill files (SPD196, 330, 332, 350, 352) be clipped to their visible geometry in Gate 1, or dropped?
5. Is a designer-level "panel" (glue strip vs. dust flap vs. body panel) needed in Gate 1, or are geometric faces enough?
6. Redistribution rights for the corpus and its derived renders. Previews and contact sheets are gitignored until this is confirmed.

## 2026-11-06: owner facts in

Name, background, cost of failure and licence are in the template, in the owner's words. Video rebuilt (4:01, synthetic voice-over, name and reprint cost added). `docs/wrong-replies.md` holds all 15 wrong replies. Test ZIP rebuilt and verified from a clean unzip. No frozen file changed. Still open: the owner's confirmations, analysis decision, video link and upload.

## 2026-11-06: video voice

Voice-over regenerated in the owner's ElevenLabs voice (ONYX, Eleven v4), same script and slides. Video is now 3:54. Claude cannot hear it, so the owner still has to listen to it.
