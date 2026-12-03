import { parseRange } from "@/modules/media/domain/video-rules";
import { openPublicImage } from "@/modules/media/service/images";
import { openPublicVideo, publicVideoSize } from "@/modules/media/service/videos";

/**
 * Public product and catalog images (re-encoded WebP renditions) and product
 * videos (as uploaded, with byte ranges so players can seek). Only keys of
 * media that are ready, public and not deleted are served. File names never
 * change (a new upload gets a new id), so responses are cached for a year.
 */
export const dynamic = "force-dynamic";

const COMMON = {
  "Cache-Control": "public, max-age=31536000, immutable",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; sandbox",
  "Cross-Origin-Resource-Policy": "same-origin",
};

const notFound = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store", "Content-Type": "text/plain" } });

export async function GET(request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const key = (await params).key.join("/");
  if (key.startsWith("vid/")) {
    const size = await publicVideoSize(key);
    if (size === null) return notFound();
    const range = parseRange(request.headers.get("range"), size);
    if (range === "invalid") return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    const file = await openPublicVideo(key, range ?? undefined);
    if (!file || file.size !== size) return notFound();
    const length = range ? range.end - range.start + 1 : file.size;
    return new Response(file.body, {
      status: range ? 206 : 200,
      headers: {
        ...COMMON,
        "Content-Type": file.mimeType,
        "Content-Length": length.toString(),
        "Accept-Ranges": "bytes",
        ...(range ? { "Content-Range": `bytes ${range.start}-${range.end}/${file.size}` } : {}),
      },
    });
  }
  const file = await openPublicImage(key);
  if (!file) return notFound();
  return new Response(file.body, { headers: { ...COMMON, "Content-Type": "image/webp", "Content-Length": file.size.toString() } });
}
