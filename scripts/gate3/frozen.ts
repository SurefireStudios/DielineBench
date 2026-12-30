/**
 * Gate 3 frozen-input guard and the model-facing request inputs.
 *
 * Before every evaluation command: the Gate 1 and Gate 2 freezes must verify in full and
 * the Gate 2 freeze file must have the approved hash. The only benchmark files this module
 * reads for requests are each variant's frozen model/prompt.txt and model/image.png, and
 * each is checked against the hash the Gate 2 freeze recorded for it.
 */
import fs from "node:fs";
import path from "node:path";
import { PATHS, readJson } from "@dielinebench/corpus-analyzer";
import { FREEZE_FILE as GATE1_FREEZE_FILE, verifyFreeze } from "../gate1/freezeManifest";
import { GATE1_FREEZE_SHA256, GATE2_FREEZE_FILE, hashFile, relPath } from "../gate2/common";
import { verifyGate2Freeze } from "../gate2/freezeFile";

export const GATE2_FREEZE_SHA256 = "2534b4dfb046ae909df11883de2c9476bec91ba310d4d59a42977c79ab851a46";

export class FrozenInputError extends Error {}

export interface FrozenCheck {
  gate1: { file: string; sha256: string; match: number; total: number };
  gate2: { file: string; sha256: string; match: number; total: number };
}

/** Refuses (throws) unless both freezes verify completely and have the approved hashes. */
export function checkFrozenInputs(expected = { gate1: GATE1_FREEZE_SHA256, gate2: GATE2_FREEZE_SHA256 }): FrozenCheck {
  const g1sha = hashFile(GATE1_FREEZE_FILE);
  if (g1sha !== expected.gate1) throw new FrozenInputError(`Gate 1 freeze hash is ${g1sha}, expected ${expected.gate1}`);
  const g1 = verifyFreeze();
  if (!g1 || g1.mismatches.length) throw new FrozenInputError(`Gate 1 frozen files changed: ${g1?.mismatches.join(", ") ?? "freeze missing"}`);
  if (!fs.existsSync(GATE2_FREEZE_FILE)) throw new FrozenInputError("Gate 2 freeze file is missing");
  const g2sha = hashFile(GATE2_FREEZE_FILE);
  if (g2sha !== expected.gate2) throw new FrozenInputError(`Gate 2 freeze hash is ${g2sha}, expected ${expected.gate2}`);
  const g2 = verifyGate2Freeze();
  if (!g2 || g2.mismatches.length) throw new FrozenInputError(`Gate 2 frozen files changed: ${g2?.mismatches.join(", ") ?? "freeze missing"}`);
  return {
    gate1: { file: relPath(GATE1_FREEZE_FILE), sha256: g1sha, match: g1.match, total: g1.total },
    gate2: { file: relPath(GATE2_FREEZE_FILE), sha256: g2sha, match: g2.match, total: g2.total },
  };
}

export type Phase = "canonical" | "counterfactual";

/** Everything a request may contain. The variant id is for local bookkeeping only and is never sent. */
export interface Envelope {
  variantId: string;
  phase: Phase;
  promptText: string;
  promptSha256: string;
  image: Buffer;
  imageSha256: string;
  imageMediaType: "image/png";
}

interface Gate2Freeze {
  cases: string[];
  counterfactuals: string[];
  files: { path: string; sha256: string }[];
}

/** Paths of the two model-facing files of a variant; nothing else of a variant is ever read for a request. */
export const modelFiles = (variantId: string) => {
  const dir = `benchmark/pilot5/${variantId.includes("-CF") ? "counterfactuals" : "cases"}/${variantId}/model`;
  return { prompt: `${dir}/prompt.txt`, image: `${dir}/image.png` };
};

/** The 11 request inputs in run order: the five cases, then the six counterfactuals. */
export function loadEnvelopes(onRead: (rel: string) => void = () => {}): Envelope[] {
  const freeze = readJson<Gate2Freeze>(GATE2_FREEZE_FILE);
  const recorded = new Map(freeze.files.map((f) => [f.path, f.sha256]));
  const read = (rel: string) => {
    const want = recorded.get(rel);
    if (!want) throw new FrozenInputError(`${rel} is not a frozen Gate 2 file`);
    onRead(rel);
    const bytes = fs.readFileSync(path.join(PATHS.root, rel));
    const got = hashFile(path.join(PATHS.root, rel));
    if (got !== want) throw new FrozenInputError(`${rel} hash ${got} differs from the Gate 2 freeze`);
    return { bytes, sha: got };
  };
  const variants: [string, Phase][] = [...freeze.cases.map((id) => [id, "canonical"] as [string, Phase]), ...freeze.counterfactuals.map((id) => [id, "counterfactual"] as [string, Phase])];
  return variants.map(([variantId, phase]) => {
    const f = modelFiles(variantId);
    const p = read(f.prompt);
    const im = read(f.image);
    return { variantId, phase, promptText: p.bytes.toString("utf8"), promptSha256: p.sha, image: im.bytes, imageSha256: im.sha, imageMediaType: "image/png" };
  });
}
