import { describe, expect, it } from "vitest";
import { isAllowedRedirect } from "../domain/gateway";
import { zarinpalGateway, ZarinpalError } from "../adapters/zarinpal";

const MERCHANT = "1344b5d4-0048-11e8-94db-005056a205be";
const CALLBACK = "https://clicksp.example/api/webhooks/payments/zarinpal";

interface Call {
  url: string;
  body: Record<string, unknown>;
  init: RequestInit;
}

/** A stand-in for Zarinpal's API that answers each call with the next reply. */
function fakeZarinpal(...replies: (unknown | Error | { status: number; text: string })[]) {
  const calls: Call[] = [];
  const fetch = (async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)), init: init! });
    const reply = replies.shift();
    if (reply instanceof Error) throw reply;
    if (reply && typeof reply === "object" && "text" in reply) {
      const raw = reply as unknown as { status: number; text: string };
      return new Response(raw.text, { status: raw.status });
    }
    return Response.json(reply);
  }) as typeof globalThis.fetch;
  return { calls, fetch };
}

const requested = (authority = "A0000000000000000000000000000wwOGYpd") => ({ data: { code: 100, message: "Success", authority, fee_type: "Merchant", fee: 100 }, errors: [] });
const verified = (code = 100) => ({ data: { code, message: "Verified", card_hash: "1EBE", card_pan: "502229******5995", ref_id: 201, fee_type: "Merchant", fee: 0 }, errors: [] });
const refused = (code: number, message = "error") => ({ data: [], errors: { code, message, validations: [] } });

