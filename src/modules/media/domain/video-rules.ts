/**
 * Pure rules for uploaded product videos: accepted containers (by their
 * bytes, never the file name or the browser's claimed type), the size limit
 * and storage keys. No I/O. Videos are stored as uploaded (no re-encoding on
 * the server), served with their own content type, nosniff and a sandbox CSP.
 */

/** Same as photos (10 MB): fits the Server Action and nginx admin upload limits, and loads on slow mobile networks. */
export const MAX_VIDEO_BYTES = 10 * 1024 * 1024;

export type VideoFormat = "mp4" | "webm";

export const VIDEO_MIME: Record<VideoFormat, string> = { mp4: "video/mp4", webm: "video/webm" };

const MP4_BRANDS = new Set(["isom", "iso2", "iso4", "iso5", "iso6", "mp41", "mp42", "avc1", "M4V ", "M4VP", "dash", "MSNV", "3gp4", "3gp5", "qt  "]);

/** The container from the file's first bytes, or null when it isn't MP4 / MOV or WebM. */
export function detectVideoFormat(bytes: Uint8Array): VideoFormat | null {
  if (bytes.length < 16) return null;
  if (bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) return "webm";
  const ascii = (from: number, length: number) => String.fromCharCode(...bytes.slice(from, from + length));
  if (ascii(4, 4) === "ftyp" && MP4_BRANDS.has(ascii(8, 4))) return "mp4";
  return null;
}

export type VideoProblem = "video_missing" | "video_too_large" | "video_type";

export function precheckVideo(bytes: Uint8Array): VideoProblem | null {
  if (bytes.length === 0) return "video_missing";
  if (bytes.length > MAX_VIDEO_BYTES) return "video_too_large";
  if (!detectVideoFormat(bytes)) return "video_type";
  return null;
}

/** Storage keys look like vid/2026/12/<uuid>.mp4; anything else is refused. */
export const VIDEO_KEY_PATTERN = /^vid\/\d{4}\/\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|webm)$/;

export function videoKey(mediaId: string, format: VideoFormat, at: Date): string {
  const yyyy = at.getUTCFullYear().toString();
  const mm = (at.getUTCMonth() + 1).toString().padStart(2, "0");
  return `vid/${yyyy}/${mm}/${mediaId}.${format}`;
}

/** Parses a single "bytes=a-b" range against a file size; null = serve the whole file, "invalid" = 416. */
export function parseRange(header: string | null, size: number): { start: number; end: number } | null | "invalid" {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, a, b] = match;
  if (a === "" && b === "") return "invalid";
  let start: number;
  let end: number;
  if (a === "") {
    const suffix = Number(b);
    if (suffix === 0) return "invalid";
    start = Math.max(0, size - suffix);
    end = size - 1;
  } else {
    start = Number(a);
    end = b === "" ? size - 1 : Math.min(Number(b), size - 1);
  }
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start > end || start >= size) return "invalid";
  return { start, end };
}
