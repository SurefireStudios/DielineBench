/**
 * Gate 4A: a picture of the folded shape computed from the human fold records, for the owner to compare with
 * the physical sample. Two fixed views, painter's-algorithm SVG. The printed (inked) side is drawn blue, the
 * blank side kraft, each panel with its id and printed arrow. Panels whose position is unknown are not drawn.
 */
import { add, cross, dot, scale, sub, unit, type TransformResult, type V3 } from "./transform";
import type { ObjectFrame } from "./checks";
import type { Hinge } from "./hinges";

const W = 460;
const H = 420;

interface View {
  title: string;
  eye: V3;
}

function project(t: TransformResult, frame: ObjectFrame, view: View, ox: number, oy = 0): string {
  const f = frame.full ?? { up: [0, 0, 1] as V3, forward: [0, -1, 0] as V3, right: [1, 0, 0] as V3 };
  const e = unit(add(add(scale(f.forward, view.eye[0]), scale(f.right, view.eye[1])), scale(f.up, view.eye[2])));
  const sr = unit(cross(scale(e, -1), f.up));
  const su = cross(sr, scale(e, -1));
  const panels = t.panels.filter((p) => p.status === "computed");
  const all = panels.flatMap((p) => p.vertices!);
  const xs = all.map((v) => dot(v, sr));
  const ys = all.map((v) => dot(v, su));
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = Math.min((W - 40) / Math.max(1, x1 - x0), (H - 70) / Math.max(1, y1 - y0));
  const P = (v: V3) => [ox + 20 + (dot(v, sr) - x0) * s, oy + 50 + (y1 - dot(v, su)) * s] as const;
  const out: string[] = [`<text x="${ox + W / 2}" y="${oy + 22}" text-anchor="middle" font-size="14" font-weight="600">${view.title}</text>`];
  // Farthest first. Ties keep panel order so the picture is deterministic.
  const order = [...panels].sort((p, q) => dot(p.centroid!, e) - dot(q.centroid!, e));
  for (const p of order) {
    const facing = dot(p.normal!, e) > 0;
    const pts = p.vertices!.map((v) => P(v).map((n) => n.toFixed(1)).join(",")).join(" ");
    out.push(`<polygon points="${pts}" fill="${facing ? "#cfe3f7" : "#e8d5b5"}" stroke="#333" stroke-width="1" fill-opacity="0.92"/>`);
    const [cx, cy] = P(p.centroid!);
    if (facing) {
      const tip = P(add(p.centroid!, scale(p.yAxis!, 14)));
      const tail = P(sub(p.centroid!, scale(p.yAxis!, 4)));
      out.push(`<line x1="${tail[0].toFixed(1)}" y1="${tail[1].toFixed(1)}" x2="${tip[0].toFixed(1)}" y2="${tip[1].toFixed(1)}" stroke="#1f5fa8" stroke-width="2" marker-end="url(#ah)"/>`);
    }
    out.push(`<text x="${cx.toFixed(1)}" y="${(cy + 4).toFixed(1)}" text-anchor="middle" font-size="11" fill="${facing ? "#123" : "#6b5330"}">${p.panel}</text>`);
  }
  return out.join("\n");
}

/** The common flat-sheet direction of every hinge axis, when all hinges are parallel (within 1°); else null. */
export function commonHingeAxis(hinges: readonly Hinge[]): V3 | null {
  const dirs = hinges.map((h) => unit([h.axis[1].x - h.axis[0].x, h.axis[1].y - h.axis[0].y, 0]));
  if (!dirs.length) return null;
  return dirs.every((d) => Math.abs(cross(d, dirs[0]!)[2]) < Math.sin(Math.PI / 180)) ? dirs[0]! : null;
}

/**
 * End-on view along a common hinge axis: every panel is seen edge-on as a line, with its printed side marked by
 * a blue line on that side. Folds about parallel axes keep that direction fixed, so this is the side profile.
 */
