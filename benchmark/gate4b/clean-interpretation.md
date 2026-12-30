# Gate 4B — clean reasoning interpretation

The “DielineBench First Results” Gate 4B interpretation section is approved as written (owner, 2026-11-05).

- Frozen/raw results: exactly what the pre-registered grader produced.
- Clean reasoning interpretation: exclude the two underdetermined SPD386B adjacency questions and use the documented first-line interpretation for Claude.

| Model | Frozen/raw /47 | Clean overall /45 | Physical-orientation family /29 | Valid adjacency /16 |
|---|---|---|---|---|
| OpenAI GPT-6 Astra | 44/47 | 44/45 | 28/29 | 16/16 |
| Anthropic Claude Opus 5.5 | 5/47 | 41/45 | 25/29 | 16/16 |
| OpenAI GPT-5.6 Sol | 42/47 | 41/45 | 25/29 | 16/16 |
| Google Gemini 4 Argon | 46/47 | 45/45 | 29/29 | 16/16 |

The first-line reading is applied to all four models from the recorded visible text. It changes nothing for GPT-6 Astra, GPT-5.6 Sol or Gemini 4 Argon, whose every answer the frozen grader already read; it adds 42 answers for Claude Opus 5.5. No model was asked again.

**Development conclusion.** The only clean capability family separating the tested frontier models is predicting final directional-artwork orientation after physical folding.

This is a development finding only. No broad claim about multimodal models or packaging is made from these three development structures.
