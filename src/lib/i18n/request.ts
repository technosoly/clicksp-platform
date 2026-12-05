import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { withOverrides, type Messages } from "@/modules/appearance/domain/messages";
import { shopLook } from "@/modules/appearance/service/appearance";
import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const [messages, look] = await Promise.all([import(`../../../messages/${locale}.json`).then((m) => m.default as Messages), shopLook()]);

  return {
    locale,
    // Wording the Super Admin changed in the page appearance editor (published only) replaces the built-in text.
    messages: withOverrides(messages, look.text, locale),
    timeZone: "Asia/Tehran",
  };
});
