/** The held-out review page: the frozen Gate 4A page (read-only) with its title and folder names changed. */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const GATE4A_UI = path.join(path.dirname(fileURLToPath(import.meta.url)), "../gate4a/review-ui.html");
/** The only changes to the frozen Gate 4A page: its title, its folder name, and no book drawing to compare with. */
export const UI_REPLACEMENTS: [string, string][] = [
  ["Gate 4A physical review", "Held-out physical review (SPD134, SPD256)"],
  ["benchmark/physical-dev/", "benchmark/heldout/"],
  ["When it matches the book drawing and your sample, press Save.", "When it matches your sample, press Save."],
];

export function reviewPage(): string {
  let html = fs.readFileSync(GATE4A_UI, "utf8");
  for (const [from, to] of UI_REPLACEMENTS) {
    if (!html.includes(from)) throw new Error(`the Gate 4A review page no longer contains "${from}"`);
    html = html.split(from).join(to);
  }
  return html;
}
