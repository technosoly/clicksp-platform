# Video to Website (vendored third-party skill)

Recipe for turning a video into a scroll-driven page: FFmpeg extracts 150–300 still frames, a `<canvas>` redraws them as the visitor scrolls (the video "plays" with the scroll), and GSAP + Lenis add smooth scrolling, staggered text entrances, counters and a large text marquee. It is **advisory only** and **manual only**: its front matter sets `disable-model-invocation: true`, so Claude never loads it on its own; someone has to type `/video-to-website <video-path>`.

For Clicksp the project rules always win:

1. `.claude/CLAUDE.md`
2. The Clicksp skills `ecommerce-frontend`, `persian-localization`, `performance-engineering`, `page-builder`
3. The brand palette in the project's `brand/` folder
4. This skill

## Source

| | |
|---|---|
| Package | `remamare13-claude-framework-video-to-website-1.0.1.zip`, uploaded by the owner on 2026-12-02 |
| Zip SHA256 | `6321a9a9fba430af30bbbfafd72ad91d2b78174453e18acedc8f86d85e3823ae` |
| Contents | one file, `SKILL.md` (15,310 bytes, dated 2026-03-12) |
| License | none included in the zip; no upstream repository or author contact given |

`SKILL.md` is a byte-for-byte copy of the file in the zip. `SHA256SUMS` lists its hash; check it with `sha256sum -c SHA256SUMS` from this folder. To update, repeat the review on the new zip.

## What was reviewed

- The zip holds exactly one entry, `SKILL.md`. No scripts, installers, hooks, `settings.json`, MCP config, binaries or symlinks.
- `SKILL.md` was read in full. It contains no hidden instructions, no requests for secrets or credentials, no permission changes and no commands that read or send files outside the working folder.
- Unicode scan: the only non-ASCII characters are the em dash and the right arrow. No zero-width, bidi-override or tag characters, no encoded blobs.
- Commands it suggests the agent run: `ffprobe`/`ffmpeg` on the given video, `mkdir`, `ls`, and a local test server (`npx serve .` or `python -m http.server`). `npx serve` downloads a package from npm when run; prefer `python3 -m http.server` or the project's own dev server.
- Network references: the generated page loads Lenis and GSAP from `cdn.jsdelivr.net` with unpinned major versions (`lenis@1`, `gsap@3`) and no integrity hash.

Nothing was excluded, because the zip contained nothing else.

## Conflicts with Clicksp rules

The skill targets a stand-alone landing page, not this site. Before using any part of it in Clicksp:

- **No CDN.** It loads Lenis and GSAP from jsDelivr. CLAUDE.md §4 forbids runtime CDNs (they may be unreachable from Iran). Libraries must come from `node_modules` through the bundler, pinned in `pnpm-lock.yaml`.
- **New dependencies.** Lenis and GSAP are not in the stack (Clicksp uses Motion, sparingly). Adding them needs the justification required by CLAUDE.md §2, and probably an ADR.
- **Stack.** It scaffolds vanilla `index.html` + `css/` + `js/` with no bundler. Clicksp pages are Next.js App Router Server Components with small client islands.
- **Performance.** 150–300 WebP frames (up to 1920 px), an 800vh scroll page and Lenis on every scroll break the slow-network / low-end Android priority and the 150 KB client JS budget. A short muted `<video>` or a few optimised images is usually the right Clicksp answer. Any frame sequence needs lazy loading, small mobile sizes, `prefers-reduced-motion` support and a measured budget (`performance-engineering`).
- **RTL.** Its CSS uses `padding-left` / `padding-right`, `x: -80` "slide-left" and a left-to-right marquee. Clicksp must use logical properties (`ps-`, `pe-`, `start-`, `end-`) and mirror motion direction in RTL.
- **Text.** Its examples hardcode English copy. All Clicksp text comes from translation messages or `*_translations` tables; numbers and counters use the Persian digit formatting in `src/lib`.
- **Colours and fonts.** Its default palette (`#f5f3f0`, `#111111`) and placeholder fonts must be replaced by the brand tokens in `app/globals.css` and the bundled Vazirmatn. No Google Fonts.
- **Data.** Its "stats" counters (e.g. "24 hrs") are example values. Clicksp must not show invented business numbers.
- **Missing skill.** It refers to a `frontend-design` skill that is not installed here; use `ecommerce-frontend` and `ui-ux-pro-max` instead.
- **Page builder.** It must not be used to let admins inject scripts or HTML into pages (CLAUDE.md §4).
