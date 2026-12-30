import { describe, expect, it } from "vitest";
import { buildInventory, sha256 } from "@dielinebench/corpus-analyzer";

// Smallest valid baseline JPEG header: SOI, APP0/JFIF 200 dpi, SOF0 30x20.
const jpg = new Uint8Array([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0xc8, 0x00, 0xc8, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x0b, 0x08,
  0x00, 0x14, 0x00, 0x1e, 0x01, 0x01, 0x11, 0x00,
]);
const f = (name: string, data: Uint8Array = new Uint8Array([1, 2, 3])) => ({ name, bytes: data, sha256: sha256(data) });

describe("inventory", () => {
  it("pairs EPS and JPG one-to-one by identifier and reads JPG size/density", () => {
    const inv = buildInventory([f("SPD001.EPS"), f("SPD002.EPS")], [f("SPD001.jpg", jpg), f("SPD002.jpg", jpg)], 2);
    expect(inv.errors).toEqual([]);
    expect(inv.pairedCount).toBe(2);
    expect(inv.records[0]).toMatchObject({ id: "SPD001", paired: true, jpgWidth: 30, jpgHeight: 20, jpgDensity: { units: 1, x: 200, y: 200 } });
  });

  it("fails on duplicate identifiers", () => {
    const inv = buildInventory([f("SPD001.EPS"), f("spd001.eps")], [f("SPD001.jpg", jpg)]);
    expect(inv.errors.some((e) => e.startsWith("duplicate EPS identifier SPD001"))).toBe(true);
  });

  it("fails on missing pairs and wrong counts", () => {
    const inv = buildInventory([f("SPD001.EPS"), f("SPD002.EPS")], [f("SPD001.jpg", jpg), f("SPD003.jpg", jpg)], 2);
    expect(inv.errors).toContain("missing JPG for SPD002 (EPS SPD002.EPS)");
    expect(inv.errors).toContain("missing EPS for SPD003 (JPG SPD003.jpg)");
    expect(buildInventory([f("A.EPS")], [f("A.jpg", jpg)], 196).errors).toContain("expected 196 EPS files, found 1");
  });
});
