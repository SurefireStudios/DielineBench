/**
 * Minimal PostScript tokenizer for the Adobe Illustrator 8 page section.
 *
 * Supports exactly the token kinds observed in the corpus: numbers, literal
 * strings `( ... )` (with escapes and balanced nesting), arrays `[ ... ]` of
 * numbers, literal names `/Name`, and executable names (operators).
 */

export type Token =
  | { type: "number"; value: number; line: number }
  | { type: "string"; value: string; line: number }
  | { type: "array"; value: number[]; line: number; raw: string }
  | { type: "name"; value: string; line: number }
  | { type: "operator"; value: string; line: number }
  | { type: "invalid"; value: string; line: number; reason: string };

const NUMBER_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const DELIMS = new Set(["(", ")", "[", "]", "{", "}", "/", "%", "<", ">"]);
const WS = new Set([" ", "\t", "\n", "\r", "\f", "\0"]);

export function tokenizeLine(text: string, line: number): Token[] {
  const out: Token[] = [];
  let i = 0;
  const n = text.length;
  while (i < n) {
    const ch = text[i]!;
    if (WS.has(ch)) {
      i++;
      continue;
    }
    if (ch === "%") break; // comment to end of line
    if (ch === "(") {
      let depth = 1;
      let j = i + 1;
      let value = "";
      while (j < n && depth > 0) {
        const c = text[j]!;
        if (c === "\\" && j + 1 < n) {
          value += c + text[j + 1];
          j += 2;
          continue;
        }
        if (c === "(") depth++;
        if (c === ")") depth--;
        if (depth > 0) value += c;
        j++;
      }
      if (depth !== 0) {
        out.push({ type: "invalid", value: text.slice(i), line, reason: "unterminated string" });
        return out;
      }
      out.push({ type: "string", value, line });
      i = j;
      continue;
    }
    if (ch === "[") {
      const end = text.indexOf("]", i);
      if (end < 0) {
        out.push({ type: "invalid", value: text.slice(i), line, reason: "unterminated array" });
        return out;
      }
      const raw = text.slice(i, end + 1);
      const parts = text.slice(i + 1, end).trim().split(/\s+/).filter(Boolean);
      if (parts.every((p) => NUMBER_RE.test(p))) {
        out.push({ type: "array", value: parts.map(Number), line, raw });
      } else {
        out.push({ type: "invalid", value: raw, line, reason: "non-numeric array" });
      }
      i = end + 1;
      continue;
    }
    if (ch === "/") {
      let j = i + 1;
      while (j < n && !WS.has(text[j]!) && !DELIMS.has(text[j]!)) j++;
      out.push({ type: "name", value: text.slice(i + 1, j), line });
      i = j;
      continue;
    }
    if (ch === "{" || ch === "}" || ch === "<" || ch === ">" || ch === ")" || ch === "]") {
      out.push({ type: "invalid", value: ch, line, reason: `unsupported delimiter '${ch}'` });
      i++;
      continue;
    }
    let j = i;
    while (j < n && !WS.has(text[j]!) && !(DELIMS.has(text[j]!) && j > i)) j++;
    const word = text.slice(i, j);
    if (NUMBER_RE.test(word)) out.push({ type: "number", value: Number(word), line });
    else out.push({ type: "operator", value: word, line });
    i = j;
  }
  return out;
}

/** Normalize CR (classic Mac) and CRLF line endings to LF and split. */
export function splitLines(source: string): string[] {
  return source.replace(/\r\n?/g, "\n").split("\n");
}
