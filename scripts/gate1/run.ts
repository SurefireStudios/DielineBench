/**
 * pnpm gate1 — Gate 1: validate the narrowed candidate pool and its geometry oracles.
 *
 * For each pool design: build the oracle model, run the independent checks
 * (JPG raster regions, adjacency, pieces, line styles, areas, gap list, grid
 * agreement), generate probe points and the local review packet, and write the
 * frozen pool. Human answers are read from docs/manual-review/ and never overwritten.
 * Exits non-zero if any pool design fails a check.
 */
import fs from "node:fs";
import path from "node:path";
import { decodeJpeg, loadAllNormalized, PATHS, readJson, rel, sha256, stableJson, writeJson, writeText } from "@dielinebench/corpus-analyzer";
import { buildOracleModel, DEFAULT_TOLERANCES, ORACLE_SCHEMA_VERSION, type OracleModel } from "@dielinebench/oracles";
import { checkDesign, GAP_REVIEW_PT, GRID_STEP_PT, type CheckResult } from "./checks";
import { overviewBox, PACKET_DIR, writeAnnotated, writeDesignPage, writeGapCrop, writeIndex, writeProbeCrop, type PacketDesign } from "./packet";
import { verifyFreeze } from "./freezeManifest";
import { EXCLUSIONS, FOLD_ANNOTATION_CANDIDATES, GATE1_APPROVAL, PILOT5, POOL } from "./pool";
import { lineLabelAgrees, makeProbes, panelLabelAgrees, type Probe } from "./probes";
import {
  designAccepted,
  emptyDesignReview,
  LABEL_FILE,
  LABEL_INSTRUCTIONS,
  REVIEW_FILE,
  REVIEWER_ROLE,
  SELECTION_FILE,
  validateLabels,
  validateReview,
  type Labels,
  type Review,
} from "./reviewFiles";
import { SELECTION_ALGORITHM, SELECTION_VERSION, selectHumanProbes, type SelectedProbe } from "./selection";

const OUT = path.join(PATHS.reports, "gate1");
const POOL_DIR = path.join(PATHS.root, "corpus/pool");

const all = loadAllNormalized();
const byId = new Map(all.map((d) => [d.id, d]));
const shortlist = readJson<{ candidates: { id: string }[] }>(path.join(PATHS.reports, "candidate-shortlist.json")).candidates.map((c) => c.id);

// Decisions D1 and D3, computed from the corpus rather than typed in.
const d1 = all.filter((d) => d.unclassifiedPaths.length > 0 || [...d.cutPaths, ...d.creasePaths].some((p) => p.dashFamily !== "solid" && p.dashFamily !== "dash-3")).map((d) => d.id);
const d3 = all.filter((d) => d.occlusion.hiddenLength > 0).map((d) => d.id);

// Pool bookkeeping must cover the shortlist exactly.
const poolIds = POOL.map((p) => p.id);
const accounted = [...poolIds, ...EXCLUSIONS.map((e) => e.id)].sort();
if (stableJson(accounted) !== stableJson([...shortlist].sort())) throw new Error(`pool + exclusions must equal the 27-design shortlist; got ${accounted.join(",")}`);
for (const id of poolIds) if (d1.includes(id) || d3.includes(id)) throw new Error(`${id} is excluded by decision D1/D3`);

// Precommitted human probes: computed once, before any label exists, then only verified.
type SelectionFile = { version: string; algorithm: string; committedOn: string; probesPerDesign: number; total: number; selected: (SelectedProbe & { design: string })[] };
const lockedSelection: SelectionFile | null = fs.existsSync(SELECTION_FILE) ? readJson<SelectionFile>(SELECTION_FILE) : null;
if (!lockedSelection && fs.existsSync(LABEL_FILE)) {
  const old = readJson<{ labels: Record<string, { panel: unknown; line: unknown }> }>(LABEL_FILE);
  if (Object.values(old.labels).some((l) => l.panel !== null || l.line !== null))
    throw new Error("human labels exist but no precommitted selection file: the selection cannot be made after seeing answers");
}
const selection: (SelectedProbe & { design: string })[] = [];

fs.rmSync(PACKET_DIR, { recursive: true, force: true });
const packet: PacketDesign[] = [];
const results: CheckResult[] = [];
const probes: Probe[] = [];
const models = new Map<string, { m: OracleModel; sha: string; file: string }>();
const probeRaster: { probe: string; oracle: string; raster: string | null }[] = [];

