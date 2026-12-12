/**
 * Pages a customer may be sent back to after signing in: the account, cart and
 * checkout, and a product page (to write a review). Anything else goes to the
 * account page (no open redirects: a product path is "/p/" and one slug with
 * no slash, backslash, query, fragment, space or control character).
 */
const AFTER_SIGN_IN = ["/account", "/cart", "/checkout"] as const;
const PRODUCT_PATH = /^\/p\/[^/\\?#\s\u0000-\u001F\u007F]{1,260}$/;
export const afterSignIn = (value: unknown): string =>
  AFTER_SIGN_IN.find((path) => path === value) ?? (typeof value === "string" && PRODUCT_PATH.test(value) && !value.includes("..") ? value : "/account");
