# Deployment

One Linux server runs everything with Docker Compose; nginx in front terminates HTTPS. The steps to put the store online are under [Going live](#going-live); what the owner must provide first is listed under [What the owner provides](#what-the-owner-provides).

## Containers

| Service | Image | Notes |
|---|---|---|
| `app` | built from `Dockerfile` (target `runtime`) | Next.js standalone server as non-root user `app`, port 3000, Docker `HEALTHCHECK` on `/api/health` |
| `migrate` | built from `Dockerfile` (target `migrate`) | One-off `prisma migrate deploy`; the app starts only after it succeeds |
| `postgres` | `postgres:17-alpine` | Data in volume `postgres-data` |
| `redis` | `redis:7-alpine` | Password required, AOF persistence |
| `meilisearch` | `getmeili/meilisearch:v1.58.0` | Master key required, analytics off |

All ports bind to `127.0.0.1` only. A reverse proxy (Caddy or nginx) will terminate TLS in production (Phase 10).

**Uploaded images** (Phase 6) are stored on the server's disk in `MEDIA_STORAGE_DIR` (Docker: the `media-data` volume at `/app/.data/media`; with `pnpm start`, set an absolute path, because the standalone server runs from `.next/standalone`). Back this folder up together with the database: the database lists the files, the folder holds them. The app serves them itself at `/media/...` with year-long immutable caching, so a CDN or the reverse proxy can cache them. Image processing uses `sharp` (prebuilt libvips binaries, no build step). An S3-compatible adapter (MinIO is no longer published on Docker Hub; a managed Iranian S3 such as ArvanCloud Object Storage is an option) plugs in behind the same storage interface once the owner picks a provider; the `S3_*` variables are not read yet.

Upload limits and caching to set at the reverse proxy (Phase 10):
- Server Actions accept bodies up to 11 MB (`next.config.ts`) so admins can upload photos; Next.js applies that limit to every Server Action. Cap request bodies at the proxy at 1 MB everywhere except `/fa/admin/*` and `/en/admin/*` (nginx `client_max_body_size`), so anonymous requests can't send large bodies.
- `/media/*` responses are `immutable` for a year. A removed image stops being served by the app at once, but copies already in browsers or a proxy cache stay until they expire; purge the proxy cache when an image must disappear immediately.

## Background jobs and search

- **Jobs** run inside every app process (`instrumentation.ts`), with pg-boss 12.40 (https://pgboss.io) keeping its queue in the same PostgreSQL database, schema `pgboss` (created on first start; include it in backups, as `pg_dump` of the whole database does). pg-boss sends each scheduled job once however many app processes run. Times are Tehran time:
  - `outbox-dispatch`, every minute: hands outbox events to the module that handles their topic. Events no module handles yet wait in `outbox_events`. A failing event is retried with a growing delay (30 s doubling, at most an hour) and after 10 attempts is left as `failed` with its last error, for a person to look at.
  - `orders-expire`, every 5 minutes: releases the stock of unpaid orders whose payment window has passed.
  - `imports-process`, every minute and right after an upload or confirmation: checks uploaded product import files (Excel or CSV) and applies confirmed ones, about 50 seconds per run (a large file carries on in the next run). Uploaded import files are private files under `private/imports/` in the media storage; back them up with the rest of the media.
  - `visits-purge`, 04:15 every night: deletes visit log rows (IPs, browser details, approximate place) older than 90 days.
  - `geoip-update`, every 6 hours: when the DB-IP Lite "IP to City" and "IP to ASN" databases in `GEOIP_DIR` (Compose volume `geoip-data`) are missing or a month old, downloads this month's files from `download.db-ip.com` (about 130 MB, CC BY 4.0). Nothing about visitors is sent; lookups happen on the server. A failed download keeps the old files; without them the Visits area just leaves place and network empty. `GEOIP_DOWNLOAD=false` stops the download (copy `dbip-city-lite.mmdb` and `dbip-asn-lite.mmdb` into the volume by hand instead).
  - `search-rebuild`, 03:30 every night, and once on the first start with a search engine: rebuilds the product index.
  - `JOBS_ENABLED=false` turns the runner off (for example in a one-off maintenance container).
  - If the database isn't reachable when the app starts, the runner keeps retrying (1 minute, doubling to 10 minutes) while the site serves. `/api/health` shows its state in `jobs` (`running`, `starting`, `retrying` or `off`); alert when it isn't `running`.
  - The database role needs permission to create the `pgboss` schema on the first start (see ADR 0003).
- **Search**: set `MEILISEARCH_HOST` and `MEILISEARCH_API_KEY` (server-only) to use Meilisearch v1.58. A database trigger writes a `search.product_changed` outbox event whenever a product, its texts, variants or part numbers change, so the index follows within about a minute. Without Meilisearch, or when it doesn't answer within 1.5 seconds, the storefront searches the database instead, so search never goes down with it. Give the app a scoped key instead of the master key: create it once with the master key (`POST /keys` with `actions` `["search", "documents.add", "documents.delete", "indexes.create", "indexes.get", "indexes.delete", "indexes.swap", "settings.update", "tasks.get"]` and `indexes` `["products", "products_rebuild"]`) and set it as `MEILISEARCH_APP_KEY` for Compose. Run Meilisearch with `MEILI_ENV=production` on a server. Brand names are part of the index; a renamed brand shows its new name in search after the nightly rebuild.

## Authentication settings

- `AUTH_SECRET` (required in production, at least 32 characters): encrypts TOTP secrets and keys SMS-code hashes. Keep it in the server's secret store, back it up with the database, and do not rotate it casually: a new value makes existing two-factor enrolments unreadable (admins must enrol again).
- `SMS_PROVIDER`: `none` (phone sign-in off), `melipayamak`, or `console` (development only, refused in production). An unknown value is treated as `none`.
- **Melipayamak** (`SMS_PROVIDER=melipayamak`, `src/modules/identity/sms/melipayamak.ts`, from Melipayamak's official REST samples, docs at https://www.melipayamak.com/api/): the code is sent with `POST https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber` (pattern send: `username`, `password`, `to=09…`, `text=<code>`, `bodyId`) or, without a pattern, `POST …/SendSMS` from a dedicated line. Server `.env` only (mode 600):
  - `MELIPAYAMAK_USERNAME`, `MELIPAYAMAK_PASSWORD`: the panel's username, and as password the **API key** created in the panel (Melipayamak answers `-110` when the account requires an API key instead of the plain password; `-111` when the server's IP is not allowed); web service (API) access must be on in the panel, and if the panel restricts API access by IP, the server's IP must be allowed. Never put them in Git, chat or email.
  - `MELIPAYAMAK_BODY_ID`: the number of an approved pattern ("ارسال با الگو / خدماتی") whose text has one variable, `{0}`, for the 6-digit code, for example `کد ورود شما به کلیک لوازم یدکی: {0}` and a line saying not to share it. Recommended: pattern messages reach numbers that block advertising SMS. For automatic code reading on Android (WebOTP, see below) the pattern's **last line** must be `@<site host> #{0}`, the host exactly as in `APP_URL` (e.g. `@clicksp.ir #{0}`, not `www.` unless the site is served on `www.`), after a blank line. Example pattern text:
    ```
    کد ورود شما به کلیک لوازم یدکی: {0}
    این کد را در اختیار دیگران قرار ندهید.

    @clicksp.ir #{0}
    ```
    A pattern without that line still works; customers then type the code (or tap the iPhone keyboard suggestion).
  - `MELIPAYAMAK_FROM`: only without a pattern, a dedicated sender line; the text then comes from the site (`CustomerAuth.smsText`), and the site adds the WebOTP line `@<APP_URL host> #<code>` at the end by itself.
  - **Reading the code from the SMS**: on the code step, Chrome on Android asks the customer to allow reading the code from the incoming SMS (WebOTP API, `navigator.credentials.get({ otp: { transport: ["sms"] } })`) and signs in by itself once it is filled. This needs HTTPS and an SMS whose last line is `@<host> #<code>` with the page's exact host. iPhones (Safari) do not support WebOTP; they show the code above the keyboard (`autocomplete="one-time-code"`), one tap fills it and the form signs in.
  - Set them with the script, from your own computer: `ssh -t root@<server> bash /opt/clicksp/scripts/server/clicksp-set-melipayamak.sh`. It asks for the values (password hidden) and your mobile number, sends one test code through Melipayamak and changes nothing if Melipayamak refuses it (the error code is explained, e.g. `0` wrong username/password or API access off, `-4` wrong or unapproved pattern, `2` no credit), then writes `.env` (previous file kept as `.env.bak-melipayamak-<time>`), restarts the app and checks `/api/health`. `--status` shows the values with the password hidden; `--off` turns phone sign-in off.
  - If a value is missing or malformed the store still starts, phone sign-in shows "not available yet", and the app log names the variable (never its value). A refused send is logged as `OTP SMS not sent` with Melipayamak's code and its meaning.
- `TRUSTED_IP_HEADER` (`x-real-ip` default, or `x-forwarded-for`): the reverse proxy must **overwrite** that header with the client address (nginx: `proxy_set_header X-Real-IP $remote_addr;`). With `x-forwarded-for` the app uses the last entry, which the proxy appends. The app uses it for per-IP rate limits and security logs.
- Session cookies are `Secure` with the `__Host-` prefix in production builds, so the site must be served over HTTPS (local `http://localhost` works in Chrome and Firefox).
- First Super Admin: `docker compose --profile app run --rm migrate pnpm admin:create-super` (or `pnpm admin:create-super` on a checkout with `DATABASE_URL`). There is no web sign-up for admins; further admins are invited from the panel.
- Account recovery: `docker compose --profile app run --rm migrate pnpm admin:reset-link --username <name> [--reset-mfa]` prints a one-time link built from `APP_URL`, so set `APP_URL` to the public address. It signs the account out everywhere and is recorded in the audit log.
- `APP_URL` is also used for the password links shown in the admin panel.
- Content-Security-Policy is sent by the app (`proxy.ts`); a reverse proxy must not add a second, conflicting CSP header.

## Endpoints for monitoring
- `GET /api/health`: 200 while the process serves requests.
- `GET /api/ready`: 200 when the database is reachable, 503 otherwise.

## Building in restricted networks
Production servers never run `pnpm install`; images are built in CI and pushed to a registry the server can reach. If an image must be built where npm is blocked or behind a TLS-inspecting proxy:

```bash
docker build \
  --build-arg NPM_REGISTRY=https://<reachable-npm-mirror>/ \
  --secret id=extra_ca,src=/path/to/proxy-ca.pem \
  --target runtime -t clicksp-app .
```

## Payment settings (Zarinpal)

The Zarinpal adapter (`src/modules/payments/adapters/zarinpal.ts`) follows Zarinpal's REST API v4 (https://www.zarinpal.com/docs/paymentGateway/connectToGateway.html, sandbox: https://www.zarinpal.com/docs/paymentGateway/sandBox.html, error codes: https://www.zarinpal.com/docs/paymentGateway/errorList.html). Amounts are sent in Rial (`currency: "IRR"`). Server variables:

- `PAYMENT_PROVIDERS=zarinpal`: the server may use Zarinpal.
- `ZARINPAL_MERCHANT_ID`: the 36-character merchant id from the Zarinpal panel. Without a valid one, Zarinpal is shown in the admin as "Not set up on this server" and can't be switched on.
- `ZARINPAL_SANDBOX`: `true` sends payments to Zarinpal's sandbox (any UUID is accepted as merchant id and no money moves; the admin shows the gateway as "Test only"); `false` is real payments. A sandbox payment marks the order paid, so **sandbox is refused with `APP_ENV=production`** (the app won't start with it, and the script won't set it): use it on a development or staging server. On the live store, test with one small real payment.

Set them only with the server script, never by hand in chat:

1. Install it once (as root, from the repository on the server): `install -m 700 -o root -g root scripts/server/clicksp-set-zarinpal.sh /usr/local/sbin/clicksp-set-zarinpal`.
2. From your own computer: `ssh -t root@<server> /usr/local/sbin/clicksp-set-zarinpal`, choose `1` (sandbox) or `2` (live, paste the merchant id; the input is hidden). The script checks the id with Zarinpal itself (a 10,000 Rial payment request that nobody pays), changes nothing if Zarinpal refuses it (for example `-11` terminal not active yet, `-14` the site's domain is not the one registered for the terminal), then writes `.env` (mode 600, previous file kept as `.env.bak-zarinpal-<time>`), restarts the app and checks `/api/health`, restoring the old `.env` if the app doesn't come back. `--status` shows the mode with the id masked; `--off` takes Zarinpal off the server. `CLICKSP_DIR`, `ENV_FILE` and `RESTART_CMD` override `/opt/clicksp`, its `.env` and `docker compose --profile app up -d app`.
3. In the admin, Payments, a Super Admin presses "Switch on" next to Zarinpal (fresh two-factor check, audited). Customers then see "Pay with Zarinpal" on their unpaid orders.

The terminal registered at Zarinpal must be for the site's domain (`APP_URL`), because Zarinpal checks the callback address. Known gap: a payment left "being checked" (Zarinpal unreachable or its own error -52 while verifying) is not checked again automatically; look for `payment.verify_undecided` security events and settle it by hand with the Zarinpal panel. Zarinpal's minimum and maximum amounts apply (the maximum is 100,000,000 Toman per payment).

## Telegram and Bale channels

Newly published products are posted to the store's Telegram and Bale channels by the `channels` module (`src/modules/channels`), in the background, about a minute after "Publish", as an album of the product's photos (up to 10, as JPEG, in gallery order) with the Persian title, product code (main SKU), description (as plain text with its • and ★ points), prices and a link to the product page (in the text: an album can't carry a button). A product with one version shows "Price:" (with the old price when discounted); a product with several shows one line per version, "model · colour: price".

- Telegram: the text is the caption of the first photo. A caption holds 1024 characters; what doesn't fit (the description first, then the price list) goes in a reply to the album.
- Bale: its Bot API can't edit a caption, so the photos go alone and the whole text follows as a reply, which can be edited.

The post follows the product: when its title, description, versions or prices change, a database trigger (migration `20261213090000_channel_post_edits`) writes a `channels.product_changed` outbox event about 30 seconds later (one per product while waiting), and the job edits the text (Telegram `editMessageCaption`, plus the reply edited, added or deleted; Bale `editMessageText`). Only a post whose text differs is edited. Photos are not changed after posting: use "Send again" for new photos (it posts anew; the old post stays and is no longer edited). An unpublished product's post is left as it is. Each product is posted automatically once per channel; unpublishing and publishing again do not repeat it. Both messengers use the Bot API (Telegram https://core.telegram.org/bots/api, Bale https://docs.bale.ai, both read 2026-12-13); photos are uploaded, so the messengers never need to reach this server. Server variables:

- `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` and `BALE_BOT_TOKEN`, `BALE_CHAT_ID`: the bot's token (from @BotFather in that messenger) and the channel (`@username` or numeric id). The bot must be an admin of the channel with permission to post. Without both values (or with a value that isn't a token or channel), that channel shows "Bot not set up on the server" and can't be switched on.
- `TELEGRAM_VIA` (`direct`, default, or `github`), `GITHUB_DISPATCH_TOKEN`, `GITHUB_DISPATCH_REPO` (default `technosoly/clicksp-platform`): see "Telegram through GitHub" below. In `github` mode the server needs no Telegram token, and `TELEGRAM_CHAT_ID` is optional (display only).
- `TELEGRAM_API_BASE` (default `https://api.telegram.org`) and `BALE_API_BASE` (default `https://tapi.bale.ai`): the messenger's address, https only. Telegram is often filtered from Iranian servers; point `TELEGRAM_API_BASE` at a relay abroad that forwards `/bot<token>/<method>` unchanged to `https://api.telegram.org` (for example nginx `location /bot { proxy_pass https://api.telegram.org; }` on a small VPS outside Iran, over https). The relay sees the bot token, so run it yourself. Bale is an Iranian service and needs no relay.

### Telegram through GitHub (no server abroad)

With `TELEGRAM_VIA=github` the store never calls Telegram. Each post is handed to GitHub (`POST https://api.github.com/repos/<GITHUB_DISPATCH_REPO>/dispatches`, event type `telegram-post`), and the workflow `.github/workflows/telegram-post.yml` posts it from GitHub's servers, usually within a few minutes: it downloads the product photos from the store (`APP_URL/media/...`, so the store must be reachable from abroad; without them the post goes out as text), converts them to JPEG (Pillow, installed in the run from PyPI) and calls `sendMediaGroup` / `sendPhoto` / `sendMessage`. Edits go the same way (`action: "edit"`). After each run the workflow sends the Telegram message ids back to the store, `POST APP_URL/api/webhooks/channels/telegram`, with a one-time token that came with the request (the database keeps only its SHA-256; it works once and is never printed in the public run log). So the store must be reachable over https from GitHub's servers for edits to work. Until the answer comes the product page shows "Handed to GitHub"; then the post counts as sent and later product changes edit it. Edits wait for that answer (up to 30 minutes; after that a lost run is given up and the post is not edited). If Telegram refuses a post, the run fails (it shows under **Actions > Telegram post** and GitHub emails the repository owner) and tells the store, which shows the error on the product page; use "Send again" after fixing the cause. Runs for the same product go one at a time. Each post is handed over once (the same `channel_posts` rule); a workflow run started again by hand posts again.

Setup, once:

1. In Telegram, create the bot with @BotFather and keep its token; add the bot to the channel as an admin allowed to post.
2. In GitHub, repository **Settings > Secrets and variables > Actions > New repository secret**: add `TELEGRAM_BOT_TOKEN` (the bot token) and `TELEGRAM_CHAT_ID` (the channel's `@username`). Optional: open **Actions**, enable workflows if GitHub asks.
3. In GitHub, **Settings (your account) > Developer settings > Personal access tokens > Fine-grained tokens > Generate new token**: name `clicksp-telegram`, an expiry (GitHub asks; renew it before it runs out), **Repository access: Only select repositories** with `technosoly/clicksp-platform`, **Repository permissions: Contents: Read and write** (Metadata: Read-only is added by itself), nothing else. Copy the token (`github_pat_...`). It can start workflows and change files in that one repository, so keep it only on the server.
4. On the server: `ssh -t root@<server> /usr/local/sbin/clicksp-set-channels telegram`, choose `2` (through GitHub), keep the repository, paste the GitHub token (hidden) and optionally the channel's `@username` (shown in the admin only). The script checks the token by sending GitHub a `clicksp-setup-check` event that no workflow listens to, then writes `TELEGRAM_VIA=github`, `GITHUB_DISPATCH_TOKEN`, `GITHUB_DISPATCH_REPO` and removes any `TELEGRAM_BOT_TOKEN` from the server.
5. In the admin, "Telegram & Bale channels", switch Telegram on. It shows "Through GitHub".

The server must reach `api.github.com` (HTTPS). If GitHub is unreachable the post is retried like any other.

### Setting the variables

Set them only with the server script:

1. Install it once (as root, from the repository on the server): `install -m 700 -o root -g root scripts/server/clicksp-set-channels.sh /usr/local/sbin/clicksp-set-channels`.
2. From your own computer: `ssh -t root@<server> /usr/local/sbin/clicksp-set-channels telegram` (or `bale`). Paste the token (hidden input), type the channel, and for Telegram the relay address if needed. The script checks the token (`getMe`) and that the bot sees the channel (`getChat`), changes nothing if either fails, posts nothing, then writes `.env` (mode 600, previous file kept as `.env.bak-<messenger>-<time>`), restarts the app and checks `/api/health`, restoring the old `.env` if the app doesn't come back. `--status` shows what is set with the token masked; `--off` takes the bot off the server.
3. In the admin, "Telegram & Bale channels" (`/admin/channels`, permission `settings.store`: Super and Business Admin), press "Switch on" for each channel (audited). Products published before that are not posted; use "Send again" on a product page to post one.

A messenger that doesn't answer (timeout, 429, 5xx) is tried again by the outbox (30 seconds, doubling, up to 10 attempts); one that refuses the post (400/401/403/404: wrong channel, bot not an admin, bad token) is not, and the error shows on the product page. Edits are retried the same way; a refused edit (for example, the message was deleted in the channel) is noted on the product page. Known gap: if the app stops between the messenger accepting a post and the app recording it, the retry posts it a second time.

## Torob (price comparison)

`POST /api/torob/v3/products` answers Torob's Product API v3 (https://github.com/torob/Torob-Sync/blob/main/product_api_v3.md and the token guide `torob_api_token_guide.md`, read 2026-12-20). Torob calls the store; the store never calls Torob.

- Who may read it: only requests with an `X-Torob-Token` signed by Torob's published Ed25519 key, not expired, and with `aud` equal to `TOROB_API_AUDIENCE` (empty: the host of `APP_URL`). Anything else gets 401 before the database is read. The server clock must be right (see NTP below).
- What it lists: one entry per version (variant) on sale, the same versions the shop sells (active, priced, of a published product). `page_unique` is the version's product code (SKU) exactly as entered in the admin, the same code as the shop's accounting; it is never generated or changed by the feed. `product_group_id` is the product, so a product's colours and models are grouped.
- Price and stock are read live from the database on every request: `current_price` is whole Toman (Rial rounded up, so Torob never shows less than the store charges), `old_price` the price before discount; `availability` is true when at least one unit can be bought now (on hand minus held, active warehouses); otherwise it is false and `current_price` is 0, as Torob asks. The number of units is never sent.
- Each entry has the Persian product page (`APP_URL/fa/p/<slug>`; versions of one product share it), the English title as `subtitle`, the main category, up to 10 photos at 1200 px (the version's own first), the description as one line (500 characters), the warranty and a `spec` with the product code, brand, part numbers, model and colour.
- Forms supported: `page_urls`, `page_uniques` (matched like the admin matches codes: case, spaces and dashes ignored), `page` + `sort` (`date_added_desc`, `date_updated_desc`, `product_id_desc`), and cursor paging (`sort: product_id_desc`, `cursor`). 100 per page. An empty or wrong body gets 400 with `{"error": ...}`.
- Not yet: the product webhook (telling Torob about changes at once), order tracking and the Shop API. A version without a photo is still listed, with no `image_links`; Torob may not show it.

To connect: register the shop in Torob's seller panel, then ask Torob support to read the API at `https://<your domain>/api/torob/v3/products`.

## External network dependencies

| Dependency | Needed when | Reachability from Iranian hosting | Alternative |
|---|---|---|---|
| npm registry | build only | may be blocked or throttled | build in CI, or an npm mirror via `NPM_REGISTRY` |
| Docker Hub (`node`, `postgres`, `redis`, `getmeili/meilisearch`) | build / first pull | often blocked or rate-limited | mirror images to a reachable registry (ArvanCloud Container Registry or self-hosted) |
| GitHub (source, Actions) | development and CI | can be restricted | keep a mirror of the repository |
| Fonts | never at runtime | n/a | Vazirmatn and the emoji font (`public/fonts/clicksp-emoji.woff2`) are bundled in the build |
| Zarinpal payment API (`payment.zarinpal.com`, or `sandbox.zarinpal.com` in sandbox mode, HTTPS) | online payment, when `PAYMENT_PROVIDERS` contains `zarinpal` and `ZARINPAL_MERCHANT_ID` is set | Iranian gateway, reachable on the domestic network; the server calls it (request and verify, 10-second timeout) and the customer's browser goes to `…/pg/StartPay/<authority>` and back to `/api/webhooks/payments/zarinpal` | if Zarinpal can't be reached when the customer presses pay, they see "online payment is not available right now" and the order stays awaiting payment (24-hour hold). If it can't be reached while checking a returned payment, the payment stays "being checked" and is never marked paid without Zarinpal's confirmation; a critical `payment.verify_undecided` security event names the order, and someone must look it up in the Zarinpal panel (there is no automatic re-check yet, and the customer may have paid). `fake` is for development and tests only and is refused in production |
| Melipayamak SMS API (`rest.payamak-panel.com`, HTTPS) | customer phone sign-in, when `SMS_PROVIDER=melipayamak` | Iranian provider, reachable from Iranian hosting; the server must be allowed outbound HTTPS to it | `SMS_PROVIDER=none`: phone sign-in is off, the rest of the store works. Requests time out after 8 seconds and are not retried automatically; a timeout can still mean the SMS arrives, and if the customer asks again the new code replaces the old one |
| Telegram Bot API (`api.telegram.org`, HTTPS, or the relay in `TELEGRAM_API_BASE`) | posting published products to the Telegram channel, when `TELEGRAM_BOT_TOKEN` and `TELEGRAM_CHAT_ID` are set and auto-posting is on | foreign; often filtered from Iranian servers and unreachable when international internet is cut | a relay abroad (`TELEGRAM_API_BASE`); without one, posts fail and are retried, then shown as failed on the product page; publishing and the store are never affected |
| GitHub API (`api.github.com`, HTTPS) and GitHub Actions | Telegram posts and edits when `TELEGRAM_VIA=github`; the workflow on GitHub's servers then reaches `api.telegram.org`, PyPI (Pillow), the store's `/media/` photos and the store's `/api/webhooks/channels/telegram` | GitHub can be restricted from Iran and is cut with the international internet | posts are retried while GitHub is unreachable; the store and publishing are never affected; Bale posts are independent |
| Bale Bot API (`tapi.bale.ai`, HTTPS) | posting published products to the Bale channel, when `BALE_BOT_TOKEN` and `BALE_CHAT_ID` are set and auto-posting is on | Iranian service, reachable on the domestic network | none needed; if unreachable, posts are retried and then shown as failed |
| Torob (calls in to `/api/torob/v3/products`) | only when Torob reads the product list | Iranian service, reachable on the domestic network | none needed: the store never calls Torob; if Torob can't reach the store, its listing goes stale |
| Authenticator apps | admins' phones only | offline (TOTP needs no network) | any RFC 6238 app |
| Time server (NTP) for the server clock | always (admin two-factor codes need the clock right to about 30 seconds) | Ubuntu's default `ntp.ubuntu.com` is abroad | the hosting provider's NTP server, see "If the international internet is cut" |
| Google Maps embed (`www.google.com/maps/embed`) | visitor's browser only, and only after they press "Show Google map" on the Contact page, when an admin has pasted an embed code | may be unreachable when international internet is cut | the Contact page draws its own map picture and shows the phones and the map-app links (the address is in the footer) (Google Maps, Neshan, Balad) without loading anything from another site; every page's CSP allows frames from `https://www.google.com/maps/embed` (and no other origin), because a link to the Contact page navigates on the client and the browser keeps the first page's policy |
| Addresses used in the page builder's custom code (HTML / custom code elements, site-wide custom code) | only if the Super Admin adds code that loads from another site; it runs in an isolated frame (ADR 0005) | depends on the address the Super Admin chose | none needed: without it the rest of the page works; prefer code that loads nothing from abroad |
| DB-IP Lite databases (`download.db-ip.com`, HTTPS) | the `geoip-update` job, at most once a month when it succeeds | foreign site; may be unreachable or slow | the Visits area works without them (place and network stay empty); copy the `.mmdb` files into the `geoip-data` volume by hand, or set `GEOIP_DOWNLOAD=false` |
| Google Fonts, CDNs, foreign SaaS | not used | n/a | n/a |

The running app has **no** runtime dependency on foreign services (the server's clock needs a reachable time server, see below; the monthly DB-IP download is optional).

## If the international internet is cut

During a shutdown of international traffic, the Iranian (domestic) network usually keeps working. The running store needs nothing from abroad, so it keeps working for visitors inside Iran **as long as the server, its DNS and its CDN are Iranian** (a server or CDN abroad becomes unreachable).

| What | During an international cut |
|---|---|
| Store pages, cart, search | work (fonts, images and scripts are served by the app itself) |
| Admin sign-in: password + authenticator app code | works: the app computes codes on the phone without internet, and the QR code is made on the server |
| Admin sign-in with a backup code | works (each code once); new codes in **My account > Backup codes** with a current app code |
| Admin lost phone and backup codes | a Super Admin removes their authenticator (People > Admins); the owner of the only Super Admin account runs `pnpm admin:reset-link --username <name> --reset-mfa` over SSH (SSH to an Iranian server works on the domestic network) |
| Customer sign-in by SMS code | works while Melipayamak (an Iranian provider) is reachable from the server; signed-in customers stay signed in (14 days idle, 30 days absolute) |
| Online payment | Iranian gateways, reachable on the domestic network |
| Posting products to the Telegram channel | stops (unless a relay inside Iran can still reach Telegram); Bale posts keep working; "Send again" on a product page posts it once the connection is back |
| Deploys from GitHub Actions, `git pull`, npm and Docker Hub | stop; the running site is not affected, deploy again when the connection is back |

**Server clock.** Authenticator codes change every 30 seconds, and the server accepts the current code and one step either side, so the server's clock must be right to within about 30 seconds. Ubuntu sets its clock from `ntp.ubuntu.com`, which is abroad: during a long cut the clock slowly drifts and admin codes start failing. Set a domestic time server before going live:

1. Ask the hosting provider for its NTP server address (most Iranian data centres run one).
2. In `/etc/systemd/timesyncd.conf`, under `[Time]`: `NTP=<provider's NTP server>` and `FallbackNTP=ir.pool.ntp.org ntp.ubuntu.com` (`ir.pool.ntp.org` is the NTP Pool's Iran zone; its name may not resolve during a cut, which is why the provider's server comes first), then `sudo systemctl restart systemd-timesyncd`.
3. Check with `timedatectl`: `System clock synchronized: yes`. `timedatectl timesync-status` names the server in use.

When an admin enters a code that would be right a little later or earlier (about 1 to 10 minutes either side), the sign-in is refused like any wrong code (the form only says to check the phone's clock), and a `mfa.clock_drift` security event records the offset in seconds: look for it in the Audit log when admins report that correct codes are refused. If the admin's phone is set to automatic time, the server clock is the one to fix: with no time server reachable, set it by hand from a correct clock (in UTC), `sudo timedatectl set-ntp false && sudo date -u -s "YYYY-MM-DD HH:MM:SS" && sudo timedatectl set-ntp true`. Backup codes do not depend on the clock and keep working meanwhile.

## What the owner provides

Nothing below is needed to build or run the store locally; all of it is needed to open it to customers.

| Item | Why | Where it goes |
|---|---|---|
| A Linux VPS (Ubuntu 24.04 LTS, 4 GB RAM, 2 vCPU, 60 GB SSD is comfortable) at an Iranian provider | the store, its database and search | SSH access for whoever deploys |
| A domain (`.ir` via IRNIC, or `.com`) with DNS `A` records for `@` and `www` pointing at the server | the address customers type | the domain's DNS panel |
| A Melipayamak account with credit, web service access on, and an approved pattern whose text holds `{0}` | customer sign-in by phone code | `MELIPAYAMAK_USERNAME`, `MELIPAYAMAK_PASSWORD` and `MELIPAYAMAK_BODY_ID` in the server `.env` only, with `SMS_PROVIDER=melipayamak`, set with `clicksp-set-melipayamak.sh` |
| A Zarinpal merchant account (terminal) for the store's domain, approved by Zarinpal | online payment | the 36-character merchant id, set on the server with `clicksp-set-zarinpal` only (see Payment settings), never in chat, email or Git |
| Enamad (e-Namad) and, if wanted, the Samandehi badge | Iranian gateways require Enamad for a live merchant | added to the footer once issued |

## Going live

1. **Server**: install Docker Engine with the Compose and BuildKit plugins and nginx from the distribution's packages (Ubuntu 24.04: `apt install docker.io docker-compose-v2 docker-buildx nginx certbot`; Docker's own apt repository is often unreachable from Iran). The image build needs about 3 GB of memory, so add a swap file on a server with 4 GB or less; open only SSH (from your own address) and the web ports: `ufw allow from <your-ip> to any port 22 proto tcp`, `ufw allow 80,443/tcp`, then `ufw enable` (add the SSH rule first, or you lock yourself out). Mirror the images listed under External network dependencies if Docker Hub is blocked.
2. **Code and settings**: clone the repository (or copy a release) to `/opt/clicksp`, copy `.env.example` to `.env` (mode 600) and set at least:
   - `APP_ENV=production`, `APP_URL=https://<domain>`, `MEILI_ENV=production`
   - fresh random values: `openssl rand -base64 48` for `AUTH_SECRET`, and `openssl rand -hex 32` for `POSTGRES_PASSWORD`, `REDIS_PASSWORD` and `MEILI_MASTER_KEY` (the two passwords go inside connection URLs, where the `/` and `+` of base64 would break them)
   - `SITE_INDEXING=false` until the store is ready to be found
   - `PAYMENT_PROVIDERS=zarinpal`, `ZARINPAL_MERCHANT_ID` and `ZARINPAL_SANDBOX` for online payment, set with `clicksp-set-zarinpal` (see Payment settings; never `fake` in production, the app refuses it).
   - `SMS_PROVIDER=melipayamak` and the `MELIPAYAMAK_*` values for customer phone sign-in, set with `clicksp-set-melipayamak.sh` (see Authentication settings).
3. **Start**: `docker compose --profile app up -d --build` (or pull images built in CI). The `migrate` service applies migrations and the system seed before the app starts. Check `curl -s http://127.0.0.1:3000/api/ready`.
4. **HTTPS**: copy `deploy/nginx/clicksp.conf` to `/etc/nginx/sites-available/clicksp`, replace `example.ir`, enable it, and get a certificate with certbot (`certbot certonly --webroot -w /var/www/certbot -d <domain> -d www.<domain>`; on the first run, comment out the 443 server blocks until the certificate exists). `systemctl reload nginx`. Renewal runs from certbot's timer. If Let's Encrypt is unreachable from the server, use a certificate from the hosting provider. Behind a CDN: keep the CDN's own HTTP-to-HTTPS redirect **on** (when the CDN reaches the server only over HTTPS, nginx's port-80 redirect never runs, so without it visitors could be served over plain HTTP). Let's Encrypt follows that redirect, and both HTTPS server blocks answer `/.well-known/acme-challenge/`, so issuing and renewing work through the CDN. For the first certificate, let the CDN reach the server over HTTP (nginx with only a port-80 block for the challenge); once the certificate exists, switch the CDN to HTTPS towards the server in a mode that verifies the server's certificate. Don't turn the CDN proxy off to get a certificate: that publishes the server's address in DNS history. Behind a CDN that terminates TLS (for example ArvanCloud), nginx sees the CDN's address, so tell it which header carries the visitor's address and trust that header only from the CDN: `set_real_ip_from <each CDN range>;`, `real_ip_header <the CDN's client-IP header>;`, `real_ip_recursive on;` in the server block (keep `proxy_set_header X-Real-IP $remote_addr;`, which is then the visitor), and allow ports 80 and 443 only from the CDN's ranges in the firewall. Without this, every visitor shares one address and one sign-in rate limit.
5. **First Super Admin**: `docker compose --profile app run --rm migrate pnpm admin:create-super`, sign in at `https://<domain>/fa/admin`, enrol two-factor, then invite the Business Admin and staff from the panel.
6. **Search key**: create the scoped Meilisearch key (see Background jobs and search), set `MEILISEARCH_APP_KEY`, restart the app.
7. **Backups**: `scripts/backup.sh /var/backups/clicksp` writes a database dump (custom format, includes the job queue) and an archive of uploaded files with checksums, keeping the newest 14 (`KEEP`). It refuses a folder inside the repository, writes into `<name>.partial` and renames it only when complete, and keeps only complete backups. Run it daily from root's crontab (`30 2 * * * cd /opt/clicksp && BACKUP_AGE_RECIPIENT=age1... scripts/backup.sh /var/backups/clicksp || <alert>`). The backups hold customer, order and account data: **only encrypted copies leave the server**. Install `age`, keep its private key offline (not on the server), set `BACKUP_AGE_RECIPIENT` to the public key, and copy only the `*.age` files and `SHA256SUMS` to storage at another provider each day. Keep `.env` (above all `AUTH_SECRET`) in a separate password manager or secret store, not with the backups: without it, two-factor enrolments can't be read.
8. **Restore drill** (before opening, then every few months): on a spare server or a copy, decrypt the files if needed (`age -d -i <key> -o database.dump database.dump.age`, the same for `media.tar.gz`), then `docker compose --profile app stop app && scripts/restore.sh <backup-folder> --yes && docker compose --profile app up -d app` (the script refuses to run while the app is up, checks the checksums first and restores the database in one transaction), then sign in and open a product and an order. The database part was rehearsed on a development copy: a custom-format `pg_dump` restored with `pg_restore` into an empty database brought back every table, trigger and the job queue with the same row counts. The Docker parts of both scripts still need their first run on the real server.
9. **Open the store**: replace the placeholder pictures and test data, add real products, check prices and stock, place one real order with the live gateway and refund it, then set `SITE_INDEXING=true` (accepted only with `APP_ENV=production`) and restart. `robots.txt` then allows the storefront (not admin, preview, account, cart, checkout, sign-in, search or the API) and names `/sitemap.xml`, which lists home, motorcycles, articles, information pages, categories (only those whose parents are shown too), products and motorcycle models in each language that has its own address; it is rebuilt at most once an hour, and is empty while indexing is off. Submit the sitemap in Google Search Console.
10. **Monitoring**: watch `/api/ready` (database) and `/api/health` (`jobs` must be `running`) from an uptime checker, and the admin overview's waiting and failed background tasks.
