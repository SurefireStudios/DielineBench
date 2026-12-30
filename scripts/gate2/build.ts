/**
 * Builds every Pilot-5 asset in memory, deterministically, from the frozen Gate 1
 * inputs. `pnpm gate2` writes them; the tests rebuild them and compare hashes.
 */
import { sha256, stableJson } from "@dielinebench/corpus-analyzer";
import { hashText, loadFrozenGate1, PX_PER_UNIT, type FrozenDesign } from "./common";
import type { Gold } from "./gold";
import { GRADER_VERSION } from "./grader";
import { caseSvg, frameFor, renderCasePng } from "./render";
import { CASES, type CaseDef, type Variant } from "./spec";
import type { Item } from "./artwork";

export const ARTWORK_SCHEMA = "dielinebench.pilot5.artwork/1";
export const GOLD_SCHEMA = "dielinebench.pilot5.gold/1";
/**
 * Every Pilot-5 counterfactual is a placement counterfactual: the source structure is
 * unchanged; one synthetic mark is moved so a known geometric relationship, and with it
 * the gold answer, changes. None modifies the package geometry.
 */
export const PLACEMENT_COUNTERFACTUAL =
  "placement: the frozen source structure is unchanged; one synthetic mark is moved so that a known geometric relationship and the gold answer change";

export interface BuiltVariant {
  id: string;
  caseId: string;
  counterfactual: boolean;
  change?: string;
  expectFlip?: string[];
  items: Item[];
  artworkJson: string;
  prompt: string;
  svg: string;
  png: Buffer;
  image: { width: number; height: number; pxPerUnit: number };
  gold: Gold;
  goldJson: string;
}
export interface BuiltCase {
  def: CaseDef;
  design: FrozenDesign;
  base: BuiltVariant;
  counterfactuals: BuiltVariant[];
}

function buildVariant(def: CaseDef, d: FrozenDesign, v: Variant, counterfactual: boolean, frameItems: Item[]): BuiltVariant {
  const items = v.layout(d.model);
  const artwork = {
    schemaVersion: ARTWORK_SCHEMA,
    caseId: v.id,
    sourceDesign: d.id,
    units: "EPS source units (1/72 inch), y up, same coordinate system as the frozen oracle model",
    conventions: "rectangle: x, y = lower-left corner; dot/panelLabel: x, y = centre (the graded point); pointer: target = graded point on targetLine; labelAt = lower-left of the label text",
    items,
  };
  const svg = caseSvg(d.model, items, {}, frameItems);
  const fr = frameFor(d.model, frameItems);
  const gold = def.gold(d.model, items);
  const prompt = def.prompt(items);
  const goldDoc = {
    schemaVersion: GOLD_SCHEMA,
    caseId: v.id,
    sourceDesign: d.id,
    capability: def.capability,
    counterfactualOf: counterfactual ? def.id : null,
    ...(counterfactual ? { counterfactualKind: PLACEMENT_COUNTERFACTUAL } : {}),
    oracle: { modelFile: d.modelFile, modelSha256: d.modelSha256, tolerances: d.model.tolerances },
    graderVersion: GRADER_VERSION,
    expectedResponse: gold.expectedResponse,
    requirements: gold.requirements,
    evidence: gold.evidence,
    dependencies: gold.dependencies ?? [],
    humanJudgement: "none in the answer: every expected value is computed by the frozen Gate 1 oracles from the stored artwork coordinates",
  };
  return {
    id: v.id,
    caseId: def.id,
    counterfactual,
    ...(v.change ? { change: v.change, expectFlip: v.expectFlip } : {}),
    items,
    artworkJson: stableJson(artwork),
    prompt: prompt + "\n",
    svg,
    png: renderCasePng(svg),
    image: { width: fr.w, height: fr.h, pxPerUnit: PX_PER_UNIT },
    gold,
    goldJson: stableJson(goldDoc),
  };
}

export function buildPilot5(): { pilot5Ids: string[]; cases: BuiltCase[] } {
  const { pilot5, designs } = loadFrozenGate1();
  const pilot5Ids = pilot5.map((p) => p.id);
  const used = CASES.map((c) => c.design);
  if ([...used].sort().join() !== [...pilot5Ids].sort().join()) throw new Error(`cases use ${used.join(",")}, frozen Pilot-5 is ${pilot5Ids.join(",")}`);
  const cases = CASES.map((def) => {
    const d = designs.get(def.design)!;
    // One frame for the case and its counterfactuals: the images differ only where a mark moved.
    const frameItems = [def.base, ...def.counterfactuals].flatMap((v) => v.layout(d.model));
    const base = buildVariant(def, d, def.base, false, frameItems);
    const counterfactuals = def.counterfactuals.map((v) => buildVariant(def, d, v, true, frameItems));
    for (const cf of counterfactuals) {
      const flipped = base.gold.requirements.filter((r, i) => JSON.stringify(r.expected) !== JSON.stringify(cf.gold.requirements[i]?.expected)).map((r) => r.id);
      if (JSON.stringify(flipped) !== JSON.stringify(cf.expectFlip)) throw new Error(`${cf.id}: expected ${cf.expectFlip?.join(",")} to flip, flipped ${flipped.join(",") || "nothing"}`);
      if (cf.prompt !== base.prompt) throw new Error(`${cf.id}: prompt differs from ${base.id}`);
    }
    return { def, design: d, base, counterfactuals };
  });
  return { pilot5Ids, cases };
}

/** Hashes that identify one built variant (used by the manifest and the tests). */
export const variantHashes = (v: BuiltVariant) => ({
  renderSpecSha256: hashText(v.svg),
  artworkSha256: hashText(v.artworkJson),
  imageSha256: sha256(v.png),
  goldSha256: hashText(v.goldJson),
  promptSha256: hashText(v.prompt),
});
