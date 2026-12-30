# Gate 4B development set: defect register

Entries are documented, not repaired. The frozen set (`gate4b-dev-freeze.json`, sha256 `91369a9a…0b46`) is unchanged.

## D1: SPD386B adjacency questions are not determined by the flat dieline (found 2026-11-04, after the Astra run)

**Tasks:**
- `SPD386B-emergent-adjacency-01` (P06/P07, gold yes)
- `SPD386B-emergent-adjacency-02` (P05/P07, gold no)

**Evidence.** The frozen Gate 4A fold sheet (`benchmark/physical-dev/SPD386B/fold-candidates.json`) lists 51 fold sets. In each, every crease is mountain, valley or flat, and the sheet closes into a tube held by a flap without collision. The frozen oracle's `finalAdjacent` was evaluated on all 51, read-only:

| Pair | Meet | Don't meet | Owner's sample (set AI) |
|---|---|---|---|
| P06/P07 | 25 | 26 | meet (gold yes) |
| P05/P07 | 27 | 24 | don't meet (gold no) |

Flipping every fold gives the printed-side-in mirror, which has the same adjacency, so these counts cover both halves.

**Why it is a defect.** The gold is right for the owner's physical sample. However, the model-facing image deliberately shows no fold direction, and the prompt asks for "the finished object it is designed to make". Many valid closed shapes exist, and the two questions' answers split about evenly across them. The question is therefore underdetermined from what the model is shown. A wrong answer here is not evidence of a reasoning failure.

**Effect on the Astra run.** Astra answered both incorrectly (no, yes). Both answers are correct for some valid foldings.

**Handling (proposed; needs owner approval).**
- Keep both tasks in every run, because the frozen set is not changed.
- Report all metrics as frozen, and also flag these two tasks as "underdetermined (D1)" in every model's report. The flag is decided before any other model runs.
- When interpreting results, do not count them as evidence of an adjacency failure.

**Scope of the check.** SPD082 and SPD190 were not tested for the same ambiguity; their adjacency answers were all correct for Astra. A similar check before any final held-out task would catch this class of defect: every gold should be the same across all valid foldings.

## D2: The frozen grader rejects an answer given on the first line followed by an explanation (found 2026-11-05, first Claude Opus 5.5 response)

**Evidence.** Task `SPD082-orientation-01`, run `RUN-gate4b-dev-anthropic-20261105T172637Z`.
- Claude's visible text begins `**up**`, then a blank line, then a numbered explanation.
- The gold is `up`.
- The frozen grader (`dielinebench.gate4b.grader/1`) reads the whole text, then only the last line. It found neither was an answer word, so it recorded the response as unparsed and incorrect.

**Why it is a defect.** The prompt says `Answer exactly "up", "right", "down" or "left".` but does not say "and nothing else". An answer word stated plainly on the first line is a clear answer. The frozen rule scores answer formatting, not reasoning, for any model that answers first and explains after. All 47 Astra answers were a bare word, so Astra is unaffected under any rule.

**Handling.** Not repaired.
- The frozen grade stays in every request artifact and run manifest.
- Every raw response is kept, so any rule the owner approves can be applied later from the evidence without re-asking the model.

**Proposal (needs owner approval).** A secondary "first-line" reading, applied identically to all four models and reported alongside the frozen scores, never in place of them:
- Take the first non-empty line, normalised as in the frozen grader, if it is an answer word.
- If the last line, or the whole text, is a different answer word, the response stays unparsed.
