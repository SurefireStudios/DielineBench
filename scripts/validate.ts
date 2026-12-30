/**
 * corpus:validate — automated EPS/JPG pixel correspondence for every design,
 * and the manual-validation reports for the fixed review sample.
 *
 * The JPG previews cover %%HiResBoundingBox at 200 dpi. Parsed geometry is
 * rasterized into the same pixel frame (EPS stroke widths and dash arrays)
 * and compared ink-to-ink with a 3 px match radius and a ±4 px alignment search.
 */
import fs from "node:fs";
import path from "node:path";
import {
  computeCorrespondence,
  designSvg,
  loadAllNormalized,
  overlaySvg,
  PATHS,
  readJson,
  readJpegInfo,
  rel,
  renderPng,
  sha256,
  sideBySideSvg,
  writeJson,
  writeText,
  type CorrespondenceResult,
  type NormalizedDesign,
} from "@dielinebench/corpus-analyzer";

const VALIDATION_SAMPLE = ["SPD074", "SPD076", "SPD078", "SPD080", "SPD082"];
const NOTES_FILE = path.join(PATHS.root, "docs/manual-review/notes.json");

interface ReviewNotes {
  reviewer: string;
  date: string;
  method: string;
  designs: Record<string, { checklist: Record<string, "pass" | "fail" | "n/a">; observations: string[]; humanConfirmation: string }>;
}

const designs = loadAllNormalized();
const results = new Map<string, CorrespondenceResult>();
for (const d of designs) {
  if (!d.source.jpgFile) continue;
  const jpg = fs.readFileSync(path.join(PATHS.rawJpg, d.source.jpgFile));
  if (sha256(jpg) !== d.source.jpgSha256) throw new Error(`${d.id}: JPG working copy hash differs from inventory`);
  results.set(d.id, computeCorrespondence(d, jpg));
}

const all = [...results.entries()].sort(([a], [b]) => a.localeCompare(b));
const f1s = all.map(([, r]) => r.f1).sort((a, b) => a - b);
const q = (p: number) => f1s[Math.min(f1s.length - 1, Math.floor(p * f1s.length))]!;
const bands = { ">=0.98": 0, "0.95-0.98": 0, "0.90-0.95": 0, "0.80-0.90": 0, "<0.80": 0 };
for (const v of f1s) {
  if (v >= 0.98) bands[">=0.98"]++;
  else if (v >= 0.95) bands["0.95-0.98"]++;
  else if (v >= 0.9) bands["0.90-0.95"]++;
  else if (v >= 0.8) bands["0.80-0.90"]++;
  else bands["<0.80"]++;
}
const dimMismatch = all.filter(([, r]) => Math.abs(r.jpgWidth - r.expectedWidth) > 3 || Math.abs(r.jpgHeight - r.expectedHeight) > 3);
writeJson(path.join(PATHS.reports, "eps-jpg-correspondence.json"), {
  generatedBy: "scripts/validate.ts",
  method: "ink masks (luminance < 160); match radius 3 px (Chebyshev); best integer offset within ±4 px; geometry drawn with EPS stroke widths and dash arrays in the %%HiResBoundingBox -> JPG pixel frame",
  summary: { designs: all.length, f1: { min: f1s[0], p10: q(0.1), median: q(0.5), max: f1s.at(-1) }, bands, dimensionMismatches: dimMismatch.map(([id]) => id) },
  results: Object.fromEntries(all),
});
const worst = [...all].sort(([, a], [, b]) => a.f1 - b.f1).slice(0, 25);
writeText(
  path.join(PATHS.reports, "eps-jpg-correspondence.md"),
  [
    "# EPS ↔ JPG pixel correspondence",
    "",
    "Automated invariant: parsed cut + crease geometry, rasterized into the JPG's pixel frame, should explain the JPG's ink (recall) and appear in it (precision).",
    "",
    `- designs compared: ${all.length}`,
    `- F1 min ${f1s[0]} · p10 ${q(0.1)} · median ${q(0.5)} · max ${f1s.at(-1)}`,
    `- F1 bands: ${Object.entries(bands).map(([k, v]) => `${k}: ${v}`).join(" · ")}`,
    `- JPG size ≠ HiResBoundingBox × 200/72 (±3 px): ${dimMismatch.length ? dimMismatch.map(([id]) => id).join(", ") : "none"}`,
    "",
    "## Lowest 25 by F1",
    "",
    "| ID | F1 | Recall | Precision | Offset (px) | JPG px | Expected px | With unclassified (F1) |",
    "|---|---:|---:|---:|---|---|---|---:|",
    ...worst.map(
      ([id, r]) =>
        `| ${id} | ${r.f1} | ${r.recall} | ${r.precision} | ${r.bestOffset.dx},${r.bestOffset.dy} | ${r.jpgWidth}×${r.jpgHeight} | ${r.expectedWidth}×${r.expectedHeight} | ${r.withUnclassified?.f1 ?? "—"} |`,
    ),
  ].join("\n"),
);

