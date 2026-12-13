# ADR 0006: Posting products to Telegram and Bale

- Status: accepted, pending the owner's review in its pull request
- Date: 2026-12-10

## Context
The owner wants every product she publishes posted to the store's Telegram and Bale channels. CLAUDE.md §4 forbids depending at runtime on services that may be unreachable from Iranian hosting. Telegram is foreign and often filtered from Iranian servers; Bale is Iranian. Both offer the same Bot API.

## Decision
- A new module, `channels`, posts in the background from the outbox (`channels.product_published`, written by `catalog` in the publish transaction, due a minute later; `channels.product_resend` for "Send again"). Publishing never calls a messenger, so the store keeps working when Telegram can't be reached: the dependency is optional and non-blocking.
- One adapter (`adapters/bot-api.ts`) serves both messengers; only the address, token, channel and formatting differ. Tokens and channels live in the server environment only, set by `scripts/server/clicksp-set-channels.sh`.
- `TELEGRAM_API_BASE` lets the owner point Telegram calls at a relay she runs abroad, instead of a proxy setting in the app (Node's `fetch` has no proxy option without an extra dependency).
- Amendment (2026-12-10): the owner has no server abroad, so Telegram can also go through GitHub Actions (`TELEGRAM_VIA=github`). The store sends a `repository_dispatch` with the finished post; the `telegram-post` workflow posts it from GitHub's servers with the bot token and channel in the repository's Actions secrets. The server holds only a fine-grained token for that one repository (Contents: read and write, the least GitHub allows for `repository_dispatch`). The store records such a post as `relayed`; Telegram's answer is visible only in the workflow run. Bale stays direct.
- Amendment (2026-12-13): at the owner's request a post is an album of the product's photos with the product code and one "version: price" line per version, and it follows the product: a trigger on the product's text, version and price tables writes `channels.product_changed`, and the handler edits the post (hash of the text, so only changed posts are edited). Bale can't edit captions, so its text is a separate reply. In GitHub mode the workflow reports the message ids back to a webhook with a per-run one-time token (hash stored), because the store can't learn them otherwise; that needs the store to be reachable from GitHub. Photos are not edited after posting.
- `channel_posts` keeps one row per product and channel, so a product is posted automatically at most once, and a repeated outbox delivery doesn't post again.
- Switching posting on or off and "Send again" need `settings.store` (Super and Business Admin); no new permission key.

## Consequences
- Without a relay, Telegram posts from an Iranian server fail and are shown as failed; Bale posts work.
- A crash between the messenger accepting a post and the app recording it makes the retry post twice (at-least-once delivery). Accepted: rare, visible, and removable by hand in the channel.

## Alternatives
- Posting inside the publish action: rejected, it would make publishing wait for (and fail with) Telegram.
- Tokens in the database, edited in the admin: rejected, secrets stay in the server environment like the payment and SMS credentials.
- An HTTP(S) proxy setting via `undici`'s ProxyAgent: possible later if a relay isn't practical; it adds a dependency.
