# ADR 0004: Super Admin appearance editor with checked custom CSS

- Status: accepted (owner's request of 2026-12-05), pending the owner's review in its pull request
- Date: 2026-12-05

## Context
The owner asked to remove the page builder, banners, menus, articles and the separate site-appearance and content screens, and to replace them with one editor in which the Super Admin changes the look of every page (customer and admin sign-in included, header, top bar, footer, product page), sees changes live on desktop, tablet and phone, and can edit "the page's code" after an "are you sure?" question.

The page-builder skill and CLAUDE.md §4 say that code, SQL, HTML or JavaScript typed in the admin panel is never executed, and the old builder therefore had no CSS field at all. A look editor that can't take any CSS can't do what the owner asked.

## Decision
- The look is one JSON document (`src/modules/appearance/domain/document.ts`): theme colours, per-page element styles per device, per-page custom CSS, and wording overrides for translation messages. Element styles are typed fields (numbers in a range, hex colours, values from short lists) that the server turns into CSS. Selectors come from a registry written in code (`domain/registry.ts`), never from the document.
- Custom CSS is the only free text that becomes code, and it is **CSS only**. HTML, JavaScript and server code are still never accepted. The CSS is checked on every save and again when it is rendered (`checkCss`): it may not contain `<` or `\`, `@import`, `@charset`, `@namespace`, `@font-face`, `url(`, `image(`/`image-set(`/`element(`/`src(`, `expression(`, `javascript:`, `behavior:`, `-moz-binding`, character references or control characters, and braces, quotes and comments must be balanced. So it can't close the `<style>` element, load anything from another address (fonts and pictures included, which also keeps the site free of foreign network dependencies), or run script in old browsers. It is output in a `<style>` element with the request's CSP nonce, so the strict CSP stays as it is.
- Wording overrides are plain text only: no markup, no line breaks, the same `{placeholders}` as the built-in message, and only messages the registry lists. They are merged into next-intl's messages, so React escapes them like any other text.
- Three permissions, all limited to level 1 (Super Admin) by the catalogue and the database guard: `appearance.edit` (open the editor, save the draft), `appearance.code` (change any page's custom CSS, fresh two-factor check), `appearance.publish` (publish or take back an older version, fresh two-factor check). Code changes and publishing are audited.
- The editor keeps one working draft (optimistic version number) and publishes it as an append-only revision. Taking back an older version copies it into the draft; publishing is a separate step.

## Consequences
- A Super Admin can still make the site look broken with CSS (hide everything, for example). That is the point of the confirmation, the draft and live preview before publishing, "back to published" in the code box, and the history, which restores any earlier version in two clicks.
- Free CSS can depend on markup that later changes. The registry's `data-look` attributes are the stable hooks; the editor's help text points to them.
- The retired tables (`banners`, `menus`, `menu_items`, `articles` and their translations and tags, the home page builder rows in `pages`/`page_revisions`) are kept with any data in them. Nothing was dropped; a later migration may remove them once the owner confirms the data is not needed.
- The page-builder skill now describes this editor; CLAUDE.md §4 ("never execute code ... supplied through the admin panel") still holds for HTML, JavaScript and SQL, and is read with this ADR for CSS.
