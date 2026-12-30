# DielineBench

**Can multimodal frontier models correctly reason about flat structural designs that become physical objects after cutting, folding and assembly?**

The model sees pixels. The grader sees geometry.

Entrant: Stephen Fitzgerald

## Short description

DielineBench is an eval from structural packaging design. A designer lays out artwork on a flat dieline and has to know which way it will point once the sheet is folded. Models read flat drawings perfectly, so this eval tests the next step: eight tasks on two packaging structures no model had seen ask which way printed artwork points on the folded box, and answers come from exact geometry. All four models did well overall, from 78% to 100% of 160 answers, and GPT-6 Astra made no mistakes. Claude Opus 5.5, Gemini 4 Argon and GPT-5.6 Sol each repeatedly gave the exact opposite of the right answer on specific tasks, usually because they put a panel on the mirror-image side of the box.

## Video walkthrough

https://drive.google.com/file/d/1VKfdZrt4Ru2LtkjTKLUrld7xUQ6CWLzq/view?usp=sharing

## Domain and expertise

Structural packaging design and prepress. I have 20 years of experience in the printing industry and have designed packaging for all of them; we would pay industrial designers to make the dielines. I hold a bachelor's in UX design and a master's in information technology management, and I am an AI trainer for micro1.

The eval draws on three things a packaging designer does routinely: reading cut and crease lines on a dieline, knowing how a structure assembles, and picturing where artwork ends up before anything is made. The designer chose the capability to test, marked real samples of the development structures, confirmed the fold rules and reviewed every task and reference answer.

## What it tests and why it matters

**What it measures:** models see a flat packaging dieline and must say which way printed artwork points on the folded box. The test is whether a model can follow a flat drawing into the object it becomes, not whether it can read the drawing.

**Who it is for:** teams building multimodal models that must reason about physical objects, and packaging designers, prepress operators and print buyers considering AI in that work.

**Why the gap matters:** a dieline is a flat drawing. Solid lines are cut, dashed lines are creased, and the sheet is folded into a box. Artwork is printed while the sheet is flat, so its direction on the finished box is set before anything is made. A flat layout can look right on screen and still be wrong once it is made: artwork upside down, a logo on the wrong face, required information inside the box, or a label on a flap. A failure can cost you your reputation and a large sum, sometimes thousands of dollars in reprints.

**Why it is hard, before any model is run:** the artwork turns with each fold between it and the panels the viewer is told to hold, and nothing on the flat sheet shows the result. Most tasks then change the viewpoint as well: under the box, or inside a tray where a panel has gone over the wall. Only one or two folds are involved, so this is not a long puzzle. A designer does it by picturing the box. It cannot be read off the drawing.

**What it does not do:** it does not make questions harder with tiny graphics, ambiguous wording, hidden conventions or clutter. Difficulty comes only from the folding. If models solve a task, that is reported as a result.

### How the eval was built

Each task is one image of a flat dieline plus one question. Answers come from exact cut-and-crease geometry and a rigid fold calculation, not from another model's judgement. The work ran through a chain of gates. Each was reviewed by a human packaging designer and frozen with file hashes before the next began, so nothing could be tuned after a model saw it.

| Gate | What it did |
|---|---|
| 0 | Parsed 196 licensed structural-packaging designs into exact cut and crease geometry: 196/196 files, no unknown geometry operators |
| 1 | Chose a 13-design pool and built code that answers structural questions exactly; 61,996/61,996 independent grid checks agreed |
| 2–3 | Pilot-5, a flat-reading test. All four frontier models scored 41/41, so flat reading alone does not separate them |
| 4A | Physical ground truth: real samples of three development structures were cut, folded and annotated |
| 4B | 47 folded-object questions, frozen before any model saw them, asked of all four models |
| 5 | Final held-out benchmark on two structures no model had been shown |

### The eight tasks

Capability tested: **Physical Orientation Reasoning**.

