/**
 * The scroll hero's still frames in public/hero/scroll/v2, made with FFmpeg
 * from the owner's 2-second 4K video (see docs/SCROLL-HERO.md):
 *   d/  64 frames, 1440x806 WebP (every 2nd source frame), about 4.4 MB in all
 *   m/  43 frames, 960x538 WebP, the whole picture (every 3rd frame), about 1.8 MB
 * The folder name is a version: new frames go in a new folder (v3), so the
 * long browser cache on these files stays safe.
 */
export const SCROLL_HERO = {
  base: "/hero/scroll/v2",
  desktopMedia: "(min-width: 768px)",
  desktop: { count: 64, width: 1440, height: 806 },
  mobile: { count: 43, width: 960, height: 538 },
} as const;
