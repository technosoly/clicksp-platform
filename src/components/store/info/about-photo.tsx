import { preload } from "react-dom";

/**
 * The About page header photo (the storefront at night, 2400×1018).
 *
 * Served as ready-made files from public/about/v1 instead of through
 * next/image's optimizer: on a cold cache (after a deploy, or once its 4-hour
 * cache ran out) the optimizer re-encoded the 2400 px photo to AVIF on the
 * first request, which kept the header empty for about 3 seconds.
 *
 * - AVIF (all current browsers) with a WebP fallback, in five widths, so a
 *   phone downloads about 30 KB and a 1920 px desktop about 80 KB.
 * - Preloaded with high priority from the page head, so the download starts
 *   with the HTML, before any CSS or JavaScript.
 * - Cached for a year (next.config.ts): the folder name is a version, so a new
 *   photo goes in a new folder (v2) and the old files never change.
 * - A 162-byte blurred copy is inlined as the image's background, so the
 *   header shows the photo's colours at once, even on a slow connection.
 *
 * Files were made from public/about/storefront-night-2.webp with sharp:
 * AVIF quality 52 effort 9, WebP quality 74 effort 6.
 */
const BASE = "/about/v1/storefront-night";
const WIDTHS = [640, 960, 1280, 1920, 2400] as const;
const SIZES = "100vw";

const srcSet = (ext: "avif" | "webp") => WIDTHS.map((w) => `${BASE}-${w}.${ext} ${w}w`).join(", ");

const TINY =
  "data:image/webp;base64,UklGRpoAAABXRUJQVlA4II4AAACQAwCdASoYAAoAPu1iqU2ppaQiMAgBMB2JQAAKVMadtcN14GigAP7syLtIx/EeVXzlpZyUG+G09aYtUpLHdcGAictXzmJ66W5XBvPsef81+fJ3k/TGtPXNisRgJmVBKTmAIksT5/v6ygzfIokF/2dor8ZP9uJkmstWf+ELdC2/LgGQYeIS2BuWaSXfUQAA";

// The tiny copy, softened with a blur so it reads as a photo, not as blocks.
const PLACEHOLDER = `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 960 407'><filter id='b' color-interpolation-filters='sRGB'><feGaussianBlur stdDeviation='20'/><feComponentTransfer><feFuncA type='discrete' tableValues='1 1'/></feComponentTransfer></filter><image width='100%' height='100%' preserveAspectRatio='none' filter='url(#b)' href='${TINY}'/></svg>`,
)}")`;

export function AboutPhoto({ alt }: { alt: string }) {
  preload(`${BASE}-1920.avif`, {
    as: "image",
    type: "image/avif",
    imageSrcSet: srcSet("avif"),
    imageSizes: SIZES,
    fetchPriority: "high",
  });
  return (
    <picture>
      <source type="image/avif" srcSet={srcSet("avif")} sizes={SIZES} />
      <img
        src={`${BASE}-1920.webp`}
        srcSet={srcSet("webp")}
        sizes={SIZES}
        alt={alt}
        width={2400}
        height={1018}
        fetchPriority="high"
        loading="eager"
        decoding="async"
        data-testid="about-photo"
        className="absolute inset-0 h-full w-full object-cover"
        style={{ backgroundImage: PLACEHOLDER, backgroundSize: "cover", backgroundPosition: "center" }}
      />
    </picture>
  );
}