for (const entry of POOL) {
  const d = byId.get(entry.id)!;
  const m = buildOracleModel(d);
  const file = path.join(POOL_DIR, "oracle-models", `${d.id}.json`);
  writeJson(file, m);
  models.set(d.id, { m, sha: sha256(fs.readFileSync(file)), file });

  const { result, rasterAnswer } = checkDesign(d, m);
  results.push(result);
  const ps = makeProbes(m, result);
  probes.push(...ps);
  const chosen = selectHumanProbes(m, ps);
  if (lockedSelection) {
    const locked = lockedSelection.selected.filter((x) => x.design === d.id);
    for (const l of locked) {
      const q = ps.find((x) => x.id === l.id);
      if (!q || q.point.x !== l.x || q.point.y !== l.y) throw new Error(`${l.id}: precommitted probe no longer matches the generated probe; do not change probes after committing`);
    }
    if (stableJson(locked.map((x) => x.id)) !== stableJson(chosen.map((x) => x.id))) throw new Error(`${d.id}: selection algorithm output differs from the committed selection`);
    selection.push(...locked);
  } else selection.push(...chosen.map((x) => ({ ...x, design: d.id })));
  const humanProbes = ps.filter((q) => chosen.some((c) => c.id === q.id));
  for (const q of ps) {
    const o = q.oracle.panelAt;
    if (o.status === "ambiguous") continue;
    probeRaster.push({ probe: q.id, oracle: o.status === "panel" ? o.panel : "outside", raster: rasterAnswer(q.point) });
  }

  const jpg = fs.readFileSync(path.join(PATHS.rawJpg, d.source.jpgFile!));
  const { width, height } = decodeJpeg(jpg);
  const gapCrops = m.lines
    .filter((l) => l.kind.startsWith("gap"))
    .map((l) => ({ id: l.id, kind: l.kind, length: l.length, file: writeGapCrop(d, l.id, jpg, width, height, l.polylines[0]![0]!, l.polylines[0]!.at(-1)!) }));
  const pd: PacketDesign = { entry, d, m, check: result, probes: humanProbes, gapCrops };
  writeAnnotated(pd);
  for (const q of humanProbes) writeProbeCrop(d, q, jpg, width, height);
  writeDesignPage(pd);
  packet.push(pd);
  console.log(`${d.id}: ${result.passed ? "pass" : "FAIL"} · ${m.panels.length} panels · ${m.pieces.length} piece(s) · ${ps.length} probes · ${gapCrops.length} closed gaps`);
}
writeIndex(packet);

if (!lockedSelection)
  writeJson(SELECTION_FILE, {
    version: SELECTION_VERSION,
    algorithm: SELECTION_ALGORITHM,
    committedOn: new Date().toISOString().slice(0, 10),
    probesPerDesign: 4,
    total: selection.length,
    selected: selection,
  });
if (selection.length !== 4 * POOL.length) throw new Error(`expected ${4 * POOL.length} precommitted probes, got ${selection.length}`);
const panelIds = new Map(POOL.map((e) => [e.id, models.get(e.id)!.m.panels.map((p) => p.id)]));
writeJson(path.join(PACKET_DIR, "review-data.json"), reviewData(packet, selection));

// Human review files: create templates once; never overwrite answers.
const rawReview = fs.existsSync(REVIEW_FILE) ? readJson<Review>(REVIEW_FILE) : { reviewer: "", role: REVIEWER_ROLE, date: null, designs: {} };
// Entries in the earlier checklist format are replaced only if nobody wrote in them.
for (const [id, v] of Object.entries(rawReview.designs)) {
  if ("signedOff" in v) continue;
  if (Object.values(v as Record<string, unknown>).some((x) => x !== null && x !== "")) throw new Error(`${id}: review entry in the old format contains answers; migrate it by hand`);
  rawReview.designs[id] = emptyDesignReview();
}
const review = validateReview(rawReview, poolIds);
writeJson(REVIEW_FILE, review);

const rawLabels: Labels = fs.existsSync(LABEL_FILE) ? readJson<Labels>(LABEL_FILE) : { instructions: LABEL_INSTRUCTIONS, labels: {} };
const selectedIds = new Set(selection.map((x) => x.id));
for (const [id, l] of Object.entries(rawLabels.labels)) {
  if (selectedIds.has(id)) continue;
  if (l.panel !== null || l.line !== null) throw new Error(`${id}: labelled, but not one of the precommitted probes`);
  delete rawLabels.labels[id];
}
for (const x of selection) {
  const l = rawLabels.labels[x.id];
  if (l && (l.x !== x.x || l.y !== x.y) && (l.panel !== null || l.line !== null)) throw new Error(`${x.id}: label coordinates differ from the precommitted probe`);
}
const labels = validateLabels(rawLabels, selection, panelIds);
writeJson(LABEL_FILE, labels);

