/** Independent structure checks for one Gate 1 pool design. Pure computation; no file output. */
import fs from "node:fs";
import path from "node:path";
import type { Point } from "@dielinebench/eps-parser";
import { labelJpegRegions, PATHS, RASTER_DILATION_PX, type NormalizedDesign, type RasterLabelling } from "@dielinebench/corpus-analyzer";
import { flattenSegment, UnionFind } from "@dielinebench/geometry";
import { adjacentPanels, panelAt, pointPolylineDistance, type OracleModel } from "@dielinebench/oracles";

/** JPG ink share along a raster seam / drawn path: solid ≥ SEAM_SOLID, dashed [3] between. */
export const SEAM_SOLID = 0.9;
export const SEAM_DASHED = 0.35;
export const GAP_REVIEW_PT = 1.5;
export const GRID_STEP_PT = 4;

export interface CheckResult {
  id: string;
  passed: boolean;
  failures: string[];
  notes: string[];
  panelCount: { oracle: number; gate0: number; raster: number; rasterUnmatched: { label: number; sample: Point; pixels: number; oracle: string }[] };
  panelAreas: { panel: string; vector: number; raster: number; relDiff: number }[];
  maxAreaRelDiff: number;
  materialArea: { gate0Material: number; panelSum: number; rasterMatched: number; ratioPanelToMaterial: number; ratioRasterToPanel: number };
  adjacency: {
    gate0VsOracle: { onlyGate0: string[]; onlyOracle: string[]; explainedAsContacts: string[] };
    rasterVsOracle: { agree: number; onlyRaster: string[]; onlyOracle: string[]; kindMismatch: string[]; explainedAsNonMaterial: string[] };
  };
  pieces: { oracle: number; gate0: number; raster: number };
  lineClassification: { cutPaths: number; creasePaths: number; judged: number; misfits: { path: string; kind: string; inkFraction: number; length: number }[] };
  gaps: { id: string; kind: string; length: number; from: Point; to: Point }[];
  grid: { points: number; determinate: number; agree: number; rasterAbstain: number; disagreements: { p: Point; oracle: string; raster: string }[] };
}

const key = (a: string, b: string) => (a < b ? `${a}~${b}` : `${b}~${a}`);
const r = (v: number, k = 4) => Math.round(v * 10 ** k) / 10 ** k;

export interface CheckOutput {
  result: CheckResult;
  raster: RasterLabelling;
  /** Independent answer from the JPG: panel id, "outside", or null when the point is on (dilated) ink. */
  rasterAnswer: (p: Point) => string | null;
}

