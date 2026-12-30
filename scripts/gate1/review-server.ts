/**
 * pnpm gate1:review — local-only review utility for the Gate 1 human review.
 *
 * Serves one page on 127.0.0.1 that shows each pool design and writes the two
 * existing review files (docs/manual-review/gate1-review.json and
 * gate1-probe-labels.json) after validating them. It never serves the oracle's
 * answers (probes.json stays unserved), so labels are given blind.
 * Run `pnpm gate1` first; run it again afterwards to score the answers.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PATHS, readJson, writeJson } from "@dielinebench/corpus-analyzer";
import { PACKET_DIR } from "./packet";
import { CHECKLIST, LABEL_FILE, LINE_LABELS, PANEL_SPECIAL, REVIEW_FILE, SELECTION_FILE, validateLabels, validateReview } from "./reviewFiles";
import type { SelectedProbe } from "./selection";

const PORT = Number(process.env.GATE1_REVIEW_PORT ?? 4317);
const HOST = "127.0.0.1";
const UI = path.join(path.dirname(fileURLToPath(import.meta.url)), "review-ui.html");
const DATA = path.join(PACKET_DIR, "review-data.json");

for (const f of [DATA, SELECTION_FILE, REVIEW_FILE, LABEL_FILE]) if (!fs.existsSync(f)) throw new Error(`${path.relative(PATHS.root, f)} not found: run \`pnpm gate1\` first`);

type Data = { designs: { id: string; panels: string[] }[] };
const data = readJson<Data>(DATA);
const poolIds = data.designs.map((d) => d.id);
const panelIds = new Map(data.designs.map((d) => [d.id, d.panels]));
const selection = readJson<{ selected: (SelectedProbe & { design: string })[] }>(SELECTION_FILE).selected;

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".html": "text/html; charset=utf-8" };

/** Serve a file only if it resolves inside `root` (no path traversal). */
function sendFile(res: http.ServerResponse, root: string, rel: string): void {
  const file = path.resolve(root, decodeURIComponent(rel));
  if (!file.startsWith(path.resolve(root) + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end("not found");
    return;
  }
  res.writeHead(200, { "content-type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-store" });
  fs.createReadStream(file).pipe(res);
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
}

function readBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let raw = "";
    req.on("data", (c) => {
      raw += c;
      if (raw.length > 2_000_000) reject(new Error("body too large"));
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("body is not JSON"));
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", `http://${HOST}`);
  const p = url.pathname;
  try {
    if (req.method === "GET") {
      if (p === "/") return sendFile(res, path.dirname(UI), path.basename(UI));
      if (p === "/data") return sendJson(res, 200, { ...readJson<object>(DATA), checklist: CHECKLIST, panelSpecial: PANEL_SPECIAL, lineLabels: LINE_LABELS });
      if (p === "/api/review") return sendJson(res, 200, readJson(REVIEW_FILE));
      if (p === "/api/labels") return sendJson(res, 200, readJson(LABEL_FILE));
      if (p.startsWith("/img/")) return sendFile(res, path.join(PACKET_DIR, "img"), p.slice(5));
      if (p.startsWith("/jpg/")) return sendFile(res, PATHS.rawJpg, p.slice(5));
    }
    if (req.method === "POST" && req.headers["content-type"]?.startsWith("application/json")) {
      // Same-origin only: the page is served from this server.
      const origin = req.headers.origin;
      if (origin && origin !== `http://${HOST}:${PORT}`) return sendJson(res, 403, { error: "cross-origin request refused" });
      if (p === "/api/review") {
        const review = validateReview(await readBody(req), poolIds);
        writeJson(REVIEW_FILE, review);
        return sendJson(res, 200, review);
      }
      if (p === "/api/labels") {
        const labels = validateLabels(await readBody(req), selection, panelIds);
        writeJson(LABEL_FILE, labels);
        return sendJson(res, 200, labels);
      }
    }
    res.writeHead(404).end("not found");
  } catch (e) {
    sendJson(res, 400, { error: (e as Error).message });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Gate 1 review utility: http://${HOST}:${PORT}/  (local only; Ctrl+C to stop)`);
  console.log(`Writes ${path.relative(PATHS.root, REVIEW_FILE)} and ${path.relative(PATHS.root, LABEL_FILE)}. Run \`pnpm gate1\` afterwards to score.`);
});