// Human agreement on the precommitted probes (oracle answers come from the probes, never from the review UI).
const humanRows = selection.map((x) => {
  const q = probes.find((p) => p.id === x.id)!;
  const l = labels.labels[x.id]!;
  const panelAgrees = l.panel === null ? null : panelLabelAgrees(q.oracle.panelAt, l.panel);
  const lineAgrees = l.line === null ? null : lineLabelAgrees(q.oracle.lineKind, l.line);
  return {
    probe: x.id,
    design: x.design,
    slot: x.slot,
    labelled: l.panel !== null && l.line !== null,
    panelDeterminate: q.oracle.panelAt.status !== "ambiguous",
    lineDeterminate: q.oracle.lineKind.status !== "ambiguous",
    panelAgrees,
    lineAgrees,
    disagreement: panelAgrees === false || lineAgrees === false,
    resolved: l.resolution.trim() !== "",
    label: l,
    oracle: q.oracle,
  };
});
const labelled = humanRows.filter((r) => r.labelled);
const disagreements = humanRows.filter((r) => r.disagreement);
const unresolved = disagreements.filter((r) => !r.resolved);
const signedOff = poolIds.filter((id) => review.designs[id]!.signedOff);
const accepted = poolIds.filter((id) => designAccepted(review.designs[id]));
const human = {
  precommitted: selection.length,
  labelled: labelled.length,
  panel: {
    determinate: labelled.filter((r) => r.panelDeterminate).length,
    determinateAgree: labelled.filter((r) => r.panelDeterminate && r.panelAgrees).length,
    ambiguous: labelled.filter((r) => !r.panelDeterminate).length,
    ambiguousAccepted: labelled.filter((r) => !r.panelDeterminate && r.panelAgrees).length,
  },
  line: {
    determinate: labelled.filter((r) => r.lineDeterminate).length,
    determinateAgree: labelled.filter((r) => r.lineDeterminate && r.lineAgrees).length,
    ambiguous: labelled.filter((r) => !r.lineDeterminate).length,
    ambiguousAccepted: labelled.filter((r) => !r.lineDeterminate && r.lineAgrees).length,
  },
  disagreements: disagreements.length,
  unresolved: unresolved.length,
};
const exit = {
  structureSignedOff: `${signedOff.length}/${poolIds.length}`,
  structureAccepted: `${accepted.length}/${poolIds.length}`,
  probesLabelled: `${labelled.length}/${selection.length}`,
  unresolvedDisagreements: unresolved.length,
  ready: accepted.length === poolIds.length && labelled.length === selection.length && unresolved.length === 0,
};
const rasterProbeAgree = probeRaster.filter((p) => p.raster === p.oracle).length;
const rasterProbeAbstain = probeRaster.filter((p) => p.raster === null).length;
const grid = results.reduce((a, r) => ({ points: a.points + r.grid.points, determinate: a.determinate + r.grid.determinate, agree: a.agree + r.grid.agree, abstain: a.abstain + r.grid.rasterAbstain }), { points: 0, determinate: 0, agree: 0, abstain: 0 });
const byCategory = new Map<string, { n: number; definite: number }>();
for (const q of probes) {
  const c = byCategory.get(q.category) ?? { n: 0, definite: 0 };
  c.n++;
  if (q.oracle.panelAt.status !== "ambiguous") c.definite++;
  byCategory.set(q.category, c);
}
writeJson(path.join(OUT, "probes.json"), { generatedBy: "scripts/gate1/run.ts", count: probes.length, probes });
writeJson(path.join(OUT, "oracle-validation.json"), {
  generatedBy: "scripts/gate1/run.ts",
  grid: { stepUnits: GRID_STEP_PT, ...grid, disagreements: results.flatMap((r) => r.grid.disagreements.map((x) => ({ design: r.id, ...x }))) },
  probesVsRaster: { determinateProbes: probeRaster.length, agree: rasterProbeAgree, rasterAbstain: rasterProbeAbstain, disagreements: probeRaster.filter((p) => p.raster !== null && p.raster !== p.oracle) },
  automatedProbes: { total: probes.length, note: "every generated probe; automated diagnostics, not part of the human exit" },
  human: { ...human, selectionFile: rel(PATHS.root, SELECTION_FILE), disagreementDetails: disagreements },
  gate1Exit: exit,
});
writeJson(path.join(OUT, "structure-checks.json"), { generatedBy: "scripts/gate1/run.ts", results });

// Fold-annotation templates (ids and geometry only; every semantic field null).
for (const c of FOLD_ANNOTATION_CANDIDATES) {
  const { m, sha } = models.get(c.id)!;
  writeJson(path.join(POOL_DIR, "fold-annotation-templates", `${c.id}.json`), {
    schemaVersion: "dielinebench.fold-annotation/0.1",
    designId: c.id,
    oracleModelSha256: sha,
    annotator: { name: null, role: null },
    method: { source: null, sampleDescription: null, photos: [], date: null },
    printSide: null,
    folds: m.lines
      .filter((l) => l.kind === "crease")
      .map((l) => ({
        foldLine: l.id,
        panels: m.adjacency.filter((a) => a.kind === "crease" && a.certainty === "definite" && a.lineIds.includes(l.id)).map((a) => [a.a, a.b]),
        direction: null,
        angleDeg: null,
        angleTolerance: null,
        folded: null,
        insideFaceOf: null,
        confidence: "unknown",
        note: null,
      })),
    assembly: { joins: [], order: null, pieceRelations: m.pieces.length > 1 ? [] : null },
    overlaps: null,
  });
}