- **Held out:** two structures, a closed tuck-top box and an open tray with doubled walls. Every request ever sent in earlier gates was checked by program, and neither structure appeared in any of them.
- **Eight tasks:** four per structure, with two of each answer direction and one of each per structure. Six use arrows and two form an appearance pair: the same logo on one panel, once upright on the sheet and once turned so that it ends upright on the object. Each task's panel, correct answer and reason for difficulty are in the task table under the results.
- **No trivial answers:** on all eight, the correct answer differs from the way the artwork points on the flat sheet.
- **Reference solutions:** for each panel, an exhaustive search tried every way the relevant folds could go and kept those that fit what the prompt states. Every surviving assembly gave the same direction, and that direction is the reference answer. The search is shown to fail when the prompt leaves the assembly open. The proofs are in `evidence/tasks/*/task.json` and `evidence/determinacy.json`.
- **Fixed before any model saw a task:** the selection rule, balancing rule, prompts, grader, metrics, number of trials and request wrapper, all in one hashed manifest.
- **Trials:** each task is asked 5 times per model, each a fresh API request with no history, tools or system prompt, holding only the flat image and the prompt. The number was fixed before any request. Every trial is reported and none is replaced. Failures such as HTTP 429 or 503 are retried and logged apart from answers.

### Scoring

Grading is automated code, with no model in it. Each task has one correct direction. The prompt asks the model to explain briefly, then end with one line: `Final answer: up`, `right`, `down` or `left`. The grader reads that line and only checks the direction, never the reasoning. It also accepts one clear direction written another way, marks conflicting answers invalid, keeps raw output, and records format compliance separately.

A correct answer scores 1. A wrong or invalid answer scores 0. The primary metric, Held-Out Physical Orientation Accuracy, is correct out of 8 in trial 1, always reported with the per-task and per-structure results. Also reported: pass rate across all trials, pass^5 (tasks right in every trial), complete held-out set, score per structure, direction confusion matrix, appearance pair exact match, and a diagnostic for answers that simply repeat the flat direction.

The grader was tested before any model output existed. `pnpm gate5:grader-check` passes every reference answer through it in 23 written forms, including reasoning that names other directions on the way, and tries every wrong direction in the same forms, along with answers that list several directions, hedge between two, conflict or say nothing. It accepted 184/184 right answers and refused 648/648 wrong or hedged ones. That test caught one real false pass, `Final answer: up or left`, which the grader now refuses. `pnpm submission:verify` repeats the test from the ZIP.

An earlier grader was too strict and marked prose answers wrong (issue D2). That is why this one exists.

On the real run, all 160 replies ended with the requested line and none was invalid. All 15 wrong replies were read: in each, the reasoning reaches the same direction as the final line, so none is a false fail. Right answers are graded on the direction only, so a reply could reach the right answer by faulty reasoning; the 145 right replies were not all read for that.

## Setup and run instructions

Requirements: Node 20 or later (tested on 24) and pnpm 8 (`npm install -g pnpm@8`). Dependencies are pinned in `package.json` and `pnpm-lock.yaml`.

**Check the published scores, in one command.** No corpus, API key or model access is needed. It takes under a minute and costs nothing.

```bash
pnpm install && pnpm submission:verify
```

This checks every prompt, recorded reply and report in `evidence/` against the frozen manifests, checks each reference answer against its proof, and tests the grader. It then parses and grades every raw reply again, ignoring the recorded grades, and rebuilds each model's scores, trial by trial. **Expected result:** the same pass rates as the table below, and the line "evidence verifies".

**Run the whole eval from scratch.** Copy `.env.example` to `.env` and fill in your API keys, or set the same variables in your shell. Then:

```bash
pnpm install && pnpm submission:rerun --model all --trials 5
```

This sends all eight tasks, from `evidence/tasks/`, to all four models five times each, and writes `rerun-<model>.json` beside the scores it prints. To run one model, use `--model astra`, `anthropic`, `openai` or `google`. **Expected result:** pass rates in the range of the recorded trials. A new run is a new sample, so answers can differ.

**Runtime and cost:** at 5 trials, one model takes about 15 to 75 minutes and costs about $2 to $4.50. All four take about 3 hours, one after another, and cost about $10. Gemini 4 Argon was the slowest, partly because of high demand on the day. Costs are estimated from recorded tokens at list prices noted on November 6, 2026; the OpenAI and Google prices come from secondary sources, and GPT-5.6 Sol's is inferred.

