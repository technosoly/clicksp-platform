# ADR 0005: Page builder with structured documents and isolated custom code

- Status: accepted (owner's request of 2026-12-06)
- Date: 2026-12-06

## Context
The owner asked to replace the page appearance editor (ADR 0004) with a lightweight, Elementor-like page builder inside the Super Admin panel: a three-panel editor with a live preview on desktop, tablet and phone, drag and drop, about forty elements (layout, text, media, tabs, forms, store elements), per-element styles with responsive overrides, page management (new pages, addresses, SEO, publish / unpublish), global settings (header, footer, menus, fonts, colours, buttons, spacing, custom CSS and custom JavaScript), version history and restore. Existing pages must keep their content and function. Custom HTML and "controlled custom JavaScript" were asked for explicitly, with isolation.

CLAUDE.md §4 says HTML and JavaScript typed in the admin panel is never executed.

## Decision
- **Documents, not HTML.** Each page (and the shared header and footer) is a JSON tree of elements (`src/modules/pagebuilder/domain/document.ts`), validated by Zod against a code-defined registry (`domain/elements.ts`) on every save and again when read. Styles are typed values (lengths, colours, values from short lists, site paths for pictures) turned into CSS by code (`domain/css.ts`), one class per element, desktop first with tablet (below 1024 px) and phone (below 640 px) overrides in media queries. Free CSS (per element, per page, site-wide) passes `checkCss` from ADR 0004.
- **Existing pages as built-in parts.** Each store page starts as its built-in parts ("natives": the scroll hero, slider, categories and latest products on the home page; the whole shop, category, search, product, cart, checkout, about, contact, information page and sign-in pages; the header with its announcement bar; the footer). They keep every function and the ADR 0004 inner-part styles and wording, and can be moved, styled, hidden per device and surrounded by new elements. A built-in part appears at most once, only on its own page.
- **Custom HTML block**: allow-list HTML (`domain/html.ts`) rebuilt from tokens: no scripts, event handlers, frames, `style` elements, or unsafe addresses; style attributes must pass `checkCss`. It is shown on the page itself.
- **HTML / custom code element and site-wide custom code**: may contain scripts, which run **only** in an iframe whose document is served by `app/api/builder/embed` with a CSP `sandbox` directive (and the iframe's `sandbox` attribute) without `allow-same-origin`. The code gets an opaque origin: it can't read the site's cookies or storage, call the site as the visitor (SameSite=Strict cookies aren't sent), or touch the page around it. It may load from https addresses the Super Admin chooses; that is the owner's choice and is listed in DEPLOYMENT.md. Nothing in a document ever runs in the admin application or in the store's own origin.
- **Interactions** are declarative (link, scroll to, show / hide an element, copy text), handled by one small script loaded only on pages that use them.
- **Permissions** stay those of ADR 0004, all level 1: `appearance.edit` (open, save drafts, create pages, rename), `appearance.code` (any change to custom CSS, HTML or scripts, fresh two-factor check, audited), `appearance.publish` (publish, unpublish, delete, change a live page's address, restore a version; fresh two-factor check, audited).
- **Storage**: `builder_pages` (one row per page: draft with optimistic version, titles, address, published flag, soft delete) and append-only `builder_page_revisions`. Global settings (fonts, layout widths, buttons, menus, site-wide code) are part of the ADR 0004 look document, published with it.
- **Preview**: the real page in a same-origin iframe (as in ADR 0004); the draft is sent by `postMessage` and drawn by the same renderer the site uses. The page draws drafts only for a signed-in Super Admin (`x-pb-edit`, set by the proxy from `?pb-edit=`), so the editing code never reaches visitors.
- **Editor**: `/admin/builder` replaces `/admin/appearance` (which redirects). Elements are edited through forms generated from the registry, so an element added to the registry gets its editor with it.

## Consequences
- The Super Admin can run third-party scripts for visitors inside the isolated frames (analytics widgets, chat buttons). They can't reach the store's data, but they can load foreign services that may be unreachable from Iran; that is visible in the builder's help text and in DEPLOYMENT.md.
- CLAUDE.md §4 ("never execute code supplied through the admin panel or page builder") holds for the store's own origin and the admin application; this ADR records the single isolated exception the owner asked for.
- Unknown or invalid stored documents fall back to the page's built-in parts, so a bad document can't break a store page.
