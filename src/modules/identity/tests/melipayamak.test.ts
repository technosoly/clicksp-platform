import { describe, expect, it, vi } from "vitest";
import { createMelipayamakSmsSender, toMelipayamakReceiver } from "../sms/melipayamak";
import { createSmsSender, type SmsMessage } from "../sms/sms-adapter";

const USERNAME = "test-user";
const PASSWORD = "TEST-ONLY-p@ss&word=1";
const message: SmsMessage = { to: "+989121234567", text: "کد ورود: 123456", purpose: "otp", code: "123456" };

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

function patternSender(fetchImpl: typeof fetch) {
  return createMelipayamakSmsSender({ username: USERNAME, password: PASSWORD, bodyId: "123456", fetchImpl });
}

function callOf(fetchImpl: ReturnType<typeof vi.fn>) {
  const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
  return { url, init, body: Object.fromEntries(new URLSearchParams(String(init.body))) };
}

describe("Melipayamak SMS adapter", () => {
  it("converts E.164 numbers to the 09... form", () => {
    expect(toMelipayamakReceiver("+989121234567")).toBe("09121234567");
    expect(toMelipayamakReceiver("+441234567890")).toBeNull();
    expect(toMelipayamakReceiver("09121234567")).toBeNull();
  });

  it("sends the code with the pattern (BaseServiceNumber) when a bodyId is set", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ Value: "4628375612345678901", RetStatus: 1, StrRetStatus: "Ok" }));
    const result = await patternSender(fetchImpl as unknown as typeof fetch).send(message);
    expect(result).toEqual({ ok: true, providerMessageId: "4628375612345678901" });

    const { url, init, body } = callOf(fetchImpl);
    expect(url).toBe("https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber");
    expect(init.method).toBe("POST");
    expect(init.redirect).toBe("error");
    expect((init.headers as Record<string, string>)["Content-Type"]).toContain("application/x-www-form-urlencoded");
    expect(body).toEqual({ username: USERNAME, password: PASSWORD, to: "09121234567", text: "123456", bodyId: "123456" });
    // Credentials go in the body, never the URL.
    expect(url).not.toContain(PASSWORD);
  });

  it("sends the site's own text from a dedicated line (SendSMS) when no bodyId is set", async () => {
    const fetchImpl = vi.fn(async () => jsonResponse({ Value: 98765432109876, RetStatus: 1, StrRetStatus: "Ok" }));
    const sender = createMelipayamakSmsSender({
      username: USERNAME,
      password: PASSWORD,
      from: "50004001234",
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
    expect(await sender.send(message)).toEqual({ ok: true, providerMessageId: "98765432109876" });
    const { url, body } = callOf(fetchImpl);
    expect(url).toBe("https://rest.payamak-panel.com/api/SendSMS/SendSMS");
    expect(body).toEqual({
      username: USERNAME,
      password: PASSWORD,
      to: "09121234567",
      from: "50004001234",
      text: message.text,
      isflash: "false",
    });
  });

  it("reports Melipayamak error codes with their meaning, without the password", async () => {
    const fetchImpl = async () => jsonResponse({ Value: "-4", RetStatus: 0, StrRetStatus: "InvalidBodyId" });
    const result = await patternSender(fetchImpl as typeof fetch).send(message);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("-4");
    expect(result.error).toContain("pattern");
    expect(result.error).not.toContain(PASSWORD);
  });

  it("treats a short error code in Value as a failure even if RetStatus is 1", async () => {
    const fetchImpl = async () => jsonResponse({ Value: "2", RetStatus: 1, StrRetStatus: "Ok" });
    const result = await patternSender(fetchImpl as typeof fetch).send(message);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("credit");
  });

  it("handles non-JSON answers", async () => {
    const fetchImpl = async () => new Response("<html>bad gateway</html>", { status: 502 });
    const result = await patternSender(fetchImpl as typeof fetch).send(message);
    expect(result).toEqual({ ok: false, error: "melipayamak: refused (http 502, RetStatus none, no value)" });
  });

  it("never puts request details in network error messages", async () => {
    const fetchImpl = async () => {
      throw new TypeError(`fetch failed password=${PASSWORD}`);
    };
    const result = await patternSender(fetchImpl as typeof fetch).send(message);
    expect(result).toEqual({ ok: false, error: "melipayamak: request failed (TypeError)" });
  });

  it("gives up after the timeout", async () => {
    const fetchImpl = (_url: string | URL | Request, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => reject(init.signal!.reason));
      });
    const slow = createMelipayamakSmsSender({
      username: USERNAME,
      password: PASSWORD,
      bodyId: "1",
      fetchImpl: fetchImpl as typeof fetch,
      timeoutMs: 20,
    });
    const result = await slow.send(message);
    expect(result.ok).toBe(false);
    expect(result.error).toContain("TimeoutError");
  });

  it("refuses numbers and codes it should not send, without calling the API", async () => {
    const fetchImpl = vi.fn();
    const s = patternSender(fetchImpl as unknown as typeof fetch);
    expect((await s.send({ ...message, to: "+441234567890" })).ok).toBe(false);
    expect((await s.send({ ...message, code: "12;34" })).ok).toBe(false);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("refuses to start without its settings, naming the variable but not the value", () => {
    expect(() => createMelipayamakSmsSender({ username: "", password: PASSWORD, bodyId: "1" })).toThrow(/MELIPAYAMAK_USERNAME/);
    expect(() => createMelipayamakSmsSender({ username: USERNAME, password: "", bodyId: "1" })).toThrow(/MELIPAYAMAK_PASSWORD/);
    expect(() => createMelipayamakSmsSender({ username: USERNAME, password: PASSWORD })).toThrow(/MELIPAYAMAK_BODY_ID/);
    expect(() => createMelipayamakSmsSender({ username: USERNAME, password: PASSWORD, bodyId: "12&x=1" })).toThrow(
      /MELIPAYAMAK_BODY_ID/,
    );
    expect(() => createMelipayamakSmsSender({ username: USERNAME, password: PASSWORD, from: "abc" })).toThrow(/MELIPAYAMAK_FROM/);
    try {
      createMelipayamakSmsSender({ username: USERNAME, password: PASSWORD });
    } catch (error) {
      expect(String(error)).not.toContain(PASSWORD);
    }
  });

  it("is selected by SMS_PROVIDER=melipayamak, also in production", () => {
    const s = createSmsSender({
      provider: "melipayamak",
      nodeEnv: "production",
      appEnv: "production",
      melipayamak: { username: USERNAME, password: PASSWORD, bodyId: "123456", from: undefined },
    });
    expect(s.name).toBe("melipayamak");
    expect(s.enabled).toBe(true);
    expect(() => createSmsSender({ provider: "melipayamak", nodeEnv: "production", appEnv: "production" })).toThrow(
      /MELIPAYAMAK_USERNAME/,
    );
  });
});