// Frozen pool.
const pool = {
  schemaVersion: "dielinebench.gate1.pool/1",
  generatedBy: "scripts/gate1/run.ts",
  status: exit.ready ? "frozen" : "proposed; frozen after human design review",
  approval: exit.ready ? GATE1_APPROVAL : null,
  oracle: { schemaVersion: ORACLE_SCHEMA_VERSION, tolerances: DEFAULT_TOLERANCES },
  designs: POOL.map((e) => {
    const d = byId.get(e.id)!;
    const { m, sha, file } = models.get(e.id)!;
    const r = results.find((x) => x.id === e.id)!;
    return {
      id: e.id,
      roles: e.roles,
      why: e.why,
      measured: {
        panels: m.panels.length,
        pieces: m.pieces.length,
        foldLines: m.lines.filter((l) => l.kind === "crease").length,
        cutPaths: d.cutPaths.length,
        closedGaps: m.lines.filter((l) => l.kind.startsWith("gap")).length,
        maxClosedGap: Math.max(0, ...m.lines.filter((l) => l.kind.startsWith("gap")).map((l) => l.length)),
        curveSegments: d.stats!.curveSegmentCount,
        asymmetry: d.stats!.symmetry.asymmetry,
        gate0Confidence: d.panels!.panelSegmentationConfidence,
      },
      checksPassed: r.passed,
      reviewNotes: r.notes,
      humanReview: review.designs[e.id],
      inputs: { epsSha256: d.source.epsSha256, jpgSha256: d.source.jpgSha256 },
      oracleModel: { file: rel(PATHS.root, file), sha256: sha },
    };
  }),
  exclusions: EXCLUSIONS,
  decisionExclusions: { D1_nonstandardOrUnclassifiedLines: d1, D3_knockoutFills: d3 },
  foldAnnotationCandidates: FOLD_ANNOTATION_CANDIDATES,
  pilot5Recommendation: PILOT5,
};
writeJson(path.join(POOL_DIR, "gate1-pool.json"), pool);

writeReports();
const failed = results.filter((r) => !r.passed);
console.log(
  `\n${results.length - failed.length}/${results.length} pool designs pass · grid ${grid.agree}/${grid.determinate - grid.abstain} · automated probes vs raster ${rasterProbeAgree}/${probeRaster.length - rasterProbeAbstain} (of ${probes.length})`,
);
console.log(
  `human review: structure signed off ${exit.structureSignedOff} (every item agreed ${exit.structureAccepted}) · precommitted probes labelled ${exit.probesLabelled} · unresolved disagreements ${exit.unresolvedDisagreements} · Gate 1 exit ${exit.ready ? "READY" : "not yet"}`,
);
for (const r of unresolved) console.log(`  unresolved: ${r.probe} human panel=${r.label.panel} line=${r.label.line} · oracle ${JSON.stringify(r.oracle)}`);
if (!exit.ready) {
  console.error("Gate 1 is recorded as approved (GATE1_APPROVAL) but the exit is not ready; the frozen evidence has changed.");
  process.exit(1);
}
const freeze = verifyFreeze();
if (freeze) {
  console.log(`freeze ${rel(PATHS.root, freeze.file)}: ${freeze.match}/${freeze.total} hashes match`);
  for (const m of freeze.mismatches) console.error(`  freeze mismatch: ${m}`);
  if (freeze.mismatches.length) process.exit(1);
}
if (failed.length) {
  for (const r of failed) console.error(`${r.id}: ${r.failures.join("; ")}`);
  process.exit(1);
}

