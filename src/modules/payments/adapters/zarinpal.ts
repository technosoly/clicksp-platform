import { rialToApiInteger } from "@/lib/money";
import type { GatewayCallback, GatewayVerifyResult, PaymentGatewayAdapter } from "../domain/gateway";

/**
 * Zarinpal payment gateway, REST API v4, written from the official docs
 * (read 2026-11-29):
 * - https://www.zarinpal.com/docs/paymentGateway/connectToGateway.html
 * - https://www.zarinpal.com/docs/paymentGateway/sandBox.html
 * - https://www.zarinpal.com/docs/paymentGateway/errorList.html
 *
 * 1. POST {base}/pg/v4/payment/request.json with merchant_id, amount,
 *    currency, description, callback_url and metadata.mobile; code 100 gives
 *    an authority.
 * 2. The customer goes to {base}/pg/StartPay/{authority}.
 * 3. Zarinpal sends them back to callback_url with ?Authority=...&Status=OK|NOK.
 * 4. Only for Status=OK: POST {base}/pg/v4/payment/verify.json with
 *    merchant_id, amount and authority. Code 100 is paid; 101 is paid and
 *    already verified before. Verify fails (-50) when the amount differs, so
 *    a success means exactly our amount was paid.
 *
 * Amounts are sent in Rial (currency "IRR"), so nothing is converted.
 * Sandbox: same paths on sandbox.zarinpal.com, any UUID as merchant id, no
 * real money moves. Only Zarinpal's own (Iranian) hosts are ever called.
 * Network failures throw: the service then reports a gateway error (start) or
 * leaves the payment "being checked" (verify), never a false success.
 */

export const ZARINPAL_HOSTS = { live: "payment.zarinpal.com", sandbox: "sandbox.zarinpal.com" } as const;

/** Zarinpal merchant ids are 36-character UUIDs. */
export const ZARINPAL_MERCHANT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const AUTHORITY = /^[A-Za-z0-9]{8,64}$/;
const TIMEOUT_MS = 10_000;

export interface ZarinpalOptions {
  merchantId: string;
  sandbox: boolean;
  /** For tests; defaults to the global fetch. */
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** Zarinpal's answer: { data: {...}, errors: [] } on success, { data: [], errors: { code, message } } on failure. */
interface ZarinpalResponse {
  data?: { code?: unknown; message?: unknown; authority?: unknown; ref_id?: unknown; card_pan?: unknown } | unknown[];
  errors?: { code?: unknown; message?: unknown } | unknown[];
}

export class ZarinpalError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ZarinpalError";
  }
}

/** Zarinpal wants a local mobile number (09xxxxxxxxx); we hold E.164. */
function localMobile(mobile: string | undefined): string | undefined {
  return mobile && /^\+989\d{9}$/.test(mobile) ? `0${mobile.slice(3)}` : undefined;
}

function resultOf(body: ZarinpalResponse): { code: number | null; message: string; data: Record<string, unknown> } {
  const data = body.data && !Array.isArray(body.data) ? (body.data as Record<string, unknown>) : {};
  const errors = body.errors && !Array.isArray(body.errors) ? (body.errors as Record<string, unknown>) : {};
  const raw = data.code ?? errors.code;
  const code = typeof raw === "number" && Number.isInteger(raw) ? raw : typeof raw === "string" && /^-?\d+$/.test(raw) ? Number(raw) : null;
  const message = String(data.message ?? errors.message ?? "").slice(0, 200);
  return { code, message, data };
}

