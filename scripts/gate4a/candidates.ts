/**
 * `pnpm gate4a:candidates` — SPD386B candidate sheet. Software lists every fold set (each fold mountain 90°,
 * valley 90° or flat) that folds without collision into a closed tube held by a flap: two panels that are not
 * hinged together meet end to end, and a free panel lies on another. Only the printed-side-out half is drawn;
 * flipping every fold gives the same shapes with the printed side in. The owner picks a letter by comparing
 * with the book drawing and the physical sample. Nothing is read from photos or drawings, and the record is
 * not written. Outputs: SPD386B/fold-candidates.{svg,png,json}.
 */
import fs from "node:fs";
import path from "node:path";
import { renderPng, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { blankAnnotation, type KitManifest } from "./annotation";
import { runChecks } from "./checks";
import { checkGate4aFrozen, refuseIfGate4aFrozen, kitDir, loadDevDesigns } from "./common";
import { hingesOf } from "./hinges";
import { commonHingeAxis } from "./render3d";
import { cross, dot, foldStructure, type V3 } from "./transform";
checkGate4aFrozen();
refuseIfGate4aFrozen();
const d = loadDevDesigns().get("SPD386B")!;
const m = d.model;
const hinges = hingesOf(m);
const mBuf = fs.readFileSync(path.join(kitDir("SPD386B"), "kit-manifest.json"));
const man = JSON.parse(mBuf.toString("utf8")) as KitManifest;
const axis = commonHingeAxis(hinges)!;
const ids = hinges.map((h) => h.foldId);
const hinged = new Set(hinges.map((h) => [...h.panels].sort().join("/")));
const opts = ["M", "V", "F"] as const;
type Cand = { code: Record<string, string>; segs: [string, number[][]][]; printedOut: boolean };
const cands: Cand[] = [];
for (let n = 0; n < 3 ** ids.length; n++) {
  const a = blankAnnotation(man, sha256(mBuf));
  let k = n;
  const code: Record<string, string> = {};
  for (const id of ids) { const o = opts[k % 3]!; k = Math.floor(k / 3); code[id] = o; Object.assign(a.folds[id]!, o === "F" ? { folded: "no", direction: "unknown", angle: "0" } : { folded: "yes", direction: o === "M" ? "mountain" : "valley", angle: "90" }); }
  const t = foldStructure(m, hinges, a, "P05");
  const c = runChecks(m, hinges, t, a);
  if (t.failures.length || c.results.some((r) => r.status === "fail")) continue;
  const su: V3 = [0, 0, 1];
  const sr = cross(su, axis);
  const segs = t.panels.map((p) => { const across = cross(p.normal!, axis); const pr = p.vertices!.map((v) => dot(v, across)); const lo = p.vertices![pr.indexOf(Math.min(...pr))]!; const hi = p.vertices![pr.indexOf(Math.max(...pr))]!; return [p.panel, [[dot(lo, sr), dot(lo, su)], [dot(hi, sr), dot(hi, su)], [dot(p.normal!, sr), dot(p.normal!, su)]]] as [string, number[][]]; });
  const S = new Map(segs);
  // Closed loop: two panels that are not hinged together meet end to end.
  const loops: string[][] = [];
  for (const [p, A] of segs) for (const [q, B] of segs) if (p < q && !hinged.has(`${p}/${q}`) && A.slice(0, 2).some((x) => B.slice(0, 2).some((y) => Math.hypot(x[0]! - y[0]!, x[1]! - y[1]!) < 4.5))) loops.push([p, q]);
  const glued = c.results.filter((r) => r.check === "C8" && r.status === "warning").map((r) => r.subject.split("/"));
  if (!loops.length || !glued.length) continue;
  // Printed side out of the loop: the tube panels' printed normals point away from the loop's centre.
  const tube = [...new Set(loops.flat())];
  const ctr = tube.map((p) => S.get(p)!).reduce((s, g) => [s[0]! + (g[0]![0]! + g[1]![0]!) / 2 / tube.length, s[1]! + (g[0]![1]! + g[1]![1]!) / 2 / tube.length], [0, 0]);
  const out = tube.every((p) => { const g = S.get(p)!; const mid = [(g[0]![0]! + g[1]![0]!) / 2, (g[0]![1]! + g[1]![1]!) / 2]; return (mid[0]! - ctr[0]!) * g[2]![0]! + (mid[1]! - ctr[1]!) * g[2]![1]! > 0; });
  cands.push({ code, segs, printedOut: out });
}
console.log("candidates", cands.length, "printed out", cands.filter((c) => c.printedOut).length);
const shown = cands.filter((c) => c.printedOut);
const letters = shown.map((_, i) => (i < 26 ? String.fromCharCode(65 + i) : "A" + String.fromCharCode(65 + i - 26)));
const CW = 230, CH = 190, COLS = 6;
const cells = shown.map((c, i) => {
  const ox = (i % COLS) * CW, oy = Math.floor(i / COLS) * CH + 40;
  const pts = c.segs.flatMap(([, g]) => [g[0]!, g[1]!]);
  const xs = pts.map((p) => p[0]!), ys = pts.map((p) => p[1]!);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = Math.min((CW - 40) / (x1 - x0 || 1), (CH - 70) / (y1 - y0 || 1));
  const P = (p: number[]) => [ox + 20 + (CW - 40 - (x1 - x0) * s) / 2 + (p[0]! - x0) * s, oy + 35 + (CH - 70 - (y1 - y0) * s) / 2 + (y1 - p[1]!) * s];
  const lines = c.segs.map(([, g]) => { const a = P(g[0]!), b = P(g[1]!); return `<line x1="${a[0]!.toFixed(1)}" y1="${a[1]!.toFixed(1)}" x2="${b[0]!.toFixed(1)}" y2="${b[1]!.toFixed(1)}" stroke="#333" stroke-width="3" stroke-linecap="round"/>`; });
  return [`<rect x="${ox + 4}" y="${oy + 4}" width="${CW - 8}" height="${CH - 8}" rx="8" fill="#fff" stroke="#ccc"/>`, `<text x="${ox + 16}" y="${oy + 28}" font-size="20" font-weight="700">${letters[i]}</text>`, ...lines].join("");
});
const rows = Math.ceil(shown.length / COLS);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${CW * COLS}" height="${rows * CH + 50}" viewBox="0 0 ${CW * COLS} ${rows * CH + 50}" font-family="Helvetica, Arial, sans-serif"><rect width="100%" height="100%" fill="#f6f6f6"/><text x="12" y="26" font-size="16" font-weight="600">SPD386B: every way the sheet folds (90° or flat) into a closed tube held by a flap, seen end-on. Which letter is your sample?</text>${cells.join("")}</svg>`;
const outDir = kitDir("SPD386B");
fs.writeFileSync(path.join(outDir, "fold-candidates.svg"), svg);
fs.writeFileSync(path.join(outDir, "fold-candidates.png"), renderPng(svg, { fonts: true }));
fs.writeFileSync(path.join(outDir, "fold-candidates.json"), stableJson({ inputs: { kitManifestSha256: sha256(mBuf), oracleModelSha256: d.modelSha256 }, note: "Every fold 90° or flat; drawn with the printed side outside the tube. The mirror set (every fold flipped) has the printed side inside.", candidates: shown.map((c, i) => ({ letter: letters[i], folds: c.code })) }));