Rebuilding the benchmark itself from the source designs needs the corpus, which is not included.

## Models tested and results

| Model | Exact model ID | Settings |
|---|---|---|
| OpenAI GPT-6 Astra | `gpt-6-astra` | Reasoning effort max, provider default sampling |
| Anthropic Claude Opus 5.5 | `claude-opus-5-5` | Effort high, provider default sampling |
| OpenAI GPT-5.6 Sol | `gpt-5.6-sol` | Reasoning effort high, provider default sampling |
| Google Gemini 4 Argon | `gemini-4-argon` | Thinking level high, provider default sampling |

Temperature is not set on any model: Claude Opus 5.5 rejects it, Gemini 4 Argon ignores it, and it is not documented for the two OpenAI models with reasoning on. Each model had 5 runs per task. Run dates, resolved model names and token counts are in the run record below.

### Held-out results

| Model (version, settings) | Trials per task | Pass rate | pass^5 | Correct / 8 by trial | SPD134 | SPD256 | Estimated cost, all trials |
|---|---|---|---|---|---|---|---|
| OpenAI GPT-6 Astra (gpt-6-astra, effort max, provider default sampling) | 5 | 100% (40/40) | 100% (8/8) | 8, 8, 8, 8, 8 | 100% (20/20) | 100% (20/20) | about $4.49 |
| Anthropic Claude Opus 5.5 (claude-opus-5-5, effort high, provider default sampling) | 5 | 90% (36/40) | 75% (6/8) | 8, 7, 7, 7, 7 | 85% (17/20) | 95% (19/20) | about $1.92 |
| OpenAI GPT-5.6 Sol (gpt-5.6-sol, effort high, provider default sampling) | 5 | 78% (31/40) | 63% (5/8) | 5, 6, 7, 7, 6 | 85% (17/20) | 70% (14/20) | about $2.13 |
| Google Gemini 4 Argon (gemini-4-argon, effort high, provider default sampling) | 5 | 95% (38/40) | 88% (7/8) | 8, 8, 8, 7, 7 | 100% (20/20) | 90% (18/20) | about $1.71 |

Pass rate: correct answers over all attempts. pass^5: tasks answered correctly in every trial. Cost is estimated from recorded tokens at list prices.

**Primary run (trial 1)**

| Run | Correct / 8 | Complete held-out set | SPD134 | SPD256 | Appearance pair exact | Flat-direction answers | Invalid | Strict format |
|---|---|---|---|---|---|---|---|---|
| OpenAI GPT-6 Astra | 8/8 | yes | 4/4 | 4/4 | yes | 0/8 | 0 | 8/8 |
| Anthropic Claude Opus 5.5 | 8/8 | yes | 4/4 | 4/4 | yes | 0/8 | 0 | 8/8 |
| OpenAI GPT-5.6 Sol | 5/8 | no | 3/4 | 2/4 | yes | 0/8 | 0 | 8/8 |
| Google Gemini 4 Argon | 8/8 | yes | 4/4 | 4/4 | yes | 0/8 | 0 | 8/8 |

Flat-direction answers: how often the answer was the way the artwork points on the flat sheet, as if folding did not move it. It is a diagnostic, not a score.

**Tasks**

| Task | Structure | Panel | Type | Flat direction | Correct answer | Why it is hard |
|---|---|---|---|---|---|---|
| H01 | SPD134 | P14 | arrow | right | up | 2 folds from the panels the prompt fixes. Seen from underneath, so the reader turns the view over as well as following the folds. |
| H02 | SPD134 | P02 | arrow | up | left | 1 fold from the panels the prompt fixes. Read from outside the box. |
| H03 | SPD134 | P05 | arrow | right | down | 1 fold from the panels the prompt fixes. Seen from underneath, so the reader turns the view over as well as following the folds. |
| H04 | SPD134 | P07 | arrow | down | right | 1 fold from the panels the prompt fixes. Read from outside the box. |
| H05 | SPD256 | P14 | arrow | up | left | 2 folds from the panels the prompt fixes. The panel goes over a wall top and is read from inside the tray. |
| H06 | SPD256 | P16 | arrow | up | right | 2 folds from the panels the prompt fixes. The panel goes over a wall top and is read from inside the tray. |
| H07 | SPD256 | P04 | logo pair | up | down | 2 folds from the panels the prompt fixes. The panel goes over a wall top and is read from inside the tray. Logo pair with H08: the same panel, the logo turned the other way on the sheet. |
| H08 | SPD256 | P04 | logo pair | down | up | 2 folds from the panels the prompt fixes. The panel goes over a wall top and is read from inside the tray. Logo pair with H07: the same panel, the logo turned the other way on the sheet. |

