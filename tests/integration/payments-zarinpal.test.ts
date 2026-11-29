import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db as prisma } from "@/lib/db";
import { AuthzError } from "@/modules/rbac/service/authorize";
import { handleGatewayCallback, myOrderPayments, startOnlinePayment } from "@/modules/payments/service/gateway";
import { gatewaysForAdmin, setGatewayActive } from "@/modules/payments/service/payments-admin";
import { addToCart } from "@/modules/sales/service/cart";
import { myOrder, placeOrder } from "@/modules/sales/service/checkout";
import { actorFor, meta, q } from "./admin-actors";
import { address, customer, ok, part, setup } from "./order-fixtures";

/**
 * Zarinpal end to end through the payment service, with Zarinpal's API
 * replaced by a stand-in that answers as its v4 docs describe. setup-env
 * turns Zarinpal on in sandbox mode with a made-up merchant id.
 */

type Reply = unknown | Error;
let replies: Reply[] = [];
let calls: { url: string; body: Record<string, unknown> }[] = [];

beforeEach(() => {
  replies = [];
  calls = [];
  vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body)) });
    const reply = replies.shift();
    if (reply === undefined) throw new Error(`unexpected call to ${String(url)}`);
    if (reply instanceof Error) throw reply;
    return Response.json(reply);
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

afterAll(async () => {
  // Leave Zarinpal off for the other suites.
  await setGatewayActive(await actorFor("super_admin"), "zarinpal", false).catch(() => undefined);
  await prisma().$disconnect();
});

let authorityCount = 0;
const authority = () => `S${String((authorityCount += 1)).padStart(35, "0")}`;
const requested = (a: string) => ({ data: { code: 100, message: "Success", authority: a, fee_type: "Merchant", fee: 0 }, errors: [] });
const verified = (refId: number, code = 100) => ({ data: { code, message: "Verified", card_hash: "AB", card_pan: "502229******5995", ref_id: refId, fee_type: "Merchant", fee: 0 }, errors: [] });
const refused = (code: number) => ({ data: [], errors: { code, message: "refused", validations: [] } });

async function unpaidOrder() {
  const { methodId } = await setup();
  const p = await part(3);
  const c = await customer();
  ok(await addToCart(c, { variantId: p.variantId, quantity: "1" }));
  const placed = ok(await placeOrder(c, address(methodId), "fa"));
  const number = placed.orderNumber.toString();
  return { c, number, order: (await myOrder(c, number))! };
}

/** Starts a Zarinpal payment and returns how Zarinpal would send the customer back. */
async function start(c: Awaited<ReturnType<typeof customer>>, number: string) {
  const a = authority();
  replies.push(requested(a));
  const started = ok(await startOnlinePayment(c, number, "zarinpal"));
  const callbackUrl = new URL(String(calls.at(-1)!.body.callback_url));
  const back = (status: "OK" | "NOK", token = a) => {
    const url = new URL(callbackUrl);
    url.searchParams.set("Authority", token);
    url.searchParams.set("Status", status);
    return handleGatewayCallback("zarinpal", new Request(url), meta());
  };
  return { started, authority: a, back };
}

describe("Zarinpal settings", () => {
  it("is offered once its merchant id is set, shows sandbox mode, and only a Super Admin switches it on", async () => {
    const ba = await actorFor("business_admin");
    await expect(setGatewayActive(ba, "zarinpal", true)).rejects.toBeInstanceOf(AuthzError);
    await expect(setGatewayActive(await actorFor("store_staff"), "zarinpal", true)).rejects.toBeInstanceOf(AuthzError);
    ok(await setGatewayActive(await actorFor("super_admin"), "zarinpal", true));
    expect((await gatewaysForAdmin(ba)).gateways.find((g) => g.key === "zarinpal")).toEqual({ key: "zarinpal", available: true, isActive: true, isSandbox: true });
    const [row] = await q<{ is_sandbox: boolean; credentials_env_prefix: string }>("SELECT is_sandbox, credentials_env_prefix FROM payment_providers WHERE code = 'zarinpal'");
    expect(row).toEqual({ is_sandbox: true, credentials_env_prefix: "ZARINPAL" });
  });
});

