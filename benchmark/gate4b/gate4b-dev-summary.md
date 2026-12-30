# Gate 4B — development task set (frozen, not yet evaluated)

Generated after `pnpm gate4b:freeze` and the credential-free dry run `pnpm gate4b`. No model has been called.

## 1. Freeze

`benchmark/gate4b/gate4b-dev-freeze.json` — sha256 `91369a9a9ea4741f204bf45ce9b77ee86173d0f4ab54c187fa02b303a5770b46` — 163/163 hashes match.

Placed in `benchmark/gate4b/`, not `benchmark/physical-dev/`: any new file under physical-dev breaks the frozen Gate 4A test (see docs/gate-4b-plan.md).

## 2. Task ids (47, frozen candidate order)

| # | Task id | Type | Structure | Artwork | Gold |
|---|---|---|---|---|---|
| 1 | SPD082-orientation-01 | orientation | SPD082 | arrow on P03, 90° cw | up |
| 2 | SPD082-orientation-02 | orientation | SPD082 | arrow on P06, 180° cw | right |
| 3 | SPD082-orientation-03 | orientation | SPD082 | arrow on P08, 270° cw | down |
| 4 | SPD082-orientation-04 | orientation | SPD082 | arrow on P11, 0° cw | left |
| 5 | SPD082-orientation-05 | orientation | SPD082 | arrow on P12, 90° cw | up |
| 6 | SPD082-appearance-bias-01 | appearance-bias | SPD082 | logo on P03, 0° cw | left |
| 7 | SPD082-appearance-bias-02 | appearance-bias | SPD082 | logo on P03, 90° cw | up |
| 8 | SPD082-appearance-bias-03 | appearance-bias | SPD082 | logo on P06, 0° cw | left |
| 9 | SPD082-appearance-bias-04 | appearance-bias | SPD082 | logo on P06, 90° cw | up |
| 10 | SPD082-appearance-bias-05 | appearance-bias | SPD082 | logo on P08, 0° cw | left |
| 11 | SPD082-appearance-bias-06 | appearance-bias | SPD082 | logo on P08, 90° cw | up |
| 12 | SPD082-appearance-bias-07 | appearance-bias | SPD082 | logo on P11, 0° cw | left |
| 13 | SPD082-appearance-bias-08 | appearance-bias | SPD082 | logo on P11, 90° cw | up |
| 14 | SPD082-emergent-adjacency-01 | emergent-adjacency | SPD082 | — | yes |
| 15 | SPD082-emergent-adjacency-02 | emergent-adjacency | SPD082 | — | yes |
| 16 | SPD082-emergent-adjacency-03 | emergent-adjacency | SPD082 | — | yes |
| 17 | SPD082-emergent-adjacency-04 | emergent-adjacency | SPD082 | — | yes |
| 18 | SPD082-emergent-adjacency-05 | emergent-adjacency | SPD082 | — | no |
| 19 | SPD082-emergent-adjacency-06 | emergent-adjacency | SPD082 | — | no |
| 20 | SPD082-emergent-adjacency-07 | emergent-adjacency | SPD082 | — | no |
| 21 | SPD082-emergent-adjacency-08 | emergent-adjacency | SPD082 | — | no |
| 22 | SPD386B-emergent-adjacency-01 | emergent-adjacency | SPD386B | — | yes |
| 23 | SPD386B-emergent-adjacency-02 | emergent-adjacency | SPD386B | — | no |
| 24 | SPD190-orientation-01 | orientation | SPD190 | arrow on P02, 180° cw | up |
| 25 | SPD190-orientation-02 | orientation | SPD190 | arrow on P04, 180° cw | right |
| 26 | SPD190-orientation-03 | orientation | SPD190 | arrow on P05, 90° cw | down |
| 27 | SPD190-orientation-04 | orientation | SPD190 | arrow on P06, 180° cw | left |
| 28 | SPD190-orientation-05 | orientation | SPD190 | arrow on P07, 90° cw | up |
| 29 | SPD190-orientation-06 | orientation | SPD190 | arrow on P08, 270° cw | right |
| 30 | SPD190-orientation-07 | orientation | SPD190 | arrow on P09, 90° cw | down |
| 31 | SPD190-orientation-08 | orientation | SPD190 | arrow on P10, 0° cw | left |
| 32 | SPD190-appearance-bias-01 | appearance-bias | SPD190 | logo on P02, 0° cw | down |
| 33 | SPD190-appearance-bias-02 | appearance-bias | SPD190 | logo on P02, 180° cw | up |
| 34 | SPD190-appearance-bias-03 | appearance-bias | SPD190 | logo on P04, 0° cw | left |
| 35 | SPD190-appearance-bias-04 | appearance-bias | SPD190 | logo on P04, 90° cw | up |
| 36 | SPD190-appearance-bias-05 | appearance-bias | SPD190 | logo on P05, 0° cw | right |
| 37 | SPD190-appearance-bias-06 | appearance-bias | SPD190 | logo on P05, 270° cw | up |
| 38 | SPD190-appearance-bias-07 | appearance-bias | SPD190 | logo on P06, 0° cw | right |
| 39 | SPD190-appearance-bias-08 | appearance-bias | SPD190 | logo on P06, 270° cw | up |
| 40 | SPD190-emergent-adjacency-01 | emergent-adjacency | SPD190 | — | yes |
| 41 | SPD190-emergent-adjacency-02 | emergent-adjacency | SPD190 | — | yes |
| 42 | SPD190-emergent-adjacency-03 | emergent-adjacency | SPD190 | — | yes |
| 43 | SPD190-emergent-adjacency-04 | emergent-adjacency | SPD190 | — | yes |
| 44 | SPD190-emergent-adjacency-05 | emergent-adjacency | SPD190 | — | no |
| 45 | SPD190-emergent-adjacency-06 | emergent-adjacency | SPD190 | — | no |
| 46 | SPD190-emergent-adjacency-07 | emergent-adjacency | SPD190 | — | no |
| 47 | SPD190-emergent-adjacency-08 | emergent-adjacency | SPD190 | — | no |

