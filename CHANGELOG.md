# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/).

## [Unreleased]

### Added (Torob product API)
- `POST /api/torob/v3/products`: Torob's Product API v3 with live prices (whole Toman) and stock from the database, one entry per version on sale. The unique id (`page_unique`) is the version's product code (SKU) exactly as entered, the same as the shop's accounting codes; nothing is generated or renamed. Only requests signed by Torob (Ed25519 JWT, `aud` checked) are answered. New optional server variable `TOROB_API_AUDIENCE`. See docs/DEPLOYMENT.md "Torob".

### Changed (channel posts are albums and follow product edits)
- A product posted to Telegram or Bale is now an album of all its photos (up to 10, main photo first) with its name, product code, description and a link to the product page. A product with several versions shows one line per version, "model · colour: price"; with one version, "Price:" as before. The link is in the text (an album can't carry a button).
- Telegram: the text is the caption of the first photo; what doesn't fit in 1024 characters goes in a reply. Bale (which can't edit a caption): the photos, then the text as a reply.
- When a posted product's title, description, versions or prices change, the post's text is edited automatically about 30 seconds later (a new database trigger writes `channels.product_changed`; only posts whose text differs are edited). Photos are not changed; "Send again" posts anew.
- Telegram through GitHub: transparent product photos are put on a white background (and kept within 1280 pixels) before posting; before, the hidden colours under their transparent parts showed as smeared streaks.
- Telegram through GitHub: the workflow posts albums and edits, and reports the Telegram message ids back to the store (`/api/webhooks/channels/telegram`, one-time token per run, only its hash stored), so later edits reach the post. The store must be reachable from GitHub over https.
- Migration `20261213090000_channel_post_edits` adds `text_message_id`, `has_media`, `content_hash`, `callback_token_hash` and `awaiting_since` to `channel_posts`, and the trigger. Existing rows are kept; older posts are edited when their product next changes (older GitHub posts can't be, their message ids are unknown).

### Changed (admin sidebar scrolls on its own)
- On desktop the admin panel sidebar has its own scroll area, as tall as the window below the header. With the mouse over the sidebar the wheel scrolls only the sidebar (overscroll does not pass to the page); outside it the wheel scrolls the page. The mobile menu is unchanged.

### Changed (admin products list: order, tabs, many at once, delete, channel buttons)
- The admin products list is sorted by product code (main SKU), lowest first: 1, 2, 3 … 10, and "CL-2" before "CL-10" (the text before the trailing number, then that number). Products without a code come last.
- The status filter is now tabs above the list: All, Published, Draft, Archived.
- Many at once: tick products (a box on each photo, plus "Select all") and "Move selected to archive"; in the Archived tab, tick and "Delete selected". Each product is checked on its own (permission and categories); ones that can't be changed are skipped and the message says so. Up to 100 per action.
- Delete: an archived product can be deleted from its row in the Archived tab, from the selection, or from its full-edit page, after a confirmation. It needs `product.delete_permanent` (Super Admin, with a fresh two-factor check) and is written to the audit log as `product.deleted` (with its codes and addresses). The product leaves the admin and the shop for good and its codes and address can be used again; past orders, stock movements and the ledgers keep their rows (soft delete underneath, as the database rules require). Only archived products can be deleted.
- List rows no longer carry "Back to draft" and "Archive"; those (and "Restore") are in quick edit (a new "Status" line under the form) and on the full-edit page. Published rows show "Send to Telegram" and "Send to Bale" instead, for admins with `settings.store` when that channel's bot is set up on the server; they queue the same "send again" post as the product page.

### Added (product description editor with sizes, points and emojis)
- The product form's "short description" is now "Description" (توضیحات), on new and existing products, shown above "More details". It has a small toolbar: text size (small, normal, large, extra large, in the site's own font), dot (•) and star (★) points to set notes apart, an emoji panel and a preview. The product page shows the description with the same sizes and points.
- Emojis look the same for every visitor on every device: the 100 emojis in the panel are bundled as a 16 KB colour font (`public/fonts/clicksp-emoji.woff2`, Twemoji, OFL; rebuild with `scripts/emoji-font/subset.sh`), downloaded only on pages that show one. Other emojis use the device's own font.
- The description is stored as text with a few marks (`[lg]…[/lg]`, lines starting "•" or "★"), never HTML (`src/lib/rich-text`). Saving rewrites it to that form (stray marks, control and direction-override characters removed), and the page builds it from React text, so nothing in it can add tags or scripts. Existing descriptions show as before; lines that started with "- " or "* " now show as points. Meta description, Product structured data and Telegram/Bale posts use the text without marks.
- A description may hold 3000 characters (was 1000). Migration `20261212100000_product_description_length` widens `product_translations.short_description`; no row changes.

### Added (product reviews and star ratings)
- Product pages have a "Customer reviews" section: the product's average rating (approved reviews only) with stars beside the title and at the top of the section, and the approved comments as chat bubbles in one row that scrolls sideways (right to left in Persian, left to right in English; swipe on phones, arrow buttons on larger screens), so the page doesn't grow. The writer is shown by first name and last initial, with the Jalali (Persian) or Gregorian date.
- A signed-in customer whose profile has a first and last name (and a verified mobile number, from sign-in) writes one review per product: 1 to 5 stars (required) and an optional comment of up to 1000 characters. Writing again changes their review and sends it back for approval. Others are asked to sign in (and come back to the product) or to complete their name in their account.
- Comments are plain text: HTML tags, angle brackets, control and direction-override characters are removed (the database refuses angle brackets too), and links, web addresses and @usernames are refused. Spam limits: 5 reviews or changes an hour per customer, one change a minute per review, and a hidden field bots fill in.
- New admin page "Product reviews" (`/admin/reviews`, new permission `review.moderate`: Super Admin and Business Admin (store manager) by default, grantable to staff): new, published and rejected reviews with the product's name and code (SKU), stars, comment, the writer's full name (and mobile number for admins who may see customers) and time; approve, reject or unpublish, and delete. The menu shows how many reviews are waiting. Every decision and every customer submission is in the audit log.
- Product pages with approved reviews carry Product structured data with `aggregateRating`. Migration `20261212090000_product_reviews` (tables `product_reviews` and `product_rating_stats`, kept by a trigger).

### Fixed (home page moving sideways on phones)
- On phones the home page could be nudged a little left and right with a finger: the brand logo tiles start their entrance shifted out past the screen edges, which widened the page by about 23px until they came in. The brand band now clips them sideways (`overflow-x: clip`), so the page never scrolls sideways; the entrance looks the same. A mobile E2E test scrolls the page and checks it never gets wider than the screen.

### Fixed (home slides on phones)
- On phones the home slide pictures sit higher (starting about a third of the way down) with a short top fade, so the rider's face and the shopping cart are no longer under the dark haze. Their bottom edge now melts into the dark under the dots. Tablets and desktops are unchanged.

### Added (Telegram posts through GitHub, no server abroad)
- Telegram posts can go through GitHub Actions instead of from the store's server (`TELEGRAM_VIA=github`): the store hands each post to the new "Telegram post" workflow, which posts it to the channel from GitHub's servers within a few minutes, with the photo, caption and button. The Telegram bot token and channel are kept only in the repository's Actions secrets; the server holds a fine-grained GitHub token limited to the repository. Bale stays direct.
- Such posts show as "Handed to GitHub" on the product page and count once, like other posts; "Send again" works the same. The admin channels page shows "Through GitHub".
- `clicksp-set-channels telegram` asks whether to post directly or through GitHub and checks the GitHub token before saving. Migration `20261210150000_channel_posts_relayed` allows the `relayed` state.

### Added (products posted to the Telegram and Bale channels)
- A product is posted to the store's Telegram and Bale channels about a minute after it is published: main photo, Persian title, short description, price (with the old price when discounted) and a link and button to its page. Each product is posted automatically once per channel; editing it or publishing it again does not repeat the post, and a product unpublished within the minute is not posted.
- New admin page "Telegram & Bale channels" (`/admin/channels`, Super and Business Admin) to switch auto-posting on or off per channel (off by default, audited), with post counts. The product page shows where the product was posted, the last error if any, a link to the Telegram post, and "Send again" (audited).
- Posting runs in the background through the outbox: publishing never waits for a messenger. A messenger that doesn't answer is retried; one that refuses the post is not, and the error is shown.
- Bots and channels come from the server environment (`TELEGRAM_*`, `BALE_*`), set with the new `scripts/server/clicksp-set-channels.sh`, which checks the token and channel before saving. `TELEGRAM_API_BASE` accepts a relay abroad for servers that can't reach Telegram.
- New table `channel_posts` (migration `20261210120000_channel_posts`) and store settings `channels.telegram.autopost`, `channels.bale.autopost`.