**Per question**

Each cell: correct answers out of the trials run, then the answers given.

| Task | Structure | Panel | Type | Gold | OpenAI GPT-6 Astra | Anthropic Claude Opus 5.5 | OpenAI GPT-5.6 Sol | Google Gemini 4 Argon |
|---|---|---|---|---|---|---|---|---|
| H01 | SPD134 | P14 | arrow | up | 5/5: up ×5 | 5/5: up ×5 | 5/5: up ×5 | 5/5: up ×5 |
| H02 | SPD134 | P02 | arrow | left | 5/5: left ×5 | 5/5: left ×5 | 5/5: left ×5 | 5/5: left ×5 |
| H03 | SPD134 | P05 | arrow | down | 5/5: down ×5 | 5/5: down ×5 | 5/5: down ×5 | 5/5: down ×5 |
| H04 | SPD134 | P07 | arrow | right | 5/5: right ×5 | 2/5: right ×2, left ×3 | 2/5: left ×3, right ×2 | 5/5: right ×5 |
| H05 | SPD256 | P14 | arrow | left | 5/5: left ×5 | 5/5: left ×5 | 1/5: right ×4, left ×1 | 5/5: left ×5 |
| H06 | SPD256 | P16 | arrow | right | 5/5: right ×5 | 5/5: right ×5 | 3/5: left ×2, right ×3 | 3/5: right ×3, left ×2 |
| H07 | SPD256 | P04 | logo pair | down | 5/5: down ×5 | 5/5: down ×5 | 5/5: down ×5 | 5/5: down ×5 |
| H08 | SPD256 | P04 | logo pair | up | 5/5: up ×5 | 4/5: up ×4, down ×1 | 5/5: up ×5 | 5/5: up ×5 |

**Run record**

| Model | Resolved model | Run dates | Requests | Input tokens | Output tokens | Median latency | Total request time | Infrastructure failures | Appearance pair exact | Flat-direction answers | Invalid |
|---|---|---|---|---|---|---|---|---|---|---|---|
| OpenAI GPT-6 Astra | gpt-6-astra | 2026-11-06 to 2026-11-06 | 40 | 85020 | 72759 | 48.3 s | 36 min | 0 | 5/5 trials | 0/40 | 0 |
| Anthropic Claude Opus 5.5 | claude-opus-5-5 | 2026-11-06 to 2026-11-06 | 40 | 98155 | 76163 | 21.1 s | 14 min | 0 | 4/5 trials | 1/40 | 0 |
| OpenAI GPT-5.6 Sol | gpt-5.6-sol | 2026-11-06 to 2026-11-06 | 40 | 85020 | 89525 | 24.1 s | 20 min | 0 | 5/5 trials | 0/40 | 0 |
| Google Gemini 4 Argon | gemini-4-argon | 2026-11-06 to 2026-11-06 | 40 | 58430 | 159224 | 63.4 s | 76 min | 8 | 5/5 trials | 0/40 | 0 |

Infrastructure failures are failed HTTP attempts, such as 429 or 503. They are logged apart from answers and are never graded.

### Development results (Gate 4B)

Scores below are the clean view, which leaves out two questions found to be underdetermined by the flat image (issue D1). The frozen raw scores are kept alongside it.

| Model | Overall /45 | Physical orientation /29 | Valid adjacency /16 | Frozen raw /47 |
|---|---|---|---|---|
| Gemini 4 Argon | 45 | 29 | 16 | 46 |
| GPT-6 Astra | 44 | 28 | 16 | 44 |
| GPT-5.6 Sol | 41 | 25 | 16 | 42 |
| Claude Opus 5.5 | 41 | 25 | 16 | 5 (41 with a first-line reading; see D2) |

