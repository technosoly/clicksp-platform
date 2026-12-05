# Source

- Skill: `taste-skill` (upstream name `design-taste-frontend`)
- Upstream: https://github.com/Leonxlnx/taste-skill (`skills/taste-skill`)
- Audited commit: `952435f63acece7d2fcb4b4d3c1786c1c43603e0` (audited 2026-12-05: no plugin hooks or MCP servers, one skill-scoped Stop hook (removed below), no credential access, no hidden or injected instructions)
- License: MIT, copied as `LICENSE`.

## Changes from upstream
- Frontmatter `name` changed to `taste-skill` so it matches its folder and does not collide with other skills.
- The skill-scoped `Stop` hook in the frontmatter (it ran `node scripts/gate.mjs` when a turn ended) was removed: nothing in this copy runs automatically.
- A Clicksp note was added at the top of `SKILL.md`.
- `references/layout-v4.md` section 5 (Type): the Google Fonts instructions were replaced with a rule to use the self-hosted Vazirmatn font.

## Not included
- `scripts/` (executable Node tools), `assets/` (about 40 MB of images, CSS and JS), the repository installer and plugin manifests.
- `library/type.json` still lists the upstream font pairings for reference only; Clicksp does not load them.

