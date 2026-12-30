# Project hypothesis

**DielineBench — Can multimodal AI reason about designs that become physical objects?**

> Multimodal models may judge flat packaging artwork by 2D visual plausibility
> rather than reasoning correctly about the physical object produced after
> cutting, folding, gluing, and assembly.

This is a hypothesis, not a finding. No model has been asked anything in Gate 0, and nothing in this repository claims that any model fails at any task. That has to be shown, if at all, in Gate 3 with objective, geometry-derived ground truth.

Guiding principle for later gates: **the model sees pixels; the grader sees geometry.**

## Gate plan

| Gate | Purpose | Status |
|---|---|---|
| 0 | Corpus parsing and structural inventory | approved 2026-10-27 |
| 1 | Candidate pool and geometry oracles (narrowed) | done 2026-10-27, awaiting human design review (`corpus/reports/gate-1-report.md`) |
| 2 | Small adversarial pilot | not started |
| 3 | Frontier-model testing | not started |
