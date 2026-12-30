# Gate 4B — 3D physical-transformation development stress test

**Status:** development experiment, defined and frozen before any model sees a Gate 4B task. It is not the final held-out benchmark.

**Goal:** find which physically grounded 2D→3D reasoning capabilities, if any, current frontier multimodal models fail.

**Allowed conclusion:** "On the frozen Gate 4B development set, model X failed these physical-transformation categories." The set covers three development structures, so it supports no general claim such as "AI cannot understand packaging".

## Inputs and boundaries

### Frozen inputs

- Gate 1–4A freezes are verified in full before every Gate 4B command:
  - Gate 1: `eb0faa4c…c242`
  - Gate 2: `2534b4df…1a46`
  - Gate 3: `84f82c0d…33bd1`
  - Gate 4A: `4cfef51faf980e6d9c677c6fad96526990a288a3f4da640bf20ab511caac7d9f`
- Gate 4B reads Gate 4A only through files listed in the Gate 4A freeze, and checks each one against its frozen hash. Those files are:
  - `task-candidates.json`;
  - each structure's `kit-manifest.json` and `oracle-answers.json`;
  - the three oracle models.
- Gate 4B writes nothing in Gate 4A.

### Corpus

All 47 frozen Gate 4A task candidates are used, in their frozen order. None is dropped or chosen for difficulty.

| Type | Questions | Structures |
|---|---|---|
| Orientation | 13 | SPD082 5, SPD190 8 |
| Appearance bias | 16 (8 paired traps) | SPD082 8, SPD190 8 |
| Emergent adjacency | 18 | SPD082 8, SPD386B 2, SPD190 8 |

By structure that is 21 for SPD082, 2 for SPD386B and 24 for SPD190. No held-out structure is selected in Gate 4B.

### Location (deviation from the requested path)

Gate 4B files live in `benchmark/gate4b/` and `scripts/gate4b/`, and the freeze is `benchmark/gate4b/gate4b-dev-freeze.json`.

The requested path was `benchmark/physical-dev/gate4b-dev-freeze.json`. It cannot be used: the frozen Gate 4A test (`tests/gate4a.test.ts`) rebuilds the Gate 4A freeze from every file under `benchmark/physical-dev/`. Any new file there would make that frozen test fail, and Gate 4A may not be modified.

## Model-facing assets (`pnpm gate4b:build`, `scripts/gate4b/build.ts`)

Each task id is its frozen candidate id. A task has:

- `tasks/<id>/model/prompt.txt` and `tasks/<id>/model/image.png`: the only things ever sent.
- `tasks/<id>/task.json`, which is never sent. It records:
  - the Gate 4A freeze hash and the candidate id;
  - the source files and their hashes;
  - the flat geometry hash;
  - the artwork spec and its hash, and the full render spec and its hash;
  - the prompt and image hashes;
  - the gold answer, the frozen oracle call and its evidence, and the verbatim candidate.

### Image (`scripts/gate4b/render.ts`)

The image is the flat structural dieline: the oracle-model polylines that the frozen Gate 4A kit prints, drawn from the printed side, with the top of the image as the top of the sheet. It shows:

- **Lines:** cuts are solid, creases are dashed. The oracle models have only these two line kinds, so neither line kind encodes a fold direction.
- **Panels:** each panel named in the question is lightly shaded and carries its id, drawn in the kit's stroke font, upright. No other panel is labelled.
- **Artwork:**
  - **Orientation:** the arrow described by the question, on the stated panel, turned by the frozen rotation.
  - **Appearance bias:** one shared logo, a square badge with a bold letter **F**, turned by the frozen rotation. The F has a single clear top and no symmetry, so it stays readable on the smallest panels. Nothing in the image marks whether a layout is "correct".
  - **Adjacency:** no artwork; the two panels are shaded and labelled.

Labels and artwork keep 3 pt clear of every line. The artwork fits inside a circle of radius *R*, so every rotation fits the same space. Images are at most 1568 px on the long side, on a white background.

The image never contains:

- fold direction or angle, or mountain/valley marks;
- photos, book drawings or folded renders;
- physical record values or oracle output;
- answer evidence.

Rendering is deterministic.

### Prompt (`scripts/gate4b/prompts.ts`)

Every prompt has the same layout:

1. the notation block;
2. a blank line, then `Question: ` and the frozen candidate question verbatim, including its viewing frame (e.g. "hold it with panel P12 on top and panel P11 facing you");
3. a blank line, then one answer line fixed per answer kind:
   - direction tasks: `Answer exactly "up", "right", "down" or "left".`
   - yes/no tasks: `Answer exactly "yes" or "no".`

The notation block says:

- the image is a flat dieline before assembly, seen from its printed side;
- solid lines are cuts and dashed lines are creases;
- labels (the letter P and two digits) name panels, and labels and shading are not printed on the sheet;
- drawn artwork is printed on the side shown, and the top of the image is the top of the sheet;
- the image does not say how any crease folds, and the model should reason about the assembled object.

### Answer order (Decision 2)

- No ordered multiple-choice list is shown.
- All 18 adjacency prompts share the identical answer line, so presentation cannot depend on the gold.
- The gold set is 9 yes and 9 no.
- No choice array is sent to any API, so no presentation order needs assigning.
- Nothing is randomised per model or run.

