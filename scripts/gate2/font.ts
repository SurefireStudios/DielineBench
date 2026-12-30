/**
 * A tiny stroke font drawn as SVG paths, so rendered images do not depend on the
 * fonts installed on the machine (resvg is run without system fonts).
 * Glyphs sit on a 4 x 6 grid, y up.
 */
type Glyph = number[][][];

const G: Record<string, Glyph> = {
  A: [[[0, 0], [2, 6], [4, 0]], [[1, 3], [3, 3]]],
  B: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]], [[3, 3], [4, 2], [4, 1], [3, 0], [0, 0]]],
  C: [[[4, 1], [3, 0], [1, 0], [0, 1], [0, 5], [1, 6], [3, 6], [4, 5]]],
  D: [[[0, 0], [0, 6], [2.5, 6], [4, 4.5], [4, 1.5], [2.5, 0], [0, 0]]],
  E: [[[4, 0], [0, 0], [0, 6], [4, 6]], [[0, 3], [3, 3]]],
  F: [[[0, 0], [0, 6], [4, 6]], [[0, 3], [3, 3]]],
  G: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 3], [2, 3]]],
  H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3], [4, 3]]],
  I: [[[1, 0], [3, 0]], [[2, 0], [2, 6]], [[1, 6], [3, 6]]],
  J: [[[0, 1], [1, 0], [2, 0], [3, 1], [3, 6]], [[2, 6], [4, 6]]],
  K: [[[0, 0], [0, 6]], [[4, 6], [0, 2]], [[1.4, 3.4], [4, 0]]],
  P: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4], [3, 3], [0, 3]]],
  X: [[[0, 0], [4, 6]], [[0, 6], [4, 0]]],
  Y: [[[0, 6], [2, 3], [4, 6]], [[2, 3], [2, 0]]],
  "0": [[[0, 1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 1], [3, 0], [1, 0], [0, 1]]],
  "1": [[[1, 5], [2, 6], [2, 0]], [[1, 0], [3, 0]]],
  "2": [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [0, 0], [4, 0]]],
  "3": [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1.5, 3]], [[3, 3], [4, 2], [4, 1], [3, 0], [1, 0], [0, 1]]],
  "4": [[[3, 0], [3, 6], [0, 2], [4, 2]]],
  "5": [[[4, 6], [0, 6], [0, 3.5], [3, 3.5], [4, 2.5], [4, 1], [3, 0], [0, 0]]],
  "6": [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2.5], [3, 3.5], [0, 3.5]]],
  "7": [[[0, 6], [4, 6], [1.5, 0]]],
  "8": [[[1, 3], [0, 4], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4], [3, 3], [1, 3], [0, 2], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2], [3, 3]]],
  "9": [[[0, 1], [1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 3.5], [1, 2.5], [4, 2.5]]],
};

/** Advance per character, in grid units (glyph width 4 + spacing 1.5). */
const ADVANCE = 5.5;

export const textWidth = (text: string, height: number) => ((text.length * ADVANCE - 1.5) * height) / 6;

/**
 * SVG path data for `text` with its lower-left corner at (x, y) in drawing units,
 * mapped to pixels by `px`. Unknown characters throw, so nothing renders silently wrong.
 */
export function textPath(text: string, x: number, y: number, height: number, px: (p: { x: number; y: number }) => [number, number]): string {
  const k = height / 6;
  const parts: string[] = [];
  [...text].forEach((ch, i) => {
    const g = G[ch];
    if (!g) throw new Error(`stroke font has no glyph for "${ch}"`);
    for (const stroke of g) {
      const pts = stroke.map(([gx, gy]) => px({ x: x + (i * ADVANCE + gx!) * k, y: y + gy! * k }));
      parts.push(`M${pts.map(([a, b]) => `${a.toFixed(2)} ${b.toFixed(2)}`).join(" L")}`);
    }
  });
  return parts.join(" ");
}