// ---- manual validation sample ------------------------------------------------
const notes: ReviewNotes | null = fs.existsSync(NOTES_FILE) ? readJson<ReviewNotes>(NOTES_FILE) : null;
const imgDir = path.join(PATHS.manualValidation, "img");
fs.mkdirSync(imgDir, { recursive: true });

interface Check {
  name: string;
  pass: boolean;
  detail: string;
}

function invariants(d: NormalizedDesign, c: CorrespondenceResult): Check[] {
  const s = d.stats!;
  const p = d.panels!;
  const bb = d.boundingBox!;
  const gb = d.geometryBoundingBox;
  const maxHalf = Math.max(...[...d.cutPaths, ...d.creasePaths].map((x) => (x.strokeWidth ?? 1) / 2));
  const sides = [gb.minX - bb.minX, gb.minY - bb.minY, bb.maxX - gb.maxX, bb.maxY - gb.maxY];
  return [
    { name: "No geometry-affecting parser warnings", pass: !d.parser.warnings.some((w) => w.severity === "geometry"), detail: `${d.parser.warnings.length} warning(s)` },
    { name: "No unknown operators", pass: d.parser.unknownOperators.length === 0, detail: d.parser.unknownOperators.map((u) => u.operator).join(", ") || "none" },
    { name: "Every painted, visible path classified as cut or crease", pass: d.unclassifiedPaths.length === 0, detail: `${d.unclassifiedPaths.length} unclassified` },
    {
      name: "Geometry fills the declared HiResBoundingBox (each side within stroke half-width + 0.25)",
      pass: sides.every((v) => v >= -0.25 && v <= maxHalf + 0.25),
      detail: `side gaps ${sides.map((v) => v.toFixed(3)).join(", ")} (max half-width ${maxHalf})`,
    },
    { name: "Cut outline closes into material", pass: p.materialArea > 0 && s.pieceCount >= 1, detail: `${s.pieceCount} piece(s), material area ${p.materialArea}` },
    { name: "Panel faces account for the material area (±0.5%)", pass: Math.abs(p.panelAreaRatio - 1) <= 0.005, detail: `ratio ${p.panelAreaRatio}` },
    { name: "No crease with a free end (after closing drafting gaps ≤ 3 units)", pass: s.danglingCreaseLength === 0, detail: `${s.danglingCreaseLength} units dangling; ${s.arrangement.closedGaps.crease} crease / ${s.arrangement.closedGaps.cut} cut gaps closed (max ${s.arrangement.closedGaps.maxGap})` },
    { name: "JPG size equals HiResBoundingBox at 200 dpi (±2 px)", pass: Math.abs(c.jpgWidth - c.expectedWidth) <= 2 && Math.abs(c.jpgHeight - c.expectedHeight) <= 2, detail: `${c.jpgWidth}×${c.jpgHeight} vs ${c.expectedWidth}×${c.expectedHeight}` },
    { name: "Pixel correspondence recall ≥ 0.95", pass: c.recall >= 0.95, detail: String(c.recall) },
    { name: "Pixel correspondence precision ≥ 0.95", pass: c.precision >= 0.95, detail: String(c.precision) },
  ];
}