All four models answered every valid "do these panels meet?" question correctly. The only clean category that separates them is **physical orientation after folding**: which way artwork points once its panel is folded into place. These are development results on three structures. They show where to aim the held-out test; they do not show that models "can't understand packaging". The supported finding is narrower: on these physically grounded development tasks, final artwork orientation after folding was the only tested capability family that consistently separated frontier models. The held-out test asks whether that generalizes to untouched structures.

## Failure analysis

145 of 160 answers were right. Four tasks (H01, H02, H03, H07) were never missed. All 15 wrong answers were the exact opposite of the right answer, and 14 of them swapped left and right. Only one repeated the direction on the flat sheet, so models are not ignoring the fold. None hedged: each wrong reply gives a clear explanation and a confident answer. Transcripts for each task are in `evidence/final-transcripts.md`, under that task's heading.

| Task | Wrong answers | What went wrong |
|---|---|---|
| H04, closed box, side panel | Claude Opus 5.5 3/5, GPT-5.6 Sol 3/5 | Both put P07 on the left side of the box. It is on the right. This is the task where models came closest: the same two models got it right in other trials. Two Claude replies set up axes with x to the right, y down the image and z toward the viewer, which is a mirrored set of axes, then used a right-handed cross product, so everything after that was mirrored. |
| H05, tray, inner wall | GPT-5.6 Sol 4/5 | Sol puts P14 on the left wall, the same side it is on in the flat sheet. With the printed side out, the base underneath and P23 toward you, the sheet has been turned over, so that wall is on the right. |
| H06, tray, inner wall | GPT-5.6 Sol 2/5, Gemini 4 Argon 2/5 | The same mistake on the other wall. One Gemini reply says to tilt the top of the sheet away from you until the printed side faces down, but that tilt leaves it facing up. Getting the print down with P23 in front also takes a half turn, and the half turn swaps left and right. |
| H08, tray, logo pair | Claude Opus 5.5 1/5 | The one error that is not left and right. It says that moving up the sheet on the back wall means moving down the wall toward the base. |

**Main failure mode and hot take:** models can fold; they lose the mirror. Their replies read like a designer's reasoning, get each crease right, and then describe the mirror image of the box. This is the mistake a designer fears most, because nothing looks wrong until the carton is made: the flat art is fine and only the side is wrong. It is not something frontier models cannot do: GPT-6 Astra answered all 40 correctly at its highest reasoning setting. It is something most of them do not do reliably. A model that gets the same task right three times and wrong twice cannot be trusted to check artwork without a person or a fold simulation behind it. Closing the gap would take keeping a consistent left and right through turning the object over, which is what a designer gets for free by holding the box.

**Transcripts:** `evidence/final-transcripts.md` holds each task's prompt and, for each model, a failing reply where there is one. Every raw provider reply for every trial is under `evidence/results/`.

## Prior work and sources

- **Prior work:** the hackathon opened on October 30, 2026. Corpus parsing (Gate 0) and the first version of the design pool (Gate 1) were done on October 27–28. Everything from Gate 2 onward, including every model evaluation and the whole held-out benchmark, was built during the hackathon.
- **Datasets:** the structural designs are from a book of designs, *Structural Package Designs*, which the entrant holds a full licence for through working in the industry, including commercial licensing. The entrant holds the rights to the eight task images in `evidence/tasks/`, which are included so a judge can run the eval. The source corpus is not needed for that and is not included.
- **Existing benchmarks:** no tasks or task ideas were adapted from an existing benchmark.

## How AI tools were used

The entrant conceived and designed this eval and directed the work: the capability tested, the staged gate process, the source designs and every review decision. It was built with Claude Code, which wrote the code and tests and drafted the fold rules, the task prompts, the documents and this README under that direction. It also built the video from the script, with a synthetic ElevenLabs voice the entrant chose.

