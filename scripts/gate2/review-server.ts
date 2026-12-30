/**
 * pnpm gate2:review — local-only page for the Gate 2 human sanity review.
 *
 * For each case the reviewer answers blind first: the page gets the image, the
 * question and the answer choices, never the expected answer. The answer is graded,
 * saved and locked in docs/manual-review/gate2-review.json; only then does this
 * server release that case's expected answer, evidence, source drawing and
 * counterfactuals. Gold files are never served. Run `pnpm gate2` first.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { PATHS, readJson, writeJson } from "@dielinebench/corpus-analyzer";
import { BENCH_DIR, CASES_DIR, GATE2_REVIEW_FILE as REAL_REVIEW_FILE, hashFile, REVIEW_PACKET_DIR } from "./common";
import { PACKET_DIR as GATE1_PACKET_DIR } from "../gate1/packet";
import type { Gold } from "./gold";
import { answerForm, blindAnswerRecord, needsRecheck, validateGate2Review, type Gate2Review } from "./reviewFiles";
import { CASES } from "./spec";

const PORT = Number(process.env.GATE2_REVIEW_PORT ?? 4318);
const HOST = "127.0.0.1";
/** Only for trying the utility out without touching the real record. The freeze always reads the real file. */
const GATE2_REVIEW_FILE = process.env.GATE2_REVIEW_TRY_FILE ?? REAL_REVIEW_FILE;
const caseIds = CASES.map((c) => c.id);
const designOf = new Map(CASES.map((c) => [c.design, c.id]));
for (const f of [path.join(REVIEW_PACKET_DIR, "index.html"), GATE2_REVIEW_FILE]) if (!fs.existsSync(f)) throw new Error(`${path.relative(PATHS.root, f)} not found: run \`pnpm gate2\` first`);

const gold = (id: string) => readJson<Gold>(path.join(CASES_DIR, id, "grader/gold.json"));
const promptFile = (id: string) => path.join(CASES_DIR, id, "model/prompt.txt");
const currentPrompts = () => Object.fromEntries(caseIds.map((id) => [id, hashFile(promptFile(id))]));
const stored = () => readJson<Gate2Review>(GATE2_REVIEW_FILE);
const answered = (id: string | undefined) => !!id && !!stored().cases[id]?.blindAnswer;
/** Case id a file name or path segment belongs to (DB-P01, DB-P01-CF1 → DB-P01). */
const caseOf = (s: string) => /^(DB-P\d\d)/.exec(s)?.[1];

const TYPES: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".json": "application/json", ".html": "text/html; charset=utf-8", ".txt": "text/plain; charset=utf-8" };

function sendFile(res: http.ServerResponse, root: string, rel: string): void {
  const file = path.resolve(root, decodeURIComponent(rel));
  if (!file.startsWith(path.resolve(root) + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404).end("not found");
    return;
  }
  res.writeHead(200, { "content-type": TYPES[path.extname(file).toLowerCase()] ?? "application/octet-stream", "cache-control": "no-store" });
  fs.createReadStream(file).pipe(res);
}
const sendJson = (res: http.ServerResponse, status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
const locked = (res: http.ServerResponse) => res.writeHead(403, { "content-type": "text/plain" }).end("answer this case first");
const readBody = (req: http.IncomingMessage) =>
  new Promise<unknown>((resolve, reject) => {
    let raw = "";
    req.on("data", (c) => {
      raw += c;
      if (raw.length > 1_000_000) reject(new Error("body too large"));
    });
    req.on("end", () => {
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("body is not JSON"));
      }
    });
  });

/** Only the answer fields of the case, each a number, a string, a list of strings or null. */
function cleanAnswer(id: string, v: unknown): Record<string, unknown> {
  if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error("answer must be an object");
  const out: Record<string, unknown> = {};
  for (const f of answerForm(gold(id).requirements)) {
    const x = (v as Record<string, unknown>)[f.key];
    if (x === null || x === undefined) out[f.key] = null;
    else if (f.type === "int" && typeof x === "number" && Number.isInteger(x)) out[f.key] = x;
    else if (f.type === "enum" && typeof x === "string" && f.options.includes(x)) out[f.key] = x;
    else if (f.type === "set" && Array.isArray(x) && x.every((s) => typeof s === "string" && f.options.includes(s))) out[f.key] = [...new Set(x as string[])];
    else throw new Error(`${f.key}: not an allowed answer`);
  }
  return out;
}