export function zarinpalGateway(options: ZarinpalOptions): PaymentGatewayAdapter & { readonly isSandbox: boolean } {
  if (!ZARINPAL_MERCHANT_ID.test(options.merchantId)) throw new ZarinpalError("bad_merchant_id", "The Zarinpal merchant id must be a 36-character UUID");
  const host = options.sandbox ? ZARINPAL_HOSTS.sandbox : ZARINPAL_HOSTS.live;
  const base = `https://${host}`;
  const doFetch = options.fetch ?? fetch;
  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS;

  async function call(path: string, payload: Record<string, unknown>): Promise<ReturnType<typeof resultOf>> {
    let response: Response;
    try {
      response = await doFetch(`${base}${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ merchant_id: options.merchantId, ...payload }),
        signal: AbortSignal.timeout(timeoutMs),
        redirect: "error",
        cache: "no-store",
      });
    } catch (error) {
      // Timeout or no route to Zarinpal: the result is unknown.
      throw new ZarinpalError("unreachable", `Zarinpal did not answer: ${error instanceof Error ? error.name : "error"}`);
    }
    let body: ZarinpalResponse;
    try {
      body = (await response.json()) as ZarinpalResponse;
    } catch {
      throw new ZarinpalError("bad_response", `Zarinpal answered HTTP ${response.status} without JSON`);
    }
    const result = resultOf(body ?? {});
    if (result.code === null) throw new ZarinpalError("bad_response", `Zarinpal answered HTTP ${response.status} without a result code`);
    return result;
  }

  return {
    code: "zarinpal",
    isSandbox: options.sandbox,
    redirectHosts: [host],

    async initiate(input) {
      // Our reference rides on the callback URL; Zarinpal adds Authority and Status.
      const callback = new URL(input.callbackUrl);
      callback.searchParams.set("ref", input.ourReference);
      const mobile = localMobile(input.mobile);
      const result = await call("/pg/v4/payment/request.json", {
        amount: rialToApiInteger(input.amountRial),
        currency: "IRR",
        description: input.description.slice(0, 500),
        callback_url: callback.toString(),
        metadata: { ...(mobile ? { mobile } : {}), order_id: input.ourReference },
      });
      const authority = result.data.authority;
      if (result.code !== 100 || typeof authority !== "string" || !AUTHORITY.test(authority)) {
        throw new ZarinpalError(`zarinpal_${result.code}`, `Zarinpal refused the payment request (${result.code}): ${result.message}`);
      }
      return { providerToken: authority, redirectUrl: `${base}/pg/StartPay/${authority}` };
    },

    async parseCallback(request): Promise<GatewayCallback> {
      const params = new URL(request.url).searchParams;
      const raw = { ref: params.get("ref") ?? "", Authority: params.get("Authority") ?? "", Status: params.get("Status") ?? "" };
      const status = raw.Status === "OK" ? "ok" : raw.Status === "NOK" ? "cancelled" : "unknown";
      return { ourReference: raw.ref, providerToken: AUTHORITY.test(raw.Authority) ? raw.Authority : undefined, status, raw };
    },

    async verify(input): Promise<GatewayVerifyResult> {
      // Sandbox authorities start with "S". One started in the other mode (the
      // mode was switched meanwhile) is left undecided rather than failed here.
      if (input.providerToken.startsWith("S") !== options.sandbox) {
        throw new ZarinpalError("mode_mismatch", `This payment was started in Zarinpal's ${options.sandbox ? "live" : "sandbox"} mode`);
      }
      const result = await call("/pg/v4/payment/verify.json", { amount: rialToApiInteger(input.amountRial), authority: input.providerToken });
      if (result.code === 100 || result.code === 101) {
        const refId = result.data.ref_id;
        const reference = typeof refId === "number" && Number.isSafeInteger(refId) ? String(refId) : typeof refId === "string" && /^\d{1,40}$/.test(refId) ? refId : null;
        // Paid, but without a reference we can't record it: leave it for reconciliation.
        if (!reference) throw new ZarinpalError("no_reference", "Zarinpal verified the payment without a ref_id");
        const pan = typeof result.data.card_pan === "string" && /^[0-9*]{8,32}$/.test(result.data.card_pan) ? result.data.card_pan : undefined;
        return { ok: true, providerReference: reference, maskedCard: pan, paidAmountRial: input.amountRial };
      }
      // -52 is Zarinpal's own unexpected error: the result is unknown, so keep checking later.
      if (result.code === -52) throw new ZarinpalError("zarinpal_-52", `Zarinpal could not verify right now: ${result.message}`);
      return { ok: false, code: `zarinpal_${result.code}`, message: result.message || "Not paid" };
    },
  };
}
