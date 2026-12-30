/**
 * Gate 2 human sanity-review packet (local only; it shows renders of the private
 * corpus and the gold answers, so it is never shown to a model or published).
 *
 * The reviewer answers each case blind first. Everything that could hint at the
 * answer (expected answer, evidence, source drawing, "why it matters",
 * counterfactuals) is written to reveal/<caseId>.html, which `pnpm gate2:review`
 * serves only after that case's blind answer is saved and locked.
 */
import fs from "node:fs";
import path from "node:path";
import type { OracleModel } from "@dielinebench/oracles";
import type { BuiltCase, BuiltVariant } from "./build";
import { REVIEW_PACKET_DIR } from "./common";
import { CLARITY } from "./gold";
import { caseSvg, renderCasePng, type Overlay } from "./render";
import { CASE_CHECKLIST } from "./reviewFiles";

const TINTS = ["#fde68a", "#bfdbfe", "#bbf7d0", "#fbcfe8", "#ddd6fe", "#fed7aa", "#a5f3fc", "#e5e7eb"];
const CUT = "#dc2626";
const CREASE = "#2563eb";
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Highlights for the evidence picture, read from the gold evidence only. */
export function evidenceOverlay(m: OracleModel, v: BuiltVariant): Overlay {
  const lines = new Map<string, string>();
  const panels: string[] = [];
  const tint = (id: string) => !panels.includes(id) && panels.push(id);
  const kindColor = (id: string) => (m.lines.find((l) => l.id === id)!.kind.endsWith("cut") ? CUT : CREASE);
  for (const e of v.gold.evidence) {
    const r = e.result as Record<string, unknown>;
    if (e.oracle === "regionCrossings") {
      const res = r as { crosses: { cut: string[]; crease: string[] }; panels: { overlaps: string[] } };
      for (const id of [...res.crosses.cut, ...res.crosses.crease]) lines.set(id, kindColor(id));
      res.panels.overlaps.forEach(tint);
    } else if (e.oracle === "panelAt" && r.status === "panel") tint(r.panel as string);
    else if (e.oracle === "lineKind") for (const id of r.lines as string[]) lines.set(id, kindColor(id));
    else if (e.oracle === "adjacentPanels") {
      const inp = e.input as { panel: string; other: string };
      const hit = [...(r.acrossCrease as { panel: string; lines: string[] }[]), ...(r.acrossCut as { panel: string; lines: string[] }[])].find((x) => x.panel === inp.other);
      for (const id of hit?.lines ?? []) lines.set(id, kindColor(id));
    }
  }
  return { lines: [...lines].map(([id, color]) => ({ id, color })), panels: panels.map((id, i) => ({ id, color: TINTS[i % TINTS.length]!, tag: id })) };
}

const imgName = (v: BuiltVariant, kind: string) => `img/${v.id}-${kind}.png`;