export function checkDesign(d: NormalizedDesign, m: OracleModel): CheckOutput {
  const failures: string[] = [];
  const notes: string[] = [];
  const jpg = fs.readFileSync(path.join(PATHS.rawJpg, d.source.jpgFile!));
  const R = labelJpegRegions(jpg, d.boundingBox!);
  const pxArea = R.unitsPerPx.x * R.unitsPerPx.y;
  const labelAt = (p: Point, map: Int32Array) => {
    const q = R.toPixel(p);
    return q.x < 0 || q.y < 0 || q.x >= R.width || q.y >= R.height ? 0 : map[q.y * R.width + q.x]!;
  };

  // 1. Panel count: every panel lands in its own raster region; leftover regions must be non-material.
  const regionOfPanel = new Map<string, number>();
  const panelOfRegion = new Map<number, string>();
  for (const p of m.panels) {
    const lab = labelAt(p.interiorPoint, R.full);
    regionOfPanel.set(p.id, lab);
    if (lab <= 0) failures.push(`${p.id}: interior point is outside every raster region`);
    else if (panelOfRegion.has(lab)) failures.push(`${p.id} and ${panelOfRegion.get(lab)} fall in one raster region`);
    else panelOfRegion.set(lab, p.id);
  }
  const rasterUnmatched = R.regions
    .filter((g) => !panelOfRegion.has(g.label))
    .map((g) => {
      const a = panelAt(m, g.sample);
      return {
        label: g.label,
        sample: { x: r(g.sample.x, 2), y: r(g.sample.y, 2) },
        pixels: g.pixels,
        oracle: a.status === "panel" ? a.panel : a.status === "outside" ? "outside" : `ambiguous(${a.candidates.join("|")})`,
      };
    });
  // A raster region that panelAt places firmly inside a panel is a fragment of that panel: two parts of
  // one geometric face are joined only through a neck narrower than the dilation closes (about 4 units),
  // typically where two lines meant to meet miss each other slightly. The face is then not a trustworthy
  // panel: a reader sees two panels where the geometry has one. Fragments are merged for the remaining
  // measurements but fail the design.
  const fragments = rasterUnmatched.filter((u) => /^P\d+$/.test(u.oracle));
  for (const f of fragments) {
    panelOfRegion.set(f.label, f.oracle);
    failures.push(
      `pinched face: ${f.oracle} has a separate JPG region at (${f.sample.x}, ${f.sample.y}), joined to the rest of ${f.oracle} only through a neck narrower than about ${r(2 * RASTER_DILATION_PX * R.unitsPerPx.x, 1)} units`,
    );
  }
  for (const u of rasterUnmatched)
    if (u.oracle !== "outside" && !fragments.includes(u)) failures.push(`raster region at (${u.sample.x}, ${u.sample.y}) has no panel but panelAt says ${u.oracle}`);
  const holes = rasterUnmatched.filter((u) => u.oracle === "outside");
  if (holes.length) notes.push(`${holes.length} enclosed non-material raster region(s) (holes, slots or cut-outs); panelAt confirms each is outside the material`);
  const regionsOf = (panel: string) => [...panelOfRegion].filter(([, p]) => p === panel).map(([l]) => l);

  // 6. Areas: panels tile the material, and the raster agrees region by region.
  const panelAreas = m.panels.map((p) => {
    const labels = regionsOf(p.id);
    const raster = R.regions.filter((g) => labels.includes(g.label)).reduce((a, g) => a + g.pixels, 0) * pxArea;
    return { panel: p.id, vector: p.area, raster: r(raster, 1), relDiff: r((raster - p.area) / p.area) };
  });
  const maxAreaRelDiff = Math.max(...panelAreas.map((a) => Math.abs(a.relDiff)));
  const panelSum = m.panels.reduce((a, p) => a + p.area, 0);
  const rasterMatched = panelAreas.reduce((a, p) => a + p.raster, 0);
  const material = d.panels!.materialArea;
  if (Math.abs(panelSum / material - 1) > 0.005) failures.push(`panel area / material area = ${(panelSum / material).toFixed(4)}`);
  if (Math.abs(rasterMatched / panelSum - 1) > 0.02) failures.push(`raster material / panel area = ${(rasterMatched / panelSum).toFixed(4)}`);
  for (const a of panelAreas) {
    if (Math.abs(a.relDiff) > 0.1) failures.push(`${a.panel}: raster area differs by ${(a.relDiff * 100).toFixed(1)}%`);
    else if (Math.abs(a.relDiff) > 0.03) notes.push(`${a.panel}: raster area differs by ${(a.relDiff * 100).toFixed(1)}% (small or narrow panel, where line widths dominate)`);
  }

  // 2. Adjacency: Gate 0 half-edge neighbours vs the oracle's shared-boundary adjacency.
  const oracleDef = new Map<string, string>();
  const contacts = new Set<string>();
  for (const a of m.adjacency) {
    if (a.certainty === "definite") oracleDef.set(key(a.a, a.b), a.kind);
    else contacts.add(key(a.a, a.b));
  }
  const g0 = new Set<string>();
  for (const p of d.panels!.panelCandidates) for (const n of p.neighbors) g0.add(key(p.id, n));
  const oracleCrease = new Set([...oracleDef].filter(([, k]) => k === "crease").map(([k]) => k));
  const onlyGate0 = [...g0].filter((k) => !oracleCrease.has(k)).sort();
  const explained = onlyGate0.filter((k) => contacts.has(k));
  const onlyOracle = [...oracleCrease].filter((k) => !g0.has(k)).sort();
  for (const k of onlyGate0) if (!contacts.has(k)) failures.push(`Gate 0 neighbours ${k} are not adjacent in the oracle`);
  for (const k of onlyOracle) failures.push(`oracle crease adjacency ${k} is missing from Gate 0`);
  if (explained.length)
    notes.push(`Gate 0 counted ${explained.length} corner contact(s) (shared boundary < ${m.tolerances.minSharedPt}) as neighbours; the oracle reports them as ambiguous: ${explained.join(", ")}`);

  // Raster adjacency: seams between panel regions, classified by the JPG ink along them.
  const minSeamPx = m.tolerances.minSharedPt / R.unitsPerPx.x;
  // Seams of one panel pair are merged (fragments); seams with no ink only touch across empty space.
  const seamAgg = new Map<string, { px: number; inked: number; samples: Point[] }>();
  for (const s of R.seams) {
    const pa = panelOfRegion.get(s.a);
    const pb = panelOfRegion.get(s.b);
    if (!pa || !pb || pa === pb) continue;
    const k = key(pa, pb);
    if (!seamAgg.has(k)) seamAgg.set(k, { px: 0, inked: 0, samples: [] });
    const g = seamAgg.get(k)!;
    g.px += s.pixels;
    g.inked += s.inkFraction * s.pixels;
    g.samples.push(...s.samples);
  }
  const rasterAdj = new Map<string, { kind: "cut" | "crease" | "none"; frac: number; px: number; samples: Point[] }>();
  for (const [k, g] of seamAgg) {
    if (g.px < minSeamPx) continue;
    const frac = r(g.inked / g.px, 3);
    rasterAdj.set(k, { kind: frac >= SEAM_SOLID ? "cut" : frac >= SEAM_DASHED ? "crease" : "none", frac, px: g.px, samples: g.samples });
  }
  // Two regions can also meet across a strip of non-material (a V-notch or slot) the dilation filled.
  const acrossNonMaterial = (samples: Point[]) => {
    const out = samples.filter((q) => {
      const a = panelAt(m, q);
      return a.status === "outside" || (a.status === "ambiguous" && a.candidates.includes("outside"));
    }).length;
    return out * 2 >= samples.length;
  };
  let agree = 0;
  const onlyRaster: string[] = [];
  const onlyOr: string[] = [];
  const kindMismatch: string[] = [];
  const explainedRaster: string[] = [];
  for (const [k, ra] of rasterAdj) {
    const o = oracleDef.get(k);
    const desc = `${k} (${ra.kind}, ink ${ra.frac}, ${ra.px}px)`;
    if (!o) {
      if (contacts.has(k) || ra.kind === "none") continue;
      if (acrossNonMaterial(ra.samples)) explainedRaster.push(desc);
      else onlyRaster.push(desc);
    } else if (o !== ra.kind) kindMismatch.push(`${k}: oracle ${o}, raster ${ra.kind} (ink ${ra.frac}, ${ra.px}px)`);
    else agree++;
  }
  for (const k of oracleDef.keys()) if (!rasterAdj.has(k) || rasterAdj.get(k)!.kind === "none") onlyOr.push(`${k} (${oracleDef.get(k)})`);
  if (explainedRaster.length)
    notes.push(`${explainedRaster.length} raster-only contact(s) run across non-material (a notch or slot narrower than the dilation), so they are not adjacency: ${explainedRaster.join("; ")}`);
  for (const x of onlyRaster) failures.push(`raster-only adjacency ${x}`);
  for (const x of onlyOr) failures.push(`oracle adjacency not seen in raster: ${x}`);
  for (const x of kindMismatch) failures.push(`adjacency kind mismatch ${x}`);

  // 3. Pieces: raster regions joined across dashed (crease) seams.
  const ids = m.panels.map((p) => p.id);
  const uf = new UnionFind(ids.length);
  for (const [k, ra] of rasterAdj)
    if (ra.kind === "crease" && oracleDef.has(k)) {
      const [a, b] = k.split("~");
      uf.union(ids.indexOf(a!), ids.indexOf(b!));
    }
  const rasterPieces = new Set(ids.map((_, i) => uf.find(i))).size;
  if (m.pieces.length !== d.stats!.pieceCount) failures.push(`oracle pieces ${m.pieces.length} vs Gate 0 cut-only pieces ${d.stats!.pieceCount}`);
  if (rasterPieces !== m.pieces.length) failures.push(`raster pieces ${rasterPieces} vs oracle ${m.pieces.length}`);

  // 5. Cut vs crease: each drawn path should look solid (cut) or dashed (crease) in the JPG.
  const misfits: CheckResult["lineClassification"]["misfits"] = [];
  let judged = 0;
  for (const [kind, paths] of [
    ["cut", d.cutPaths],
    ["crease", d.creasePaths],
  ] as const) {
    const other = (kind === "cut" ? d.creasePaths : d.cutPaths).flatMap((p) => p.segments.map((s) => flattenSegment(s, 0.5)));
    for (const p of paths) {
      let n = 0;
      let inked = 0;
      let len = 0;
      for (const s of p.segments) {
        const pts = flattenSegment(s, 0.25);
        for (let i = 1; i < pts.length; i++) {
          const a = pts[i - 1]!;
          const b = pts[i]!;
          const l = Math.hypot(b.x - a.x, b.y - a.y);
          len += l;
          const steps = Math.max(1, Math.ceil(l / (0.5 * R.unitsPerPx.x)));
          for (let k = 0; k < steps; k++) {
            const q = { x: a.x + ((b.x - a.x) * k) / steps, y: a.y + ((b.y - a.y) * k) / steps };
            if (other.some((pl) => pointPolylineDistance(q, pl) < 2)) continue;
            const px = R.toPixel(q);
            let hit = false;
            for (let dy = -1; dy <= 1 && !hit; dy++)
              for (let dx = -1; dx <= 1 && !hit; dx++) {
                const xx = px.x + dx;
                const yy = px.y + dy;
                if (xx >= 0 && yy >= 0 && xx < R.width && yy < R.height && R.ink[yy * R.width + xx]) hit = true;
              }
            n++;
            if (hit) inked++;
          }
        }
      }
      if (len < 12 || n < 10) continue;
      judged++;
      const f = inked / n;
      const ok = kind === "cut" ? f >= SEAM_SOLID : f >= SEAM_DASHED && f < SEAM_SOLID;
      if (!ok) misfits.push({ path: p.id, kind, inkFraction: r(f, 3), length: r(len, 1) });
    }
  }
  for (const x of misfits) failures.push(`${x.kind} path ${x.path} (length ${x.length}) has JPG ink fraction ${x.inkFraction}`);

  // 4. Closed drafting gaps above the review threshold.
  const gaps = m.lines
    .filter((l) => l.kind.startsWith("gap") && l.length > GAP_REVIEW_PT)
    .map((l) => ({ id: l.id, kind: l.kind, length: l.length, from: l.polylines[0]![0]!, to: l.polylines[0]!.at(-1)! }));

  // Oracle validation: panelAt on a grid vs the raster component under each point.
  const gb = d.geometryBoundingBox;
  let points = 0;
  let determinate = 0;
  let agreeGrid = 0;
  let abstain = 0;
  const disagreements: CheckResult["grid"]["disagreements"] = [];
  for (let y = gb.minY - 6; y <= gb.maxY + 6; y += GRID_STEP_PT)
    for (let x = gb.minX - 6; x <= gb.maxX + 6; x += GRID_STEP_PT) {
      const p = { x: r(x, 3), y: r(y, 3) };
      points++;
      const o = panelAt(m, p);
      if (o.status === "ambiguous") continue;
      determinate++;
      const lab = labelAt(p, R.core);
      if (lab === -1) {
        abstain++;
        continue;
      }
      const rasterSays = lab === 0 || !panelOfRegion.has(lab) ? "outside" : panelOfRegion.get(lab)!;
      const oracleSays = o.status === "panel" ? o.panel : "outside";
      if (rasterSays === oracleSays) agreeGrid++;
      else disagreements.push({ p, oracle: oracleSays, raster: rasterSays });
    }
  for (const x of disagreements.slice(0, 5)) failures.push(`grid point (${x.p.x}, ${x.p.y}): panelAt ${x.oracle}, raster ${x.raster}`);
  if (disagreements.length > 5) failures.push(`… and ${disagreements.length - 5} more grid disagreements`);

  for (const p of m.panels) {
    const a = panelAt(m, p.interiorPoint);
    if (a.status !== "panel") notes.push(`${p.id}: its interior point is inside the ambiguity band (panel narrower than about ${2 * m.tolerances.bandPt} there)`);
    else if (a.panel !== p.id) failures.push(`${p.id}: panelAt(own interior point) = ${a.panel}`);
    const k = m.pieces.find((x) => x.id === p.piece)!;
    if (k.panels.length > 1 && adjacentPanels(m, p.id).acrossCrease.length === 0) failures.push(`${p.id} shares piece ${k.id} but has no crease neighbour`);
  }

  const rasterAnswer = (p: Point): string | null => {
    const lab = labelAt(p, R.core);
    if (lab === -1) return null;
    return lab === 0 || !panelOfRegion.has(lab) ? "outside" : panelOfRegion.get(lab)!;
  };
  return {
    raster: R,
    rasterAnswer,
    result: {
      id: d.id,
      passed: failures.length === 0,
      failures,
      notes,
      panelCount: { oracle: m.panels.length, gate0: d.panels!.panelCandidateCount, raster: new Set(panelOfRegion.values()).size, rasterUnmatched },
      panelAreas,
      maxAreaRelDiff,
      materialArea: {
        gate0Material: material,
        panelSum: r(panelSum, 1),
        rasterMatched: r(rasterMatched, 1),
        ratioPanelToMaterial: r(panelSum / material, 5),
        ratioRasterToPanel: r(rasterMatched / panelSum),
      },
      adjacency: { gate0VsOracle: { onlyGate0, onlyOracle, explainedAsContacts: explained }, rasterVsOracle: { agree, onlyRaster, onlyOracle: onlyOr, kindMismatch, explainedAsNonMaterial: explainedRaster } },
      pieces: { oracle: m.pieces.length, gate0: d.stats!.pieceCount, raster: rasterPieces },
      lineClassification: { cutPaths: d.cutPaths.length, creasePaths: d.creasePaths.length, judged, misfits },
      gaps,
      grid: { points, determinate, agree: agreeGrid, rasterAbstain: abstain, disagreements: disagreements.slice(0, 50) },
    },
  };
}
