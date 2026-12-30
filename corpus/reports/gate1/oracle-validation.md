# Oracle validation

Lines of evidence (the first three are automated; the fourth is the human sanity check):

1. **Unit and property tests** (`tests/oracles.test.ts`): synthetic designs with known answers, plus property checks on every pool design (each panel's own interior point maps to that panel, adjacency is symmetric, `regionCrossings` agrees with brute-force sampling, results are deterministic).
2. **Grid vs JPG raster**: 61996 of 61996 definite `panelAt` answers on a 4-unit grid match the region found by flood-filling the supplied JPG (74990 points tried, 12994 left ambiguous by design, 0 where the raster abstains).
3. **Automated probes**: 156 probes over 13 designs (`probes.json`). Definite `panelAt` answers vs the JPG raster: 96/96. These are diagnostics; the human exit does not need them labelled.
4. **Precommitted human probes**: 52 (4 per design), chosen by a fixed algorithm before any label existed (`docs/manual-review/gate1-human-probe-selection.json`). Labelled 52/52. Panel: determinate 30/30 agree, ambiguous 22/22 accepted. Line: determinate 31/41 agree, ambiguous 11/11 accepted. Disagreements 10 (0 unresolved).

Human probes are a semantic sanity check, not the main statistical validation. Acceptance: a definite oracle answer must equal the human label; an ambiguous answer accepts `on-line`, `unsure` or one of its declared candidates; every disagreement is listed with its resolution. Oracle geometry is never changed to make a label pass.

Review-instrument limitation (found during Gate 1): in the v1 review utility, the marker's 6-unit tick reached the nearby cut on the near-cut probes, which sit about 6 units inside a panel, and the 'line' question did not say how close counts. All 10 line disagreements come from this; the labels, oracle answers and resolutions are kept as recorded. If the utility is reused, the marker and prompt must make the exact queried coordinate unambiguous; Gate 1 evidence is not modified retroactively.

## Probe coverage

| Category | Probes | Definite panelAt answers |
|---|---|---|
| interior | 39 | 39 |
| near-crease | 52 | 20 |
| near-cut | 39 | 24 |
| outside | 13 | 13 |
| tricky | 13 | 0 |

Near-line probes 1 unit from a line are expected to be ambiguous: the band is 3 units, and the oracle must not force an answer there.