const sampleSummary: { id: string; automatedPass: number; automatedTotal: number; manual: string }[] = [];
for (const id of VALIDATION_SAMPLE) {
  const d = designs.find((x) => x.id === id);
  const c = results.get(id);
  if (!d || !c) {
    console.error(`validation sample ${id} missing`);
    process.exitCode = 1;
    continue;
  }
  const jpg = fs.readFileSync(path.join(PATHS.rawJpg, d.source.jpgFile!));
  const info = readJpegInfo(jpg);
  const fr = { bbox: d.boundingBox!, width: info.width, height: info.height };
  const b64 = jpg.toString("base64");
  const imgs = {
    sideBySide: `${id}-side-by-side.png`,
    overlay: `${id}-overlay.png`,
    cut: `${id}-cut-only.png`,
    crease: `${id}-crease-only.png`,
    panels: `${id}-panels.png`,
  };
  fs.writeFileSync(path.join(imgDir, imgs.sideBySide), renderPng(sideBySideSvg(d, fr, b64), { fonts: true }));
  fs.writeFileSync(path.join(imgDir, imgs.overlay), renderPng(overlaySvg(d, fr, b64)));
  fs.writeFileSync(path.join(imgDir, imgs.cut), renderPng(designSvg(d, 700, { only: "cut" })));
  fs.writeFileSync(path.join(imgDir, imgs.crease), renderPng(designSvg(d, 700, { only: "crease" })));
  fs.writeFileSync(path.join(imgDir, imgs.panels), renderPng(panelSvg(d, 700), { fonts: true }));

  const checks = invariants(d, c);
  const n = notes?.designs[id];
  const s = d.stats!;
  const p = d.panels!;
  const jpgRel = rel(PATHS.manualValidation, path.join(PATHS.rawJpg, d.source.jpgFile!));
  const md = [
    `# Manual validation — ${id}`,
    "",
    `Source: \`${d.source.epsFile}\` (sha256 \`${d.source.epsSha256.slice(0, 16)}…\`) · \`${d.source.jpgFile}\` (sha256 \`${d.source.jpgSha256?.slice(0, 16)}…\`) · EPS title: “${d.parser.header.title ?? "—"}”`,
    "",
    "## Images",
    "",
    `- Original JPG (local working copy, not redistributed): [${d.source.jpgFile}](${jpgRel})`,
    `- Side by side, JPG vs parser render: ![side by side](img/${imgs.sideBySide})`,
    `- Overlay (JPG faded; parser cut = black, crease = blue): ![overlay](img/${imgs.overlay})`,
    `- Cut paths only: ![cut](img/${imgs.cut})`,
    `- Crease paths only: ![crease](img/${imgs.crease})`,
    `- Panel candidates: ![panels](img/${imgs.panels})`,
    "",
    "## Path counts",
    "",
    "| Quantity | Value |",
    "|---|---:|",
    `| Cut paths | ${d.cutPaths.length} |`,
    `| Crease paths | ${d.creasePaths.length} |`,
    `| Unclassified paths | ${d.unclassifiedPaths.length} |`,
    `| Excluded paths (non-guide) | ${d.excludedPaths.length} |`,
    `| Illustrator guides (ignored) | ${d.guides.count} (${Object.entries(d.guides.byPaint).map(([k, v]) => `${k}: ${v}`).join(", ")}) |`,
    `| Cut segments / crease segments | ${s.cutSegmentCount} / ${s.creaseSegmentCount} |`,
    `| Line / curve segments | ${s.lineSegmentCount} / ${s.curveSegmentCount} |`,
    `| Fold lines (collinear crease runs) | ${s.creaseLineCount} |`,
    `| Pieces / holes / connected components | ${s.pieceCount} / ${s.holeCount} / ${s.connectedComponentCount} |`,
    `| Panel candidates (confidence) | ${p.panelCandidateCount} (${p.panelSegmentationConfidence}) |`,
    `| Total cut / crease length (source units) | ${s.totalCutLength} / ${s.totalCreaseLength} |`,
    "",
    "## Bounding box (source units, 1/72 in)",
    "",
    `- %%BoundingBox: ${fmtBox(d.declaredIntegerBoundingBox)}`,
    `- %%HiResBoundingBox: ${fmtBox(d.boundingBox)}`,
    `- Classified geometry: ${fmtBox(d.geometryBoundingBox)}`,
    "",
    "## Parser warnings",
    "",
    ...(d.parser.warnings.length ? d.parser.warnings.map((w) => `- [${w.severity}] ${w.code}${w.line ? ` @ line ${w.line}` : ""}: ${w.message}`) : ["- none"]),
    "",
    "## Automated invariants",
    "",
    "| Check | Result | Detail |",
    "|---|---|---|",
    ...checks.map((k) => `| ${k.name} | ${k.pass ? "PASS" : "**FAIL**"} | ${k.detail} |`),
    "",
    `Pixel correspondence: F1 ${c.f1} (recall ${c.recall}, precision ${c.precision}), best offset ${c.bestOffset.dx},${c.bestOffset.dy} px.`,
    "",
    "## Manual review checklist",
    "",
    ...(n
      ? [
          `Reviewer: ${notes!.reviewer} · ${notes!.date} · method: ${notes!.method}`,
          "",
          "| Item | Result |",
          "|---|---|",
          ...Object.entries(n.checklist).map(([k, v]) => `| ${k} | ${v.toUpperCase()} |`),
          "",
          "### Visual correspondence notes",
          "",
          ...n.observations.map((o) => `- ${o}`),
          "",
          `Packaging-designer confirmation: ${n.humanConfirmation}`,
        ]
      : ["_No manual review notes recorded yet (docs/manual-review/notes.json)._"]),
    "",
    "## Panel candidates",
    "",
    "| Panel | Area | Neighbours (across creases) | Crease boundary | Cut boundary |",
    "|---|---:|---|---:|---:|",
    ...p.panelCandidates.map((x) => `| ${x.id} | ${x.area} | ${x.neighbors.join(", ") || "—"} | ${x.creaseBoundaryLength} | ${x.cutBoundaryLength} |`),
  ];
  writeText(path.join(PATHS.manualValidation, `${id}.md`), md.join("\n"));
  const passed = checks.filter((k) => k.pass).length;
  const manual = n ? (Object.values(n.checklist).every((v) => v !== "fail") ? "pass" : "fail") : "pending";
  sampleSummary.push({ id, automatedPass: passed, automatedTotal: checks.length, manual });
}
writeJson(path.join(PATHS.manualValidation, "summary.json"), sampleSummary);