## Appearance pairs (Decision 1)

`answer-key.json` defines 8 pairs. Each pair has two tasks on one panel:

- **upright on sheet:** artwork at rotation 0, whose gold is not "up";
- **corrected on sheet:** artwork turned so it ends upright, whose gold is "up".

Each member is its own fresh request, and each is also scored individually.

## Grader (`scripts/gate4b/grade.ts`, `dielinebench.gate4b.grader/1`)

The answer is read from the visible text only.

1. **Strict:** the whole text, normalised, is an answer word.
2. **Otherwise, last line:** the last non-empty line, normalised, is an answer word. This counts as correct if right, but is recorded as not strictly formatted.
3. **Otherwise, unparsed:** graded incorrect.

Normalising does the following, and nothing else is inferred:

- lowercases and trims;
- removes markdown emphasis, code ticks and quotes;
- removes a leading "answer:" or "final answer:";
- removes trailing punctuation.

## Metrics (`scripts/gate4b/metrics.ts`, `dielinebench.gate4b.metrics/1`)

Type-level results are always shown; there is no single headline number. A task without a response is listed as not answered and is never counted correct.

- **Overall:** accuracy as correct / 47, by type, and by structure (each structure overall and per type).
- **Orientation:** exact directional accuracy, and a confusion matrix of gold (up/right/down/left) against answer (up/right/down/left/unparsed/not answered).
- **Appearance bias:**
  - individual accuracy over the 16 questions;
  - **Pair Exact-Match Rate:** the pairs with both members correct, out of 8;
  - the result of every pair.
- **Emergent adjacency:** accuracy, yes recall, no recall, and balanced accuracy (the mean of the two recalls).
- **Flat-appearance diagnostic (not a score):** for orientation and appearance tasks where the artwork's flat-sheet direction differs from the gold, the share of answers that gave the flat-sheet direction, as if folding had not moved the artwork. It is reported for each type separately. It is defined here, before any response, and is never a primary score.

## Models and requests (`scripts/gate4b/evaluate.ts`)

| Key | Model | Configuration |
|---|---|---|
| `astra` | GPT-6 Astra (`gpt-6-astra`) | Gate 3B: effort max, 128k output cap, 60-minute HTTPS transport |
| `anthropic` | Claude Opus 5.5 (`claude-opus-5-5`) | Gate 3: effort high, 32k |
| `openai` | GPT-5.6 Sol (`gpt-5.6-sol`) | Gate 3: effort high, 32k, `store: false` |
| `google` | Gemini 4 Argon (`gemini-4-argon`) | Gate 3: thinking level high, media resolution high, 32k |

**Request bodies:**

- Request bodies come unchanged from the frozen Gate 3 adapters and the Gate 3B Astra spec.
- Every task is one request: one user turn holding the image and then the prompt. There is no system prompt, history, tools or stored conversation.
- An audit refuses any body that has:
  - anything besides the frozen prompt, the frozen image and short protocol identifiers;
  - more than one user turn, or any non-user turn;
  - a system, instructions or tools field;
  - the task id;
  - any grading or provenance marker.

**Order:**

1. GPT-6 Astra runs all 47 tasks first.
2. After its run is complete and immutable, only whether the failure modes appear is inspected. Nothing in Gate 4B changes.
3. Then the other three models run the same frozen 47 tasks. The code refuses any other model before Astra's primary run is complete.
4. If a genuine benchmark defect turns up, it is stopped and documented, never silently repaired.

**Retries:** the same as Gate 3. Network errors, 408, 429 and 5xx are infrastructure events with no model output. They are retried after 15 s, 60 s and 180 s, and every attempt is logged. Any other HTTP error stops the run. Every HTTP 200 is a model response and is never re-requested. A response from a model other than the one requested stops the run.

**Evidence kept per call** in `benchmark/gate4b/results/runs/<run-id>/`, all written once:

- run id, task id, provider and model, and the model configuration;
- prompt, image and request-body hashes, and the audit;
- raw response bytes and their hash;
- visible text, parsed answer and grade;
- latency, token usage, provider request and response ids;
- retry history.

`primary-runs.json` maps each model to its single primary run.

## Freeze (`pnpm gate4b:freeze`, before any model call)

`benchmark/gate4b/gate4b-dev-freeze.json` hashes:

- every prompt, image and task record;
- the answer key, which holds the candidate→gold mapping and the pairs;
- the contact sheets;
- all of `scripts/gate4b/`, `tests/gate4b.test.ts` and this plan;
- the reused request and font code (Gate 3 providers, evaluate and store; Gate 3B Astra; the Gate 4A font; Gate 2 artwork helpers).

It also records the Gate 1–4A references, the grader and metric versions, the prompt wrapper and the pair definitions.

Request inputs are loaded only through `loadEnvelopes`, which refuses without the freeze and checks each file against it. `pnpm gate4b` performs a credential-free dry run that builds and audits all request bodies and sends nothing.

## After Gate 4B

If Gate 4B exposes a meaningful failure:

1. name the failing capability category;
2. return for review;
3. only then select new untouched structures;
4. physically establish their ground truth;
5. build the final 5–10 held-out tasks before any model sees them.

No final task is chosen in Gate 4B.
