/**
 * pnpm gate4a:review — local-only page for recording the physical review of the three development structures.
 *
 * Binds to 127.0.0.1 and refuses requests whose Host is not this machine. The page saves each structure's
 * record to benchmark/physical-dev/<id>/annotation.json (every save is validated first and appended to
 * saves.log with its hash) and stores uploaded photos in <id>/photos/ without ever overwriting a file.
 * Nothing is inferred from the photos, and no model is queried. The live fold picture folds the unsaved draft
 * with the Gate 4A transform engine and writes nothing.
 *
 * GATE4A_REVIEW_DIR points the page at a copy of the kits, for trying it out without touching the real records.
 */
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readJson, sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { DEFAULT_ROLE, ENUMS, PHOTO_SLOTS, validateAnnotation, type KitManifest, type PhysicalAnnotation } from "./annotation";
import { runChecks } from "./checks";
import { DEV_DESIGNS, isDevDesign, isGate4aFrozen, loadDevDesigns, PHYSICAL_DEV_DIR, type DevDesignId } from "./common";
import { hingesOf } from "./hinges";
import { commonHingeAxis, foldViewsSvg } from "./render3d";
import { foldStructure } from "./transform";

const PORT = Number(process.env.GATE4A_REVIEW_PORT ?? 4320);
const HOST = "127.0.0.1";
const ROOT = path.resolve(process.env.GATE4A_REVIEW_DIR ?? PHYSICAL_DEV_DIR);
const UI = path.join(path.dirname(fileURLToPath(import.meta.url)), "review-ui.html");
const PHOTO_TYPES: Record<string, string> = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".heic": "image/heic", ".heif": "image/heif" };
const MAX_PHOTO = 40 * 1024 * 1024;

for (const id of DEV_DESIGNS) for (const f of ["kit-manifest.json", "annotation.json", "preview.png"]) if (!fs.existsSync(path.join(ROOT, id, f))) throw new Error(`${path.join(ROOT, id, f)} not found: run \`pnpm gate4a\` first`);

const designs = loadDevDesigns();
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
    // Local only: reject anything addressed to another host name (DNS rebinding) or from another page.
    const host = req.headers.host ?? "";
    if (host !== `${HOST}:${PORT}` && host !== `localhost:${PORT}`) return res.writeHead(403).end("local only");
    const origin = req.headers.origin;
    if (req.method === "POST" && origin && origin !== `http://${host}`) return res.writeHead(403).end("local only");
    const url = new URL(req.url ?? "/", `http://${HOST}`);
    const parts = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
    try {
      if (req.method === "GET") {
        if (url.pathname === "/") return sendFile(res, path.dirname(UI), path.basename(UI), "text/html; charset=utf-8");
        if (url.pathname === "/api/state") return sendJson(res, 200, { root: ROOT, enums: ENUMS, photoSlots: PHOTO_SLOTS, defaultRole: DEFAULT_ROLE, designs: DEV_DESIGNS.map(state) });
        if (parts[0] === "kit" && isDevDesign(parts[1] ?? "") && parts[2] === "preview.png") return sendFile(res, dir(parts[1]!), "preview.png", "image/png");
        if (parts[0] === "photos" && isDevDesign(parts[1] ?? "") && parts[2]) return sendFile(res, photoDir(parts[1]!), parts[2], PHOTO_TYPES[path.extname(parts[2]).toLowerCase()] ?? "application/octet-stream");
        return res.writeHead(404).end("not found");
      }
      if (req.method === "POST" && parts[0] === "api" && (parts[1] === "annotation" || parts[1] === "photo") && isGate4aFrozen())
        return sendJson(res, 409, { error: "Gate 4A is frozen: records and photos can no longer be changed" });
      if (req.method === "POST" && parts[0] === "api" && parts[1] === "annotation" && isDevDesign(parts[2] ?? "")) {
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
      if (req.method === "POST" && parts[0] === "api" && parts[1] === "fold" && isDevDesign(parts[2] ?? "")) {
        // Fold an unsaved draft for the live picture. Nothing is written; the record changes only on Save.
        const draft = JSON.parse((await readBody(req, 2_000_000)).toString("utf8")) as PhysicalAnnotation;
        const d = designs.get(parts[2] as DevDesignId)!;
        const hinges = hingesOf(d.model);
        const t = foldStructure(d.model, hinges, draft);
        const c = runChecks(d.model, hinges, t, draft);
        const problems = [...t.failures, ...c.results.filter((r) => r.status === "fail" && !/^C[12]$/.test(r.check)).map((r) => `${r.subject}: ${r.detail}`)];
        return sendJson(res, 200, { svg: foldViewsSvg(t, c.frame, commonHingeAxis(hinges)), problems, unknown: t.panels.filter((p) => p.status === "unknown").map((p) => p.panel) });
      }
      if (req.method === "POST" && parts[0] === "api" && parts[1] === "photo" && isDevDesign(parts[2] ?? "")) {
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
    console.log(`Gate 4A physical review: http://${HOST}:${PORT}/`);
    console.log(`Records: ${ROOT}${path.sep}<structure>${path.sep}annotation.json (Ctrl+C to stop)`);
  });