function fmtBox(b: NormalizedDesign["boundingBox"]): string {
  return b ? `[${b.minX}, ${b.minY}] – [${b.maxX}, ${b.maxY}] (${(b.maxX - b.minX).toFixed(3)} × ${(b.maxY - b.minY).toFixed(3)})` : "—";
}

function panelSvg(d: NormalizedDesign, px: number): string {
  const svg = designSvg(d, px, { showPanels: true });
  const vb = svg.match(/viewBox="([^"]+)"/)![1]!.split(" ").map(Number) as [number, number, number, number];
  const u = vb[2] / px;
  const labels = d
    .panels!.panelCandidates.filter((p) => p.interiorPoint)
    .map(
      (p) =>
        `<text x="${p.interiorPoint!.x}" y="${2 * vb[1] + vb[3] - p.interiorPoint!.y}" font-family="Arial" font-size="${13 * u}" text-anchor="middle" fill="#333">${p.id}</text>`,
    )
    .join("");
  return svg.replace("</svg>", `${labels}</svg>`);
}

console.log(`correspondence: ${all.length} designs; F1 min ${f1s[0]} p10 ${q(0.1)} median ${q(0.5)}; bands ${JSON.stringify(bands)}`);
console.log(`JPG size mismatches: ${dimMismatch.length ? dimMismatch.map(([id]) => id).join(", ") : "none"}`);
for (const s of sampleSummary) console.log(`  ${s.id}: automated ${s.automatedPass}/${s.automatedTotal}, manual ${s.manual}`);
