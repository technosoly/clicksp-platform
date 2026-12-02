# UI/UX Pro Max (vendored third-party skill)

General UI/UX guidance (accessibility, touch, layout, typography, motion, forms, charts) with a small offline search tool. It is **advisory only**. For Clicksp, the project rules always win:

1. `.claude/CLAUDE.md`
2. The Clicksp skills `ecommerce-frontend`, `persian-localization`, `admin-dashboard`, `performance-engineering`
3. The brand palette in the project's `brand/` folder
4. This skill

## Source

| | |
|---|---|
| Repository | https://github.com/nextlevelbuilder/ui-ux-pro-max-skill |
| Commit | `1edeab8d34078fe4d785c80889de447ed1c9fa86` (2026-12-02, version 2.15.0) |
| Path copied | `.claude/skills/ui-ux-pro-max/` |
| License | MIT, copyright 2024 Next Level Builder (see `LICENSE`) |

Files are byte-for-byte copies of that commit. `SHA256SUMS` lists their hashes. Check it with `sha256sum -c SHA256SUMS` from this folder. To update, repeat the review on a new commit; do not run the upstream installer (`npx ui-ux-pro-max-cli`).

## What was reviewed

Every file in the copied folder was read or scanned:

- `SKILL.md` and `references/*.md`: no hidden instructions, no requests for secrets, no commands that install or download anything. It tells the agent to treat search results as recommendations that never override repository rules.
- `scripts/*.py` (about 3,900 lines): Python standard library only (`csv`, `re`, `json`, `difflib`, `argparse`, `tempfile` ...). No network access, no `subprocess`, `eval`, `exec`, `pickle` or dynamic imports, no environment or credential reads (only `COLORTERM` for terminal colours). It reads its own `data/` folder. It writes files only when `--persist`, `--output-dir` or `--preview` is passed, and project/page names are reduced to `[a-z0-9_-]` so paths cannot escape the output folder. Tested offline in an isolated network namespace.
- `data/*.csv`: plain design data. Searched for prompt-injection phrases, hidden Unicode (zero-width, bidi overrides, tag characters) and long encoded blobs: none found. Links point to official vendor docs and Google Fonts pages.

## What was left out

- `scripts/validate_data.py` and `scripts/tests/`: maintainer tooling, not needed to use the skill.
- `data/phosphor-icons-upstream.json`, `data/google-font-licenses.json`, `data/data-provenance.json`, `data/catalog-summary.json` (about 1.3 MB): used only by the validator.
- Everything else in the upstream repository: the npm CLI installer (`cli/`), the other skills (`brand`, `design`, `design-system`, `ui-styling` with 5.5 MB of bundled fonts, `banner-design`, `slides`, which include Node `.cjs` scripts), the demo projects, the gallery app, GitHub workflows and `stack/.claude/settings.json` (it turns on all project MCP servers and allows reading `/home/**`, which Clicksp must not inherit).

## Conflicts with Clicksp rules

- **Colours.** The tool's `--design-system` output picks palettes from its own data (for "motorcycle spare parts ecommerce" it suggested green `#059669`). Ignore generated palettes and tokens. Use the brand palette from `brand/` and the tokens in `app/globals.css`.
- **Fonts.** Typography results recommend Google Fonts, and `--preview` HTML links `fonts.googleapis.com`. Clicksp must use the bundled Vazirmatn and load nothing from Google or any CDN (`persian-localization`, CLAUDE.md §4). Preview pages are local scratch files only, never shipped.
- **RTL.** Most style and product rows are rated `partial` for RTL. Use `--rtl` (or `--rtl=full`) on `style` and `product` searches, and keep logical properties (`ms-`, `pe-`, `start-`, `end-`) as CLAUDE.md requires.
- **Motion.** Results can suggest GSAP presets and heavy styles (glassmorphism, 3D, aurora). Clicksp uses Motion sparingly in client islands and has a 150 KB client JS budget; do not add GSAP or similar without the dependency rule in CLAUDE.md §2.
- **Stack detection.** The skill asks the agent to detect the stack; for Clicksp it is `nextjs` and `shadcn` (plus `html-tailwind` for Tailwind specifics).
- **Persisted files.** `--persist` writes `design-system/<project>/MASTER.md` and may write `tokens.*`. Do not commit these into the repo; the source of truth for tokens is `app/globals.css`.
- **Native-app rules.** `references/pro-rules.md` targets iOS/Android apps; for the website use `references/quick-reference.md`.

## Usage

```bash
python3 .claude/skills/ui-ux-pro-max/scripts/search.py "product card price badge" --domain ux
python3 .claude/skills/ui-ux-pro-max/scripts/search.py "form validation" --stack nextjs
python3 .claude/skills/ui-ux-pro-max/scripts/search.py "ecommerce" --domain product --rtl=full
```