### Changed (phone categories sheet: photo cards)
- The categories sheet opened from the bottom tab bar now shows each main category as a taller dark card: its square picture on the start side (the owner's upload, else the same studio photo as the home tile, else its icon), the name beside it and an orange arrow at the end (an orange chevron when it opens subcategories).
- Hover gives the card an orange ring, zooms the picture slightly and fills the arrow orange; a tap presses the card in. The subcategory list under an open card stays on a light background.
- The studio photo lookup moved to `src/components/store/category-photos.ts`, shared by the home tiles and the sheet.

### Fixed (home category tiles: seam on hover)
- The thin line between a tile's photo and its title no longer flickers while the tile lifts and the photo zooms on hover: the photo layer is composited on its own and the title panel overlaps the photo's fade by a pixel.

### Changed (home brand tiles: curved orange edge at the top too)
- The gradient at the top of the dark brand band is gone. The band now starts with a shallow arc bowing upwards, traced by the same orange glow line as its lower edge, so the band reads as a lens shape cleanly cut from the page above and the footer below.
- The tiles now come in one after another when the visitor first scrolls to them: each from its own side (the outer ones from the sides, the middle ones from above or below), starting slightly small and blurred and settling into place. Not with reduced motion, and not when the tiles are already on screen as the page loads.

### Changed (home slider: softer join on phones)
- On phones the curved join is a little taller (a gentler curve) and its orange line and glow are thinner and fainter, so they no longer read as a hard stroke.
- On phones and tablets the photo's top edge fades into the dark on a longer, eased curve.

### Changed (home category tiles: photos, wider tiles)
- The «دسته‌بندی محصولات» heading above the three main category tiles is gone from view (it stays for screen readers).
- The three tiles are wider (the row now spans up to 1280px) with more space between them, and the row sits further below the slider.
- Each tile is now a dark card: a square studio photo across its whole top, the category name on one line under it and a full-width orange «مشاهده محصولات» button at the bottom. Hover lifts the tile with an orange ring and zooms the photo; the button darkens and its arrow moves forward; a tap presses the tile in.
- Photos from the owner's originals, as square WebP files at 480, 768 and 1080px (15–96 KB) in public/home/categories/v1, cached for a year: oils, shocks and brake pad for consumables; orange, black and white fairings for body parts; backrest, top box and windshield for accessories. A picture uploaded for the category in the admin still takes precedence; other categories keep their icon.

### Changed (home slider: softer join under the scroll header)
- The top of both slides now melts into the dark of the curved join on an eased fade, so the photo no longer starts with a hard horizontal edge under the orange line (desktop, tablet and phone).
- The orange line along the curve is softer: a slightly blurred core with a wider, fainter glow, and the shadow above it fades in gradually instead of as a band.

### Changed (home slider: shopping cart slide, two slides only)
- New second slide: the owner's shopping cart photo, built like the first slide (dark glass text box that slides in from the screen edge, the same frame shapes, AVIF and WebP at several widths, a blurred copy behind it). Text: «سبد خریدت رو پر کن!» / «هر چی که برای موتورت لازم داری اینجا هست» (EN "Fill up your cart!" / "Everything your motorcycle needs is right here"). On desktops the text sits in the photo's empty left part in both languages and comes in from the left; on phones and tablets it sits above the cart.
- The three brand-colour slides are gone: the slider now has exactly the ride slide and the cart slide.

### Changed (home brand tiles: shorter top fade, curved line above the footer)
- The fade from the page colour into the dark brand band is much shorter (about 3 rem) and ends in the gap above the tiles, so the tiles sit on the dark colour and not on the fade.
- The band and the footer are now separated by a shallow arc: the footer's charcoal begins under it, and an orange line, brightest in the middle and fading out towards both sides, traces it with a soft warm glow.

### Changed (home brand tiles: dark glass band and back to top)
- The brand tiles now sit on a dark band that fades in from the page colour at its top and ends in the footer's charcoal, so there is no visible edge on either side. The tiles are light, slightly see-through glass. On hover (and on phones, on touch and while a row of tiles crosses the middle of the screen) a tile glows orange around its frame, softly inside and stronger outside; with reduced motion the glow stays but nothing moves.
- Phones show the tiles in three rows of two; from 640 px wide, two rows of three as before.
- GP Kompozit's logo is the owner's new image, which includes the «KOMPOZIT» line itself (the line set separately before is gone).
- New «بازگشت به بالای صفحه» / "Back to top" button under the tiles: an eased, timed scroll to the very top of the page (at most 1.4 s; a wheel turn, touch or key press stops it; an instant jump with reduced motion). Used from the keyboard, it also moves focus to the top of the page.

### Added (home brand logos)
- The home page ends with the logos of the brands the store carries, right above the footer: Honda, Yamaha and SYM on the top row, GP Kompozit, Michelin and YSS below, in that order from left to right in both languages. No heading (the list is named for screen readers only). Each logo sits in its own white tile on a light silver band; on hover the tile lifts with an orange ring and the logo grows slightly (no motion with reduced motion). Three tiles per row on every screen size.
- The logos are trimmed, transparent WebP files in `public/brand/partners/` (at most 480 px wide, 9 to 24 KB each), loaded lazily. Their white or black backgrounds were removed; GP Kompozit's «KOMPOZIT» line, unreadable in the supplied image, was set again in dark type under the mark.

### Changed (home scroll header edges and phone spacing)
- The scroll header's picture fades into the grey a little further at its top and bottom (an eased fade that reaches full strength within 7% of the edge, was a straight 3%), so the lighter middle of the picture no longer leaves a band against the background. The left and right edges are unchanged.
- On phones and tablets the scroll header is as tall as its text and picture instead of the whole screen: less empty space above the text, under the picture and before the slider. It still pins under the header while the video plays.

### Added (home slider: photo first slide)
- The home slider opens with a photo: a rider on a night highway, with «با اطمینان کامل برانید / بزن به دل جاده و فقط لذت ببر» (English: "Ride with complete confidence / Hit the open road and just enjoy it") in a dark glass box beside the motorcycle, never on it: to its right in Persian, to its left in English. On phones and tablets the text sits above the motorcycle. No link or button. The text slides in from the screen's edge when the slide comes into view (and again when it comes back); with reduced motion it is simply there. Measured contrast of the text on the glass: at least 6:1 over the brightest light trail.
- The picture is served as ready-made AVIF with WebP fallback in `public/hero/slides/v1/` (cached for a year; the folder name is the version): the whole picture at 800 to 2560 px for tablets and desktops (18 to 111 KB AVIF) and a tighter crop around the motorcycle at 480 to 1080 px for phones (14 to 44 KB AVIF). It loads eagerly at low priority, because the scroll header above is the page's largest paint; the slide box has a fixed shape, so nothing moves while it loads. A 178-byte copy of the photo, stretched, colours the space around it.
- Every slide now has the same shape at 4:5 on phones, 4:3 on tablets and 16:5 on desktops (was 4:3, 21:9 and 3:1).
- A new join between the scroll header and the slider: the dark rises from the header's grey in a shallow arc traced by a thin orange light trail.

### Changed (shop "show more")
- The shop page (`/shop`) no longer has previous/next page buttons. Under the 24 products a «نمایش محصولات بیشتر» button adds the next 24 below them, without leaving the page. It loads by itself (with a spinner) when it scrolls into view, the first four times; after that, or after a failed load, it waits for a tap so the footer stays reachable. A line above it shows how many of the products have been seen, with a thin progress bar; at the end it says every product has been seen. New cards fade in (not with reduced motion), a screen reader hears how many were added, and a keyboard user lands on the first new card.
- Filters and sort start a fresh list. The back button from a product brings back the cards that had been added and the place on the page (kept for the tab's session, up to 30 minutes).
- The button is a real link to `?page=n`, so it works without JavaScript and search engines follow it. Page 2 onward is now its own canonical page (it used to point at page 1) with the title «فروشگاه، صفحه n»; arriving there shows a «نمایش محصولات قبلی» link above the products. Filtered and sorted views stay `noindex`.

### Changed (product import upload box)
- The product import page (`/admin/imports`) has a large dashed upload box in place of the small browser file field: a «انتخاب فایل اکسل» button, drag and drop, the chosen file's name and size, and an immediate note for an old .xls, a non-spreadsheet or a file over 5 MB. Uploading now opens the file's check report (the preview step) straight away instead of leaving it in the list.

### Changed (product import from Excel)
- Product import (`/admin/imports`) now reads Excel files (.xlsx; UTF-8 CSV still works) in the owner's five-column format, in this order: «کد کالا», «اسم محصول», «اسم انگلیسی محصول», «دسته بندی», «قیمت به تومان». The first row names the columns (Persian or English names, any order; spelling variants such as «دسته‌بندی» or «قیمت (تومان)» are recognized); a file without a header row is read in the order above. The file may be up to 5 MB and 5,000 rows. The sample file is `public/templates/products-import.xlsx` (columns, plus a guide sheet), made by `scripts/make-import-template.ts`.
- Only the product code is required. Empty cells stay empty on a new product (it is created as an unpriced draft, without a category when none is given) and leave an existing product's value unchanged. A new product without a Persian name gets the English name, or the code, as its name, and the report says so.
- The category is read as text and matched to the store's categories by name or address: Arabic ي/ك, extra spaces, half-spaces and a typo or two are tolerated for the main categories, and the start of a main category's name is enough when it fits only one. A category that cannot be matched (or could mean two) is reported; the product is imported without one (an existing product keeps its own).
- Prices are in Toman with Persian, Arabic or English digits and thousands separators (an optional «تومان» after the number is fine) and are stored in Rial (×10 through `src/lib/money`). An existing product's struck-through "before" price is kept while it is still above the new price.
- Before confirming, the check report now lists the rows to be imported with the category and price read from each, and notes (no category, no price, name taken from the code) that do not stop a row.
- Removed: the extra CSV columns (short descriptions, brand, compare-at price, warranty, part numbers, status). Imports still waiting for confirmation that were checked in the old format are refused row by row ("upload the file again"), so an old price unit is never misread.
- The import reads .xlsx with Node's own zlib (`src/lib/xlsx`): no new dependency, the expanded size of every part is capped (a "zip bomb" is refused), formulas are not run, and old .xls or password-protected files get a clear message.

### Changed (About page photo loads at once)
- The About page header photo no longer goes through Next.js image optimization. On a cold cache (after a deploy, or after its 4-hour cache ran out) the server first re-encoded the 2400 px photo to AVIF, which kept the header empty for about 3 seconds (measured on the live site: 2.65 s server wait, photo shown at 4.4 s). It is now served as ready-made files in `public/about/v1/` (AVIF with WebP fallback, widths 640 to 2400: about 30 KB on a phone, 82 KB on a 1920 px desktop instead of 264 KB), preloaded with high priority from the page head, cached for a year (`next.config.ts`, the folder name is the version), and a 162-byte blurred copy shows the photo's colours until it arrives (`AboutPhoto`). Design and scroll motion are unchanged.

### Changed (mobile)
- The site no longer pinch-zooms or double-tap-zooms on phones, like a native app (owner's choice): `maximum-scale=1, user-scalable=no` in the viewport, `touch-action: pan-x pan-y` on the page, and Safari's gesture events stopped for iOS, which ignores `user-scalable`. Scrolling, sliders and swipes are unchanged, and iOS no longer zooms in when a form field gets focus. This also removes zoom for low-vision visitors.
- Opened photos still zoom: the product photo viewer as before, and pictures opened from builder sections now pinch-zoom, double-tap-zoom and drag too (`ZoomableImage`).

### Changed (visits: who visited)
- The visit log now shows, per visit: exact date and time to the second, an anonymous visitor code and whether it is the browser's first or a later visit, IP, approximate city, region, country and internet provider (from the free DB-IP Lite databases, looked up on the server; no IP is sent anywhere), device type, phone model where the browser tells it, OS, browser, screen size and language, source with the referring site or app, landing page, pages viewed and time on the site. "Details" lists every page of the visit with its time and the full browser string.
- Bots (crawlers, previews, scanners, automated browsers) and the owner's and staff's own page views (while signed in to the admin panel) are now logged with a flag and left out of every total; the log has tabs Visitors / You and your team / Bots / All. Earlier rows were recorded before this and stay as they were.
- Store "not found" pages now report the visit too, with a "page not found" mark, so visitors arriving on old links are visible.
- Source detection: only the Google app (search, Discover) counts as Google; Gmail is its own source and other Google apps (Messages, Chrome ...) are "other sites" with the app's name. More crawler user agents are recognised (Google-InspectionTool, GoogleOther, AdsBot, Storebot, Bytespider, Ahrefs, Semrush, scanners ...).
- New job `geoip-update` and Compose volume `geoip-data` (see docs/DEPLOYMENT.md).

### Added (visits)
- Admin "Visits" area (`/admin/visits`, new permission `visits.view`: Super Admin by default, grantable to any role): visits and page views for today, this week, this Jalali month and this Jalali year; visits by source (Google, Instagram, Telegram, WhatsApp, Torob, other search engines and social networks, direct, other sites) for each period; daily visits for the last 30 days; and the visit log with each visit's IP address, source, referring site and first page, filterable by source.
- Store pages report page views to `POST /api/visits` with a small script (sendBeacon). Bots, admin pages, the page builder's preview and cross-site requests are not counted; a visit ends after 30 minutes idle. A random visitor id is kept in an HttpOnly cookie.
- Privacy: the visit log with IP addresses is kept for 90 days and then deleted by the nightly `visits-purge` job; the daily totals (no personal data) are kept.

### Fixed (page builder)
- Every change in the builder was refused with "Page settings: setting is incomplete or invalid" when the stored look document still held styles for parts a redesign removed (the old About page's story, tagline and call to action). Styles of retired pages and parts are now dropped when the look document is read and before it is checked and saved, so saving and publishing work again.
- The checkout page and information pages open in the builder's canvas (the checkout is drawn without a cart or signed-in customer there; an information page that isn't written yet shows a sample); the editor previews the first written information page.
- The canvas waits for slow connections instead of declaring the page unopenable after 20 seconds, says when it is slow and offers "Try again"; it no longer reloads after publishing.
- One element or settings panel that can't be drawn (a half-typed value, an unexpected stored value) no longer takes down the canvas or the editor.
- The canvas no longer requires the browser's `Sec-Fetch-Dest` header (some proxies drop it); drafts are still shown only to a signed-in Super Admin with two-factor done.

### Added (page builder)
- Footer "Column order": in the page builder, select the footer and move its four columns (logo and name, quick access, social networks, trust badge) up or down; saved as the columns' order in the draft look and shown on the site after publishing.
- Double-click any text inside a built-in store part in the canvas to change its wording in place (it is saved as that text's wording override, with undo).

### Added (page builder, part 2: the editor)
- Website > Page builder (`/admin/builder`, Super Admin only) replaces "Page appearance" (the old address leads there). Three panels: elements, layers, pages and site settings on one side; the real page in the middle at desktop, tablet or phone width; the selected element's content, style and advanced settings on the other.
- Drag elements onto the page or click to add them; select, move (toolbar handle or layers), nest, duplicate, copy and paste, delete; edit headings, buttons and text in place on the page; undo and redo; autosave of the draft with clear messages when a save is refused; keyboard shortcuts.
- Styles per screen size (desktop by default, tablet and phone overrides): typography, spacing, size, layout (flex and grid), background (colour, gradient, picture), border and corners, shadow, opacity, filters, transitions, hover; visibility per device; anchor, classes, click actions and element CSS.
- Pages: create, copy, rename, change the address, SEO title and description, noindex, show or hide the header and footer, page CSS, publish, unpublish, delete; the header and footer are edited like pages.
- Site settings: colours, base size and radius, body and heading fonts, content width and spacing, button style, menus (with sub-links) for the Menu element, site-wide CSS and isolated custom code.
- Versions: take back an earlier published version of a page or of the site settings.
- Built-in parts keep their inner-part styles, wording and content forms in the element's panel.

### Removed (page builder, part 2)
- The old page appearance editor screen and its preview frame component.

### Added (page builder, part 1: documents and rendering)
- Store pages (home, shop, category, search, product, cart, checkout, about, contact, information pages, customer sign-in) and the shared header and footer are now drawn from page builder documents. Until something is published in the builder, each shows its built-in parts exactly as before.
- 39 element types: heading, text, image, video, button, icon, divider, spacer, menu, HTML / custom code, container, section, columns, grid, flexbox, gallery, carousel, tabs, accordion, icon box, testimonials, countdown, contact form, search bar, custom HTML block, product grid, product image, title, price, add to cart, categories, product gallery, related products; styles per device with tablet and phone overrides.
- New pages at their own address (`/fa/<address>`), with SEO title and description, listed in the sitemap once published.
- Contact form messages are stored (five per sender per hour).
- Custom HTML and scripts run only in isolated frames (ADR 0005).

### Changed (empty cart, store address, phone tab bar)
- Empty cart (drawer and `/cart` page): the button now reads "رفتن به فروشگاه" / "Go to the shop" and opens `/shop` (the cart page's button used to lead home).
- The store address is no longer shown on the Contact page; it is in the footer, under the phone numbers, with an orange pin badge the size of the call buttons. It is still in the Contact page's structured data.
- Phone tab bar: the current section (home, categories, shop, cart, account) has an orange bar on its top edge, a tinted pill behind its icon and a bold orange label, and links to it carry `aria-current="page"`. Items tint on hover and press in on tap (no motion with reduced motion).

### Changed (footer redesign)
- The storefront footer is dark (brand charcoal) with light text. At the start side: the logo, large, with the site name under it. Then **Quick access** (Shop, About us, Contact us, with brand-orange markers) and **Social networks** (Instagram and WhatsApp with their own logos, and each store phone number with an orange call button), and a framed space reading "اعتماد شما افتخار ماست" kept for the Enamad badge, added once issued. The written information pages (privacy) stay small in the bottom corner, opposite the rights line.
- Instagram and WhatsApp come from the footer's social links, else from the contact details; a network that hasn't been set is not shown. Other social networks and the email and tagline are no longer shown in the footer.
- Page appearance editor: footer elements are now logo and name, logo, site name, quick access, quick access links, social section, social buttons, trust frame, note, page links and rights line ("Tagline" removed).

### Changed (About page redesign)
- The About page (`/fa/about`, `/en/about`) opens with a night photo of the storefront (made from `public/about/storefront-night-2.webp`, served from `public/about/v1/`), shown whole on every screen, with short soft fades on its sides (1.5%) and bottom (3%). Below it, the store's statement (message `About.statement`) is one justified block aligned to the start side. Text, spacing and boxes scale together with the screen width.
- On desktop (1024 px and wider, unless reduced motion is on), the page scrolls as one sequence: the photo stays pinned while the statement rises over it at scroll speed and settles in its middle on a frosted glass panel, the photo fading by up to 15%; then photo and statement leave together and the promise cards follow right under the photo, each lifting into place, with a smaller gap above the footer. `AboutHeroScroll` measures the photo and statement and sets the progress; the motion is in CSS. Phones and tablets keep the static layout.
- Removed: the dark top band with the logo, the headline, the intro, the eyebrow, the breadcrumb, "Our story", and the "What we sell" and "Have a question?" boxes. The page heading stays for screen readers.
- The four promises (genuine parts, fitment, delivery, advice) are at the bottom of the page as light glass cards in the site colours (white to silver, brand orange icons), two per row on phones and four on wide screens.
- Page appearance editor: the About page's elements are page, header photo, statement and promises; its "About us" content form is no longer listed, since the page no longer shows that text.

### Changed (Website section: one appearance editor, Super Admin only)
- The admin panel's **Website** section now holds only **Page appearance** (`/admin/appearance`), open to the Super Admin alone. In it every page's look can be changed: site-wide colours, header, home top bar (logo, search bar, options), footer, home, shop, category, search, product, cart, checkout, about, contact, information pages, customer sign-in, admin sign-in and the not-found page.
- Each page shows a live preview of the real page on desktop, tablet or phone, in Persian or English. Click an element in the preview (or pick it from the list) and set its colour, background, text size and weight, line height, alignment, spacing, corners, border, shadow, width, height, visibility and (where it makes sense) its position, separately for each device. Any page's wording can be replaced in both languages. Undo / redo, and the draft saves itself.
- **Code**: each page has a custom CSS box that stays locked until "are you sure?" is confirmed; it has "back to published" and remove. Only CSS is accepted, and anything that could load something from elsewhere or run script is refused (ADR 0004). Changing it and publishing need a fresh two-factor check and are logged.
- Changes reach visitors only when published. Every publication is kept; any earlier version can be taken back into the draft from the history.
- The site name, announcement bar, footer note and social links, contact details, about page and information pages are now edited in the same editor (under each page's "Content" tab).
- New permissions `appearance.edit`, `appearance.code` and `appearance.publish` (Super Admin only). The Business Admin no longer edits the site's texts, contact details or information pages.

### Removed (old Website screens)
- Site appearance and content screens, banners, menus, the page builder and articles: their admin screens, routes (`/blog`, the builder preview), services, translations and tests, and the permissions `article.manage`, `content.manage`, `menu.manage`, `banner.manage`, `pagebuilder.edit`, `pagebuilder.publish` and `theme.manage`. The home page is now a fixed layout (scroll hero, brand slider, categories, newest products) whose look is set in the editor. The tables of the removed features and any data in them are kept; nothing was dropped.

### Added (Claude tooling)
- Vendored third-party design skills for Claude Code: `taste-skill` (Leonxlnx/taste-skill) and 21 `emil-*` skills (emilkowalski/skills), markdown and reference data only, with no scripts or hooks; Google Fonts guidance replaced with the self-hosted Vazirmatn rule. `pnpm skills:validate` now accepts vendored skills (marked by `SOURCE.md`, or `README.md` for the earlier ui-ux-pro-max and video-to-website copies, which it was rejecting), rejects any of them that declares frontmatter hooks, and requires a `LICENSE` beside a `SOURCE.md`.

### Changed (one full form for new products)
- **New product** now has everything the full edit page has, so a product is set up completely in one go: titles, categories, brand and model tags, descriptions and warranty; photos and videos (up to 8, the first photo is the main one, reorder or remove before saving); the main version's model, colour, prices, stock and SKU; up to 10 extra versions, each with its own model / colour, prices, stock, SKU and photo; and an optional "publish once created". Extra versions are checked before anything is saved. The product and its versions are saved first, then each photo uploads in its own request (with a progress note), and the product's page opens. If a photo or version could not be saved, the page says so.
- The "technical numbers and barcode" section is gone from the full edit page (and is not on the new product form). Part numbers already saved stay in the database and keep working for search and on the product page; the CSV import can still add OEM numbers.

### Removed (code of features taken out of the panel)
- Accounting: the module (books, postings, journal, expenses, reports), its background postings after payments and refunds, its translations and tests. Paid-order and refund events are still written to the outbox but nothing posts them to the books any more (so they no longer retry in the background). The accounting tables and any data in them are kept; nothing was dropped.
- Shipping set-up (methods, zones, rates, quotes) and its screens' server actions; checkout keeps its two fixed delivery methods, and shipments and provinces stay.
- Warehouse transfers and stock counts services, the unused inventory server actions, their translations and tests. Stock per variant, reservations and the inventory ledger are unchanged.
- Old variant form code (weight, dimensions, order limits), the image alt-text edit, part-number add / remove actions, and translations of earlier removed screens (vehicles, fitment, brands).
- Kavenegar and the mega menu had already been removed completely; nothing of them was left in the code.

### Changed (admin products list and quick edit)
- Admin products list: tidier columns (smaller thumbnail, narrower SKU, price and status columns) and smaller title text. Each row's buttons are, in order: archive (or restore), back to draft (or publish for drafts), **full edit** (new, dark) and **quick edit ▾** (orange). Archive and back to draft are smaller. On wide screens they sit in two short lines at the end of the row; on narrower screens they wrap under the title. Button labels are never cut short.
- Quick edit opens only from its button (clicking the row no longer opens it) and is compact: titles, prices and stock in one line of shorter fields, the hints in one short note, and categories, brands and models side by side in short scrolling lists.
- Quick edit now has the brand and model sub-categories; saving there updates the product's brand and model tags (audited like the full form).

### Changed (new logo, finger-drag panels, product page footer on phones)
- **New main logo** from the owner (round badge, man with glasses, gear, shock absorber and chain) replaces the previous badge everywhere: store header (phone and desktop), about page, invoice letterhead, admin sign-in and admin panel header, favicon (`/favicon.ico` 16/32/48 px and a 32 px PNG), home-screen icon (180 px, on the off-white background), web app manifest icons (192, 512 and a maskable 512) and a new share picture (`/brand/og-image.jpg`, 1200 x 630) used by every page without a picture of its own. The 1000 px original (1.5 MB) is resized to 128 / 192 / 512 px WebP files (10 to 73 KB) with transparency kept. The old files are removed. The logo is no longer clipped to a circle, so its edges are not cut.
- New web app manifest at `/manifest.webmanifest` (Persian name, RTL, theme colours).
- The header logo is a little larger: 44 px on phones (was 36) and 52 px on desktop (was 40), keeping its proportions.
- Product pages on phones and tablets (below the desktop width) no longer show the footer; desktop keeps it.
- The phone categories sheet, the cart drawer, the phone menu and the shop filter drawer follow the finger: pull the categories sheet down from its handle or title (or from its list once it is scrolled to the top), swipe the side panels toward their edge (the menu to the right and the cart to the left in Persian, mirrored in English). Letting go past about a third of the way, or a quick flick, closes the panel; otherwise it springs back. Tapping outside the panel still closes it, scrolling inside it still works, and with reduced motion the panels move without animation. The slide animation now uses the `translate` property that Tailwind 4 sets, so opening and closing animate.

### Fixed (proportions, button labels, variant photo)
- Product cards: the quantity stepper is narrower (smaller − / + and number) and the "add to cart" button takes the rest of the row with its label always shown, on phones too (the cart icon shows from 380 px). Both keep one height.
- Button labels are never cut short with an ellipsis: product cards, the add button, the phone menu bar, the phone categories sheet and the account tabs now wrap long labels instead.
- Shop sidebar: sort choices and brand / model tick boxes are smaller (13 px text, 2 rem rows, smaller ticks) and long names wrap; the price fields are stacked so the amount and the unit fit in the box; the apply and clear buttons are 2.5 rem high.
- Product page: picking a colour or model always moves the gallery to that version's photo, also when going back to an earlier version or picking the one already chosen. A version without a photo of its own (or of its colour) shows the product's main photo instead of leaving the last one on screen.

### Changed (sub-categories for brand and model, category delete, shop sidebar, phone categories)
- New admin screen **ریز دسته‌بندی‌ها / Sub-categories** (`/admin/subcategories`, needs `category.manage` for every category): two lists, brands and models, kept apart from the main category tree. Add (Persian name, English filled in as you type, order), edit (names, order, shown or hidden) and delete. Duplicate names in the same list are refused (letters normalized). Deleting removes only the tag from its products; the products stay. Audited as `subcategory.created` / `subcategory.updated` / `subcategory.deleted` (with the products that carried it). Store Staff are denied.
- Product form (new and edit): right after the main categories, brand and model tick boxes from the sub-categories. A product can carry several. The product list's quick edit leaves them unchanged. Audited in `product.created` / `product.updated`.
- Categories can be deleted from the category's edit screen (`category.manage` for every category). Refused while it has sub-categories or a tax rule uses it. When products are filed under it the admin must tick a confirmation: they are only taken out of that category (a product whose main category it was gets its next category as the main one) and are never deleted. Staff scopes on that category go with it. Audited as `category.deleted` with the product ids.
- Shop filters: brand and model now come from the sub-categories (only active ones that a published product carries), not from categories named «برند» / «مدل». Each list has a search box (Persian letters normalized). On wide screens the sort order moved into the sidebar at the reading start (the right in Persian), above the filters; phones keep the sort menu and the filter drawer. Results still load in place.
- Migration `20261205090000_subcategories` (additive): `subcategories`, `subcategory_translations`, `product_subcategories`. Brands and models filed under the old «برند» / «مدل» categories are copied into sub-categories with their products' tags; the old categories are left for the owner to delete.
- Phone categories sheet: a subcategory that has its own subcategories opens in place inside the card (one open at a time), with a link to all of it, in the same colours and proportions, with hover and press states.

### Changed (shop filters, sort and product cards)
- Shop page (`/shop`): a filter panel (price range from / to in the store's display unit, brand, model) with an **Apply filters** button, and a sort order (newest, price low to high, price high to low). Filtering, sorting and paging run on the server; the page loads the new results in place without a reload, dims the grid under a spinner meanwhile, and keeps them in the address (`?sort=&min=&max=&brand=&model=&page=`) so links and the back button work. On wide screens the panel sits beside the results; on phones and tablets it opens as a drawer. Filtered views are `noindex` (canonical stays `/shop`).
- Brand and model filters (replaced by sub-categories, see above). Prices filter and sort by the main version's price. Malformed parameters are ignored and every value is a bound SQL parameter.
- Product cards: the SKU is no longer shown. A product with several versions shows its colours (swatches) and models (chips) on the card; picking one switches the price, availability, the version added to the cart and, when the version has a photo (its own or one of the same colour), the card's photo. Up to 8 versions are listed on a card; the rest are a link to the product page.
- Product cards on phones: the quantity stepper and a square cart button share one row and one height (2.25 rem), with tighter padding, so the controls are in proportion to the card; from tablets on the button shows its label again.

### Changed (product page, shop cards and home header)
- Home scroll header: the "Enter the shop" button of the first message now opens the shop (the hidden second message's empty box sat on top of it and swallowed the click); both buttons link to `/shop` on phones and desktop, with hover and press states.
- Product cards (shop, categories, search, home): a − n + quantity stepper and an "Add" button on every card; a product with several versions shows "Choose options" (links to its page) and one out of stock shows a disabled button. The server still checks price, limits and stock; a successful add opens the cart drawer.
- Product page gallery: arrows follow the reading direction (in Persian "next" sits on the left and points left; the old glyphs were mirrored twice), with hover and press effects, a photo counter, swipe on touch screens, and a click on the photo opens a full-screen viewer with zoom (click or double tap at a point, + / − buttons, mouse wheel, two-finger pinch, drag to move; Esc closes).
- Product information box: description first (scrolls inside the box when long), then colour and model, then the price right above the quantity stepper and "add to cart", which now share one height. On phones and tablets the price and the buttons stay fixed at the bottom of the screen, just above the bottom menu bar.
- Photos per version: in the admin product screen each version (colour, model) has "Photo for this version" to pick one of the product's photos; on the product page choosing that colour or model moves the gallery to it. A version without its own photo uses the photo of a version in the same colour. Uses the existing `product_images.variant_id`; no migration. Audited as `product.variant_image`.

### Changed (finance menu, customer orders and checkout delivery)
- Admin panel, finance: Accounting, Reports and Shipping are removed from the menu and their screens are gone (`/admin/accounting/*`, `/admin/shipping/*`). Their tables, data and migrations stay; paid orders and refunds are still posted to the ledger in the background. The finance group now holds **Customer orders**, **Customers** and **Payment gateways**.
- Customer orders: a table with order number, customer, mobile, delivery method, total, status and date; search by order number, customer name or mobile; a customer's link (and the Customers list) opens that customer's orders.
- Editing orders: a new `order.edit` permission (Super Admin and Business Admin, the store manager; never Store Staff) lets an admin correct the customer's name and mobile, the delivery method, the delivery address and the note. Lines, amounts and status never change there; every edit is audited (`order.updated`, before and after).
- Checkout has two delivery methods only: **Shipping** (Tipax, carriage paid by the customer on delivery, so no delivery charge on the order) and **In-store pickup** (no address; a notice and a themed link to the Contact page). Both are paid online through the payment gateway. New orders store `orders.delivery_method`; older orders keep their carrier method.
- Checkout address: the province is chosen from Iran's 31 provinces and the city or town is typed; number and unit are required; the postal code is optional (`order_addresses.postal_code` is now nullable, still 10 digits when given).
- Pickup orders are handed over in one step on the order screen: the stock leaves as a sale and the order becomes delivered, with no shipment or tracking code.

### Changed (customer sign-in)
- The mobile number on the sign-in page is typed into 11 one-digit boxes (grouped 0912 123 4567, left to right), like the 6-digit code: pasting or autofilling a number in any form (+98…, 0098…, Persian or Arabic digits) fills all boxes, Backspace goes back box by box, and the code is requested by itself once the 11th digit is in. The "send code" button stays as a fallback.
- On the code step, Chrome on Android reads the code from the SMS (WebOTP) with the customer's permission and signs in by itself; iPhones offer the code above the keyboard. SMS texts sent from a dedicated line end with `@<site host> #<code>`; a Melipayamak pattern needs that line in its own text (see `docs/DEPLOYMENT.md`).

### Changed (faster cart quantity)
- In the cart drawer and on the cart page, + and − change the quantity, line total, subtotal and "ready to check out" at once instead of waiting for the server and a full page refresh. Quick presses are saved together about 350 ms after the last one, in one small request that returns only the cart's numbers. The server still checks prices, limits and stock; its answer replaces the browser's figures, and a refused or failed change goes back to the saved quantity with a message. A known stock shortage stays flagged and stops +.
- The cart page uses the same − / + buttons, with a number field for typing a quantity (Enter or leaving the field applies it). Without JavaScript the buttons still post the form as before.
- The checkout buttons wait for any unsaved quantity before opening checkout.

### Changed (admin panel rework)
- Brands, motorcycles and fitment, the stock and warehouse screens, and returns are gone from the admin panel and the shop. Their tables and data stay in the database; nothing was dropped.
- Orders have four tabs: all, awaiting payment, paid, shipped. A paid order is marked shipped in one step.
- Customers lists everyone who signed in with a phone number. Approvals are for Super Admins and Business Admins (price.update).
- Products: English title auto-translated offline from Persian (editable); a product can sit in several categories; each row has a quick-edit accordion (titles, price before and after discount, categories) and publish/archive buttons; the SKU no longer overlaps the price.
- Product media: up to 8 square (1:1) photos or videos (MP4/WebM, up to 10 MB) per product; the shop page has a gallery with thumbnails and video playback.
- Variants by colour and model, each with its own price and stock; on the shop page the colour picks which models, price and stock are shown. Stock is a single number per variant on top of the existing inventory ledger.
- Categories: drag-and-drop tree to nest and reorder, with buttons for phones.

### Changed (home scroll hero)
- Phones now see the whole picture with all three scooters (new 960 px frames, ≈ 1.8 MB) instead of a centre crop.
- The soft fade around the video is down to a thin 2–3% edge; the section background is the video's own grey.
- Desktop: the hero is shorter than the screen and pins in place right away, and the video moves from the first scroll (progress counts from the top of the page). Total scroll length is shorter (180vh desktop, 170svh phones).
- New copy from the owner: «صفر تا صد قطعات موتورسیکلت» and «لذت موتورسواری با قطعات اوریجینال»; both buttons read «ورود به فروشگاه» and open the shop.
- The faint drifting «کلیک لوازم یدکی» background words are removed.

### Added (home scroll hero)
- The home page opens with a scroll-driven video: the owner's clip of three scooters coming apart plays as the visitor scrolls, with two text steps (shop parts, choose your motorcycle). Built from the `video-to-website` recipe but without GSAP, Lenis or any CDN: a canvas, native scroll and CSS. 64 desktop frames (≈ 4.4 MB) and 43 phone frames (≈ 1.5 MB), WebP, loaded only after the page has loaded; first paint is one ≈ 35–70 KB picture. Reduced motion and Save-Data get a static picture and no frame downloads. The page-builder slider and sections stay below it. See `docs/SCROLL-HERO.md`.

### Added (Video to Website skill)
- Vendored the third-party `video-to-website` Claude skill (owner-supplied zip v1.0.1, a single `SKILL.md`, no license file) into `.claude/skills/video-to-website/` after review. Its front matter was adjusted so Claude can load it when asked (the original manual-only flag hid it from the Claude app and cloud sessions). Its README records the zip hash, the review and where it conflicts with Clicksp rules (CDN scripts, GSAP/Lenis dependencies, vanilla HTML stack, frame-sequence weight on mobile, LTR CSS, hardcoded text). No change to the site itself.

### Added (UI/UX Pro Max skill)
- Vendored the third-party `ui-ux-pro-max` Claude skill (MIT, upstream commit `1edeab8`) into `.claude/skills/ui-ux-pro-max/` after a file-by-file review. Only `SKILL.md`, reference docs, CSV data and the stdlib-only offline search scripts are included; the npm installer, other upstream skills, validators, tests and settings files are left out. Its README lists the review, the exclusions and where it conflicts with Clicksp rules (brand colours, no Google Fonts, RTL, motion budget). No change to the site itself.

### Removed (desktop mega menu)
- The desktop categories bar under the header and its «دسته‌بندی محصولات» mega menu panel are gone, at the owner's request. On desktop the three main categories are reached from the large boxes on the home page (and the shop); phones keep the categories sheet in the bottom bar. The rest of the header (shop / about / contact, search, cart, account, language) is unchanged.

### Changed (three main product categories)
- The catalogue restarts from three main categories: «لوازم مصرفی موتور سیکلت» (consumables), «لوازم بدنه موتور سیکلت» (body parts) and «اکسسوری ها» (accessories). They are data, created by the owner on the live site (not seeded); subcategories are added under them from the admin.
- Desktop categories bar: the owner's header links beside the mega menu button are gone; the «دسته‌بندی محصولات» button is now one slim bar across the page width (orange gradient, hover shine and glow, press feedback, chevron turning while open). Owner header links still appear in the phone side menu.
- Category icons: the three main categories get the drop, body and star icons (their names also contain «موتور», which used to pick the engine icon).
- About page: «چه چیزهایی عرضه می‌کنیم» lists the three main categories.

### Changed (Melipayamak API key)
- The Melipayamak setup script asks for the panel's API key at the password prompt and explains errors `-110` (the panel requires an API key instead of the password) and `-111` (server IP not allowed); the adapter logs the same meanings.

### Added (Melipayamak SMS for customer sign-in)
- `SMS_PROVIDER=melipayamak` sends customer sign-in codes with Melipayamak's REST API (`rest.payamak-panel.com`), written from Melipayamak's official REST samples. With `MELIPAYAMAK_BODY_ID` set it uses pattern send (`BaseServiceNumber`, the code is the pattern's `{0}`); without it, simple send from the dedicated line in `MELIPAYAMAK_FROM` with the site's own text. Username and password travel in the POST body only and are never logged; Melipayamak's error codes are written to the log with their meaning, and customers see the existing Persian "could not send the code" message. Send limits and code rules are unchanged.
- `scripts/server/clicksp-set-melipayamak.sh`: sets the Melipayamak values on the server with hidden password input, sends one test code through Melipayamak first and changes nothing if it is refused, then writes `.env`, restarts the app and checks it (restoring the old `.env` if the app does not come back).

### Removed (SMS provider and web push)
- The owner is moving to another SMS provider, so the previous provider is gone from the site: its SMS sign-in adapter and tests, its storefront web-push script, the web-push service worker file at the site root, its Content-Security-Policy exceptions, its environment variables (`.env.example`, Docker Compose) and its docs. The storefront CSP now allows only this origin (plus the Contact page's map frame).
- SMS sending stays behind the generic `SmsSender` adapter (`src/modules/identity/sms/sms-adapter.ts`) with `none` and `console` only, ready for the new provider. Customer phone sign-in shows "not available yet" until one is added; admin sign-in (password and authenticator) is unchanged.
- An `SMS_PROVIDER` value this build does not know (for example a retired provider left in a server `.env`) now turns phone sign-in off instead of stopping the site.

### Changed (desktop top bar sizes)
- The header search box is now the same height as the other top bar items; «فروشگاه», «درباره ما», «تماس با ما», the cart and the account icon are smaller boxes, and the language buttons are about half their previous size.

### Changed (home header, mega menu and categories)
- Desktop top bar: «فروشگاه», «درباره ما», «تماس با ما», the cart, the account icon and each language are now separate bordered boxes with an icon, lifting and turning orange on hover.
- Desktop categories bar: the mega menu button and each owner link (the main categories) are separate boxes with an icon and a hover effect. Inside the mega menu every root category is its own box with its subcategories, an «همه …» link, and a «coming soon» note while it has none.
- Home page: the large block with the big logo, search box and description is no longer shown (its title stays as a hidden page heading). The categories section shows at most the three main categories as large boxes with hover and press effects, the category picture filling the box once uploaded (a branded icon panel until then); side by side on desktop, stacked on phones.
- Phones: the side menu no longer lists links to product categories (they have their own sheet), and the panel is about 30% see-through so the page shows faintly behind it.

### Fixed (Contact page map)
- The Google map on «تماس با ما» stayed blank when the page was opened from a link on another page and appeared only after a refresh. Cause: the browser keeps the Content-Security-Policy of the first page loaded, and only the Contact page's policy allowed Google's map frame. Every page's policy now allows frames from `https://www.google.com/maps/embed` only (no other origin), so the map loads on first open.

### Changed (store navigation)
- Phones: the menu button (side menu from the right in Persian) now holds only «فروشگاه», «درباره ما» and «تماس با ما», each with an icon, plus any other links the owner added to the header menu and the language switcher. Product categories moved out of it.
- Phones: «دسته‌بندی‌ها» in the bottom bar opens a categories sheet rising from the bottom: one card per root category with an icon (the category's own picture when uploaded, otherwise a line icon picked from its name), and categories with subcategories open as an animated accordion (one at a time) showing «همه …» and the subcategories. With no categories yet it shows a note and a link to the shop.
- Desktop: the categories bar under the header holds the product categories mega menu only; owner header links to Shop / About / Contact are no longer repeated there, and the mega menu no longer has its own «همه محصولات» link, since the top bar has «فروشگاه».
### Changed (account address optional, sign-out confirmation)
- «اطلاعات کاربری»: only first and last name are required now. The address (province, city, full address, number, unit, postal code) is optional on the panel; a saved address needs province, city and full address together. Checkout still requires the full delivery address.
- Signing out (header hover menu and the panel's sign-out box, desktop and phone) first asks «آیا مطمئن هستید؟» in a themed box with «خروج» and «انصراف».

### Changed (account panel on phones)
- Phones: the panel menu is a row of three compact boxes (profile, orders, red sign-out) instead of a sideways-scrolling strip; smaller header; plaque and unit side by side with the postal code under them; full-width save button.
- Order rows become cards on phones (number and status, then date, total and a full-width details button).
- The order popup opens as a bottom sheet on phones, its buttons wrap, the invoice's items show as cards instead of a wide table, and the print page uses the full screen width.

### Changed (account profile form)
- «اطلاعات کاربری»: first name, last name, province, city and full address are required (checked in the browser and on the server) and marked with a small brand-orange star; number, unit and postal code are optional. A saved delivery address may now have no postal code (`delivery_addresses.postal_code` nullable; when given it is still 10 digits); checkout still asks for one.

### Added (customer account panel)
- Desktop header: when a customer is signed in, hovering (or focusing) the account icon opens a menu with «پنل کاربری من» and, below a divider, a red «خروج» with hover and press effects. Phones keep the account tab of the bottom bar.
- Account page rebuilt as a panel: boxed menu at the reading start (profile, my orders, red sign-out) and the chosen section beside it, switched in the page without a reload (`#profile` / `#orders` in the address bar).
- «اطلاعات کاربری»: first and last name, read-only mobile number, gender (female / male, new `user_profiles.gender` column with a CHECK) and the delivery address, saved together; the address becomes the customer's default delivery address used at checkout, and the display name follows the first and last name.
- «سفارش‌های من»: one row per order with the number, Tehran date and time (Jalali), status (پرداخت نشده / در انتظار ارسال / ارسال شده, or cancelled / returned) and total, and «مشاهده جزئیات سفارش», which opens a popup with the invoice.
- Invoice (paid orders) or pro-forma (unpaid orders) with a letterhead: logo, store name and the Contact page details (phones, WhatsApp, Instagram, written address; never the map). «چاپ / دانلود PDF» opens `/account/orders/<number>/invoice`, an A4 print page that opens the browser's print window, where it is saved as PDF with the bundled Persian font.

### Changed (login code entry)
- The 6-digit login code (admin/staff two-factor sign-in and set-up, customer SMS code) is now six separate boxes: typing moves to the next box, Backspace on an empty box clears the previous one, pasting or SMS autofill spreads the code, Persian digits are accepted, and the form submits itself once all six digits are in.
- A wrong code shakes the boxes, shows a red ✕ with «رمز ورود اشتباه است» / "The login code is incorrect" under them, clears them and focuses the first box.
- Admin two-factor sign-in: backup codes are entered through a "Use a backup code" link that shows a single field.

### Changed (contact page)
- Contact page rebuilt: phone icon before the title; colored boxes with hover and press effects for phone, WhatsApp (colored logo, wa.me link), Instagram (colored logo, profile link and a server-drawn QR code with round dots, rounded corners and the Instagram logo in the middle) and the address; the Google map is embedded (lazy) beside them over the drawn fallback map, with framed Google Maps, Balad and Neshan buttons underneath.
- Contact settings gain WhatsApp number and Instagram username (Admin › Content › Contact); a migration fills in the store's real details supplied by the owner.

### Added (phone navigation and cart drawer)
- Phones (below `lg`) get an app-style header: the menu button at the reading start (right in Persian) opens a side menu (85% wide, dark backdrop) with product categories as an accordion, Shop / About / Contact, the owner's header links and the language switcher; a search icon opens the search box; the cart icon sits at the reading end.
- Phone-only bottom tab bar: Home, Categories (opens the menu), Shop, Cart (with item count, opens the cart drawer) and Account, with safe-area padding and page bottom padding.
- Cart drawer on every screen size, sliding in from the reading end (left in Persian): opens after "add to cart" and from the cart icons; per-line +/−/remove, subtotal, "View cart" and "Checkout", updated in place through the existing cart server action.

### Fixed (Persian letters)
- Persian text uses plain `ه` everywhere: every `هٔ` / `ۀ` in `messages/fa.json` is now `ه` (e.g. «درباره ما», «قطعه», «صفحه»), owner's request.
- `normalizeForStorage` (used by every content, catalog, settings and checkout save) now also turns `هٔ`, `ۀ` and `ة` into `ه` and Arabic-Indic digits into Persian digits, besides Arabic `ي`/`ك` → `ی`/`ک` (`fixPersianLetters` in `src/lib/persian-text`).
- Stored page-builder, menu and info-page documents are fixed when read (revisions stay immutable).
- Migration `20261129120000_persian_letters` fixes existing text in translation tables, menus, banners, pages, settings and SEO metadata (slugs, keys and codes untouched; ledgers, audit logs, orders and page revisions untouched).

### Changed (deploy and CI)
- GitHub CI no longer runs on pull requests or pushes; it runs only when started by hand from the Actions tab. Merges and server deploys never wait for it (owner's decision). The server deploy script deploys a new `main` commit at once and still rolls back on a failed build or health check.

### Changed (store header)
- New header order (right to left in Persian, mirrored in English): logo and name, search ("نام قطعه یا کد کالا"), Shop, About us, Contact us, cart with a cart icon (and a small account icon), and a smaller language switcher at the far end. The Motorcycles link left the top row (the page is still linked from the home page).
- The bar under the header is now a **mega menu**: "Product categories" opens a panel with every active root category and its active children, read from the catalog (empty-safe: a short note until categories exist), plus the owner's header-menu links. On phones the bar also carries Shop / About / Contact.
- New **shop page** `/fa/shop`, `/en/shop`: every published product, newest first, paginated; listed in the sitemap. Test: `e2e/header.spec.ts`.

### Added (Enamad)
- The Enamad ownership tag `<meta name="enamad" content="763104948">` is in the server-rendered `<head>` of every storefront page (`app/[locale]/layout.tsx`), so Enamad's checker finds it on the home page at `/`, `/fa` and `/en`. Test: `e2e/enamad.spec.ts`.

### Added (Zarinpal online payment)
- **Zarinpal adapter** (`src/modules/payments/adapters/zarinpal.ts`), written from Zarinpal's REST API v4 docs (connectToGateway, sandBox and errorList pages, read 2026-11-29): payment request in Rial (`currency: "IRR"`, the customer's mobile and our reference as metadata), redirect to `/pg/StartPay/<authority>`, return with `Authority` and `Status`, and server-to-server verify for the order's own amount. Codes 100 and 101 are paid; refused codes are recorded as `zarinpal_<code>`; a timeout, an unreachable Zarinpal, code -52 or a success without a reference leave the payment "being checked", never paid. Only Zarinpal's hosts are called, with a 10-second timeout, and the customer may only be sent to Zarinpal's own host.
- **Sandbox mode** (`ZARINPAL_SANDBOX=true`): the same flow on `sandbox.zarinpal.com`; the admin shows the gateway as "Test only", and the provider row records it when switched on. Refused with `APP_ENV=production` (env check at startup, the adapter and the script), because a sandbox payment marks the order paid. An authority from the other mode (sandbox ones start with `S`) is never verified.
- A verify whose result is unknown records a critical `payment.verify_undecided` security event for a manual check (no automatic re-check yet).
- Zarinpal is offered only when `PAYMENT_PROVIDERS` lists it and `ZARINPAL_MERCHANT_ID` is a valid 36-character id from the server environment; a Super Admin then switches it on in Admin > Payments. Docker Compose passes `ZARINPAL_MERCHANT_ID` and `ZARINPAL_SANDBOX` to the app.
- **`scripts/server/clicksp-set-zarinpal.sh`** (installed as `/usr/local/sbin/clicksp-set-zarinpal`): sets sandbox or live mode with the merchant id read hidden in the terminal, checks it with Zarinpal before changing anything, writes `.env`, restarts the app and restores the old settings if it doesn't come back healthy; `--status` and `--off`.
- `rialToApiInteger` in `src/lib/money` for provider APIs that take a JSON integer amount.
- Tests: `src/modules/payments/tests/zarinpal.test.ts` (request body, sandbox hosts, callback parsing, verify codes, unreachable and malformed answers), `tests/integration/payments-zarinpal.test.ts` (paid once for the order's own amount, replayed return, cancel, refused verify, Zarinpal down at start and at verify, wrong authority, Business Admin and Store Staff can't switch it on).

### Added (website: site appearance settings)
- **Site appearance** (Admin > Website > Site appearance, `/admin/settings`, `settings.store`): the owner edits the site name and tagline (Persian and English), a one-line announcement bar above every page (text, optional store path or https link, orange / black / light), a short footer note, links to Instagram, Telegram, WhatsApp, Eitaa, Bale, Rubika, Aparat and YouTube, and the home page's search-engine title and description. Saved as the `store.site` store setting (not seeded). Every field is optional: an empty field keeps the built-in wording from the translation messages, which the form shows as the field's placeholder. Each save is audited (`settings.store.site_updated`).
- Social links are accepted only over https on each network's own hosts; the announcement link follows the menu and banner link rules. Text is plain (control and bidi characters removed) and rendered as text.
- The storefront header, footer, browser title template, description and Open Graph site name use these settings; the footer also shows the phone numbers and email from Contact details, and the social links. The Contact page's structured data uses the saved name.
- Admin > Website > Content opens with "Where do I edit each part of the site?": a card per part of the storefront (home page, slider, menus, site appearance, contact details, information pages, articles) linking to its editor, shown only for the parts the admin may edit. The "Settings" placeholder under System is replaced by Site appearance under Website.
- Tests: unit (parsing, limits, social hosts, announcement link rules, language fallbacks), integration (save, audit with the replaced value, invalid input refused without writing, denied for Store Staff, admins without `settings.store` and customers), E2E (a Business Admin sets the name, announcement, footer note and a social link and visitors see them; the English site keeps its built-in name; turning the bar off removes it; Store Staff get 403).

### Added (sign-in during internet cuts)
- **New backup codes from My account**: admins with two-factor sign-in see how many unused backup codes they have and can make a new set of 10 with a current code from their authenticator app (a backup code is not accepted for this). The old codes stop working; the new ones are shown once with a print button. Audited, and counted against the same 5-wrong-codes lock.
- **Clock-drift record**: a refused authenticator code that would be right about 1 to 10 minutes away records a `mfa.clock_drift` security event with the offset in seconds, so the owner sees in the Audit log that the server's clock needs fixing. The code is still refused like any wrong code and the browser is not told the offset.
- `docs/DEPLOYMENT.md`: what keeps working during an international internet cut, and setting a domestic time server (NTP) so admin codes keep working when `ntp.ubuntu.com` is unreachable.
- Tests: unit (drift found 3 and 5 minutes off, not inside the normal window, not beyond 10 minutes, not for a replayed code), integration (drift refused as a plain wrong code and recorded, a replayed code not counted as drift; renewal shares the 5-wrong-codes lock; new backup codes need a current app code, retire the old ones, are audited, and are refused without two-factor, for customers and for admins without an enrolment).

### Added (website: Contact and About pages)
- **Contact us** (`/fa/contact`, `/en/contact`): store address, phone numbers (tap to call), opening hours, email and a map card with buttons for Google Maps, Neshan and Balad. The map is a drawn picture, so the page never waits on a foreign service; an optional Google embedded map loads only when the visitor presses "Show Google map". `Store` structured data, canonical and hreflang.
- **Contact details editor** (Admin > Website > Content > Contact details, `settings.store`): saved as the `store.contact` store setting (not seeded: empty until the owner fills it in, and the page then says the details are coming). Phone numbers are normalized to digits; map links are accepted only over https from each provider's own hosts, and the embed only from `www.google.com/maps/embed`. Each save is audited (`settings.store.contact_updated`).
- **About us** (`/fa/about`, `/en/about`): hero, four reasons to buy, the store's story, what the store sells and a contact call to action. The story is sample text from the translation messages until the owner writes the About page in Admin > Content, which then replaces it.
- The Contact page's CSP alone allows frames from `https://www.google.com/maps/embed`; Google links must be `maps.app.goo.gl` or a `/maps` page on google.com.
- About and Contact are linked in the header (wider screens) and footer and listed in the sitemap; `/pages/about` and `/pages/contact` redirect to them permanently.
- Tests: unit (contact details parsing, phone normalization, map link and embed checks, CSP), integration (save, show, audit, invalid input, denied for Store Staff, admins without `settings.store` and customers), E2E (admin sets details and the visitor sees them; Google map loads only on request; About page and links).

### Changed (home page slider)
- **The home page header slider always shows.** Before, it rendered nothing while no banner was live (a new store has none), so the home page had no slider. Now three built-in slides in the brand colours (parts search, choose your motorcycle, articles) show until the first banner from `/admin/banners` goes live; they need no picture download, and their text is in the translation messages.
- **Slider redesign** in the style of large retail banner carousels: arrows on tablets and desktops (they wrap around from the last slide to the first), swipe on phones, dots whose active one fills while the slide shows, and a pause/play button. Autoplay stops while the visitor points at, focuses or touches the slider and never runs with reduced motion. Every slide keeps the same box (4:3 on phones, 21:9 on tablets, 3:1 on desktops), so nothing shifts while pictures load; RTL and LTR both scroll the right way.
- Tests: unit (built-in slides: complete Persian and English text, store links only), E2E (slider visible on phones and desktops in both languages, arrows, wrap-around, dots, pause).

### Fixed (deployment)
- The image build no longer pulls the `docker/dockerfile` frontend from Docker Hub (the `# syntax=` line is removed; BuildKit's built-in frontend handles the secret mounts), so it works where Docker Hub is blocked.
- `admin:reset-link` run through the `migrate` service now gets `APP_URL`, so its one-time link points at the real domain instead of `localhost`.
- `docs/DEPLOYMENT.md`: database and Redis passwords are generated as hex (base64's `/` and `+` broke the connection URLs), the Ubuntu package names for Docker, Compose and BuildKit, a swap file for the build on small servers, and getting and renewing the certificate behind a CDN (the CDN keeps its HTTP-to-HTTPS redirect on, and both HTTPS server blocks in `deploy/nginx/clicksp.conf` now answer `/.well-known/acme-challenge/`).

### Added (Phase 10: getting ready to go online)
- **robots.txt and sitemap**: search engines are kept out until `SITE_INDEXING=true` (off by default and on staging). Then `robots.txt` allows the storefront, keeps out admin, preview, account, cart, checkout, sign-in, search and the API, and names `/sitemap.xml`, which lists home, motorcycles, articles, information pages, categories, products and motorcycle models in each language that has its own address (capped at 45,000 entries, categories only when their parents are shown too, rebuilt at most once an hour, empty while indexing is off). `SITE_INDEXING=true` is refused unless `APP_ENV=production`.
- **Production setup**: `deploy/nginx/clicksp.conf` (HTTPS, www redirect, 1 MB request limit except 11 MB on admin pages, client address passed as `X-Real-IP`, rate limit, caching of built assets), `scripts/backup.sh` (database dump plus uploaded files with checksums, keeps 14) and `scripts/restore.sh`, and the going-live steps and owner checklist in `docs/DEPLOYMENT.md`. Docker Compose passes `SITE_INDEXING`, `TRUSTED_IP_HEADER` and `PAYMENT_PROVIDERS` to the app.
- Security review follow-ups: backups default to `/var/backups/clicksp`, refuse a folder inside the repository (and `backups/` is ignored by Git), are written as `.partial` until complete, keep only complete ones with a validated `KEEP`, and can be encrypted with `age` for the off-site copy (the docs require it); restore refuses to run while the app is up and restores in one transaction; nginx rate-limits only pages and API (status 429, not images or built files), uses `listen ... ssl http2` for Ubuntu 24.04's nginx, and sets `X-Forwarded-Host` and `X-Request-Id` itself; the docs show the SSH firewall rule and the exact CDN real-IP setup.
- Tests: unit (the indexing switch, production only), integration (sitemap: published products and shown categories only; a hidden parent hides its child; no private paths), E2E (robots and sitemap closed by default).

### Changed (brand)
- **New logo and brand palette** from the owner: the round Clicksp badge replaces the previous logo everywhere (header, admin, home page, favicon, home-screen icon; a 96 px file for small places so the header stays light), and the colours are now Burnt Orange `#C65A19` (main), Matte Charcoal `#17191C`, Titanium Silver `#E5E3DE` and Off-White `#F7F6F2` (page background). Orange text and orange buttons use `#B85317`, a shade deeper, to keep WCAG AA contrast. The unused horizontal logo is removed.

### Added (Phase 7: page builder)
- **Page builder for the home page** (`/admin/page-builder`, `pagebuilder.edit` and `pagebuilder.publish`: Super Admin only). The home page is a list of sections from a fixed registry: banner slider, welcome section (title, text, logo, search box, colour), motorcycles, categories, newest products, latest articles, text (headings, paragraphs, lists) and a call-to-action box (title, text, button with a store path or https link, colour). Each section can be shown only on some screen sizes (mobile, tablet, desktop) and in one or both languages. Sections are added, edited, moved up or down and removed; every change is saved as the page's single draft, checked whole against the registry. The draft is previewed at `/preview/home` (signed-in builder admins only, not indexed) and published with an optional note; earlier published versions are listed and can be published again as a new version (history is never rewritten). Edits carry the draft they started from, so a second editor's stale change is refused instead of overwriting.
- Documents hold no HTML, styles, class names or scripts: props are length-limited text, numbers in a range, a colour from three tokens and links checked by the same rules as menus. A stored document that fails the check is never rendered (the published one or the default layout is used). Without anything published the home page shows the default layout, the same as before.
- Security review follow-ups: the "started from" token names the draft or, with no draft, the published revision, so a form opened before someone else published is refused; discarding and restoring check it too; the database allows one published revision per page (unique index) and moves a revision only draft → published → superseded, with its publication record fixed; a restored revision records where it came from (shown translated); control and bidi characters are refused in documents themselves and in links; the preview gets the strict per-request CSP; the draft audit entry keeps the edited props and a SHA-256 of the document.
- Admin forms keep what was typed when the server refuses it (they used to clear); after a successful save they show the saved values.
- Every change is audited. Tests: unit (registry refuses unknown types, extra props, `javascript:`/`data:`/protocol-relative links, oversize documents; form reading names the wrong field; typed markup stays text), integration (draft, stale edit refused, publish, second publication, rollback, exactly one published revision, published documents unchangeable, broken stored draft not rendered, Business Admin, Store Staff and customers refused), E2E (the Super Admin adds a box, previews, publishes, a visitor sees it in both languages and the typed markup as text; a Business Admin gets 403 on the builder and the preview).

### Added (Phase 6d: articles, menus and banners)
- **Articles** (`/admin/articles`, `article.manage`; storefront `/blog`): Persian title, address, summary and text, optional English, a cover picture. Text uses the information pages' format (blank line, `## ` heading, `- ` list) and is stored as blocks, never HTML. Draft, published or hidden; the first publication date is kept. Super and Business Admins publish, hide and delete; Store Staff (who hold the permission per category) write drafts only and can't change an article once it is published. An English visitor sees the Persian text, marked, when there is no English, and is sent to the English address when there is one. Deleted articles free their addresses.
- **Menus** (`/admin/menus`, `menu.manage`): up to 6 header links (in their own bar under the header, scrolling sideways on phones) and 12 footer links, each a store path (`/c/...`) or an https address (opens in a new tab); anything else is refused, and the storefront checks the saved menu again before showing it. The footer also links to the articles.
- **Banners and home page slider** (`/admin/banners`, `banner.manage`): a wide picture, an optional phone picture, Persian title (optional English), subtitle, button label, link, order and optional first and last day (Tehran). The home page shows the live banners in a slider: swiped natively (CSS scroll snap), arrows and dots, advancing every 6 seconds unless the visitor prefers reduced motion or touches it; only the first picture loads eagerly. Deleting a banner deletes its pictures.
- Security review follow-ups: `/fa//host` and `..` paths are refused as links (the language prefix is removed before the check); a banner can't link to the bare home page (the database check) and a refused link is a form error, not a crash; unscoped article access goes through the normal permission check and a staff grant naming no category is refused; the audit keeps a fingerprint of each article text.
- Every change is audited. Tests: unit (links, menus, banner dates, article parsing), integration (articles published, hidden, shown again, deleted; English fallback; staff limited to drafts; menus refuse unsafe links, including a document changed behind the service; banners with pictures, scheduling and deletion; Store Staff and customers refused), E2E (a Business Admin adds a banner, publishes an article and adds a header link; a visitor sees them on desktop and phone).

### Added (Phase 6c: accounting)
- **Accounting area** (`/admin/accounting`, Super and Business Admins): overview with setup steps and waiting postings; chart of accounts and posting accounts; financial periods (closing is final and needs a fresh two-factor check); the journal with manual entries and reversals; expenses and other income; reports (profit and loss, trial balance, account ledger). See `docs/ACCOUNTING.md`. The structure still needs review by a qualified Iranian accountant.
- **Automatic postings** from the outbox: a paid order and a completed refund are posted once each, to the accounts the accountant chose. Without a chosen account or an open period the posting waits and is retried; the overview can retry at once.
- Security review follow-ups: a period can't be closed while an automatic posting still waits; discounts post to their own account (so a discount larger than the goods still balances); reading expenses and income needs `accounting.view`; changing a posting account records the previous one; retrying postings and its audit entry happen together; reversing an expense or income entry voids the record; a cut-off ledger says so; the amount's unit is always checked.
- E2E: a Business Admin creates accounts, opens a period, records an expense, opens its journal entry and sees a balanced trial balance.
- Tests: unit (posting lines balance, discounts, missing account stops the posting), integration (setup, automatic postings posted once, waiting until set up, manual entries and reversals, expenses and income, period closing, reports, Store Staff and customers refused, stale two-factor refused).

### Added (Phase 6b: returns and refunds)
- **Customer returns** (on the customer's order page): within 7 days of delivery the customer picks how many units of each line to send back and why. One open request per order; a line is never returned more times than it was ordered (database trigger). The order shows "Return requested" meanwhile.
- **Returns in the admin** (`/admin/returns`, `return.manage`, Super and Business Admins): approve, or reject with a note the customer sees (the order goes back to delivered). When the goods arrive, each line is marked sellable (back on a chosen shelf as a `return` stock movement) or not; the order becomes "Returned" when every unit came back, otherwise "Delivered" again. A received return is closed by its refund, or without one (an exchange).
- **Refunds** (`refund.create`, Super and Business Admins, fresh two-factor check): recorded after paying the customer back by bank transfer or in cash (no gateway can refund until a real gateway adapter exists), from the return screen (the value of the returned units is suggested) or the order screen (for example a paid order that can't be sent). Refunds never add up to more than the order's total (database trigger, order row locked); the form carries a one-time key, so pressing twice records once. A full refund makes the order "Refunded" and releases stock still held for it. Every step is audited; refunds go to the outbox (`refund.completed`) for accounting.
- Tests: unit (return window, quantities left, value of returned units), integration (full flow with stock back on the shelf once under concurrent presses, partial and full returns, rejection, 7-day window, refund of an unsent paid order, idempotent refund under concurrent presses, refunds capped at the order total, Store Staff and customers refused, stale two-factor refused, unpaid orders refused), E2E (checkout flow extended: delivered, customer asks for a return, admin approves, receives and refunds). Security review follow-ups: the 7-day window counts from the first delivery (a rejection or partial return doesn't reopen it), a refund key from another order is refused, the amount is refused if the store's price unit changed while the form was open, customer requests are audited, the customer sees only their own safe view of a return.

### Added (Phase 6: stock transfers and counts)
- **Stock transfers** (`/admin/inventory/transfers`, `inventory.transfer` on the warehouse): a transfer goes draft → on the way → received, or is cancelled. Shipping writes `transfer_out` movements at the source locations (refused when more than is free there, so open orders keep their stock); receiving writes `transfer_in` at the destination; cancelling a shipped transfer puts the stock back. Creating and editing a transfer needs the permission in both warehouses, shipping and cancelling in the source, receiving in the destination. Each step runs in one transaction under a lock on the transfer, so pressing a button twice ships once. Products are added by SKU (any spelling: digits, case and separators don't matter) and must be in the person's categories. Cancelling a transfer already on the way needs the permission in both warehouses. A transfer is one document: people limited to some categories see only those lines and can't act on a transfer holding other products. At most 500 lines per transfer.
- **Stock counts** (`/admin/inventory/counts`, `inventory.count`): a count lists every product with stock in a warehouse or one location; one open count per warehouse (database index). People type what they find, page by page; when a line is saved its expected quantity becomes what the system shows at that moment, so sales during the count aren't counted twice. Products the list doesn't have are added by SKU. Completing a count (`inventory.adjust`, Super and Business Admins) writes `count_gain` / `count_loss` movements for the differences in one transaction; a loss below what open orders hold is refused. Store Staff see only products of their categories. Saving a page again leaves lines whose count didn't change alone, so a difference found earlier is never lost. People who only count don't see the expected quantity (blind count). A count is cancelled by whoever started it or by an admin. Counts are limited to 5,000 lines (count one location at a time beyond that).
- Tests: integration (transfers: ship and receive once under concurrent presses, not more than is free, cancel returns stock, Store Staff limited to their warehouses and categories, customers refused; counts: differences applied with a sale during the count, products added, uncounted lines unchanged, Store Staff can't complete, one open count per warehouse, reserved stock protected), E2E (a Business Admin transfers between two warehouses and counts one). Security review follow-ups: re-saving a page keeps the difference, lines of another count or transfer and out-of-category lines are refused, in-transit cancel by the source alone is refused, an entry racing completion is either applied or refused.

### Added (Phase 6: product import)
- **Product import from CSV** (`/admin/imports`, `import.run`: Super and Business Admins). An admin uploads a UTF-8 CSV ("CSV UTF-8" in Excel, at most 2 MB and 5,000 rows) with the columns `sku, title_fa, title_en, short_fa, short_en, category, brand, price, compare_at_price, warranty_months, part_numbers, status`; a header-only template is at `/templates/products-import.csv`. A background job (`imports-process`, every minute and right after an upload or confirmation) checks every row against the catalog and writes a dry-run report (new, updated, refused rows with the reason) without changing anything. After the admin confirms, the same job applies the valid rows in order through the ordinary product services, acting as the admin who confirmed with their permissions at that moment, so each change is authorized and audited as if made by hand. A known SKU updates its product (empty cells keep current values); a new SKU creates a draft product (or an active one with `status=active`). Re-running a file only updates. The file is kept as a private file, never served by the media route.
- **Information pages are for Super and Business Admins only** (the owner's decision): `content.manage` is no longer held by Store Staff, a migration removes it from level-3 roles, and its highest level is now 2.
- Tests: unit (CSV reading: quotes, line breaks, BOM, non-UTF-8 refused, column checks, row checks), integration (dry run writes nothing; create, update and a second run of the same file; unusable files; cancel; a confirming admin who is disabled stops the import; Store Staff and customers refused; Store Staff refused on information pages), E2E (a Business Admin uploads, reads the report, confirms and the product exists).

### Added (Phase 6: background jobs and search indexing)
- **Background jobs** with pg-boss (12.40, in the app's own database, schema `pgboss`), started with the app (`instrumentation.ts`): outbox delivery every minute, expiring unpaid orders every 5 minutes (checkout still does it as it goes), and a nightly search rebuild. `JOBS_ENABLED=false` turns them off.
- **Outbox delivery** (`src/modules/jobs`): due events are claimed with `FOR UPDATE SKIP LOCKED` under a 5-minute lease, so two runners never take the same event and a runner that dies hands its events back. Only topics with a handler are claimed; failures are retried with a growing delay and parked as `failed` after 10 attempts.
- **Search indexing** (`src/modules/search`): with `MEILISEARCH_HOST` set, the storefront search asks Meilisearch (v1.58) and shows the ranked products from the database; otherwise, or when it doesn't answer within 1.5 s, the database search answers. The index holds public fields only (titles, brand, SKUs and part numbers as written and normalized; no prices, costs or stock) and the engine returns ids only. Typos are forgiven in titles but never in part numbers. A database trigger writes one waiting `search.product_changed` event per changed product; the nightly rebuild fills a fresh index and swaps it in.
- CI runs a Meilisearch service for the search tests.
- Security review fixes: a product change still being saved locks the product's waiting search event, so the runner can't index the old state and lose the change; a runner whose claim was taken over can no longer mark the event; events are delivered in outbox order; a runner that fails to start cleans up and keeps retrying, and `/api/health` reports its state; shutdown is left to Next.js; the first index build no longer delays start-up; Compose takes a scoped Meilisearch key. ADR 0003 records running jobs in the app process.
- Tests: unit (200 in total), integration (230 in total; new suites for outbox delivery: done, retry, parked after the last attempt, one runner per event, lease takeover, late results ignored; search: one waiting event per product, a change in progress held back from the runner, indexing on change, removal on unpublish, part numbers with and without dashes, database fallback when the engine is down).

### Added (Phase 6, content part 1: information pages)
- **Content** (`/admin/content`, `content.manage`): the store's six information pages (about us, contact us, shipping and delivery, returns, terms, privacy). An admin writes each in Persian and optionally English, in plain text where `## ` starts a heading, `- ` a list item and a blank line a paragraph. The server turns the text into structured blocks (never HTML) and validates them; each save publishes a new revision of the page and keeps the older ones; every save is audited.
- The storefront shows a written page at `/pages/<page>` and links the written pages in the footer. An English visitor of a page written only in Persian sees the Persian text with a note, and that URL is not indexed. Pages that haven't been written return 404. Nothing is seeded: the pages exist once the owner writes them.
- Page documents use the page builder's v1 shape (one `richText` section), so Phase 7 can open them without a migration.
- Security review: no material issues. Fixes: writing a soft-deleted page brings it back instead of publishing to a hidden row, and the audit entry records the new revision's id. As in the permission catalogue, `content.manage` belongs to every admin level, Store Staff included.
- Tests: unit (197 in total; parsing, limits, control and bidi characters, markup kept as text), integration (a new information pages suite: revisions, fallback, unknown pages, admins without `content.manage` and customers refused), E2E (an admin writes a page in both languages and a visitor reads it from the footer; typed markup is shown as text).

### Added (Phase 6b, part 7: packing and shipping)
- On the admin order screen, admins with `order.fulfil` take a paid order through its steps: **start packing** (paid → processing), **mark shipped** with the carrier's optional tracking code (processing → shipped) and **mark delivered**. Store Staff can do this only for orders whose stock is all in their warehouses.
- Shipping takes the held stock off the shelves as `sale` movements (each hold is consumed, then the movement is written, with balances locked in checkout's order) and records one shipment per warehouse, with its lines and a tracking event. Every step is audited; shipping and delivery go to the outbox (`order.shipped`, `order.delivered`) for customer messages.
- The customer's order page shows the delivery status and tracking code.
- Security review fixes: shipping refuses (and changes nothing) when the held stock doesn't match the order lines exactly; checkout, release and shipping now lock stock balances in one order (variant, then location), so they can't deadlock; sale movements carry the order number; shipments are read only through authorized order reads.
- Tests: integration (217 in total; a new fulfilment suite: the whole path with stock checked at every step, repeated and concurrent steps refused, stock mismatch refused, Store Staff outside the warehouses refused, unpaid orders refused), the checkout E2E now packs and ships the paid order.

### Added (Phase 6b, part 6: online payment, gateway-ready)
- **Gateway contract** (`src/modules/payments/domain/gateway.ts`, from the iranian-ecommerce skill): initiate, parse callback, verify. Amounts are integer Rial; an adapter converts if its provider counts in Toman. No real provider is connected yet: Zarinpal or Zibal is added from the official docs once the store's merchant and sandbox credentials are supplied (`PAYMENT_PROVIDERS` lists the adapters a server may use; credentials go in `<PREFIX>_*` server variables, never in the database).
- A **test-only gateway** (`fake`) for development and tests "pays" instantly. The environment check refuses it in production.
- **Customers** pay for their own unpaid order from the order page (amount from the database, at most 10 attempts per order). The bank page is opened from script, so the strict `form-action 'self'` policy stays.
- **Callback** `/api/webhooks/payments/<provider>` (GET or POST): the attempt is found by our own reference and checked with the gateway server to server. Only the exact amount counts. One transaction marks the payment succeeded and the order paid, and writes `payment.succeeded` and `order.paid` to the outbox. A replayed or concurrent callback changes nothing. An order that stopped awaiting payment is never verified, so the gateway returns the money. Forged callbacks, amount mismatches and reused references are recorded as security events; every callback is logged.
- **Admin:** `/admin/payments` lists gateways; a Super Admin (with a fresh MFA check) switches them on or off, audited. The order screen shows an order's payments to admins with `order.view_payment`.
- Security review fixes: one payment per order is checked with the bank at a time, and while it is the order can't expire, be cancelled or start another payment; callbacks must carry the gateway's token for the attempt; money that can't be applied is recorded as owed back (`payment.refund_required`); rejected callbacks are limited per IP; the test gateway runs only in development on a local address.
- Tests: unit (190 in total), integration (213 in total, a new payments suite covering payment, replay, two payments at once, decline, wrong amount, forged callbacks, the per-IP limit, cancelled orders, payments in progress and denied access), the checkout E2E now pays through the test gateway.

### Added (Phase 6b, part 5: customer account)
- The account page (`/account`) lets a signed-in customer set their name (used to fill in the recipient at checkout) and manage the delivery addresses saved at checkout: make one the default or remove it. Every change is limited to the customer's own rows; another customer's address id has no effect.
- Tests: integration (204 in total), the checkout E2E now also saves a name and removes the saved address.

### Added (Phase 6b, part 4: orders in the admin)
- **Orders** (`/admin/orders`): every order, newest first, filtered by status; Store Staff see only orders with stock held or taken in their warehouses. The order screen shows the customer and their mobile number, the parts, delivery and total, the address, where the stock is held, and the history (who did what and why).
- Super and Business Admins can **cancel** an order that awaits payment, with a reason: its stock is released, the change is audited and kept in the order's history.
- Security review fixes: Store Staff see an order only when all of its stock is in their warehouses (list and screen agree), and other order numbers look like they don't exist; expiring unpaid orders can never block a checkout and is written to the outbox; releasing stock locks rows in the same order as checkout. What staff see of a customer is documented in docs/RBAC.md.
- Tests: unit (186 in total), integration on PostgreSQL (202 in total), E2E (58 in total, desktop and mobile).

### Added (Phase 6b, part 3: checkout)
- **Shipping** in the admin (`/admin/shipping`, Super and Business Admin): your own delivery methods (post, courier, freight or pickup, with names in both languages and delivery days), zones made of provinces, and each method's price per zone: a base price plus an amount per started kilogram, optionally free above an order amount, optionally for a weight band. Nothing is pre-filled. Every change is audited.
- **Checkout** (`/checkout`) for signed-in customers (a guest is sent to sign in and comes back): delivery address with all 31 provinces, delivery options priced for the province and the parcel's weight, a note, and "remember this address". Placing the order prices everything again on the server, holds the stock for 24 hours (from the highest-priority warehouses first), empties the cart and records the order as awaiting payment. Two customers can never be sold the same last unit, and a double click places one order.
- **Order page** (`/account/orders/<number>`) with the parts, delivery, total and address, and **your orders** on the account page. Customers see only their own orders.
- Payment is not connected yet: the order page says the store will be in touch about paying. An unpaid order is cancelled and its stock given back when its 24-hour hold runs out (checked on every checkout until background jobs arrive), and a customer can have at most two unpaid orders at once.
- Security review fixes: prices, order limits and the delivery price are checked again inside the order's transaction with the parts locked, so a price change at the same moment can't slip through; a remembered address is saved once, at most 10 per customer.
- After signing in, a customer returns to the cart or checkout they came from (only these pages are allowed as return addresses).
- The checkout page gets the per-request nonce Content-Security-Policy.
- Tests: unit (186 in total), integration on PostgreSQL (200 in total), E2E (58 in total, desktop and mobile).

### Added (Phase 6b, part 2: cart)
- **Add to cart** on the product page (quantity within the part's order limits; parts out of stock can't be added) and a **cart page** (`/cart`) to change quantities or remove parts, with the parts total. Prices, limits and stock are read fresh every time, so a price change or a part going out of stock shows at once and is marked on its line. The header shows how many parts are in the cart.
- Guests get a cart too, tied to a random cookie (only its SHA-256 is stored, kept 30 days). Signing in with a mobile number moves the guest cart into the customer's own cart.
- Limits: 30 different parts, 99 of each. Stock is not held for a cart; it will be reserved when an order is placed (next part).
- The cart page gets the per-request nonce Content-Security-Policy.
- Security review fixes: a guest cart is merged exactly once even when two requests race, and nothing is lost if a merge fails; a cart cookie the server didn't issue is replaced; long-expired guest carts are cleaned up as new ones start.
- Tests: unit (182 in total), integration on PostgreSQL (190 in total), E2E (54 in total, desktop and mobile).

### Added (Phase 6b, part 1: storefront browsing)
- **Home** with search, motorcycle brands, top categories and the latest parts. **Category pages** (`/c/<slug>`) with sub-categories, breadcrumbs and every published part below them, 24 per page. **Product pages** (`/p/<slug>`) with photos, price (and the old price when discounted), stock as in stock / only a few left / out of stock, part numbers, warranty and the motorcycles the part is verified to fit. Ordering opens in the next part.
- **Search** (`/search`) by title, SKU or part number, whatever the separators and whether digits are Persian or English. Search pages are not indexed.
- **Motorcycles** (`/motorcycles`): brands and models; a model page lists its years and engine versions and the parts verified to fit, narrowed by year (solar or Gregorian), generation or engine version.
- Only published products (active, with a priced default variant), active categories, brands and motorcycles, public photos and verified fitment are ever shown; costs, notes and stock quantities are never sent to the shop. A Persian address opened under `/en` still finds the page; each page links its other-language address (canonical and hreflang).
- Security review fixes: a category under a switched-off parent is hidden with it; deleted categories and brands, switched-off motorcycle brands and makers, and switched-off variants (their SKUs, part numbers and photos) never show; a badly encoded address is a 404, not an error.
- Tests: unit (180 in total), integration on PostgreSQL (182 in total), E2E (52 in total, desktop and mobile).

### Added (Phase 6, part 2c: inventory)
- **Warehouses** (`/admin/warehouses`, Super and Business Admin): code, name, city, address, phone and priority; each starts with a default storage location `MAIN`, and more locations (shelves, bins) can be added, one of them the default.
- **Warehouses a Store Staff member works in**, ticked on their account screen. Staff see and move stock only there.
- **Stock** on the product screen: on hand, reserved and available per warehouse and location; receive goods (with an optional document number), issue goods (with a note), and for Super and Business Admins adjust up or down with a reason; the last 30 movements with who and when. Stock can never go below zero or below what open orders hold, even when two people record at once.
- **Inventory** (`/admin/inventory`): stock across your warehouses, searchable by SKU.
- Security review fixes: recording a movement also checks the product's categories, the inventory list shows only products in your categories, history shows names but not sign-in usernames, stocked locations and warehouses can't be switched off, and a location switched off mid-entry is refused.
- Tests: unit (180 in total), integration on PostgreSQL (177 in total), E2E (50 in total, desktop and mobile).

### Added (Phase 6, part 2b: motorcycles and fitment)
- **Motorcycles** (`/admin/motorcycles`): makers, brands, models (with type), model years (generations) and engine versions (cc, engine, cooling, fuel system, market). Model years can be typed as solar years (1398) or Gregorian (2019); they are stored Gregorian.
- **Fits these motorcycles** on the product screen: link a part to a whole generation (optionally some years) or to one engine version, with position, quantity, notes and a required source (an existing one or a new one: OEM catalogue, manufacturer document, supplier sheet, physical test, customer report). New links are unverified; Super and Business Admins verify, dispute or reject them. Store Staff link only parts in their categories and can't remove verified links.
- Security review fixes: editing a motorcycle that verified links depend on needs a verifier (Super or Business Admin), so staff can't widen years, rename or move it underneath a verified link; removing a link re-checks its status under a lock; a link to one engine version must lie within that version's years; catalog edits are audited with their previous values.
- Tests: unit (177 in total), integration on PostgreSQL (167 in total), E2E (48 in total, desktop and mobile).

### Added (Phase 6, part 2a: images)
- **Product photos** on the product screen: upload (JPEG, PNG, WebP or AVIF up to 10 MB), descriptions in Persian and English (the product name by default), order, main photo, remove. **Brand logos** and **category pictures** on their screens. Until a picture is added, a neutral placeholder is shown.
- Uploads are checked by their bytes, fully decoded with a pixel limit and re-encoded to WebP in four sizes; location data and anything else hidden in a file is dropped. Files are kept in `MEDIA_STORAGE_DIR` (a Docker volume) and served at `/media/...` only while the image is in use.
- Store Staff manage photos only for products and categories in their area; brand logos need an unscoped upload permission.
- An image file is deleted only when no row anywhere references it (every foreign key to the media table is counted, under a row lock).
- Tests: unit (172 in total), integration on PostgreSQL (159 in total), E2E (46 in total, desktop and mobile).

### Added (Phase 6, part 1: catalog)
- Admin screens for **categories** (tree with Persian and English names and addresses, motorcycle systems, switch off instead of delete), **brands**, and **products**: details in both languages, primary and extra categories, brand, warranty, variants with SKU, size and order limits, prices typed in the store's display unit (Toman by default) and stored as integer Rial, price history with who changed it, cost prices for finance roles only, OEM / manufacturer / alternative part numbers and barcodes (found whatever the separators or digits), and publish / back to draft / archive.
- **Store Staff category scopes**: on a staff member's account screen, a Business or Super Admin picks the categories they work on. A category covers everything below it; a product is in scope only when all its categories are. Staff can't create top-level categories or move categories (moving one changes what other staff can see).
- **Price approvals** (`/admin/approvals`): Store Staff propose prices; admins holding `price.update` approve or reject. An approved change is applied at once and recorded with the request; a request fails instead of overwriting a price that changed after it was made (checked by the write itself). New variants start switched off until they have a price. Staff see and can withdraw their own requests.
- Tests: unit (168 in total), integration on PostgreSQL (154 in total), E2E (46 in total, desktop and mobile).

### Fixed (Phase 6, part 1)
- Two integration tests (order status history, price history) no longer depend on the order of UUIDv7 ids created in the same millisecond.

### Added (Phase 5: administration)
- Redesigned admin panel: navigation grouped by area and filtered by permission, a dashboard listing the admin's areas, plain "coming in a later phase" pages for areas not built yet, and a 403 page for typed URLs. Mobile menu with the language switcher.
- People screens: Super Admins manage every admin, Business Admins manage Store Staff only. Create an account (it gets a one-time "set your password" link, valid 72 hours), edit details, change role, disable or enable, issue a password reset link (30 minutes), reset two-factor, sign the account out everywhere.
- Roles screens (Super Admin): create custom Business Admin or Store Staff level roles, rename or deactivate them, and edit their permissions in a matrix that respects level ceilings and only lets the actor grant what they hold.
- Audit log screen: business actions for Business Admins, every action plus security events for Super Admins.
- My account: change password (signs out other sessions, locked after 5 wrong attempts in 15 minutes), list and sign out sessions.
- Set-password page for invitation and reset links (token in the URL fragment, single use, 20 wrong links per IP per 15 minutes), and a "forgot password" page that explains who can issue a link.
- `pnpm admin:reset-link <username> [--reset-mfa]`: server-side recovery link for any admin, including the last Super Admin.
- Strict nonce-based Content Security Policy on admin, account and login pages; a static policy elsewhere.
- Escalation guards: nobody manages their own account or a role they hold, Business Admins never touch levels 1-2, an account can be given only a role whose permissions the actor holds, and every change needs a fresh two-factor check (reads do not).
- Tests: unit (156 in total), integration on PostgreSQL (141 in total), E2E (42 in total, desktop and mobile).

### Fixed (Phase 5)
- From the independent security review: unused password links are retired when the account's role changes or it is disabled (a staff invite could otherwise be used after a promotion), an account can be given only a role whose permissions the assigning admin holds, and an account can be changed (password link, two-factor reset, role, status) only by an admin who holds every permission it has, and the business audit filter for store settings is anchored.
- Customer SMS sign-in refuses phone numbers that belong to admin accounts.
- The price-history integration test no longer depends on the order of UUIDv7 ids created in the same millisecond.

### Added (Phase 4: authentication and permissions)
- Admin sign-in at `/fa/admin/login` and `/en/admin/login`: username or email + password (Argon2id), then two-factor sign-in with an authenticator app (TOTP). First sign-in shows a QR code and 10 one-time backup codes. Mandatory for Super Admin, Business Admin and Staff with price or money permissions.
- Minimal admin panel at `/admin`: dashboard with the signed-in admin's role and two-factor status, permission-filtered navigation, sign-out. Pages are never indexed.
- `pnpm admin:create-super`: creates the first Super Admin from the server command line (refuses when one exists).
- Customer sign-in at `/login` with an Iranian mobile number and a 6-digit SMS code, creating the customer account on first sign-in; minimal `/account` page with sign-out. Pluggable SMS adapter (`none` by default, `console` for development only); no real provider yet.
- Sessions: hashed tokens, separate admin and customer cookies, rotation after two-factor, 30-minute idle and 12-hour absolute admin limits, revocation at logout or when the admin role is removed.
- `authorize(actor, permission, resource)`: deny-by-default permission engine with category/warehouse scopes, step-up two-factor for sensitive permissions, and a security event for every denial.
- Rate limits for admin sign-in, two-factor codes and SMS codes; login attempts, security events and audit log rows for sign-in, sign-out, enrolment and registration.
- `src/lib/security` (tokens, Argon2id, TOTP, AES-256-GCM), `src/lib/http` (client IP and request id), `AUTH_SECRET` setting.
- Tests: unit (117 in total), integration on PostgreSQL (120 in total, including every permission × every admin level, parallel two-factor guessing and enrolment races), E2E (26 in total, desktop and mobile).
- Fixes from the independent security review: one trusted client-IP header with a shared bucket for unknown IPs, atomic two-factor attempt reservation, per-IP and global SMS-code limits, per-account-and-IP login limits, `__Host-` Secure cookies in production, conditional enrolment, previous session revoked at sign-in, CLI refuses when any Super Admin exists, AES-GCM tag length pinned.
- ADR 0002: own authentication code instead of Better Auth; login and SMS rate limits counted in PostgreSQL.

### Fixed (Phase 4)
- An empty optional variable copied from `.env.example` (for example `S3_ENDPOINT=`) made the server environment invalid; empty values now mean "not set".

### Changed (Phase 4)
- Store header has a "My account" link.
- Three integration tests (audit chain, system roles, movement ledger order) no longer assume the database holds only their own rows or that rows written in the same millisecond are ordered.

### Added (Phase 3: database)
- Full PostgreSQL schema in `prisma/schema/` (137 tables, one file per area): identity, RBAC and audit; catalog (products, variants, prices, attributes, images, documents, OEM and part-number identifiers, relations); motorcycle catalog (manufacturer, make, model, generation, variant, specifications) and verifiable fitment with sources; multi-warehouse inventory; carts, wishlists, orders, returns, refunds, coupons, invoices; payments; double-entry accounting and reconciliation; shipping; content and page builder; system settings, SEO, feature flags, releases and deployments, jobs, imports and exports, outbox, idempotency keys, notifications.
- UUIDv7 primary keys generated by the database (`gen_uuid_v7()`), integer Rial `BIGINT` money with a currency code beside every amount group, per-locale translation tables and slugs.
- SQL integrity rules with integration tests: append-only ledgers, hash-chained audit log with `audit_logs_verify()`, RBAC level ceilings and last-Super-Admin guard, ledger-driven oversell-proof inventory balances and reservations, order state machine with automatic status history, order total checks at commit, frozen order amounts and line snapshots, refund and return limits, immutable final payments and issued invoices, balanced and immutable posted journals with reversals, non-overlapping periods, fitment year and verification rules, category cycle guard, media and link allow-lists.
- Permission catalogue (65 keys) with level ceilings, scopes, MFA flags and default bundles for Super Admin, Business Admin and Store Staff (`src/modules/rbac/domain/permission-catalogue.ts`); required settings with safe defaults (`src/modules/settings/domain/default-settings.ts`).
- Idempotent system seed (`pnpm db:seed`, also run by the Docker migrate job): fa/en locales, IRR, permissions, four system roles, settings. No business data.
- `pnpm test:integration` (82 tests on a real PostgreSQL database, including concurrent-checkout and concurrent-posting tests) and `pnpm db:drift`; both run in CI.
- Security hardening from the independent review (`20261126100300_security_hardening`): immutable permission keys, journal and period row locks, TRUNCATE refused on ledgers and logs, approval state rules, paid orders need a matching succeeded payment, no refunds before payment, stricter relative-link checks, expiring Super Admin grants don't count as the last one.
- Docs: `DATABASE.md`, `ERD.md`, `RBAC.md`, `ACCOUNTING.md` (with the professional-review disclaimer), `SECURITY.md` (including the PII inventory).

### Changed (Phase 3)
- Prisma schema moved from `prisma/schema.prisma` to the multi-file folder `prisma/schema/`; the `partialIndexes` preview feature is enabled.
- Node.js 22.18+ is required (the seed runs TypeScript with Node's built-in type stripping).

### Added (Phase 2: project foundation)
- Claude Code project configuration: `.claude/CLAUDE.md`, 15 project skills, 11 agents, and `pnpm skills:validate`.
- Next.js 16 App Router app with TypeScript strict mode, standalone output and baseline security headers.
- Persian-first localization with next-intl: `/fa` (default, RTL) and `/en` (LTR), language switcher, hreflang alternates, localized not-found page, Jalali/Gregorian date helper.
- Design system foundation: Tailwind CSS 4 tokens from the logo palette, shadcn/ui configuration and Button component, self-hosted Vazirmatn variable font.
- Placeholder home page ("store opening soon") with the brand logo; no products or business data.
- `src/lib/money`: central Rial/Toman currency service (bigint Rial, Toman display, Persian/English digits, separators, rounding modes, percent discounts, exact allocation, input parsing).
- `src/lib/persian-text`: Persian/Arabic letter, digit, half-space and identifier normalization.
- Pure domain helpers with tests: order totals and refund limits (`sales`), balanced journal entries and reversals (`accounting`).
- `src/lib/env` (Zod-validated server environment), `src/lib/db` (Prisma 7 client with the pg driver adapter), `src/lib/logger` (JSON logs).
- Prisma 7 configuration and a baseline migration enabling `pg_trgm`.
- `/api/health` (liveness) and `/api/ready` (database readiness) endpoints.
- Dockerfile (multi-stage, non-root, health check, optional npm mirror and CA for restricted networks) and Docker Compose for PostgreSQL 17, Redis 7, Meilisearch, migrations and the app.
- `.env.example`, GitHub Actions CI (lint, typecheck, unit, migrations, build, E2E, Docker build) and Dependabot.
- Vitest unit tests and Playwright E2E tests (desktop and mobile).