export function writeReviewPacket(cases: BuiltCase[], caseFiles: (v: BuiltVariant) => { image: string }): string {
  fs.rmSync(REVIEW_PACKET_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(REVIEW_PACKET_DIR, "img"), { recursive: true });
  fs.mkdirSync(path.join(REVIEW_PACKET_DIR, "reveal"), { recursive: true });
  const frameItems = (c: BuiltCase) => [c.base, ...c.counterfactuals].flatMap((v) => v.items);
  for (const c of cases)
    for (const v of [c.base, ...c.counterfactuals])
      fs.writeFileSync(path.join(REVIEW_PACKET_DIR, imgName(v, "evidence")), renderCasePng(caseSvg(c.design.model, v.items, evidenceOverlay(c.design.model, v), frameItems(c))));

  const coords = (v: BuiltVariant) =>
    `<table><tr><th>Mark</th><th>Kind</th><th>Geometry (EPS units, y up)</th></tr>${v.items
      .map((it) => {
        const g =
          it.kind === "region"
            ? `x ${it.x}, y ${it.y}, width ${it.width}, height ${it.height}`
            : it.kind === "pointer"
              ? `aims at (${it.target.x}, ${it.target.y}) on ${it.targetLine}`
              : `centre (${it.x}, ${it.y})`;
        return `<tr><td>${esc(it.label)}</td><td>${it.kind}</td><td>${g}</td></tr>`;
      })
      .join("")}</table>`;
  const evidence = (v: BuiltVariant) =>
    `<ul>${v.gold.evidence.map((e) => `<li>${esc(e.explanation)}</li>`).join("")}</ul>` +
    ((v.gold.dependencies ?? []).length
      ? `<p><b>Graded together:</b></p><ul>${v.gold.dependencies!.map((d) => `<li><code>${esc(d.unit)}</code>: ${esc(d.reason)}</li>`).join("")}</ul>`
      : "");
  const variantBlock = (v: BuiltVariant) => `
    <div class="imgs">
      <figure><figcaption>What the model sees</figcaption><a href="/bench/${caseFiles(v).image}" target="_blank"><img src="/bench/${caseFiles(v).image}" alt="${v.id} model image"></a></figure>
      <figure><figcaption>Evidence (reviewer only): red = cut, blue = crease the answer depends on; tinted panels with their ids</figcaption><a href="/packet/${imgName(v, "evidence")}" target="_blank"><img src="/packet/${imgName(v, "evidence")}" alt="${v.id} evidence"></a></figure>
    </div>
    <h4>Expected answer</h4><pre>${esc(JSON.stringify(v.gold.expectedResponse, null, 1))}</pre>
    <h4>Why it is correct</h4>${evidence(v)}
    <details><summary>Mark coordinates</summary>${coords(v)}</details>`;

  for (const c of cases)
    fs.writeFileSync(
      path.join(REVIEW_PACKET_DIR, "reveal", `${c.def.id}.html`),
      `<p class="muted">Source design ${c.design.id} · capability <code>${c.def.capability}</code> · ${c.base.gold.requirements.length} graded units</p>
    <p><b>Why it matters.</b> ${esc(c.def.why)}</p>
    <figure class="src"><figcaption>Source dieline: Gate 1 parsed drawing with panel ids (<a href="/jpg/${c.design.id}.jpg" target="_blank">original JPG</a>)</figcaption><a href="/g1/${c.design.id}-annotated.png" target="_blank"><img src="/g1/${c.design.id}-annotated.png" alt="${c.design.id}"></a></figure>
    ${variantBlock(c.base)}
    ${c.counterfactuals
      .map(
        (cf) =>
          `<div class="cf"><h3>Placement counterfactual ${cf.id} (diagnostic, not scored as a Pilot-5 task)</h3><p>The dieline is unchanged; only one mark moves. <b>Only change:</b> ${esc(cf.change ?? "")} <b>Answer that flips:</b> ${esc((cf.expectFlip ?? []).join(", "))}. Same question text.</p>${variantBlock(cf)}</div>`,
      )
      .join("")}`,
    );

  const sections = cases
    .map(
      (c) => `
  <section id="${c.def.id}" class="case">
    <h2>${c.def.id} · ${esc(c.def.title)}</h2>
    <h3>Step 1 · Answer it yourself</h3>
    <p class="muted">This is exactly what the model gets: the picture and the question. Pick your answers below. They lock when you submit, and then the expected answer appears.</p>
    <div class="imgs"><figure><figcaption>What the model sees (click to enlarge)</figcaption><a href="/bench/${caseFiles(c.base).image}" target="_blank"><img src="/bench/${caseFiles(c.base).image}" alt="${c.def.id} model image"></a></figure>
    <div class="qbox"><pre class="prompt">${esc(c.base.prompt)}</pre></div></div>
    <div class="blind" id="blind-${c.def.id}"></div>
    <div id="after-${c.def.id}" hidden>
      <h3>Step 2 · Compare</h3>
      <div id="compare-${c.def.id}"></div>
      <div id="reveal-${c.def.id}"></div>
      <div class="form">
        <h3>Step 3 · Your check for ${c.def.id}</h3>
        ${CASE_CHECKLIST.map((q) => `<div class="q"><span>${esc(q.question)}</span><label><input type="radio" name="${c.def.id}-${q.key}" value="yes"> Agree</label><label><input type="radio" name="${c.def.id}-${q.key}" value="no"> Disagree</label></div>`).join("")}
        <label class="notes">Notes (needed for any Disagree, and wherever your answer differed)<textarea name="${c.def.id}-notes"></textarea></label>
        <label class="sign"><input type="checkbox" name="${c.def.id}-signedOff"> I sign off ${c.def.id}</label>
      </div>
      <div id="recheck-${c.def.id}"></div>
    </div>
  </section>`,
    )
    .join("\n");

  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pilot-5 review</title>
<style>
body { font: 15px/1.45 Arial, sans-serif; color:#111; margin:0; display:flex; }
nav { width:200px; flex:0 0 200px; position:sticky; top:0; height:100vh; padding:12px; border-right:1px solid #d4d4d8; background:#fafafa; box-sizing:border-box; }
nav a { display:block; padding:4px 0; color:#1d4ed8; }
main { flex:1; padding:16px 24px 80px; max-width:1400px; }
.muted { color:#666; } code { background:#f4f4f5; padding:0 3px; }
.imgs { display:flex; gap:12px; flex-wrap:wrap; align-items:flex-start; } .imgs figure { flex:1 1 420px; margin:0; } .qbox { flex:1 1 380px; }
figure img { width:100%; border:1px solid #d4d4d8; } figure.src { max-width:520px; margin:8px 0; }
figcaption { font-size:13px; color:#444; margin-bottom:4px; }
pre { background:#f4f4f5; padding:8px; white-space:pre-wrap; margin:0; } pre.prompt { border-left:4px solid #1d4ed8; }
.case { border-bottom:2px solid #d4d4d8; padding-bottom:24px; margin-bottom:24px; }
.cf { margin:16px 0; padding:8px 12px; background:#fafafa; border:1px solid #e4e4e7; }
table { border-collapse:collapse; font-size:14px; } td, th { border:1px solid #d4d4d8; padding:4px 8px; text-align:left; }
.blind { margin:12px 0; padding:12px; border:2px solid #15803d; border-radius:6px; }
.field { display:flex; gap:12px; align-items:center; margin:6px 0; flex-wrap:wrap; } .field > b { min-width:190px; }
.field input[type=number] { width:70px; }
.blind button { font-size:15px; padding:6px 14px; background:#15803d; color:#fff; border:0; border-radius:4px; margin-top:8px; }
tr.diff td { background:#fee2e2; } tr.same td { background:#f0fdf4; }
.form { margin-top:16px; padding:12px; border:2px solid #1d4ed8; border-radius:6px; }
.q { display:flex; gap:12px; align-items:center; margin:6px 0; } .q span { flex:1; }
.notes textarea { display:block; width:100%; height:60px; margin-top:4px; } .sign { display:block; margin-top:8px; font-weight:bold; }
#savebar { position:fixed; bottom:0; left:200px; right:0; padding:10px 24px; background:#fff; border-top:1px solid #d4d4d8; }
#savebar button { font-size:15px; padding:6px 18px; background:#1d4ed8; color:#fff; border:0; border-radius:4px; }
</style></head><body>
<nav><b>Pilot-5 review</b>${cases.map((c) => `<a href="#${c.def.id}">${c.def.id}</a>`).join("")}<p class="muted" id="progress"></p></nav>
<main>
<h1>Pilot-5 sanity review</h1>
<p><b>What this is.</b> Five test cases a model will be given later. Each shows a dieline with a few simple coloured marks and asks a short question. The expected answers were worked out by the geometry code, not typed in.</p>
<p><b>For each case:</b></p>
<ol>
<li><b>Answer it yourself.</b> Look at the picture, read the question and pick your answers as a designer would. Nothing about the expected answer is shown yet. When you submit, your answers are saved and locked.</li>
<li><b>Compare.</b> The expected answer then appears beside yours, with any differences in red, followed by the evidence picture and the explanation.</li>
<li><b>Check and sign off.</b> Tick Agree or Disagree for the five checks, add a note wherever you disagree or your answer differed, tick sign-off, and click Save checks at the bottom.</li>
</ol>
<p>A difference between your answer and the expected one is useful, not a mistake on your part: it shows where a mark or the wording may be unclear, so say what you saw in the notes. Every graded mark is meant to be clear, at least ${CLARITY.regionBand} units (about 3 mm) from any line that does not decide its answer.</p>
<p><b>Please do ${cases[0]!.def.id} first and tell me if anything is unclear</b> before doing the rest.</p>
${sections}
</main>
<div id="savebar"><button id="save">Save checks</button> <span id="status" class="muted">Loading…</span></div>
<script>
const ids = ${JSON.stringify(cases.map((c) => c.def.id))};
const keys = ${JSON.stringify(CASE_CHECKLIST.map((c) => c.key))};
let review = null, forms = null, rechecks = [], dirty = false;
const checklist = ${JSON.stringify(CASE_CHECKLIST)};
const $ = (s) => document.querySelector(s);
const escH = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const show = (v) => (v === null || v === undefined ? "(blank)" : typeof v === "object" ? JSON.stringify(v) : String(v));
function status(t) { $("#status").textContent = t; }
function blindForm(id) {
  const box = $("#blind-" + id);
  box.innerHTML = forms[id].map((f) => {
    if (f.type === "int") return '<div class="field"><b>' + escH(f.key) + '</b><input type="number" min="0" step="1" data-k="' + f.key + '"></div>';
    if (f.type === "enum") return '<div class="field"><b>' + escH(f.key) + '</b>' + f.options.map((o) => '<label><input type="radio" name="b-' + id + '-' + f.key + '" value="' + o + '"> ' + escH(o) + '</label>').join(" ") + '</div>';
    return '<div class="field"><b>' + escH(f.key) + '</b>' + f.options.map((o) => '<label><input type="checkbox" data-set="' + f.key + '" value="' + o + '"> ' + escH(o) + '</label>').join(" ") + ' <span class="muted">(tick none if none apply)</span></div>';
  }).join("") + '<button type="button">Submit my answers for ' + id + '</button>';
  box.querySelector("button").onclick = () => submitBlind(id);
}
function collect(id) {
  const box = $("#blind-" + id), out = {}, blanks = [];
  for (const f of forms[id]) {
    if (f.type === "int") { const v = box.querySelector('[data-k="' + f.key + '"]').value; if (v === "") blanks.push(f.key); out[f.key] = v === "" ? null : Number(v); }
    else if (f.type === "enum") { const el = box.querySelector('input[name="b-' + id + '-' + f.key + '"]:checked'); if (!el) blanks.push(f.key); out[f.key] = el ? el.value : null; }
    else out[f.key] = [...box.querySelectorAll('[data-set="' + f.key + '"]:checked')].map((el) => el.value);
  }
  return { out, blanks };
}
async function submitBlind(id) {
  const { out, blanks } = collect(id);
  const msg = (blanks.length ? "You left " + blanks.join(", ") + " blank.\\n\\n" : "") + "Submit and lock your answers for " + id + "? The expected answer will then be shown.";
  if (!confirm(msg)) return;
  const res = await fetch("/api/answer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ caseId: id, answer: out }) });
  const body = await res.json();
  if (!res.ok) { status("Not saved: " + body.error); return; }
  review.cases[id].blindAnswer = body;
  await revealCase(id);
  progress();
  status("Your answers for " + id + " are saved and locked");
}
async function revealCase(id) {
  const b = review.cases[id].blindAnswer;
  $("#blind-" + id).innerHTML = "<b>Your answers (locked, " + escH(b.submittedOn) + "):</b><pre>" + escH(JSON.stringify(b.answer, null, 1)) + "</pre>";
  const units = await fetch("/api/units/" + id).then((r) => r.json());
  const diff = new Map(b.differences.map((d) => [d.id, d]));
  const rows = units.map((u) => { const d = diff.get(u.id); return '<tr class="' + (d ? "diff" : "same") + '"><td>' + escH(u.id) + "</td><td>" + escH(show(d ? d.yours : u.expected)) + "</td><td>" + escH(show(u.expected)) + "</td></tr>"; }).join("");
  $("#compare-" + id).innerHTML = "<p><b>" + b.agreed + " of " + b.total + "</b> graded answers match the expected answer." + (b.differences.length ? " Differences are in red; please say in the notes what you saw there." : "") + "</p><table><tr><th>Graded unit</th><th>Yours</th><th>Expected</th></tr>" + rows + "</table>";
  const r = await fetch("/reveal/" + id);
  $("#reveal-" + id).innerHTML = r.ok ? await r.text() : "<p>Could not load the evidence.</p>";
  $("#after-" + id).hidden = false;
}
function recheckBox(rc) {
  const id = rc.id;
  const qs = checklist.map((q) => '<div class="q"><span>' + escH(q.key === "goldMakesSense" ? "With the new wording, the expected answer is correct." : q.question) + '</span><label><input type="radio" name="' + id + "-rc-" + q.key + '" value="yes"> Agree</label><label><input type="radio" name="' + id + "-rc-" + q.key + '" value="no"> Disagree</label></div>').join("");
  $("#recheck-" + id).innerHTML = '<div class="form recheck"><h3>Re-check after the wording clarification (not blind)</h3>' +
    "<p>The question for " + id + " was reworded after your blind review, to neutral structural-condition wording. The picture, marks and expected answers are unchanged. You have already seen the answers, so this re-check is recorded as <b>not blind</b>. Your original review above stays locked as it was.</p>" +
    '<div class="imgs"><div class="qbox"><b>Question at your blind review</b><pre>' + escH(rc.promptAtBlindReview) + '</pre></div><div class="qbox"><b>Question now</b><pre class="prompt">' + escH(rc.promptNow) + "</pre></div></div>" + qs +
    '<label class="notes">Notes (required): does the new wording read clearly, and what did you see at the answers that differed in your blind review?<textarea name="' + id + '-rc-notes"></textarea></label>' +
    '<label class="sign"><input type="checkbox" name="' + id + '-rc-signedOff"> I sign off the reworded ' + id + "</label></div>";
}
function lock(selector) { document.querySelectorAll(selector).forEach((el) => { el.disabled = true; }); }
function fill() {
  for (const id of ids) {
    const r = review.cases[id];
    for (const k of keys) document.querySelectorAll('input[name="' + id + "-" + k + '"]').forEach((el) => { el.checked = (el.value === "yes" && r[k] === true) || (el.value === "no" && r[k] === false); });
    document.querySelector('[name="' + id + '-notes"]').value = r.notes;
    document.querySelector('[name="' + id + '-signedOff"]').checked = r.signedOff;
    if (r.signedOff) lock("#after-" + id + " > .form input, #after-" + id + " > .form textarea");
    const k2 = (review.rechecks || {})[id];
    if (k2 && document.querySelector('[name="' + id + '-rc-notes"]')) {
      for (const k of keys) document.querySelectorAll('input[name="' + id + "-rc-" + k + '"]').forEach((el) => { el.checked = (el.value === "yes" && k2[k] === true) || (el.value === "no" && k2[k] === false); });
      document.querySelector('[name="' + id + '-rc-notes"]').value = k2.notes;
      document.querySelector('[name="' + id + '-rc-signedOff"]').checked = k2.signedOff;
      if (k2.signedOff) lock("#recheck-" + id + " input, #recheck-" + id + " textarea");
    }
  }
  progress();
}
function read() {
  review.rechecks = review.rechecks || {};
  for (const id of ids) {
    const r = review.cases[id];
    for (const k of keys) { const el = document.querySelector('input[name="' + id + "-" + k + '"]:checked'); r[k] = el ? el.value === "yes" : null; }
    r.notes = document.querySelector('[name="' + id + '-notes"]').value;
    r.signedOff = document.querySelector('[name="' + id + '-signedOff"]').checked;
    if (document.querySelector('[name="' + id + '-rc-notes"]')) {
      const k2 = (review.rechecks[id] = review.rechecks[id] || {});
      for (const k of keys) { const el = document.querySelector('input[name="' + id + "-rc-" + k + '"]:checked'); k2[k] = el ? el.value === "yes" : null; }
      k2.notes = document.querySelector('[name="' + id + '-rc-notes"]').value;
      k2.signedOff = document.querySelector('[name="' + id + '-rc-signedOff"]').checked;
      k2.date = new Date().toISOString().slice(0, 10);
    }
  }
}
function progress() {
  const rc = rechecks.map((x) => x.id);
  const done = rc.filter((id) => (review.rechecks || {})[id] && review.rechecks[id].signedOff).length;
  $("#progress").textContent = ids.filter((id) => review.cases[id].blindAnswer).length + " of " + ids.length + " answered · " + ids.filter((id) => review.cases[id].signedOff).length + " signed off" + (rc.length ? " · re-check " + done + " of " + rc.length + " (" + rc.join(", ") + ")" : "");
}
document.addEventListener("input", (e) => { if (!review || e.target.closest(".blind")) return; read(); dirty = true; progress(); status("Unsaved checks · click Save checks"); });
window.addEventListener("beforeunload", (e) => { if (dirty) e.preventDefault(); });
$("#save").onclick = async () => {
  read(); review.date = new Date().toISOString().slice(0, 10);
  const res = await fetch("/api/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(review) });
  const body = await res.json();
  if (!res.ok) { status("Not saved: " + body.error); return; }
  dirty = false; progress(); status("Saved " + new Date().toLocaleTimeString());
};
Promise.all([fetch("/api/review").then((r) => r.json()), fetch("/api/form").then((r) => r.json()), fetch("/api/rechecks").then((r) => r.json())])
  .then(async ([r, f, rc]) => {
    review = r; forms = f; rechecks = rc;
    for (const id of ids) { if (review.cases[id].blindAnswer) await revealCase(id); else blindForm(id); }
    for (const x of rechecks) recheckBox(x);
    fill();
    status("Ready · answers lock when you submit them; checks save when you click Save checks");
  })
  .catch(() => status("Open this page with pnpm gate2:review to answer and save."));
</script>
</body></html>
`;
  const file = path.join(REVIEW_PACKET_DIR, "index.html");
  fs.writeFileSync(file, html);
  return file;
}
