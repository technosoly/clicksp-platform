import "server-only";
import { enabledPaymentAdapters, env, providerSecret } from "@/lib/env";
import type { PaymentGatewayAdapter } from "../domain/gateway";
import { fakeGateway } from "./fake";
import { ZARINPAL_MERCHANT_ID, zarinpalGateway } from "./zarinpal";

/**
 * The gateway adapters this code base has: "fake" (development only) and
 * "zarinpal". Another provider (Zibal, ...) is added here once its adapter is
 * written from the official docs. An adapter is usable only when
 * PAYMENT_PROVIDERS lists it and its settings are present; "fake" never in
 * production.
 */
/**
 * The fake gateway "pays" without money, so it only runs in development on a
 * local address (tests, the developer's machine). A real deployment has a
 * real domain, so a forgotten APP_ENV or a stray PAYMENT_PROVIDERS=fake still
 * can't switch it on.
 */
function fakeAllowed(): boolean {
  const { APP_ENV, APP_URL } = env();
  return APP_ENV === "development" && ["localhost", "127.0.0.1", "[::1]"].includes(new URL(APP_URL).hostname);
}

/**
 * Zarinpal's settings, from the server environment only: <PREFIX>_MERCHANT_ID
 * (a UUID) and <PREFIX>_SANDBOX ("true" sends payments to Zarinpal's sandbox,
 * where no money moves). The prefix is ZARINPAL unless the provider row names
 * another. Null when the merchant id is missing or malformed.
 */
export function zarinpalSettings(prefix: string | null): { merchantId: string; sandbox: boolean } | null {
  const merchantId = providerSecret(prefix ?? "ZARINPAL", "MERCHANT_ID")?.trim();
  if (!merchantId || !ZARINPAL_MERCHANT_ID.test(merchantId)) return null;
  return { merchantId, sandbox: providerSecret(prefix ?? "ZARINPAL", "SANDBOX")?.trim().toLowerCase() === "true" };
}

interface AdapterEntry {
  /** True when this server has what the adapter needs (credentials, environment). */
  ready: () => boolean;
  /** Whether payments through it are tests only (no real money). */
  sandbox: () => boolean;
  create: (config: unknown, credentialsPrefix: string | null) => PaymentGatewayAdapter | null;
}

const ADAPTERS: Record<string, AdapterEntry> = {
  fake: { ready: fakeAllowed, sandbox: () => true, create: (config) => (fakeAllowed() ? fakeGateway(config) : null) },
  zarinpal: {
    ready: () => zarinpalSettings(null) !== null,
    sandbox: () => zarinpalSettings(null)?.sandbox ?? false,
    create: (_config, prefix) => {
      const settings = zarinpalSettings(prefix);
      return settings ? zarinpalGateway(settings) : null;
    },
  },
};

/** Adapter keys this server may use right now (listed in PAYMENT_PROVIDERS and configured). */
export function availableAdapterKeys(): string[] {
  return enabledPaymentAdapters().filter((key) => key in ADAPTERS && ADAPTERS[key]!.ready());
}

/** True when the adapter is in test mode on this server (fake, or Zarinpal's sandbox). */
export function adapterIsSandbox(key: string): boolean {
  return key in ADAPTERS ? ADAPTERS[key]!.sandbox() : false;
}

/** The adapter for a provider row, or null when this server can't use it. */
export function loadAdapter(provider: { adapterKey: string; config: unknown; credentialsEnvPrefix: string | null }): PaymentGatewayAdapter | null {
  if (!availableAdapterKeys().includes(provider.adapterKey)) return null;
  return ADAPTERS[provider.adapterKey]!.create(provider.config, provider.credentialsEnvPrefix);
}