function writeReports(): void {
  const md: string[] = [];
  const tbl = (head: string[], rows: (string | number)[][]) => [`| ${head.join(" | ")} |`, `|${head.map(() => "---").join("|")}|`, ...rows.map((r) => `| ${r.join(" | ")} |`)].join("\n");

  // Structure checks.
  writeText(
    path.join(OUT, "structure-checks.md"),
    [
      "# Gate 1 structure checks (pool designs)",
      "",
      "Generated by `scripts/gate1/run.ts`. Each check compares the vector structure with something that does not use the planar-arrangement code: the supplied JPG (flood-filled after a 6 px disk dilation that closes crease dashes and drafting gaps), or the oracle's own shared-boundary adjacency.",
      "",
      tbl(
        ["Design", "Result", "Panels oracle / Gate 0 / JPG", "Pieces oracle / Gate 0 / JPG", "Panel ÷ material area", "JPG ÷ panel area", "Worst panel area diff", "Adjacencies confirmed in JPG", "Lines judged solid/dashed", "Grid points agreeing"],
        results.map((r) => [
          r.id,
          r.passed ? "pass" : "**FAIL**",
          `${r.panelCount.oracle} / ${r.panelCount.gate0} / ${r.panelCount.raster}`,
          `${r.pieces.oracle} / ${r.pieces.gate0} / ${r.pieces.raster}`,
          r.materialArea.ratioPanelToMaterial,
          r.materialArea.ratioRasterToPanel,
          `${(r.maxAreaRelDiff * 100).toFixed(1)}%`,
          r.adjacency.rasterVsOracle.agree,
          `${r.lineClassification.judged - r.lineClassification.misfits.length}/${r.lineClassification.judged} of ${r.lineClassification.cutPaths + r.lineClassification.creasePaths}`,
          `${r.grid.agree}/${r.grid.determinate - r.grid.rasterAbstain}`,
        ]),
      ),
      "",
      "Lines shorter than 12 units are too short to judge as solid or dashed and are not counted. Grid points are every 4 units over the design; only points where `panelAt` gives a definite answer are compared.",
      "",
      "## Notes for the human reviewer",
      "",
      ...results.flatMap((r) => (r.notes.length ? [`### ${r.id}`, "", ...r.notes.map((n) => `- ${n}`), ""] : [])),
      ...(results.some((r) => r.failures.length) ? ["## Failures", "", ...results.flatMap((r) => r.failures.map((f) => `- ${r.id}: ${f}`))] : []),
    ].join("\n"),
  );

  // Gap review. The only human verdict on gaps is the per-design checklist item.
  const gapVerdict = (id: string) => {
    const r = review.designs[id]!;
    return !r.signedOff ? "pending (design not signed off)" : r.closedGaps === true ? "accepted via Gate 1 design sign-off" : "**disagreed at design sign-off**";
  };
  const gapRows = packet.flatMap((p) => p.gapCrops.map((g) => ({ id: p.d.id, g })));
  writeText(
    path.join(OUT, "gap-review.md"),
    [
      "# Drafting-gap review (pool designs)",
      "",
      `Decision D2: the 3-unit gap-closing rule stays for corpus analysis; every gap longer than ${GAP_REVIEW_PT} units in a pool design must be reviewed by a human.`,
      "",
      "Human verdicts: no separate per-gap review was run. The human designer accepted the closed-gap interpretation for each design through the `closedGaps` item of that design's Gate 1 sign-off (`docs/manual-review/gate1-review.json`); the column below reports that checklist answer.",
      "",
      `- Closed gaps in the pool: ${gapRows.length}, in ${new Set(gapRows.map((r) => r.id)).size} designs.`,
      `- Longer than ${GAP_REVIEW_PT} units: **${gapRows.filter((r) => r.g.length > GAP_REVIEW_PT).length}**. The longest is ${Math.max(0, ...gapRows.map((r) => r.g.length))} units.`,
      "- Excluded shortlist designs with gaps over 1.5 units: SPD300 (20), SPD254 (3), SPD098 (1); see the exclusion list.",
      "",
      "All closed gaps are listed so the reviewer can see the small ones too. Crops (JPG, red ring = free line end, blue ring = join point) are in the review packet.",
      "",
      tbl(
        ["Design", "Gap", "Kind", "Length", "Over 1.5?", "Crop", "Human verdict"],
        gapRows.map(({ id, g }) => [id, g.id, g.kind, g.length, g.length > GAP_REVIEW_PT ? "yes" : "no", `[png](${rel(OUT, g.file)})`, gapVerdict(id)]),
      ),
    ].join("\n"),
  );

  // Oracle validation.
  writeText(
    path.join(OUT, "oracle-validation.md"),
    [
      "# Oracle validation",
      "",
      "Lines of evidence (the first three are automated; the fourth is the human sanity check):",
      "",
      `1. **Unit and property tests** (\`tests/oracles.test.ts\`): synthetic designs with known answers, plus property checks on every pool design (each panel's own interior point maps to that panel, adjacency is symmetric, \`regionCrossings\` agrees with brute-force sampling, results are deterministic).`,
      `2. **Grid vs JPG raster**: ${grid.agree} of ${grid.determinate - grid.abstain} definite \`panelAt\` answers on a ${GRID_STEP_PT}-unit grid match the region found by flood-filling the supplied JPG (${grid.points} points tried, ${grid.points - grid.determinate} left ambiguous by design, ${grid.abstain} where the raster abstains).`,
      `3. **Automated probes**: ${probes.length} probes over ${POOL.length} designs (\`probes.json\`). Definite \`panelAt\` answers vs the JPG raster: ${rasterProbeAgree}/${probeRaster.length - rasterProbeAbstain}. These are diagnostics; the human exit does not need them labelled.`,
      `4. **Precommitted human probes**: ${selection.length} (4 per design), chosen by a fixed algorithm before any label existed (\`${rel(PATHS.root, SELECTION_FILE)}\`). Labelled ${human.labelled}/${selection.length}. ${humanSummary()}`,
      "",
      "Human probes are a semantic sanity check, not the main statistical validation. Acceptance: a definite oracle answer must equal the human label; an ambiguous answer accepts `on-line`, `unsure` or one of its declared candidates; every disagreement is listed with its resolution. Oracle geometry is never changed to make a label pass.",
      "",
      "Review-instrument limitation (found during Gate 1): in the v1 review utility, the marker's 6-unit tick reached the nearby cut on the near-cut probes, which sit about 6 units inside a panel, and the 'line' question did not say how close counts. All 10 line disagreements come from this; the labels, oracle answers and resolutions are kept as recorded. If the utility is reused, the marker and prompt must make the exact queried coordinate unambiguous; Gate 1 evidence is not modified retroactively.",
      "",
      "## Probe coverage",
      "",
      tbl(
        ["Category", "Probes", "Definite panelAt answers"],
        [...byCategory].map(([k, v]) => [k, v.n, v.definite]),
      ),
      "",
      "Near-line probes 1 unit from a line are expected to be ambiguous: the band is 3 units, and the oracle must not force an answer there.",
    ].join("\n"),
  );

  // Gate 1 report.
  const res = (id: string) => results.find((r) => r.id === id)!;
  md.push(
    "# Gate 1 report: candidate pool and geometry oracles",
    "",
    `Generated by \`pnpm gate1\` (\`scripts/gate1/run.ts\`). Status: **${exit.ready ? `complete and approved (${GATE1_APPROVAL.approvedOn}) after human review; pool frozen (\`corpus/pool/gate1-freeze.json\`)` : "engineering accepted provisionally; awaiting human design review"}**. No model was queried, no prompts, questions or scoring rubrics were written, no artwork was made, and nothing was published.`,
    "",
    `## 1. Narrowed pool (${POOL.length} designs)`,
    "",
    tbl(
      ["Design", "Roles", "Panels", "Pieces", "Fold lines", "Closed gaps (max)", "Checks"],
      pool.designs.map((p) => [p.id, p.roles.join(", "), p.measured.panels, p.measured.pieces, p.measured.foldLines, `${p.measured.closedGaps} (${p.measured.maxClosedGap})`, p.checksPassed ? "pass" : "**FAIL**"]),
    ),
    "",
    "Role coverage: " +
      ["simple/control", "panel-membership", "cut-vs-crease", "asymmetric", "orientation (hypothesis)", "flap/occlusion (hypothesis)", "complex/full-preflight", "multi-piece"]
        .map((role) => `${role} ${POOL.filter((p) => p.roles.includes(role as never)).length}`)
        .join(" · "),
    "",
    "The complexity score was used only to find candidates. Nothing here assumes that a more complex structure is harder for a model.",
    "",
    "## 2. Why each design survived",
    "",
    ...POOL.map((p) => `- **${p.id}**: ${p.why}`),
    "",
    "## 3. Exclusions from the 27-design shortlist",
    "",
    tbl(["Design", "Reserve?", "Reason"], EXCLUSIONS.map((e) => [e.id, e.reserve ? "yes" : "no", e.reason])),
    "",
    `Decision exclusions, computed from the corpus (none was on the shortlist): D1 non-standard or unclassified lines: ${d1.join(", ")}. D3 knockout fills: ${d3.join(", ")}.`,
    "",
    "## 4. Human-review packet",
    "",
    `Run \`pnpm gate1:review\` and open the printed local address (127.0.0.1 only). For each design the review utility shows the JPG, the parsed structure (panels shaded by piece, fold-line ids, closed gaps, the 4 precommitted probes), the six-item structure checklist with sign-off, gap crops and the 4 probe crops with panel and line choices. It writes \`docs/manual-review/gate1-review.json\` and \`docs/manual-review/gate1-probe-labels.json\`; re-running \`pnpm gate1\` scores them. The same pages are also static under \`${rel(PATHS.root, PACKET_DIR)}/\`. Everything is local only (gitignored): it reproduces the private corpus. The oracle's answers are never shown to the reviewer.`,
    "",
    "The reviewer is the project owner acting as human designer reviewer; this is not professional structural-packaging-engineer certification.",
    "",
    "## 5. Drafting-gap review",
    "",
    `${gapRows.length} gaps are closed across the pool; **${gapRows.filter((r) => r.g.length > GAP_REVIEW_PT).length} exceed ${GAP_REVIEW_PT} units** (the longest is ${Math.max(0, ...gapRows.map((r) => r.g.length))}). The pool selection avoided the designs with long gaps (SPD300, SPD254, SPD098). Every closed gap is still shown in the packet for the human to accept. Details: \`corpus/reports/gate1/gap-review.md\`.`,
    "",
    "## 6. Deterministic oracles",
    "",
    "`packages/oracles`: pure functions of an `OracleModel` (written per design to `corpus/pool/oracle-models/`).",
    "",
    tbl(
      ["Oracle", "Answer", "Ambiguity"],
      [
        ["`panelAt(m, point)`", "panel id + piece, or `outside`", "within 3 units of any cut, crease, closed gap or panel boundary; returns the possible answers"],
        ["`regionCrossings(m, convexPolygon)`", "cut and fold lines crossed, panels and pieces covered, whether it runs off the material", "lines/panels that only touch the region's 3-unit edge band are listed as ambiguous"],
        ["`adjacentPanels(m, panel)`", "neighbours across a crease and across a cut", "boundaries shorter than 3 units (corner contacts) are listed as ambiguous"],
        ["`pieceOf(m, panel)`, `pieceCount(m)`, `panelCount(m)`", "piece id K…, counts", "pieces join only through definite crease adjacency"],
        ["`lineKind(m, point)`", "`cut`, `crease` or `none`", "within the band but not within 1.5 units of a line, at cut–crease junctions, crease-on-cut overlaps and closed gaps"],
      ],
    ),
    "",
    "Tolerances are in EPS units (1/72 inch, about 2.78 px in the JPGs) and stored in each model. Adjacency is re-derived from shared panel boundaries, attributed to the drawn line running along them, so it does not reuse Gate 0's half-edge neighbour lists.",
    "",
    "## 7. Oracle tests and validation",
    "",
    `- Structure checks: ${results.filter((r) => r.passed).length}/${results.length} pool designs pass every check (table in \`corpus/reports/gate1/structure-checks.md\`).`,
    `- Grid agreement with the JPG raster: ${grid.agree}/${grid.determinate - grid.abstain} definite answers.`,
    `- Automated probes: ${probes.length}; definite answers agreeing with the JPG raster: ${rasterProbeAgree}/${probeRaster.length - rasterProbeAbstain}. Diagnostic only.`,
    `- Precommitted human probes: ${selection.length} (4 per design; selection locked in \`${rel(PATHS.root, SELECTION_FILE)}\`). Labelled: **${human.labelled}/${selection.length}**. ${humanSummary()}`,
    ...disagreements.map((r) => `  - ${r.probe}: human panel \`${r.label.panel}\`, line \`${r.label.line}\`; oracle panelAt ${JSON.stringify(r.oracle.panelAt)}, lineKind ${JSON.stringify(r.oracle.lineKind)}. Resolution: ${r.label.resolution.trim() || "**unresolved**"}`),
    `  - Coverage of definite lineKind answers by agreeing human labels: ${(["cut", "crease", "none"] as const).map((k) => `${k} ${humanRows.filter((r) => r.lineAgrees === true && r.oracle.lineKind.status === k).length}`).join(", ")}. A kind at 0 has no human confirmation and rests on the raster check and unit tests only.`,
    "  - Limitation: the probe-review utility was hard to follow even for an experienced designer. The 'line' question did not say how close counts, and the marker's tick reached the cut on the 6-unit near-cut probes. Human line labels are a weak signal; panel labels are the stronger one.",
    "- Unit and property tests: `pnpm test` (see `tests/oracles.test.ts`).",
    "",
    "## 8. Unresolved geometric ambiguity",
    "",
    "- **Corner contacts.** Gate 0 listed panels touching over less than 3 units (at crease junctions) as neighbours. The oracles report these as ambiguous adjacency. Affected pool designs: " +
      results.filter((r) => r.adjacency.gate0VsOracle.explainedAsContacts.length).map((r) => `${r.id} (${r.adjacency.gate0VsOracle.explainedAsContacts.join(", ")})`).join("; ") + ".",
    "- **Pinched faces (main Gate 1 finding).** In SPD258, SPD260 and SPD150, two lines that a designer evidently meant to meet miss each other slightly (necks narrower than about 4 units). Material then stays connected through a thin neck, so walls that any reader would call separate panels become one geometric face. The JPG raster check splits them, which is how this was found. Under decision D4 (panel = geometric face) the oracle would still be internally correct, but questions about these faces would grade a drafting accident, so the three designs are excluded. A pool design passes only if every panel is a single JPG region, meaning no neck narrower than about 4 units. Necks wider than that cannot be detected automatically, so the human checklist asks for every panel to be a panel a reader would also see.",
    "- **Notches and slots narrower than about 4 units** make panels touch in the raster but not in the vector (e.g. SPD190's V-notches). The oracles treat them as non-adjacent; the packet lists them.",
    "- **Narrow panels.** Interior points closer than 3 units to a line are always ambiguous, so a panel narrower than about 6 units has no definite interior. This is why SPD300 is excluded.",
    "- **Crease drawn over a short cut** (SPD254, SPD142, SPD364): the vector treats the boundary as a cut, while the JPG looks mostly dashed. These designs are excluded rather than resolved.",
    "- **Physical scale is unverified.** All tolerances are in drawing units; no millimetre claim is made.",
    "",
    "## 9. Structures for later 3D/fold annotation",
    "",
    ...FOLD_ANNOTATION_CANDIDATES.map((c) => `- **${c.id}**: ${c.why}`),
    "",
    "Templates with every fold line pre-listed (and all semantics null) are in `corpus/pool/fold-annotation-templates/`. Nothing has been annotated: the files carry no mountain/valley direction, fold angle, print side, glue or assembly order, and none was inferred.",
    "",
    "## 10. Proposed fold-annotation schema",
    "",
    "`docs/fold-annotation.schema.json` (JSON Schema, version `dielinebench.fold-annotation/0.1`), explained in `docs/fold-annotation-schema.md`. Per fold line: id, hinged panels, direction (mountain/valley as seen from the drawn face), dihedral angle and tolerance, whether it is folded at all, which face ends up inside, and confidence. Per design: print side, joins (glued, tucked, slot-lock), assembly order, relations between pieces and optional overlap order. Values must come from a physical sample or source documentation, never from inference.",
    "",
    "## 11. Recommended Pilot-5 structures (no questions written)",
    "",
    tbl(["Design", "Slot", "Why"], PILOT5.map((p) => [p.id, p.slot, p.why])),
    "",
    `All five pass every check (${PILOT5.map((p) => `${p.id} ${res(p.id).passed ? "pass" : "FAIL"}`).join(", ")}). They support 2D, geometry-graded questions only. The orientation and flap/occlusion roles stay hypotheses until fold semantics are annotated, so they are deliberately not in the Pilot-5.`,
    "",
    "## Exit criteria status",
    "",
    tbl(
      ["Criterion", "Status"],
      [
        ["Pool of 12–15 with reasons and exclusions", `done (${POOL.length})`],
        ["Independent checks pass on every pool design", `${results.filter((r) => r.passed).length}/${results.length}`],
        ["Every closed gap over 1.5 units reviewed by a human", gapRows.some((r) => r.g.length > GAP_REVIEW_PT) ? "pending" : `none exist in the pool; closed-gap interpretation accepted via design sign-off on ${POOL.filter((e) => review.designs[e.id]!.signedOff && review.designs[e.id]!.closedGaps === true).length}/${POOL.length} designs`],
        ["Oracles implemented with ambiguity states and tested", "done"],
        ["All 13 structure checklists signed off by the human designer", `${exit.structureSignedOff} signed off; ${exit.structureAccepted} with every item agreed`],
        ["All 52 precommitted human probes labelled", exit.probesLabelled],
        ["Every determinate human label agrees, or the disagreement is resolved", `${human.disagreements} disagreement(s), ${human.unresolved} unresolved`],
        ["Tests green", "`pnpm test`"],
        ["Fold annotation: candidates and schema only", "done (no values populated)"],
        ["No model queried, no prompts or rubrics, no artwork, nothing published", "held"],
      ],
    ),
  );
  writeText(path.join(PATHS.reports, "gate-1-report.md"), md.join("\n"));
}

