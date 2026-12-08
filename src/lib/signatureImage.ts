/**
 * Drawn signatures: the check every signature picture passes before it is stored (Phase 14's on-site sign-off and Slice J's personal-job
 * sign-off), and the sizes a PDF needs to draw one. Nothing the browser sends is trusted: the type is read from the picture's own first
 * bytes and the size is capped. SERVER OR TEST.
 */

const DATA_URL_PREFIX = "data:image/png;base64,";
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
export const MIN_PNG_BYTES = 64;
export const MAX_PNG_BYTES = 300_000;

/** The bytes of a PNG data URL, or null when it is not one (wrong type, not a PNG, too small or too large). */
export function decodeSignaturePng(dataUrl: unknown): Buffer | null {
  if (typeof dataUrl !== "string" || !dataUrl.startsWith(DATA_URL_PREFIX)) return null;
  // Base64 grows by a third: refuse an oversize string before decoding it.
  if (dataUrl.length > DATA_URL_PREFIX.length + Math.ceil((MAX_PNG_BYTES * 4) / 3) + 4) return null;
  const bytes = Buffer.from(dataUrl.slice(DATA_URL_PREFIX.length), "base64");
  if (bytes.length < MIN_PNG_BYTES || bytes.length > MAX_PNG_BYTES || !bytes.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC)) return null;
  return bytes;
}

/** A PNG's width and height, read from its IHDR chunk; null when the bytes are not a PNG. */
export function pngSize(bytes: Uint8Array): { width: number; height: number } | null {
  const b = Buffer.from(bytes);
  if (b.length < 24 || !b.subarray(0, PNG_MAGIC.length).equals(PNG_MAGIC) || b.toString("latin1", 12, 16) !== "IHDR") return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

/** The largest size with the picture's shape that fits the box; a picture already smaller than the box keeps its size. */
export function fitWithin(size: { width: number; height: number }, box: { width: number; height: number }): { width: number; height: number } {
  const scale = Math.min(1, box.width / size.width, box.height / size.height);
  return { width: size.width * scale, height: size.height * scale };
}
