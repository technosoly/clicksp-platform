-- Telegram posts can be handed to a GitHub Actions workflow that posts them
-- (TELEGRAM_VIA=github). Such a post is 'relayed': GitHub accepted it, and the
-- messenger's message id is not known here. Only the CHECK changes.
ALTER TABLE "channel_posts" DROP CONSTRAINT "channel_posts_status_check";
ALTER TABLE "channel_posts" ADD CONSTRAINT "channel_posts_status_check" CHECK ("status" IN ('sent', 'failed', 'relayed'));
