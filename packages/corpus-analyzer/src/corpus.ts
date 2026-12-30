import fs from "node:fs";
import path from "node:path";
import type { InventoryRecord } from "./inventory";
import { PATHS, readJson } from "./io";
import type { NormalizedDesign } from "./design";

export interface InventoryReport {
  passed: boolean;
  records: InventoryRecord[];
}

export function loadInventory(): InventoryReport {
  const file = path.join(PATHS.reports, "corpus-inventory.json");
  if (!fs.existsSync(file)) throw new Error("corpus-inventory.json not found: run `pnpm corpus:inventory` first");
  return readJson<InventoryReport>(file);
}

export function loadNormalized(id: string): NormalizedDesign {
  return readJson<NormalizedDesign>(path.join(PATHS.normalized, `${id}.json`));
}

export function loadAllNormalized(): NormalizedDesign[] {
  return loadInventory()
    .records.filter((r) => r.epsFile)
    .map((r) => loadNormalized(r.id));
}

export function requireStage(file: string, stage: string): void {
  if (!fs.existsSync(file)) throw new Error(`${path.basename(file)} not found: run \`pnpm ${stage}\` first`);
}
