/**
 * corpus:previews — per-design SVG + PNG previews (corpus/previews/<id>.{svg,png})
 * and review contact sheets (corpus/reports/contact-sheets/).
 *
 *   CUT = black solid · CREASE = blue dashed · UNCLASSIFIED = orange dash-dot
 */
import fs from "node:fs";
import path from "node:path";
import {
  contactSheetSvg,
  designSvg,
  loadAllNormalized,
  PATHS,
  readJson,
  renderPng,
  requireStage,
  writeText,
  type NormalizedDesign,
  type SheetItem,
} from "@dielinebench/corpus-analyzer";

export const VALIDATION_SAMPLE = ["SPD074", "SPD076", "SPD078", "SPD080", "SPD082"];

const rankingsFile = path.join(PATHS.reports, "candidate-rankings.json");
requireStage(rankingsFile, "corpus:analyze");
const rankings = readJson<{ complexityById: Record<string, { score: number }> }>(rankingsFile);
const designs = loadAllNormalized();
const byId = new Map(designs.map((d) => [d.id, d]));
const score = (d: NormalizedDesign) => rankings.complexityById[d.id]!.score;

fs.mkdirSync(PATHS.previews, { recursive: true });
for (const d of designs) {
  const svg = designSvg(d, 900, { legend: false, showUnclassified: true });
  fs.writeFileSync(path.join(PATHS.previews, `${d.id}.svg`), svg);
  fs.writeFileSync(path.join(PATHS.previews, `${d.id}.png`), renderPng(svg, { fitWidth: 900 }));
}

const caption = (d: NormalizedDesign) =>
  `cx ${score(d)} · folds ${d.stats!.creaseLineCount} · panels ${d.panels!.panelCandidateCount} · pcs ${d.stats!.pieceCount}`;
const sheets: { file: string; title: string; ids: string[] }[] = [];
const byScore = [...designs].sort((a, b) => score(a) - score(b) || a.id.localeCompare(b.id));
const add = (file: string, title: string, list: NormalizedDesign[]) => {
  const pageSize = 30;
  for (let i = 0; i < Math.max(1, list.length); i += pageSize) {
    const page = list.slice(i, i + pageSize);
    const suffix = list.length > pageSize ? `-${i / pageSize + 1}` : "";
    const pages = Math.ceil(list.length / pageSize);
    const t = pages > 1 ? `${title} (page ${i / pageSize + 1}/${pages})` : title;
    const items: SheetItem[] = page.map((d) => ({ design: d, caption: caption(d) }));
    const svg = contactSheetSvg(t, items);
    const name = `${file}${suffix}`;
    fs.mkdirSync(PATHS.contactSheets, { recursive: true });
    fs.writeFileSync(path.join(PATHS.contactSheets, `${name}.svg`), svg);
    fs.writeFileSync(path.join(PATHS.contactSheets, `${name}.png`), renderPng(svg, { fonts: true }));
    sheets.push({ file: `${name}.png`, title: t, ids: page.map((d) => d.id) });
  }
};
add("20-simplest", "20 simplest (lowest complexity score)", byScore.slice(0, 20));
add("20-most-complex", "20 most complex (highest complexity score)", [...byScore].reverse().slice(0, 20));
add(
  "20-most-asymmetric",
  "20 most asymmetric (symmetry proxy)",
  [...designs].sort((a, b) => b.stats!.symmetry.asymmetry - a.stats!.symmetry.asymmetry || a.id.localeCompare(b.id)).slice(0, 20),
);
add(
  "multi-component",
  "Multi-component structures (connected components > 1)",
  designs.filter((d) => d.stats!.connectedComponentCount > 1),
);
add(
  "manual-validation-sample",
  "Manual validation sample",
  VALIDATION_SAMPLE.map((id) => byId.get(id)!).filter(Boolean),
);
add("all-designs", "All designs (by ID)", designs);

writeText(
  path.join(PATHS.contactSheets, "index.md"),
  ["# Contact sheets", "", ...sheets.map((s) => `- [${s.title}](${s.file}) — ${s.ids.join(", ")}`)].join("\n"),
);
console.log(`previews: ${designs.length} SVG + ${designs.length} PNG in ${path.relative(PATHS.root, PATHS.previews)}`);
console.log(`contact sheets: ${sheets.length} in ${path.relative(PATHS.root, PATHS.contactSheets)}`);
for (const s of sheets) console.log(`  ${s.file} (${s.ids.length})`);
