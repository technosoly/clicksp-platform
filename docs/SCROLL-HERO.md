# Home scroll hero

The first block of the home page (`src/components/store/scroll-hero.tsx`) plays the owner's short video of three scooters coming apart as the visitor scrolls. It follows the recipe of the vendored `video-to-website` skill, adapted to Clicksp rules.

## How it works

- The section is taller than the screen (140svh on phones and tablets, 180vh from 1024 px). Its stage is `position: sticky`, so it stays pinned while the visitor scrolls through the section. On phones and tablets the stage is as tall as its content and pins under the header, so the slider rises into view under it near the end. On desktop the stage is shorter than the screen (at most 48rem) and pins in the middle, right where it sits under the header, so the video moves from the first scroll. Scroll progress counts from the top of the page. The picture fades into the grey with a thin 2% fade at its sides and an eased fade within 7% at its top and bottom.
- A client island (`scroll-hero-player.tsx`) draws the still frame that matches the scroll position on a `<canvas>`, and sets `--scroll-hero-p`, `data-phase`, `data-moved` and `data-ready` on the section. All motion is CSS driven by those values.
- Two text steps, «صفر تا صد قطعات موتورسیکلت» then «لذت موتورسواری با قطعات اوریجینال», each with a «ورود به فروشگاه» link to `/shop`. Text comes from `Home.scrollHero` in `messages/*.json`.
- No third-party script: no GSAP, no Lenis, no CDN. Native scroll plus `requestAnimationFrame` in one small client component.
- RTL and LTR: logical properties; the slide-in is mirrored with `:dir(rtl)`.
- The section background is the video's own grey (`#d7dee1`), so the picture needs only a 2–3% soft edge.
- The home slider (two built-in photo slides: the night ride and the shopping cart), categories and newest products render below it.

## Loading and weight

| Set | Used | Frames | Size | Total |
|---|---|---|---|---|
| `public/hero/scroll/v2/d/` | width ≥ 768 px | 64 | 1440×806 WebP q78 | ≈ 4.4 MB |
| `public/hero/scroll/v2/m/` | phones | 43 | 960×538 WebP q76, whole picture | ≈ 1.8 MB |

- First paint is one picture: frame 1 (≈ 40 KB on phones, ≈ 68 KB on desktop), `fetchpriority="high"`.
- The other frames load only after the window `load` event and an idle moment, four at a time, coarse frames first (every 8th, then every 4th, ...), so scrubbing works before everything has arrived.
- `prefers-reduced-motion: reduce`: a normal one-screen block showing the last frame (all parts laid out); no frames are downloaded. `Save-Data`: the same, with the first frame.
- Frames are served with `Cache-Control: public, max-age=31536000, immutable` (`next.config.ts`). The folder name is a version: put new frames in `v3/` and update `scroll-hero-frames.ts`.

## Remaking the frames

Source: 3840×2160, 60 fps, 2.1 s, 127 frames; the bottom 12 rows (a dark line) are cropped.

```bash
ffmpeg -i in.mp4 -vf "select='not(mod(n\,2))',crop=3840:2148:0:0,scale=1440:-2:flags=lanczos" -fps_mode vfr -c:v libwebp -quality 78 -compression_level 6 -map_metadata -1 d/%03d.webp
ffmpeg -i in.mp4 -vf "select='not(mod(n\,3))',crop=3840:2148:0:0,scale=960:-2:flags=lanczos" -fps_mode vfr -c:v libwebp -quality 76 -compression_level 6 -map_metadata -1 m/%03d.webp
```