## 3. Task types

- orientation: 13
- appearance-bias: 16
- emergent-adjacency: 18

By structure: SPD082 21, SPD386B 2, SPD190 24.

## 4. Gold answers

- orientation: up 4, right 3, down 3, left 3
- appearance-bias: left 5, up 8, down 1, right 2
- emergent-adjacency: yes 9, no 9

## 5. Appearance pairs (both members correct = pair passes)

| Pair | Panel | Upright on sheet (gold) | Corrected on sheet (gold) |
|---|---|---|---|
| SPD082-pair-01 | SPD082 P03 | SPD082-appearance-bias-01 (0°, left) | SPD082-appearance-bias-02 (90°, up) |
| SPD082-pair-02 | SPD082 P06 | SPD082-appearance-bias-03 (0°, left) | SPD082-appearance-bias-04 (90°, up) |
| SPD082-pair-03 | SPD082 P08 | SPD082-appearance-bias-05 (0°, left) | SPD082-appearance-bias-06 (90°, up) |
| SPD082-pair-04 | SPD082 P11 | SPD082-appearance-bias-07 (0°, left) | SPD082-appearance-bias-08 (90°, up) |
| SPD190-pair-01 | SPD190 P02 | SPD190-appearance-bias-01 (0°, down) | SPD190-appearance-bias-02 (180°, up) |
| SPD190-pair-02 | SPD190 P04 | SPD190-appearance-bias-03 (0°, left) | SPD190-appearance-bias-04 (90°, up) |
| SPD190-pair-03 | SPD190 P05 | SPD190-appearance-bias-05 (0°, right) | SPD190-appearance-bias-06 (270°, up) |
| SPD190-pair-04 | SPD190 P06 | SPD190-appearance-bias-07 (0°, right) | SPD190-appearance-bias-08 (270°, up) |

## 6. Contact sheets

`benchmark/gate4b/contact-sheets/`: orientation.png, appearance-bias.png, emergent-adjacency.png (owner review only; never sent).

## 7. Dry-run request envelopes

| Model | Requested id | Requests | Audits ok | Body bytes | Protocol strings in body |
|---|---|---|---|---|---|
| OpenAI GPT-6 Astra | gpt-6-astra | 47 | 47 | 36006–67267 | gpt-6-astra, input_image, input_text, max, original, user |
| Anthropic Claude Opus 5.5 | claude-opus-5-5 | 47 | 47 | 35989–67250 | base64, claude-opus-5-5, high, image, image/png, text, user |
| OpenAI GPT-5.6 Sol | gpt-5.6-sol | 47 | 47 | 36006–67267 | gpt-5.6-sol, high, input_image, input_text, original, user |
| Google Gemini 4 Argon | gemini-4-argon | 47 | 47 | 36028–67289 | MEDIA_RESOLUTION_HIGH, high, image/png, user |

Each body: one user turn = the frozen image + the frozen prompt. No system prompt, history, tools or task id. Per-request hashes in `benchmark/gate4b/dry-run.json`.

## 8. Nothing physical, oracle or answer-related enters a request

- Files read to build requests: 94, all `tasks/<id>/model/prompt.txt` or `model/image.png`: true.
- Request inputs byte-identical to any of the 69 Gate 4A files (photos, fold views, previews, records, oracle answers): 0.
- Forbidden markers in prompts (gold, oracle, mountain/valley, SPD ids, fold ids, interior/exterior, photo, annotation, …): 0.
- Every body audit (4 models × 47) passed: only the prompt, the image and short protocol identifiers.
- Images are drawn only from the frozen dieline geometry plus the question's artwork spec; the renderer takes no fold, record, photo or oracle input.

## 9–10. Tests and freezes

142 tests pass (18 Gate 4B). Gate 1 19/19, Gate 2 78/78, Gate 3 101/101, Gate 4A 92/92, Gate 4B 163/163.
