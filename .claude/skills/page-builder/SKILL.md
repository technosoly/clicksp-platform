---
name: page-builder
description: Clicksp's page appearance editor for the Super Admin — the look document (theme colours, per-device element styles, checked custom CSS, wording overrides), the code-defined page and element registry, draft, live preview, publish, history and restore. Use when adding an editable page or element, changing the look document or its CSS checks, the editor UI, the preview bridge, or rendering of the published look.
---

# Page appearance editor

The old section-based page builder, banners, menus and articles were removed (2026-12-05). This skill now covers the editor that replaced them. Read ADR 0004 and the "Page appearance editor" section of `docs/ARCHITECTURE.md` first.

## Activation conditions
- Code in `src/modules/appearance`, `src/components/look`, `app/[locale]/admin/(editor)/appearance`.
- Adding `data-look` attributes to a page or component, or a page to the registry.
- Changes to framing headers for the preview (`next.config.ts`, `proxy.ts`, `src/lib/security/csp.ts`).

## Purpose
Let the Super Admin change how every page looks and reads, live on desktop, tablet and phone, without being able to run script or load anything from elsewhere. Real code changes still go through Git and the deployment pipeline.

## Model
- `appearance_drafts` (one row, key `site`): the working document and an optimistic `version`.
- `appearance_revisions`: append-only published documents (`revision_no`, `restored_from`, `published_by`, `published_at`); a trigger refuses update and delete.
- Document: `{ v: 1, tokens, pages: { [page]: { elements: { [el]: { desktop?, tablet?, mobile? } }, css? } }, text: { [messageKey]: { fa?, en? } } }`.

## Workflow: make an element editable
1. Put `data-look="<page>.<element>"` on the element (or reuse a stable `data-testid`).
2. Add it to the page's `elements` in `domain/registry.ts` (`look(...)`, `tid(...)`, or `css(...)` for a fixed selector written in code). Mark `movable` only when it sits in a flex or grid column where `order` makes sense.
3. Add its label to `AdminAppearance.elements.<page>.<element>` in both message files.
4. Make sure the page renders `<PageLook page="<page>" />` (or the layout does, for header, top bar, footer and site).

## Workflow: make a page editable
1. Add it to `LOOK_PAGES` with its group, preview `path` (`{product}`/`{category}` are filled from real data), `layout` (`store` or `plain`), elements, message prefixes it shows and content panels.
2. Add `<PageLook>` and `data-look` attributes to the page; add `pageForPath` handling in the editor if its URL is new.
3. Add names and descriptions to `AdminAppearance.pages`.

## Security requirements
- Selectors only from the registry, never from a document.
- Element styles are typed values only (ranges, hex colours, enums).
- Custom CSS passes `checkCss` on save **and** on render; never relax its forbidden list (`<`, `\`, `@import`, `@font-face`, `url(` and the other forms in ADR 0004) without a new ADR.
- Wording overrides: plain text, same placeholders, only keys the registry offers; merged into next-intl messages (escaped by React).
- `<style>` output carries the CSP nonce; no `style` attributes from documents.
- Only `?look-preview=1` requests may be framed, and only by the site itself. The preview bridge accepts messages only from the same origin.
- `appearance.*` permissions stay at max level 1; code changes and publishing need a fresh two-factor check and are audited.

## Testing requirements
- Domain: `src/modules/appearance/tests/document.test.ts` (CSS checks, wording checks, validation, generated CSS).
- Service: `tests/integration/appearance.test.ts` (draft, conflict, MFA, publish, restore, append-only, denial for Business Admin and Store Staff).
- E2E: `e2e/appearance.spec.ts`.
- Follow CLAUDE.md §5a for when tests run.

## Documentation references
- Next.js `headers` and proxy: https://nextjs.org/docs/app/api-reference/config/next-config-js/headers
- CSP `frame-ancestors`: https://developer.mozilla.org/docs/Web/HTTP/Headers/Content-Security-Policy/frame-ancestors
- `window.postMessage` origin checks: https://developer.mozilla.org/docs/Web/API/Window/postMessage
- OWASP XSS Prevention: https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html