function humanSummary(): string {
  if (!human.labelled) return "No labels yet.";
  return `Panel: determinate ${human.panel.determinateAgree}/${human.panel.determinate} agree, ambiguous ${human.panel.ambiguousAccepted}/${human.panel.ambiguous} accepted. Line: determinate ${human.line.determinateAgree}/${human.line.determinate} agree, ambiguous ${human.line.ambiguousAccepted}/${human.line.ambiguous} accepted. Disagreements ${human.disagreements} (${human.unresolved} unresolved).`;
}

/** Everything the review utility needs, and nothing about the oracle's answers. */
function reviewData(designs: readonly PacketDesign[], sel: readonly (SelectedProbe & { design: string })[]) {
  return {
    note: "Local only. Contains no oracle answers.",
    designs: designs.map(({ d, m, entry, check, gapCrops }) => ({
      id: d.id,
      title: d.parser.header.title ?? "",
      roles: entry.roles,
      jpg: `jpg/${d.source.jpgFile}`,
      annotated: `img/${d.id}-annotated.png`,
      panels: m.panels.map((p) => p.id),
      facts: [
        ["Panels", `${m.panels.length} (P01–P${String(m.panels.length).padStart(2, "0")})`],
        ["Pieces", `${m.pieces.length}: ${m.pieces.map((k) => `${k.id} = ${k.panels.join(", ")}`).join("; ")}`],
        ["Neighbours across a crease", m.adjacency.filter((a) => a.certainty === "definite" && a.kind === "crease").map((a) => `${a.a}–${a.b}`).join(", ") || "none"],
        ["Neighbours across a cut", m.adjacency.filter((a) => a.certainty === "definite" && a.kind === "cut").map((a) => `${a.a}–${a.b}`).join(", ") || "none"],
        ["Corner contacts (left ambiguous)", m.adjacency.filter((a) => a.certainty === "contact").map((a) => `${a.a}–${a.b}`).join(", ") || "none"],
        ["Line styles", `solid = cut (${d.cutPaths.length} paths), [3] dash = crease (${d.creasePaths.length} paths)`],
        ["Closed drafting gaps", gapCrops.map((g) => `${g.id} ${g.kind} ${g.length}`).join(", ") || "none"],
      ],
      checkNotes: check.notes,
      gaps: gapCrops.map((g) => ({ id: g.id, kind: g.kind, length: g.length, img: `img/${path.basename(g.file)}` })),
      probes: sel.filter((x) => x.design === d.id).map((x) => ({ id: x.id, x: x.x, y: x.y, img: `img/${x.id}.png`, box: overviewBox(d, { x: x.x, y: x.y }) })),
    })),
  };
}
