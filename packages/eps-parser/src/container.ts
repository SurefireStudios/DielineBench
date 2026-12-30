/**
 * EPS container handling. Most corpus files are plain-text EPS; at least one
 * uses the DOS EPS binary wrapper (magic C5 D0 D3 C6) that embeds the
 * PostScript section next to a TIFF/WMF preview.
 */
export interface EpsContainer {
  format: "plain" | "dos-eps-binary";
  postscript: string;
  /** Byte range of the PostScript section inside the file. */
  psOffset: number;
  psLength: number;
  preview: { kind: "tiff" | "wmf"; offset: number; length: number }[];
}

const DOS_EPS_MAGIC = [0xc5, 0xd0, 0xd3, 0xc6];

export function readEpsContainer(buf: Uint8Array): EpsContainer {
  const isDos = DOS_EPS_MAGIC.every((b, i) => buf[i] === b);
  if (!isDos) {
    return {
      format: "plain",
      postscript: Buffer.from(buf).toString("latin1"),
      psOffset: 0,
      psLength: buf.length,
      preview: [],
    };
  }
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const psOffset = view.getUint32(4, true);
  const psLength = view.getUint32(8, true);
  const wmfOffset = view.getUint32(12, true);
  const wmfLength = view.getUint32(16, true);
  const tiffOffset = view.getUint32(20, true);
  const tiffLength = view.getUint32(24, true);
  if (psOffset + psLength > buf.length) {
    throw new Error(`DOS EPS header points past end of file (${psOffset}+${psLength} > ${buf.length})`);
  }
  const preview: EpsContainer["preview"] = [];
  if (wmfLength > 0) preview.push({ kind: "wmf", offset: wmfOffset, length: wmfLength });
  if (tiffLength > 0) preview.push({ kind: "tiff", offset: tiffOffset, length: tiffLength });
  return {
    format: "dos-eps-binary",
    postscript: Buffer.from(buf.subarray(psOffset, psOffset + psLength)).toString("latin1"),
    psOffset,
    psLength,
    preview,
  };
}
