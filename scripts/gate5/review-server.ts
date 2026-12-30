/**
 * pnpm gate5:review — local-only page for recording the physical review of the two held-out structures.
 *
 * It serves the frozen Gate 4A review page (scripts/gate4a/review-ui.html, read-only) with its title and folder
 * names changed, and implements the same API over benchmark/heldout/<id>/: each save is validated with the Gate 4A
 * record rules, written to annotation.json and appended to saves.log with its hash; uploaded photos go to
 * <id>/photos/ and are never overwritten. The live fold picture folds the unsaved draft with the Gate 4A transform
 * engine and writes nothing. Nothing is inferred from photos or the EPS, and no model is queried.
 * Binds to 127.0.0.1 and refuses requests whose Host is not this machine. After the final benchmark freeze it
 * refuses every change.
 *
 * /confirm (owner decision 2026-11-05, no physical samples): a 3D picture of each box folded from software
 * proposals, one Yes/No per statement. Saving writes annotation.json from the answers (scripts/gate5/proposals.ts)
 * and appends the answers to confirmations.log. It refuses to overwrite a record entered by hand on the main page.
 *
 * /final: the owner's review of the eight final tasks (Step 9), one Yes/No per task, tied to the hash of the task set.
 *
 * GATE5_REVIEW_DIR points the page at a copy of the kits, for trying it out without touching the real records.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJson, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { DEFAULT_ROLE, ENUMS, PHOTO_SLOTS, validateAnnotation, type KitManifest, type PhysicalAnnotation } from "../gate4a/annotation";
import { runChecks } from "../gate4a/checks";
import { hingesOf } from "../gate4a/hinges";
import { commonHingeAxis, foldViewsSvg } from "../gate4a/render3d";
import { foldStructure } from "../gate4a/transform";
import { HELDOUT_DESIGNS, HELDOUT_DIR, isFinalFrozen, isHeldoutDesign, loadHeldoutDesigns, type HeldoutDesignId } from "./common";
import { isBlankAnnotation } from "../gate4a/annotation";
import { proposalFor, recordFromAnswers } from "./proposals";
import { proposalScene } from "./proposal-view";
import { reviewPage } from "./review-page";
import { finalTasks, saveFinalReview, taskScene } from "./final-review";

const CONFIRM_UI = path.join(path.dirname(fileURLToPath(import.meta.url)), "confirm-ui.html");
const FINAL_UI = path.join(path.dirname(fileURLToPath(import.meta.url)), "final-ui.html");
const ANSWERS_MARK = /^(Proposal v\d+\. )?Answers: /;
type Answers = Record<string, "yes" | "no">;
const cleanAnswers = (v: unknown): Answers => Object.fromEntries(Object.entries(v && typeof v === "object" ? v : {}).filter(([, a]) => a === "yes" || a === "no")) as Answers;

const PORT = Number(process.env.GATE5_REVIEW_PORT ?? 4321);
const HOST = "127.0.0.1";
const ROOT = path.resolve(process.env.GATE5_REVIEW_DIR ?? HELDOUT_DIR);
const PHOTO_TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".heic": "image/heic", ".heif": "image/heif" };
const MAX_PHOTO = 40 * 1024 * 1024;

for (const id of HELDOUT_DESIGNS) for (const f of ["kit-manifest.json", "annotation.json", "preview.png"]) if (!fs.existsSync(path.join(ROOT, id, f))) throw new Error(`${path.join(ROOT, id, f)} not found: run \`pnpm gate5\` first`);

const designs = loadHeldoutDesigns();
const dir = (id: string) => path.join(ROOT, id);
const photoDir = (id: string) => path.join(dir(id), "photos");
const manifestText = (id: string) => fs.readFileSync(path.join(dir(id), "kit-manifest.json"));
const manifest = (id: string) => JSON.parse(manifestText(id).toString("utf8")) as KitManifest & Record<string, unknown>;
const photos = (id: string) => (fs.existsSync(photoDir(id)) ? fs.readdirSync(photoDir(id)).filter((f) => PHOTO_TYPES[path.extname(f).toLowerCase()]).sort() : []);

function state(id: string) {
  const m = manifest(id);
  const sha = sha256(manifestText(id));
  const annotation = readJson<unknown>(path.join(dir(id), "annotation.json"));
  return { designId: id, manifest: m, manifestSha256: sha, annotation, validation: validateAnnotation(annotation, m, sha, photoDir(id)), photos: photos(id) };
}

const sendJson = (res: http.ServerResponse, status: number, body: unknown) => res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" }).end(JSON.stringify(body));
function sendFile(res: http.ServerResponse, root: string, name: string, type: string) {
  const file = path.resolve(root, name);
  if (!file.startsWith(path.resolve(root) + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end("not found");
  res.writeHead(200, { "content-type": type, "cache-control": "no-store" });
  fs.createReadStream(file).pipe(res);
}
const readBody = (req: http.IncomingMessage, limit: number) =>
  new Promise<Buffer>((resolve, reject) => {
    const chunks: Buffer[] = [];
    let n = 0;
    req.on("data", (c: Buffer) => {
      n += c.length;
      if (n > limit) {
        reject(new Error("upload too large"));
        req.destroy();
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });

http
  .createServer(async (req, res) => {
    const host = req.headers.host ?? "";
    if (host !== `${HOST}:${PORT}` && host !== `localhost:${PORT}`) return res.writeHead(403).end("local only");
    const origin = req.headers.origin;
    if (req.method === "POST" && origin && origin !== `http://${host}`) return res.writeHead(403).end("local only");
    const url = new URL(req.url ?? "/", `http://${HOST}`);
    const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    try {
      if (req.method === "GET") {
        if (url.pathname === "/") return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(reviewPage());
        if (url.pathname === "/confirm") return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(fs.readFileSync(CONFIRM_UI, "utf8"));
        if (url.pathname === "/final") return res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(fs.readFileSync(FINAL_UI, "utf8"));
        if (url.pathname === "/api/final") return sendJson(res, 200, finalTasks(ROOT));
        if (parts[0] === "api" && parts[1] === "final-scene" && /^H\d{2}$/.test(parts[2] ?? "")) return sendJson(res, 200, taskScene(parts[2]!, ROOT));
        if (parts[0] === "final-image" && /^H\d{2}$/.test(parts[1] ?? "")) return sendFile(res, path.join(ROOT, "final", "tasks", parts[1]!, "model"), "image.png", "image/png");
        if (url.pathname === "/api/state") return sendJson(res, 200, { root: ROOT, enums: ENUMS, photoSlots: PHOTO_SLOTS, defaultRole: DEFAULT_ROLE, designs: HELDOUT_DESIGNS.map(state) });
        if (parts[0] === "kit" && isHeldoutDesign(parts[1] ?? "") && parts[2] === "preview.png") return sendFile(res, dir(parts[1]!), "preview.png", "image/png");
        if (parts[0] === "photos" && isHeldoutDesign(parts[1] ?? "") && parts[2]) return sendFile(res, photoDir(parts[1]!), parts[2], PHOTO_TYPES[path.extname(parts[2]).toLowerCase()] ?? "application/octet-stream");
        return res.writeHead(404).end("not found");
      }
      if (req.method === "POST" && parts[0] === "api" && parts[1] === "proposal" && isHeldoutDesign(parts[2] ?? "")) {
        // The picture for a set of answers: every statement not answered No is shown. Nothing is written.
        const id = parts[2] as HeldoutDesignId;
        const body = JSON.parse((await readBody(req, 100_000)).toString("utf8")) as { answers?: unknown };
        const given = cleanAnswers(body.answers);
        const shown = Object.fromEntries(proposalFor(id, designs.get(id)!.model).statements.map((s) => [s.id, given[s.id] === "no" ? "no" : "yes"])) as Answers;
        // Which proposal version the saved answers were given for (v1 records predate the version mark).
        const notes = readJson<PhysicalAnnotation>(path.join(dir(id), "annotation.json")).notes ?? "";
        const savedVersion = ANSWERS_MARK.test(notes) ? Number(/^Proposal v(\d+)\./.exec(notes)?.[1] ?? 1) : null;
        return sendJson(res, 200, { ...proposalScene(id, shown, ROOT), version: proposalFor(id, designs.get(id)!.model).version, savedVersion });
      }
      if (req.method === "POST" && parts[0] === "api" && (parts[1] === "annotation" || parts[1] === "photo" || parts[1] === "confirm" || parts[1] === "final-review") && isFinalFrozen())
        return sendJson(res, 409, { error: "The final held-out benchmark is frozen: records and photos can no longer be changed" });
      if (req.method === "POST" && parts[0] === "api" && parts[1] === "annotation" && isHeldoutDesign(parts[2] ?? "")) {
        const id = parts[2]!;
        const record = JSON.parse((await readBody(req, 2_000_000)).toString("utf8")) as unknown;
        const m = manifest(id);
        const sha = sha256(manifestText(id));
        const v = validateAnnotation(record, m, sha, photoDir(id));
        if (v.errors.length) return sendJson(res, 400, v);
        const text = stableJson(record);
        fs.writeFileSync(path.join(dir(id), "annotation.json"), text);
        fs.appendFileSync(path.join(dir(id), "saves.log"), `${new Date().toISOString()} sha256 ${sha256(Buffer.from(text, "utf8"))}\n`);
        return sendJson(res, 200, v);
      }
      if (req.method === "POST" && parts[0] === "api" && parts[1] === "confirm" && isHeldoutDesign(parts[2] ?? "")) {
        const id = parts[2] as HeldoutDesignId;
        const body = JSON.parse((await readBody(req, 100_000)).toString("utf8")) as { answers?: unknown; owner?: unknown; version?: unknown };
        const owner = typeof body.owner === "string" ? body.owner.trim().slice(0, 120) : "";
        if (!owner) return sendJson(res, 400, { error: "type your name first" });
        const p = proposalFor(id, designs.get(id)!.model);
        // Answers count only for the wording the page showed; a tab opened before a rewording must reload first.
        if (body.version !== p.version) return sendJson(res, 409, { error: "The wording changed after this page was opened. Reload the page, answer again and save." });
        const answers = cleanAnswers(body.answers);
        const missing = p.statements.filter((s) => !answers[s.id]).map((s) => s.id);
        if (missing.length) return sendJson(res, 400, { error: `answer every statement first (${missing.join(", ")})` });
        const current = readJson<PhysicalAnnotation>(path.join(dir(id), "annotation.json"));
        if (!isBlankAnnotation(current) && !ANSWERS_MARK.test(current.notes ?? ""))
          return sendJson(res, 409, { error: "this record was filled in by hand on the main review page; it is not overwritten from here" });
        const m = manifest(id);
        const sha = sha256(manifestText(id));
        const now = new Date();
        const localDate = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
        const record = recordFromAnswers(p, m, sha, answers, owner, localDate);
        const v = validateAnnotation(record, m, sha, photoDir(id));
        if (v.errors.length) return sendJson(res, 400, v);
        const text = stableJson(record);
        fs.writeFileSync(path.join(dir(id), "annotation.json"), text);
        fs.appendFileSync(path.join(dir(id), "saves.log"), `${new Date().toISOString()} sha256 ${sha256(Buffer.from(text, "utf8"))} (confirm page)\n`);
        fs.appendFileSync(path.join(dir(id), "confirmations.log"), `${JSON.stringify({ at: new Date().toISOString(), owner, proposalVersion: p.version, answers })}\n`);
        return sendJson(res, 200, { saved: true, sha256: sha256(Buffer.from(text, "utf8")), validation: v });
      }
      if (req.method === "POST" && parts[0] === "api" && parts[1] === "final-review") {
        const body = JSON.parse((await readBody(req, 100_000)).toString("utf8")) as { answers?: unknown; owner?: unknown; setSha256?: unknown };
        const r = saveFinalReview(ROOT, body);
        return sendJson(res, r.ok ? 200 : 400, r);
      }
      if (req.method === "POST" && parts[0] === "api" && parts[1] === "fold" && isHeldoutDesign(parts[2] ?? "")) {
        // Fold an unsaved draft for the live picture. Nothing is written; the record changes only on Save.
        const draft = JSON.parse((await readBody(req, 2_000_000)).toString("utf8")) as PhysicalAnnotation;
        const d = designs.get(parts[2] as HeldoutDesignId)!;
        const hinges = hingesOf(d.model);
        const t = foldStructure(d.model, hinges, draft);
        const c = runChecks(d.model, hinges, t, draft);
        const problems = [...t.failures, ...c.results.filter((r) => r.status === "fail" && !/^C[12]$/.test(r.check)).map((r) => `${r.subject}: ${r.detail}`)];
        return sendJson(res, 200, { svg: foldViewsSvg(t, c.frame, commonHingeAxis(hinges)), problems, unknown: t.panels.filter((p) => p.status === "unknown").map((p) => p.panel) });
      }
      if (req.method === "POST" && parts[0] === "api" && parts[1] === "photo" && isHeldoutDesign(parts[2] ?? "")) {
        const id = parts[2]!;
        const name = (url.searchParams.get("name") ?? "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+/, "").slice(0, 100);
        if (!name || name.includes("..") || !PHOTO_TYPES[path.extname(name).toLowerCase()]) return sendJson(res, 400, { error: "photo must be .jpg, .jpeg, .png, .webp, .heic or .heif" });
        const body = await readBody(req, MAX_PHOTO);
        if (!body.length) return sendJson(res, 400, { error: "empty file" });
        fs.mkdirSync(photoDir(id), { recursive: true });
        try {
          fs.writeFileSync(path.join(photoDir(id), name), body, { flag: "wx" });
        } catch {
          return sendJson(res, 409, { error: `${name} already exists in the photos folder; rename the file and upload again` });
        }
        return sendJson(res, 200, { name, sha256: sha256(body), photos: photos(id) });
      }
      return res.writeHead(404).end("not found");
    } catch (e) {
      return sendJson(res, 400, { error: (e as Error).message });
    }
  })
  .listen(PORT, HOST, () => {
    console.log(`Held-out check (yes/no): http://${HOST}:${PORT}/confirm`);
    console.log(`Held-out physical review: http://${HOST}:${PORT}/`);
    console.log(`Records: ${ROOT}${path.sep}<structure>${path.sep}annotation.json (Ctrl+C to stop)`);
  });