describe("paying with Zarinpal", () => {
  beforeEach(async () => {
    ok(await setGatewayActive(await actorFor("super_admin"), "zarinpal", true));
  });

  it("sends the order's own amount to Zarinpal, verifies it once and marks the order paid", async () => {
    const { c, number, order } = await unpaidOrder();
    expect((await myOrderPayments(c, number))!.gateways).toContain("zarinpal");
    const { started, authority: a, back } = await start(c, number);

    expect(started.redirectUrl).toBe(`https://sandbox.zarinpal.com/pg/StartPay/${a}`);
    expect(calls[0]!.url).toBe("https://sandbox.zarinpal.com/pg/v4/payment/request.json");
    expect(calls[0]!.body).toMatchObject({ merchant_id: "0b6f2d1e-3c4a-4d5e-8f90-112233445566", amount: Number(order.grandTotal), currency: "IRR" });
    expect(String(calls[0]!.body.callback_url)).toMatch(/^http:\/\/localhost:3000\/api\/webhooks\/payments\/zarinpal\?ref=pay_/);

    replies.push(verified(9_000_001));
    expect(await back("OK")).toEqual({ outcome: "paid", orderNumber: order.orderNumber, locale: "fa" });
    expect(calls[1]!.url).toBe("https://sandbox.zarinpal.com/pg/v4/payment/verify.json");
    expect(calls[1]!.body).toEqual({ merchant_id: "0b6f2d1e-3c4a-4d5e-8f90-112233445566", amount: Number(order.grandTotal), authority: a });
    expect((await myOrder(c, number))!.status).toBe("paid");
    const [row] = await q<{ id: string; status: string; provider_reference: string; masked_card: string }>("SELECT id, status, provider_reference, masked_card FROM payment_transactions WHERE order_id = $1", [order.id]);
    expect(row).toMatchObject({ status: "succeeded", provider_reference: "9000001", masked_card: "502229******5995" });
    expect(await q("SELECT 1 FROM audit_logs WHERE action = 'payment.succeeded' AND entity_id = $1::uuid", [row!.id])).toHaveLength(1);

    // The customer reloads the return page: nothing is asked of Zarinpal again.
    expect((await back("OK")).outcome).toBe("paid");
    expect(calls).toHaveLength(2);
  });

  it("keeps the order unpaid when the customer cancels at Zarinpal, without asking Zarinpal", async () => {
    const { c, number, order } = await unpaidOrder();
    const { back } = await start(c, number);
    expect((await back("NOK")).outcome).toBe("cancelled");
    expect(calls).toHaveLength(1);
    expect((await myOrder(c, number))!.status).toBe("pending_payment");
    expect((await myOrderPayments(c, number))!.payments.map((p) => p.status)).toEqual(["cancelled"]);
    // They can try again.
    expect((await start(c, number)).started.redirectUrl).toMatch(/^https:\/\/sandbox\.zarinpal\.com\/pg\/StartPay\//);
    expect(await q("SELECT 1 FROM payment_transactions WHERE order_id = $1", [order.id])).toHaveLength(2);
  });

  it("records a payment Zarinpal says failed", async () => {
    const { c, number, order } = await unpaidOrder();
    const { back } = await start(c, number);
    replies.push(refused(-51));
    expect((await back("OK")).outcome).toBe("failed");
    const [row] = await q<{ status: string; failure_code: string }>("SELECT status, failure_code FROM payment_transactions WHERE order_id = $1", [order.id]);
    expect(row).toEqual({ status: "failed", failure_code: "zarinpal_-51" });
    expect((await myOrder(c, number))!.status).toBe("pending_payment");
  });

  it("leaves the payment being checked when Zarinpal can't be reached during verify", async () => {
    const { c, number, order } = await unpaidOrder();
    const { back } = await start(c, number);
    replies.push(new TypeError("fetch failed"));
    expect((await back("OK")).outcome).toBe("pending");
    const [row] = await q<{ status: string }>("SELECT status FROM payment_transactions WHERE order_id = $1", [order.id]);
    expect(row!.status).toBe("verifying");
    expect((await myOrder(c, number))!.status).toBe("pending_payment");
    // Someone is told to check it in Zarinpal's panel.
    expect(await q("SELECT 1 FROM security_events WHERE type = 'payment.verify_undecided' AND severity = 'critical' AND details->>'orderNumber' = $1", [number])).toHaveLength(1);
  });

  it("tells the customer the gateway failed when Zarinpal refuses or can't be reached at the start", async () => {
    const { c, number, order } = await unpaidOrder();
    replies.push(refused(-11));
    expect(await startOnlinePayment(c, number, "zarinpal")).toEqual({ status: "gateway_error" });
    replies.push(new TypeError("fetch failed"));
    expect(await startOnlinePayment(c, number, "zarinpal")).toEqual({ status: "gateway_error" });
    const rows = await q<{ status: string; failure_code: string }>("SELECT status, failure_code FROM payment_transactions WHERE order_id = $1 ORDER BY initiated_at", [order.id]);
    expect(rows).toEqual([
      { status: "failed", failure_code: "initiate_failed" },
      { status: "failed", failure_code: "initiate_failed" },
    ]);
  });

  it("rejects a return with another authority than the one Zarinpal gave for the attempt", async () => {
    const { c, number } = await unpaidOrder();
    const { back } = await start(c, number);
    expect(await back("OK", "S999999999999999999999999999999999999".slice(0, 36))).toEqual({ outcome: "unknown" });
    expect(calls).toHaveLength(1);
  });
});
