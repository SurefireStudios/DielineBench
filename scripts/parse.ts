/**
 * corpus:parse — parse every EPS working copy into classified geometry
 * (corpus/normalized/<id>.json) and write corpus/reports/parse-summary.{json,md}.
 * A file that throws is recorded as a failure, never skipped silently.
 */
import fs from "node:fs";
import path from "node:path";
import { loadInventory, parseDesign, PATHS, sha256, writeJson, writeText } from "@dielinebench/corpus-analyzer";

const inv = loadInventory();
const failures: { id: string; error: string }[] = [];
const containers: Record<string, string[]> = {};
const opTotals: Record<string, { count: number; files: number }> = {};
const warningsByCode: Record<string, { severity: string; files: string[]; count: number }> = {};
const unknownOps: Record<string, string[]> = {};
let ok = 0;

fs.mkdirSync(PATHS.normalized, { recursive: true });
for (const r of inv.records) {
  if (!r.epsFile) continue;
  try {
    const bytes = fs.readFileSync(path.join(PATHS.rawEps, r.epsFile));
    const epsSha = sha256(bytes);
    if (epsSha !== r.epsSha256) throw new Error(`working copy hash ${epsSha} differs from inventory ${r.epsSha256}`);
    const d = parseDesign({ id: r.id, epsFile: r.epsFile, epsBytes: bytes, epsSha256: epsSha, jpgFile: r.jpgFile, jpgSha256: r.jpgSha256 });
    writeJson(path.join(PATHS.normalized, `${r.id}.json`), d);
    (containers[d.parser.container] ??= []).push(r.id);
    for (const [op, c] of Object.entries(d.parser.operatorCounts)) {
      const t = (opTotals[op] ??= { count: 0, files: 0 });
      t.count += c;
      t.files++;
    }
    for (const w of d.parser.warnings) {
      const e = (warningsByCode[w.code] ??= { severity: w.severity, files: [], count: 0 });
      e.count++;
      if (!e.files.includes(r.id)) e.files.push(r.id);
    }
    for (const u of d.parser.unknownOperators) (unknownOps[u.operator] ??= []).push(r.id);
    ok++;
  } catch (err) {
    failures.push({ id: r.id, error: (err as Error).stack ?? String(err) });
  }
}

const summary = {
  generatedBy: "scripts/parse.ts",
  attempted: inv.records.filter((r) => r.epsFile).length,
  parsed: ok,
  failed: failures.length,
  failures,
  containers,
  operators: Object.fromEntries(Object.entries(opTotals).sort(([a], [b]) => a.localeCompare(b))),
  unknownOperators: unknownOps,
  warningsByCode,
};
writeJson(path.join(PATHS.reports, "parse-summary.json"), summary);
writeText(
  path.join(PATHS.reports, "parse-summary.md"),
  [
    "# Parse summary",
    "",
    `Attempted ${summary.attempted} · parsed ${ok} · failed ${failures.length}`,
    "",
    "## Containers",
    "",
    ...Object.entries(containers).map(([k, v]) => `- ${k}: ${v.length}${v.length < 10 ? ` (${v.join(", ")})` : ""}`),
    "",
    "## Operators executed (page sections)",
    "",
    "| Operator | Occurrences | Files |",
    "|---|---:|---:|",
    ...Object.entries(summary.operators).map(([op, t]) => `| \`${op}\` | ${t.count} | ${t.files} |`),
    "",
    `## Unknown operators: ${Object.keys(unknownOps).length}`,
    "",
    ...Object.entries(unknownOps).map(([op, ids]) => `- \`${op}\`: ${ids.join(", ")}`),
    "",
    "## Parser warnings",
    "",
    "| Code | Severity | Occurrences | Files |",
    "|---|---|---:|---|",
    ...Object.entries(warningsByCode).map(([c, w]) => `| ${c} | ${w.severity} | ${w.count} | ${w.files.length <= 8 ? w.files.join(", ") : `${w.files.length} files`} |`),
    "",
    ...(failures.length ? ["## Failures", "", ...failures.map((f) => `- ${f.id}: \`${f.error.split("\n")[0]}\``)] : []),
  ].join("\n"),
);
console.log(`parsed ${ok}/${summary.attempted}, failed ${failures.length}`);
console.log(`containers: ${Object.entries(containers).map(([k, v]) => `${k}=${v.length}`).join(" ")}`);
console.log(`unknown operators: ${Object.keys(unknownOps).length ? Object.keys(unknownOps).join(" ") : "none"}`);
console.log(`warnings: ${Object.entries(warningsByCode).map(([c, w]) => `${c}=${w.count}`).join(" ") || "none"}`);
for (const f of failures) console.error(`  FAILED ${f.id}: ${f.error.split("\n")[0]}`);