The entrant, a packaging designer, reviewed that work by: choosing the capability to test; cutting, folding and marking the three development samples; confirming or rejecting each proposed fold rule from 3D pictures, which caught one wrong rule (bottom panels that tuck into each other rather than glue); and checking all eight tasks and reference answers against a 3D view before the freeze. The failure analysis above was drafted by Claude from the transcripts; the entrant reviewed it and agrees with it.

No model was used to grade answers.

## Known limits

We report these because they change how far the results can be trusted.

- **Small.** Eight tasks on two structures. Differences of one or two tasks between models are not meaningful on their own. Five trials show how stable each answer is, not how models do on other boxes.
- **The best model left no headroom.** GPT-6 Astra scored 40/40, so these tasks do not show a limit for that model, and it was run at a higher reasoning setting than the others. The failures are real but they are not universal.
- **A generous setup.** Each model was told the assembly and asked to reason in writing. Harder conditions were not tested.
- **The held-out answers rest on confirmed geometry, not built samples.** Development answers were checked against physical samples. For the two held-out structures, no sample was made: software proposed the assembly from plain rules, the designer confirmed each rule from 3D pictures, and one rule was corrected that way. Folds that could not be settled were left unknown and no question uses them.
- **An evaluated model helped build this.** The entrant built the benchmark with Claude Code, and Claude Opus 5.5 is one of the four models evaluated. Answers come from fixed rules and geometry code, confirmed by a human, not from a model's judgement of a question. The fold rules were still drafted in those sessions, so this is a real conflict of interest and we disclose it.
- **Held-out prompts differ from development prompts in one line.** Gate 4B asked for one word, and three of the four models gave nothing else, so their failures could not be read. The held-out prompts ask for brief reasoning, then a final line. Written reasoning may change how models do, so held-out scores should not be compared directly with Gate 4B scores.
- **Assembly information is stated.** Each held-out prompt gives one neutral sentence about the finished object, because the proof needs it. The test is therefore orientation reasoning given the assembly, not working out the assembly from nothing.
- **One designer.** Reviews were by one human designer, not a certified structural-packaging engineer.
- **Development record help.** Some Gate 4A records were partly filled in with an outside AI assistant.
- **Issue D1.** Two development adjacency questions turned out to be underdetermined by the flat image. They stay in the frozen record and are left out of the clean view.
- **Issue D2.** The frozen development grader rejected replies that answered first and explained afterwards, which is why Claude Opus 5.5 scores 5/47 raw. The held-out grader accepts one clear final direction with prose around it, and marks conflicting answers invalid.
- **Connection change during the run.** The frozen runner gave up on some models after 5 minutes without a reply. Gemini 4 Argon passed that limit under load in trial 1, so those requests were retried and logged as infrastructure failures, never as answers. Trials 2 to 5 used the longer-waiting connection that GPT-6 Astra had used from the start. This changed how long the client waits and nothing that was sent. `pnpm submission:rerun` uses that connection for every model.
- **An extra file in the freeze.** A start-up log was hashed into the final manifest by mistake. It has no bearing on any task, answer or score. See `docs/progress.md`.
- **Model replies vary.** A new run is a new sample, so a re-asked model can differ from the recorded trials. The recorded scores can be checked exactly; the re-asked ones should land in the same range.

## Where things are

| What micro1 asks for | Path |
|---|---|
| Tasks: inputs | `evidence/tasks/*/model/prompt.txt`, `evidence/tasks/*/model/image.png` |
| Tasks: expected outputs and proofs | `evidence/answer-key.json`, `evidence/tasks/*/task.json`, `evidence/determinacy.json`, `evidence/fold-result-*.json` |
| Scoring logic | `scripts/gate5/grade.ts`, `scripts/gate5/metrics.ts`, `scripts/gate5/grader-check.ts` |
| Harness | `scripts/submission/rerun.ts`, `scripts/gate5/evaluate.ts` |
| Results: raw outputs and scores | `evidence/results/`, `evidence/final-results.md`, `evidence/final-results.json` |
| Transcripts | `evidence/final-transcripts.md` |
| Dependencies and keys | `package.json`, `pnpm-lock.yaml`, `.env.example` |
| Human review | `evidence/review.json` |
| Hash manifests | `evidence/final-benchmark-freeze.json`, `evidence/final-results-freeze.json` |
