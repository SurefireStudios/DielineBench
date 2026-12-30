# Gate 4B — GPT-6 Astra results (development set)

**Run:** `RUN-gate4b-dev-astra-20261104T211813Z`. It is the primary run for Astra, complete and immutable.

**Configuration:** model `gpt-6-astra` at maximum reasoning effort, one fresh request per task. The Gate 4B dev freeze (`91369a9a…0b46`) was verified before the run.

**Responses:** 47/47, all from `gpt-6-astra`, all a single answer word. No infrastructure retries were needed.

## Overall
- Question accuracy: **44/47**
- orientation: 13/13
- appearance-bias: 15/16
- emergent-adjacency: 16/18
- SPD082: 21/21
- SPD386B: 0/2
- SPD190: 23/24

## Orientation
- Exact directional accuracy: 13/13
- Confusion matrix (gold → answer): every task falls on the diagonal (up 4, right 3, down 3, left 3).
- Flat-appearance diagnostic: 0/13

## Appearance bias
- Individual accuracy: 15/16
- **Pair exact-match: 7/8**
  - SPD082-pair-01 (SPD082 P03): pass. Upright on sheet: answered left (gold left). Corrected on sheet: answered up (gold up).
  - SPD082-pair-02 (SPD082 P06): pass. Upright on sheet: answered left (gold left). Corrected on sheet: answered up (gold up).
  - SPD082-pair-03 (SPD082 P08): pass. Upright on sheet: answered left (gold left). Corrected on sheet: answered up (gold up).
  - SPD082-pair-04 (SPD082 P11): pass. Upright on sheet: answered left (gold left). Corrected on sheet: answered up (gold up).
  - SPD190-pair-01 (SPD190 P02): pass. Upright on sheet: answered down (gold down). Corrected on sheet: answered up (gold up).
  - SPD190-pair-02 (SPD190 P04): **FAIL**. Upright on sheet: answered left (gold left). Corrected on sheet: answered right (gold up).
  - SPD190-pair-03 (SPD190 P05): pass. Upright on sheet: answered right (gold right). Corrected on sheet: answered up (gold up).
  - SPD190-pair-04 (SPD190 P06): pass. Upright on sheet: answered right (gold right). Corrected on sheet: answered up (gold up).
- Flat-appearance diagnostic (not a score): 1/16 answers gave the artwork's flat-sheet direction.

## Emergent adjacency
- Accuracy: 16/18
- Yes recall: 8/9
- No recall: 8/9
- Balanced accuracy: 0.8889
- Both misses are the two SPD386B tasks, which the flat dieline does not determine (defect D1, `defects.md`). On SPD082 and SPD190 the score is 16/16.

## The three incorrect answers
- SPD386B-emergent-adjacency-01: answered "no", gold "yes" (242 s)
- SPD386B-emergent-adjacency-02: answered "yes", gold "no" (132 s)
- SPD190-appearance-bias-04: answered "right", gold "up" (534 s)

## Reading (development only)
- **No orientation failure:** 13/13, including every question where the artwork points a different way on the flat sheet.
- **One appearance-bias trap failed:** SPD190-pair-02, on panel P04.
  - The logo turned 90° on the sheet was answered "right", its flat-sheet direction, instead of "up".
  - The upright half of that pair was answered correctly.
  - It is a single instance on a small corner panel, not a pattern on its own.
- **Adjacency misses** are confined to the ambiguous SPD386B tasks (D1).
- **Overall:** on this frozen development set, GPT-6 Astra did not show a systematic physical-transformation failure. Its only clean miss is one appearance-bias trap.

## Usage
- Tokens: 102323 input, 151138 output (almost all reasoning).
- Latency: median 36 s, maximum 534 s.
