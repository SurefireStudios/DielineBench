/**
 * A minimal, dependency-free PDF writer for one vector page: stroked and filled polylines only.
 * Coordinates are PDF points, y up (the same orientation as the EPS source). Output is deterministic.
 */
import type { Point } from "@dielinebench/eps-parser";

export interface Stroke {
  kind: "stroke";
  pts: Point[];
  closed?: boolean;
  color: string;
  width: number;
  dash?: [number, number];
}
export interface Fill {
  kind: "fill";
  pts: Point[];
  color: string;
}
export type Mark = Stroke | Fill;

const n = (v: number) => {
  const s = v.toFixed(3).replace(/\.?0+$/, "");
  return s === "-0" ? "0" : s;
};
const rgb = (hex: string) => [1, 3, 5].map((i) => n(parseInt(hex.slice(i, i + 2), 16) / 255)).join(" ");

/** One page of `width` x `height` pt with every mark offset by (dx, dy). */
export function pdfPage(width: number, height: number, marks: readonly Mark[], dx: number, dy: number): Buffer {
  const ops: string[] = ["1 J 1 j"];
  for (const m of marks) {
    const path = m.pts.map((p, i) => `${n(p.x + dx)} ${n(p.y + dy)} ${i ? "l" : "m"}`).join(" ");
    if (m.kind === "fill") ops.push(`${rgb(m.color)} rg ${path} h f`);
    else ops.push(`${rgb(m.color)} RG ${n(m.width)} w [${m.dash ? m.dash.map(n).join(" ") : ""}] 0 d ${path}${m.closed ? " h" : ""} S`);
  }
  const content = ops.join("\n") + "\n";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${n(width)} ${n(height)}] /Contents 4 0 R /Resources << >> >>`,
    `<< /Length ${Buffer.byteLength(content, "latin1")} >>\nstream\n${content}endstream`,
    "<< /Producer (DielineBench Gate 4A kit) >>",
  ];
  let body = "%PDF-1.4\n%\xe2\xe3\xcf\xd3\n";
  const offsets: number[] = [];
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(body, "latin1"));
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body, "latin1");
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 5 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, "latin1");
}
