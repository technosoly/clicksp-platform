/**
 * Environment for integration tests that call application services: they use
 * the app's Prisma client (DATABASE_URL), so point it at the test database.
 */
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.AUTH_SECRET ??= "integration-test-only-secret-0123456789abcdefghijklmnop";
process.env.APP_URL ??= "http://localhost:3000";
process.env.SMS_PROVIDER = "none";
// The stand-in payment gateway (never allowed in production), and Zarinpal in
// sandbox mode with a made-up merchant id (its API is replaced in the tests).
process.env.PAYMENT_PROVIDERS = "fake,zarinpal";
process.env.ZARINPAL_MERCHANT_ID = "0b6f2d1e-3c4a-4d5e-8f90-112233445566";
process.env.ZARINPAL_SANDBOX = "true";
// Uploaded images go to a throwaway folder.
process.env.MEDIA_STORAGE_DIR = `${process.env.TMPDIR ?? "/tmp"}/clicksp-test-media`;
// Search engine tests run when a Meilisearch for tests is given (CI runs one); otherwise the database search answers.
if (process.env.TEST_MEILISEARCH_HOST) {
  process.env.MEILISEARCH_HOST = process.env.TEST_MEILISEARCH_HOST;
  process.env.MEILISEARCH_API_KEY = process.env.TEST_MEILISEARCH_API_KEY ?? "";
} else {
  delete process.env.MEILISEARCH_HOST;
  delete process.env.MEILISEARCH_API_KEY;
}
// The store's channels: made-up bots (the messengers' APIs are replaced in the tests).
process.env.TELEGRAM_BOT_TOKEN = "1111111111:TEST-telegram-token-not-real_0123456";
process.env.TELEGRAM_CHAT_ID = "@clicksp_test";
process.env.BALE_BOT_TOKEN = "2222222222:TEST-bale-token-not-real_01234567890";
process.env.BALE_CHAT_ID = "@clicksp_bale_test";
