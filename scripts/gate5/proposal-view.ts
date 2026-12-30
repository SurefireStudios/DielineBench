/**
 * Gate 5: the 3D scene for the confirm page. Folds the record that a set of answers would produce (loop-aware
 * engine) and returns each placed panel in the object's frame (x right, y up, z toward the viewer), with its flat
 * outline, rigid transform, printed arrow and id position. Writes nothing. No model is queried.
 *
 * Zero-thickness layers that lie on each other would flicker, so the proposal's inner flaps are drawn moved
 * 1 pt inward (away from their outer side). This is drawing only; the fold result is unchanged.
 */
import fs from "node:fs";
import path from "node:path";
import { sha256 } from "@dielinebench/corpus-analyzer";
import type { KitManifest } from "../gate4a/annotation";
import { runChecks } from "../gate4a/checks";
import { hingesOf } from "../gate4a/hinges";
import { add, dot, scale, sub, type V3 } from "../gate4a/transform";
import { heldoutKitDir, loadHeldoutDesigns, type HeldoutDesignId } from "./common";
import { foldWithLoops, rigidHinges } from "./fold";
import { proposalFor, recordFromAnswers } from "./proposals";

const INNER_LAYER_PT = 1;

interface KitPanel {
  panel: string;
  arrow: { tail: { x: number; y: number }; tip: { x: number; y: number } } | null;
  labelBox: { x: number; y: number; w: number; h: number };
  labelOutside?: boolean;
}

export function proposalScene(id: HeldoutDesignId, answers: Record<string, "yes" | "no">, root?: string) {
  const d = loadHeldoutDesigns().get(id)!;
  const buf = fs.readFileSync(path.join(heldoutKitDir(id, root), "kit-manifest.json"));
  const k = JSON.parse(buf.toString("utf8")) as KitManifest;
  const kitPanels = (k as unknown as { panels: KitPanel[] }).panels;
  const p = proposalFor(id, d.model);
  const a = recordFromAnswers(p, k, sha256(buf), answers, "preview", "2026-01-01");
  const hinges = hingesOf(d.model);
  const t = foldWithLoops(d.model, hinges, a);
  const c = runChecks(d.model, rigidHinges(hinges), t, a);
  const f = c.frame.full ?? { up: [0, 0, 1] as V3, forward: [0, -1, 0] as V3, right: [1, 0, 0] as V3 };
  const toFrame = (v: V3): V3 => [dot(v, f.right), dot(v, f.up), dot(v, f.forward)];
  const placed = t.panels.filter((q) => q.status === "computed");
  const total = placed.reduce((s, q) => s + q.areaPt2, 0);
  const cObj = scale(placed.reduce((s, q) => add(s, scale(q.centroid!, q.areaPt2)), [0, 0, 0] as V3), 1 / total);
  const flat = new Map(d.model.panels.map((q) => [q.id, q]));
  const marks = new Map(kitPanels.map((q) => [q.panel, q]));
  return {
    designId: id,
    statements: p.statements.map((s) => ({ id: s.id, text: s.text })),
    leftUnknown: p.leftUnknown,
    framed: !!c.frame.full,
    problems: [...t.failures, ...c.results.filter((r) => r.status === "fail" || r.status === "inconsistent").map((r) => `${r.subject}: ${r.detail}`)],
    unknown: t.panels.filter((q) => q.status === "unknown").map((q) => q.panel),
    panels: placed.map((q) => {
      const outSign = dot(sub(q.centroid!, cObj), q.normal!) >= 0 ? 1 : -1;
      const inward = scale(q.normal!, p.innerLayers.includes(q.panel) ? -outSign * INNER_LAYER_PT : 0);
      const T = q.transform!;
      const m = marks.get(q.panel)!;
      const fp = flat.get(q.panel)!;
      const label = m.labelOutside ? { x: fp.interiorPoint.x, y: fp.interiorPoint.y } : { x: m.labelBox.x + m.labelBox.w / 2, y: m.labelBox.y + m.labelBox.h / 2 };
      return {
        panel: q.panel,
        outer: fp.outer.map((v) => [v.x, v.y]),
        holes: fp.holes.map((h) => h.map((v) => [v.x, v.y])),
        // Columns of R in the object frame, and the translation (with the drawing offset).
        R: [toFrame([T.R[0][0], T.R[1][0], T.R[2][0]]), toFrame([T.R[0][1], T.R[1][1], T.R[2][1]]), toFrame([T.R[0][2], T.R[1][2], T.R[2][2]])],
        t: toFrame(add(T.t, inward)),
        arrow: m.arrow ? [[m.arrow.tail.x, m.arrow.tail.y], [m.arrow.tip.x, m.arrow.tip.y]] : null,
        label: [label.x, label.y],
      };
    }),
  };
}