function profile(t: TransformResult, frame: ObjectFrame, axis: V3, w: number): string {
  const up0: V3 = frame.full?.up ?? [0, 0, 1];
  const su = unit(sub(up0, scale(axis, dot(up0, axis))));
  const sr = cross(su, axis);
  const panels = t.panels.filter((p) => p.status === "computed");
  const ends = panels.map((p) => {
    // A panel seen edge-on projects to a segment; take its extreme points across the axis.
    const across = cross(p.normal!, axis);
    const proj = p.vertices!.map((v) => dot(v, across));
    const lo = p.vertices![proj.indexOf(Math.min(...proj))]!;
    const hi = p.vertices![proj.indexOf(Math.max(...proj))]!;
    return { p, a: [dot(lo, sr), dot(lo, su)] as const, b: [dot(hi, sr), dot(hi, su)] as const, n: [dot(p.normal!, sr), dot(p.normal!, su)] as const };
  });
  const xs = ends.flatMap((e) => [e.a[0], e.b[0]]);
  const ys = ends.flatMap((e) => [e.a[1], e.b[1]]);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const s = Math.min((w - 80) / Math.max(1, x1 - x0), (H - 100) / Math.max(1, y1 - y0));
  const P = (x: number, y: number) => [(w - (x1 - x0) * s) / 2 + (x - x0) * s, 60 + (H - 100 - (y1 - y0) * s) / 2 + (y1 - y) * s] as const;
  const out: string[] = [`<text x="${w / 2}" y="22" text-anchor="middle" font-size="14" font-weight="600">side profile (looking along the folds)</text>`];
  for (const e of ends) {
    const [ax, ay] = P(...e.a);
    const [bx, by] = P(...e.b);
    const [nx, ny] = [e.n[0] * 5, -e.n[1] * 5];
    out.push(`<line x1="${ax.toFixed(1)}" y1="${ay.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${by.toFixed(1)}" stroke="#8a6d3b" stroke-width="4" stroke-linecap="round"/>`);
    out.push(`<line x1="${(ax + nx).toFixed(1)}" y1="${(ay + ny).toFixed(1)}" x2="${(bx + nx).toFixed(1)}" y2="${(by + ny).toFixed(1)}" stroke="#1f5fa8" stroke-width="3"/>`);
    const [mx, my] = [(ax + bx) / 2 - e.n[0] * 16, (ay + by) / 2 + e.n[1] * 16 + 4];
    out.push(`<text x="${mx.toFixed(1)}" y="${my.toFixed(1)}" text-anchor="middle" font-size="13" fill="#333">${e.p.panel}</text>`);
  }
  return out.join("\n");
}

export function foldViewsSvg(t: TransformResult, frame: ObjectFrame, profileAxis: V3 | null = null): string {
  const views: View[] = frame.full
    ? [
        { title: "front · right · top", eye: [1, 0.8, 0.7] },
        { title: "back · left · bottom", eye: [-1, -0.8, -0.7] },
      ]
    : [
        { title: "view A", eye: [1, 0.8, 0.7] },
        { title: "view B (opposite side)", eye: [-1, -0.8, -0.7] },
      ];
  const unknown = t.panels.filter((p) => p.status === "unknown");
  const notes = [
    `${t.designId} folded from the owner's fold records. Blue = printed (inked) side, with its arrow; tan = blank side.`,
    frame.full ? `Oriented by the panels recorded as top/bottom/front/back/left/right.` : `No upright frame: fewer than two named outer faces have a known printed side, so the camera direction is arbitrary.`,
    unknown.length ? `Not drawn (position unknown): ${unknown.map((p) => `${p.panel} via ${p.blockedBy}`).join(", ")}.` : `All ${t.panels.length} panels drawn.`,
  ];
  if (profileAxis) notes.push("Side profile: tan line = the panel, blue line = its printed side.");
  // With a side profile, it takes the whole first row and the two views go below it.
  const oy = profileAxis ? H : 0;
  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${W * 2}" height="${oy + H + 75}" viewBox="0 0 ${W * 2} ${oy + H + 75}" font-family="Helvetica, Arial, sans-serif">`,
    `<defs><marker id="ah" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#1f5fa8"/></marker></defs>`,
    `<rect width="100%" height="100%" fill="#ffffff"/>`,
    ...(profileAxis ? [profile(t, frame, profileAxis, W * 2)] : []),
    project(t, frame, views[0]!, 0, oy),
    project(t, frame, views[1]!, W, oy),
    ...notes.map((n, i) => `<text x="12" y="${oy + H + 14 + i * 15}" font-size="11" fill="#444">${n.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>`),
    `</svg>`,
    "",
  ].join("\n");
}
