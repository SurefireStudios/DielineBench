import fs from "node:fs";
import path from "node:path";
import { unzipSync } from "fflate";
import { sha256 } from "./io";

export interface JpegInfo {
  width: number;
  height: number;
  /** JFIF density (units: 1 = dpi, 2 = dots/cm, 0 = aspect only). */
  density: { units: number; x: number; y: number } | null;
  components: number;
  progressive: boolean;
}

/** Read dimensions and JFIF density from JPEG markers without decoding pixels. */
export function readJpegInfo(buf: Uint8Array): JpegInfo {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error("not a JPEG (missing SOI)");
  let i = 2;
  let density: JpegInfo["density"] = null;
  while (i + 4 <= buf.length) {
    if (buf[i] !== 0xff) throw new Error(`bad JPEG marker at ${i}`);
    const marker = buf[i + 1]!;
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01) {
      i += 2;
      continue;
    }
    const len = (buf[i + 2]! << 8) | buf[i + 3]!;
    const seg = buf.subarray(i + 4, i + 2 + len);
    if (marker === 0xe0 && String.fromCharCode(...seg.subarray(0, 5)) === "JFIF\0") {
      density = { units: seg[7]!, x: (seg[8]! << 8) | seg[9]!, y: (seg[10]! << 8) | seg[11]! };
    }
    if ((marker >= 0xc0 && marker <= 0xc3) || (marker >= 0xc5 && marker <= 0xc7) || (marker >= 0xc9 && marker <= 0xcb) || (marker >= 0xcd && marker <= 0xcf)) {
      return {
        height: (seg[1]! << 8) | seg[2]!,
        width: (seg[3]! << 8) | seg[4]!,
        components: seg[5]!,
        density,
        progressive: marker === 0xc2,
      };
    }
    i += 2 + len;
  }
  throw new Error("no SOF marker found");
}

export interface ArchiveFile {
  /** Path inside the archive. */
  entry: string;
  name: string;
  bytes: Uint8Array;
  sha256: string;
}

export interface ArchiveListing {
  archive: string;
  archiveSha256: string;
  archiveBytes: number;
  files: ArchiveFile[];
  ignored: { entry: string; reason: string }[];
}

/** Read every file entry of a zip archive (the archive itself is only read). */
export function readArchive(zipPath: string, accept: (name: string) => boolean): ArchiveListing {
  const buf = fs.readFileSync(zipPath);
  const entries = unzipSync(new Uint8Array(buf));
  const files: ArchiveFile[] = [];
  const ignored: ArchiveListing["ignored"] = [];
  for (const entry of Object.keys(entries).sort()) {
    const name = path.posix.basename(entry);
    if (entry.endsWith("/")) {
      ignored.push({ entry, reason: "directory entry" });
      continue;
    }
    if (name.startsWith(".") || entry.includes("__MACOSX/")) {
      ignored.push({ entry, reason: "operating-system metadata file" });
      continue;
    }
    if (!accept(name)) {
      ignored.push({ entry, reason: "unexpected file type" });
      continue;
    }
    const bytes = entries[entry]!;
    files.push({ entry, name, bytes, sha256: sha256(bytes) });
  }
  return { archive: zipPath, archiveSha256: sha256(buf), archiveBytes: buf.length, files, ignored };
}

/** Write working copies, never touching an existing file whose hash already matches. */
export function extractWorkingCopies(files: readonly ArchiveFile[], destDir: string): { written: number; unchanged: number } {
  fs.mkdirSync(destDir, { recursive: true });
  let written = 0;
  let unchanged = 0;
  for (const f of files) {
    const dest = path.join(destDir, f.name);
    if (fs.existsSync(dest) && sha256(fs.readFileSync(dest)) === f.sha256) {
      unchanged++;
      continue;
    }
    fs.writeFileSync(dest, f.bytes);
    written++;
  }
  return { written, unchanged };
}

export interface InventoryRecord {
  id: string;
  epsFile: string | null;
  jpgFile: string | null;
  epsBytes: number;
  jpgBytes: number;
  jpgWidth: number;
  jpgHeight: number;
  jpgDensity: JpegInfo["density"];
  epsSha256: string | null;
  jpgSha256: string | null;
  paired: boolean;
}

export interface InventoryInput {
  name: string;
  bytes: Uint8Array;
  sha256: string;
}

export interface InventoryResult {
  records: InventoryRecord[];
  errors: string[];
  epsCount: number;
  jpgCount: number;
  pairedCount: number;
}

/** Design identifier from a file name: stem, upper-cased (SPD082.EPS / SPD082.jpg -> SPD082). */
export const idFromName = (name: string): string => name.replace(/\.[^.]+$/, "").toUpperCase();

export function buildInventory(
  eps: readonly InventoryInput[],
  jpg: readonly InventoryInput[],
  expectedCount: number | null = null,
): InventoryResult {
  const errors: string[] = [];
  const index = (files: readonly InventoryInput[], label: string) => {
    const m = new Map<string, InventoryInput>();
    for (const f of files) {
      const id = idFromName(f.name);
      const prev = m.get(id);
      if (prev) errors.push(`duplicate ${label} identifier ${id}: ${prev.name} and ${f.name}`);
      else m.set(id, f);
    }
    return m;
  };
  const epsById = index(eps, "EPS");
  const jpgById = index(jpg, "JPG");
  const ids = [...new Set([...epsById.keys(), ...jpgById.keys()])].sort();
  const records: InventoryRecord[] = ids.map((id) => {
    const e = epsById.get(id);
    const j = jpgById.get(id);
    let info: JpegInfo | null = null;
    if (j) {
      try {
        info = readJpegInfo(j.bytes);
      } catch (err) {
        errors.push(`unreadable JPG ${j.name}: ${(err as Error).message}`);
      }
    }
    if (!e) errors.push(`missing EPS for ${id} (JPG ${j?.name})`);
    if (!j) errors.push(`missing JPG for ${id} (EPS ${e?.name})`);
    return {
      id,
      epsFile: e?.name ?? null,
      jpgFile: j?.name ?? null,
      epsBytes: e?.bytes.length ?? 0,
      jpgBytes: j?.bytes.length ?? 0,
      jpgWidth: info?.width ?? 0,
      jpgHeight: info?.height ?? 0,
      jpgDensity: info?.density ?? null,
      epsSha256: e?.sha256 ?? null,
      jpgSha256: j?.sha256 ?? null,
      paired: Boolean(e && j),
    };
  });
  if (expectedCount !== null) {
    if (eps.length !== expectedCount) errors.push(`expected ${expectedCount} EPS files, found ${eps.length}`);
    if (jpg.length !== expectedCount) errors.push(`expected ${expectedCount} JPG files, found ${jpg.length}`);
  }
  return {
    records,
    errors,
    epsCount: eps.length,
    jpgCount: jpg.length,
    pairedCount: records.filter((r) => r.paired).length,
  };
}
