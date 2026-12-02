/**
 * The scroll hero's still frames in public/hero/scroll/v1, made with FFmpeg
 * from the owner's 2-second 4K video (see docs/SCROLL-HERO.md):
 *   d/  64 frames, 1440x806 WebP (every 2nd source frame), about 4.4 MB in all
 *   m/  43 frames, 720x644 WebP, centre crop (every 3rd frame), about 1.5 MB
 * The folder name is a version: new frames go in a new folder (v2), so the
 * long browser cache on these files stays safe.
 */
export const SCROLL_HERO = {
  base: "/hero/scroll/v1",
  desktopMedia: "(min-width: 768px)",
  desktop: { count: 64, width: 1440, height: 806 },
  mobile: { count: 43, width: 720, height: 644 },
} as const;