describe("the Zarinpal adapter", () => {
  it("asks for a payment in Rial and sends the customer to StartPay", async () => {
    const api = fakeZarinpal(requested());
    const gateway = zarinpalGateway({ merchantId: MERCHANT, sandbox: false, fetch: api.fetch });
    const started = await gateway.initiate({ amountRial: 1_250_000n, ourReference: "pay_12_abcdef0123456789", callbackUrl: CALLBACK, description: "Clicksp #12", mobile: "+989121234567" });

    expect(api.calls).toHaveLength(1);
    expect(api.calls[0]!.url).toBe("https://payment.zarinpal.com/pg/v4/payment/request.json");
    expect(api.calls[0]!.init.method).toBe("POST");
    expect(api.calls[0]!.body).toEqual({
      merchant_id: MERCHANT,
      amount: 1_250_000,
      currency: "IRR",
      description: "Clicksp #12",
      callback_url: `${CALLBACK}?ref=pay_12_abcdef0123456789`,
      metadata: { mobile: "09121234567", order_id: "pay_12_abcdef0123456789" },
    });
    expect(started).toEqual({ providerToken: "A0000000000000000000000000000wwOGYpd", redirectUrl: "https://payment.zarinpal.com/pg/StartPay/A0000000000000000000000000000wwOGYpd" });
    expect(isAllowedRedirect(started.redirectUrl, gateway.redirectHosts, "https://clicksp.example")).toBe(true);
  });

  it("uses Zarinpal's sandbox when asked", async () => {
    const api = fakeZarinpal(requested("S0000000000000000000000000000wwOGYpd"));
    const gateway = zarinpalGateway({ merchantId: MERCHANT, sandbox: true, fetch: api.fetch });
    const started = await gateway.initiate({ amountRial: 100_000n, ourReference: "pay_1_abcdef12", callbackUrl: CALLBACK, description: "x" });
    expect(api.calls[0]!.url).toBe("https://sandbox.zarinpal.com/pg/v4/payment/request.json");
    expect(started.redirectUrl).toBe("https://sandbox.zarinpal.com/pg/StartPay/S0000000000000000000000000000wwOGYpd");
    expect(gateway.redirectHosts).toEqual(["sandbox.zarinpal.com"]);
    // No mobile in a form Zarinpal takes: none is sent.
    expect(api.calls[0]!.body.metadata).toEqual({ order_id: "pay_1_abcdef12" });
  });

  it("throws when Zarinpal refuses the request, can't be reached or answers nonsense", async () => {
    const input = { amountRial: 100_000n, ourReference: "pay_1_abcdef12", callbackUrl: CALLBACK, description: "x" };
    const refusing = zarinpalGateway({ merchantId: MERCHANT, sandbox: false, fetch: fakeZarinpal(refused(-11, "Terminal is not active")).fetch });
    await expect(refusing.initiate(input)).rejects.toMatchObject({ code: "zarinpal_-11" });
    const down = zarinpalGateway({ merchantId: MERCHANT, sandbox: false, fetch: fakeZarinpal(new TypeError("fetch failed")).fetch });
    await expect(down.initiate(input)).rejects.toMatchObject({ code: "unreachable" });
    const html = zarinpalGateway({ merchantId: MERCHANT, sandbox: false, fetch: fakeZarinpal({ status: 502, text: "<html>Bad gateway</html>" }).fetch });
    await expect(html.initiate(input)).rejects.toMatchObject({ code: "bad_response" });
    // A "success" without a usable authority is not trusted.
    const odd = zarinpalGateway({ merchantId: MERCHANT, sandbox: false, fetch: fakeZarinpal({ data: { code: 100, authority: "../evil" }, errors: [] }).fetch });
    await expect(odd.initiate(input)).rejects.toBeInstanceOf(ZarinpalError);
    // Money that isn't a positive amount never leaves.
    await expect(refusing.initiate({ ...input, amountRial: 0n })).rejects.toThrow();
  });

  it("reads the customer's return: OK, NOK or something else", async () => {
    const gateway = zarinpalGateway({ merchantId: MERCHANT, sandbox: false, fetch: fakeZarinpal().fetch });
    const back = (query: string) => gateway.parseCallback(new Request(`${CALLBACK}?${query}`));
    expect(await back("ref=pay_1_abcdef12&Authority=A0000000000000000000000000000wwOGYpd&Status=OK")).toEqual({
      ourReference: "pay_1_abcdef12",
      providerToken: "A0000000000000000000000000000wwOGYpd",
      status: "ok",
      raw: { ref: "pay_1_abcdef12", Authority: "A0000000000000000000000000000wwOGYpd", Status: "OK" },
    });
    expect((await back("ref=pay_1_abcdef12&Authority=A0000000000000000000000000000wwOGYpd&Status=NOK")).status).toBe("cancelled");
    expect((await back("ref=pay_1_abcdef12&Authority=A0000000000000000000000000000wwOGYpd&Status=maybe")).status).toBe("unknown");
    expect((await back("ref=pay_1_abcdef12&Authority=<script>&Status=OK")).providerToken).toBeUndefined();
  });

  it("verifies the exact amount: 100 and 101 are paid", async () => {
    for (const code of [100, 101]) {
      const api = fakeZarinpal(verified(code));
      const gateway = zarinpalGateway({ merchantId: MERCHANT, sandbox: false, fetch: api.fetch });
      expect(await gateway.verify({ amountRial: 1_250_000n, providerToken: "A0000000000000000000000000000wwOGYpd" })).toEqual({ ok: true, providerReference: "201", maskedCard: "502229******5995", paidAmountRial: 1_250_000n });
      expect(api.calls[0]!.url).toBe("https://payment.zarinpal.com/pg/v4/payment/verify.json");
      expect(api.calls[0]!.body).toEqual({ merchant_id: MERCHANT, amount: 1_250_000, authority: "A0000000000000000000000000000wwOGYpd" });
    }
  });

  it("reports a refused verification, and leaves unknown results undecided", async () => {
    const token = { amountRial: 100_000n, providerToken: "A0000000000000000000000000000wwOGYpd" };
    for (const code of [-50, -51, -53, -54]) {
      const gateway = zarinpalGateway({ merchantId: MERCHANT, sandbox: false, fetch: fakeZarinpal(refused(code, "Session is not valid")).fetch });
      expect(await gateway.verify(token)).toEqual({ ok: false, code: `zarinpal_${code}`, message: "Session is not valid" });
    }
    // Zarinpal's own error, a timeout, or a success without a reference: nobody knows yet.
    for (const reply of [refused(-52), new DOMException("timed out", "TimeoutError"), { data: { code: 100 }, errors: [] }]) {
      const gateway = zarinpalGateway({ merchantId: MERCHANT, sandbox: false, fetch: fakeZarinpal(reply).fetch });
      await expect(gateway.verify(token)).rejects.toBeInstanceOf(ZarinpalError);
    }
  });

  it("never verifies an authority from the other mode (sandbox authorities start with S)", async () => {
    const live = fakeZarinpal();
    await expect(zarinpalGateway({ merchantId: MERCHANT, sandbox: false, fetch: live.fetch }).verify({ amountRial: 100_000n, providerToken: "S0000000000000000000000000000wwOGYpd" })).rejects.toMatchObject({ code: "mode_mismatch" });
    const sandbox = fakeZarinpal();
    await expect(zarinpalGateway({ merchantId: MERCHANT, sandbox: true, fetch: sandbox.fetch }).verify({ amountRial: 100_000n, providerToken: "A0000000000000000000000000000wwOGYpd" })).rejects.toMatchObject({ code: "mode_mismatch" });
    expect(live.calls.length + sandbox.calls.length).toBe(0);
  });

  it("refuses a malformed merchant id", () => {
    expect(() => zarinpalGateway({ merchantId: "not-a-uuid", sandbox: false })).toThrow(ZarinpalError);
  });
});