http
  .createServer(async (req, res) => {
    const p = new URL(req.url ?? "/", `http://${HOST}`).pathname;
    try {
      if (req.method === "GET") {
        if (p === "/") return sendFile(res, REVIEW_PACKET_DIR, "index.html");
        if (p === "/api/review") return sendJson(res, 200, stored());
        if (p === "/api/form") return sendJson(res, 200, Object.fromEntries(caseIds.map((id) => [id, answerForm(gold(id).requirements)])));
        if (p === "/api/rechecks") {
          // Cases whose prompt changed since the blind review, once that case is answered.
          const now = currentPrompts();
          const list = caseIds
            .filter((id) => needsRecheck(id, now[id]!) && answered(id))
            .map((id) => {
              const before = path.join(PATHS.root, `docs/manual-review/gate2-${id}-prompt-at-blind-review.txt`);
              return { id, promptSha256: now[id], promptAtBlindReview: fs.existsSync(before) ? fs.readFileSync(before, "utf8") : "(not kept)", promptNow: fs.readFileSync(promptFile(id), "utf8") };
            });
          return sendJson(res, 200, list);
        }
        if (p.startsWith("/api/units/")) {
          const id = p.slice(11);
          if (!caseIds.includes(id)) return sendJson(res, 404, { error: "unknown case" });
          if (!answered(id)) return locked(res);
          return sendJson(res, 200, gold(id).requirements.map((r) => ({ id: r.id, expected: r.expected })));
        }
        if (p.startsWith("/reveal/")) {
          const id = p.slice(8);
          if (!caseIds.includes(id)) return res.writeHead(404).end("not found");
          return answered(id) ? sendFile(res, path.join(REVIEW_PACKET_DIR, "reveal"), `${id}.html`) : locked(res);
        }
        if (p.startsWith("/packet/img/")) return answered(caseOf(p.slice(12))) ? sendFile(res, path.join(REVIEW_PACKET_DIR, "img"), p.slice(12)) : locked(res);
        if (p.startsWith("/bench/")) {
          // Model-facing files of the five cases are always visible; counterfactuals after answering; grader files never.
          const [top, variant, sub] = p.slice(7).split("/");
          if (sub !== "model") return locked(res);
          if (top === "cases" && caseIds.includes(variant!)) return sendFile(res, BENCH_DIR, p.slice(7));
          if (top === "counterfactuals" && answered(caseOf(variant ?? ""))) return sendFile(res, BENCH_DIR, p.slice(7));
          return locked(res);
        }
        if (p.startsWith("/g1/")) return answered(designOf.get(p.slice(4).replace(/-annotated\.png$/, ""))) ? sendFile(res, path.join(GATE1_PACKET_DIR, "img"), p.slice(4)) : locked(res);
        if (p.startsWith("/jpg/")) return answered(designOf.get(p.slice(5).replace(/\.jpg$/, ""))) ? sendFile(res, PATHS.rawJpg, p.slice(5)) : locked(res);
      }
      if (req.method === "POST" && req.headers["content-type"]?.startsWith("application/json")) {
        const origin = req.headers.origin;
        if (origin && origin !== `http://${HOST}:${PORT}`) return sendJson(res, 403, { error: "cross-origin request refused" });
        if (p === "/api/answer") {
          const body = (await readBody(req)) as { caseId?: string; answer?: unknown };
          const id = body.caseId ?? "";
          if (!caseIds.includes(id)) return sendJson(res, 400, { error: "unknown case" });
          const disk = stored();
          if (disk.cases[id]?.blindAnswer) return sendJson(res, 409, { error: `${id} was already answered; blind answers are locked` });
          const record = blindAnswerRecord(id, gold(id).requirements, cleanAnswer(id, body.answer), new Date().toISOString().slice(0, 10));
          disk.cases[id] = { ...disk.cases[id]!, blindAnswer: record };
          writeJson(GATE2_REVIEW_FILE, validateGate2Review(disk, caseIds, disk, currentPrompts()));
          return sendJson(res, 200, record);
        }
        if (p === "/api/review") {
          const review = validateGate2Review(await readBody(req), caseIds, stored(), currentPrompts());
          writeJson(GATE2_REVIEW_FILE, review);
          return sendJson(res, 200, review);
        }
      }
      res.writeHead(404).end("not found");
    } catch (e) {
      sendJson(res, 400, { error: (e as Error).message });
    }
  })
  .listen(PORT, HOST, () => {
    console.log(`Pilot-5 review: http://${HOST}:${PORT}/  (local only; Ctrl+C to stop)`);
    console.log(`Writes ${path.relative(PATHS.root, GATE2_REVIEW_FILE)}. Run \`pnpm gate2\` afterwards to see the status.`);
  });
