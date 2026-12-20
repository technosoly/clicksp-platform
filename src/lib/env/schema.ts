import { z } from "zod";

/**
 * Server-side environment schema. Values are validated once at startup.
 * Only variables listed here may be read by application code.
 * Optional integrations (SMS, payments, S3, search) stay optional so the
 * site builds and runs without them; each adapter checks its own config.
 */
/** A messenger bot token: the bot's number, a colon, and its secret. */
export const BOT_TOKEN = /^\d{3,20}:[A-Za-z0-9_-]{20,100}$/;
/** A channel: @username, or its numeric id (-100... for Telegram channels). */
export const CHAT_ID = /^(@[A-Za-z][A-Za-z0-9_]{3,63}|-?\d{3,20})$/;

/** A GitHub token (fine-grained github_pat_..., or classic ghp_...). */
export const GITHUB_TOKEN = /^(github_pat_[A-Za-z0-9_]{20,255}|ghp_[A-Za-z0-9]{30,255})$/;
/** owner/name of a GitHub repository. */
export const GITHUB_REPO = /^[A-Za-z0-9-]{1,39}\/[A-Za-z0-9._-]{1,100}$/;

export const serverEnvSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  APP_ENV: z.enum(["development", "staging", "production"]).default("development"),
  APP_URL: z.url().default("http://localhost:3000"),
  // Lets search engines list the store (robots.txt). Off until the owner opens the store.
  SITE_INDEXING: z
    .enum(["true", "false"])
    .default("false")
    .transform((v) => v === "true"),
  LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("info"),

  DATABASE_URL: z
    .string()
    .min(1)
    .refine((v) => v.startsWith("postgres://") || v.startsWith("postgresql://"), {
      message: "DATABASE_URL must be a PostgreSQL connection string",
    }),

  /**
   * Server secret for authentication: encrypts TOTP secrets and keys the OTP
   * hashes. At least 32 characters; generate with `openssl rand -base64 48`.
   * Optional so the storefront builds and runs without it; sign-in refuses to
   * work until it is set, and production refuses to start without it.
   */
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters").optional(),

  /**
   * The one request header the reverse proxy sets to the client IP (used for
   * rate limits and security logs). The proxy must overwrite it.
   */
  TRUSTED_IP_HEADER: z.enum(["x-real-ip", "x-forwarded-for"]).default("x-real-ip"),

  REDIS_URL: z.string().optional(),

  /**
   * Background jobs (outbox delivery, expiring unpaid orders, the nightly
   * search rebuild) run inside the app process. "false" turns them off.
   */
  JOBS_ENABLED: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),

  MEILISEARCH_HOST: z.url().optional(),
  MEILISEARCH_API_KEY: z.string().optional(),

  /**
   * Where uploaded images are kept when no S3-compatible storage is set up
   * (the default: a folder on the server, included in backups). Relative
   * paths are resolved from the app's working directory.
   */
  MEDIA_STORAGE_DIR: z.string().default(".data/media"),

  /**
   * Where the free DB-IP Lite databases (IP to city, IP to ISP) are kept for
   * the admin Visits area. Lookups happen on this server; visitor IPs are
   * never sent anywhere. GEOIP_DOWNLOAD=false stops the monthly download from
   * download.db-ip.com (place the .mmdb files in GEOIP_DIR by hand instead).
   */
  GEOIP_DIR: z.string().default(".data/geoip"),
  GEOIP_DOWNLOAD: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),

  S3_ENDPOINT: z.url().optional(),
  S3_REGION: z.string().optional(),
  S3_BUCKET: z.string().optional(),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),

  // Pluggable providers, chosen later by the owner. "none" keeps them disabled.
  // SMS for customer sign-in (src/modules/identity/sms/sms-adapter.ts).
  // A name this build does not know (e.g. a retired provider still in a
  // server .env) turns phone sign-in off instead of stopping the whole site.
  SMS_PROVIDER: z.enum(["none", "console", "melipayamak"]).default("none").catch("none"),
  // Melipayamak (SMS_PROVIDER=melipayamak): panel username and password, and
  // either the approved pattern's bodyId (text holds {0}) or a dedicated line.
  MELIPAYAMAK_USERNAME: z.string().optional(),
  MELIPAYAMAK_PASSWORD: z.string().optional(),
  MELIPAYAMAK_BODY_ID: z.string().optional(),
  MELIPAYAMAK_FROM: z.string().optional(),
  // Gateway adapters this server may use, comma separated ("fake" only outside production).
  PAYMENT_PROVIDERS: z.string().default(""),

  /**
   * Automatic product posts to the store's channels (src/modules/channels).
   * Each messenger needs a bot token (from its @BotFather bot) and the
   * channel (@username or numeric id); the bot must be an
   * admin of that channel. Without both, that channel is off. Set them on the
   * server with scripts/server/clicksp-set-channels.sh, never in Git or chat.
   * *_API_BASE replaces the messenger's address, e.g. with a relay abroad
   * that forwards to api.telegram.org when the server can't reach it.
   * A value that doesn't fit turns that channel off instead of stopping the site.
   */
  TELEGRAM_BOT_TOKEN: z.string().regex(BOT_TOKEN, "TELEGRAM_BOT_TOKEN does not look like a bot token").optional().catch(undefined),
  TELEGRAM_CHAT_ID: z.string().regex(CHAT_ID, "TELEGRAM_CHAT_ID must be @channelusername or a numeric id").optional().catch(undefined),
  TELEGRAM_API_BASE: z.url({ protocol: /^https$/ }).default("https://api.telegram.org").catch("https://api.telegram.org"),
  /**
   * How Telegram posts leave this server: "direct" calls the Bot API (or the
   * relay in TELEGRAM_API_BASE) with TELEGRAM_BOT_TOKEN; "github" hands each
   * post to a GitHub Actions workflow in GITHUB_DISPATCH_REPO
   * (.github/workflows/telegram-post.yml), which posts it from GitHub's
   * servers with the bot token and channel kept in that repository's
   * secrets. The server then holds only GITHUB_DISPATCH_TOKEN: a
   * fine-grained token for that one repository with "Contents: read and
   * write" (needed to start a repository_dispatch) and nothing else.
   * TELEGRAM_CHAT_ID is optional in "github" mode (shown in the admin only).
   */
  TELEGRAM_VIA: z.enum(["direct", "github"]).default("direct").catch("direct"),
  GITHUB_DISPATCH_TOKEN: z.string().regex(GITHUB_TOKEN, "GITHUB_DISPATCH_TOKEN does not look like a GitHub token").optional().catch(undefined),
  GITHUB_DISPATCH_REPO: z.string().regex(GITHUB_REPO, "GITHUB_DISPATCH_REPO must be owner/name").default("technosoly/clicksp-platform").catch("technosoly/clicksp-platform"),
  BALE_BOT_TOKEN: z.string().regex(BOT_TOKEN, "BALE_BOT_TOKEN does not look like a bot token").optional().catch(undefined),
  BALE_CHAT_ID: z.string().regex(CHAT_ID, "BALE_CHAT_ID must be @channelusername or a numeric id").optional().catch(undefined),
  BALE_API_BASE: z.url({ protocol: /^https$/ }).default("https://tapi.bale.ai").catch("https://tapi.bale.ai"),

  /**
   * Torob's Product API v3 (POST /api/torob/v3/products). Only requests
   * signed by Torob are answered; the token's "aud" must equal this host
   * name. Empty: the host of APP_URL (e.g. clicksp.ir). Set it only when
   * Torob calls the API on another host name (e.g. www.clicksp.ir).
   */
  TOROB_API_AUDIENCE: z
    .string()
    .regex(/^[a-z0-9.-]+(:\d{1,5})?$/i, "TOROB_API_AUDIENCE must be a host name, e.g. clicksp.ir")
    .optional()
    .catch(undefined),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

/** PAYMENT_PROVIDERS: the gateway adapters this server may use, comma separated (e.g. "zarinpal"). */
export function paymentAdapterKeys(value: string): string[] {
  return value
    .split(",")
    .map((v) => v.trim().toLowerCase())
    .filter(Boolean);
}

export function parseServerEnv(source: Record<string, string | undefined>): ServerEnv {
  // An empty value (e.g. `S3_ENDPOINT=` copied from .env.example) means "not set".
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, value]) => value !== ""));
  const result = serverEnvSchema.safeParse(cleaned);
  if (!result.success) {
    // List only the variable names and problems, never the values.
    const problems = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid server environment: ${problems}`);
  }
  if (result.data.APP_ENV === "production" && result.data.SMS_PROVIDER === "console") {
    throw new Error("Invalid server environment: SMS_PROVIDER=console is not allowed in production");
  }
  if (result.data.APP_ENV !== "development" && paymentAdapterKeys(result.data.PAYMENT_PROVIDERS).includes("fake")) {
    throw new Error("Invalid server environment: the fake payment gateway is only allowed in development");
  }
  // Zarinpal's sandbox "pays" without money, so it never runs on the live store.
  if (result.data.APP_ENV === "production" && source.ZARINPAL_SANDBOX?.trim().toLowerCase() === "true") {
    throw new Error("Invalid server environment: ZARINPAL_SANDBOX=true is not allowed with APP_ENV=production");
  }
  if (result.data.SITE_INDEXING && result.data.APP_ENV !== "production") {
    throw new Error("Invalid server environment: SITE_INDEXING=true is only allowed with APP_ENV=production");
  }
  if (result.data.APP_ENV === "production" && !result.data.AUTH_SECRET) {
    throw new Error("Invalid server environment: AUTH_SECRET is required in production");
  }
  return result.data;
}
