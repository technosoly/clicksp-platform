/**
 * Melipayamak (ملی پیامک) SMS adapter for customer sign-in codes.
 *
 * Written from Melipayamak's official REST samples (the "Rest-Sample"
 * package from the Melipayamak panel; docs: https://www.melipayamak.com/api/):
 *
 * Pattern send (preferred, "ارسال خدماتی با خط پیش‌فرض"):
 *   POST https://rest.payamak-panel.com/api/SendSMS/BaseServiceNumber
 *   Content-Type: application/x-www-form-urlencoded
 *   username=…&password=…&to=09…&text=<variables joined by ";">&bodyId=<pattern id>
 *
 * Simple send (only with a dedicated line, MELIPAYAMAK_FROM):
 *   POST https://rest.payamak-panel.com/api/SendSMS/SendSMS
 *   username=…&password=…&to=09…&from=<line>&text=<message>&isflash=false
 *
 * The answer is JSON { Value, RetStatus, StrRetStatus }. A send is accepted
 * when RetStatus is 1 and Value is the message's recId (a long number);
 * otherwise Value holds a short error code (see MELIPAYAMAK_ERRORS).
 *
 * The username and password travel in the POST body, never in the URL; no
 * error or log line built here contains them.
 */
import type { SmsMessage, SmsSendResult, SmsSender } from "./sms-adapter";

export const MELIPAYAMAK_API_BASE = "https://rest.payamak-panel.com/api/SendSMS";
const TIMEOUT_MS = 8_000;

export interface MelipayamakConfig {
  username: string;
  /** The panel password, or the API key when the panel requires one (error -110). */
  password: string;
  /** Pattern (template) id from the panel; its text holds {0} for the code. */
  bodyId?: string;
  /** Dedicated sender line, used for simple send when no bodyId is set. */
  from?: string;
  /** For tests. Defaults to the global fetch. */
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/** Error codes Melipayamak returns in Value (for the log; customers see a generic message). */
export const MELIPAYAMAK_ERRORS: Record<string, string> = {
  "-111": "this server's IP is not allowed for the API in the panel",
  "-110": "the panel requires an API key instead of the password (set MELIPAYAMAK_PASSWORD to the API key)",
  "-10": "the variables contain a link",
  "-7": "sender line error, ask Melipayamak support",
  "-6": "Melipayamak internal error",
  "-5": "the text does not match the pattern's variables",
  "-4": "bodyId is wrong or the pattern is not approved yet",
  "-3": "the sender line is not defined in the system",
  "-2": "too many receivers",
  "-1": "this account has no access to the method (enable web service in the panel)",
  "0": "wrong username or password, or web service access is off",
  "2": "not enough credit",
  "6": "the system is being updated",
  "7": "the text contains a filtered word",
  "10": "the user account is not active",
  "11": "not sent",
  "12": "the account's documents are incomplete",
  "16": "receiver number not found",
  "17": "the text is empty",
  "35": "the number is on the telecom blacklist",
};

/** +989121234567 → 09121234567 (the "to" format in Melipayamak's samples). */
export function toMelipayamakReceiver(e164: string): string | null {
  return /^\+989\d{9}$/.test(e164) ? `0${e164.slice(3)}` : null;
}

interface MelipayamakResponse {
  Value?: string | number;
  RetStatus?: number;
  StrRetStatus?: string;
}

export function describeMelipayamakError(value: string | undefined): string {
  if (value === undefined) return "no value";
  const known = MELIPAYAMAK_ERRORS[value];
  return known ? `${value}: ${known}` : value.slice(0, 20);
}

export function createMelipayamakSmsSender(config: MelipayamakConfig): SmsSender {
  const username = config.username.trim();
  const password = config.password;
  const bodyId = config.bodyId?.trim() ?? "";
  const from = config.from?.trim() ?? "";
  if (!username) throw new Error("MELIPAYAMAK_USERNAME is missing");
  if (!password) throw new Error("MELIPAYAMAK_PASSWORD is missing");
  if (bodyId && !/^\d{1,12}$/.test(bodyId)) throw new Error("MELIPAYAMAK_BODY_ID must be the pattern's number");
  if (!bodyId && !from) throw new Error("Set MELIPAYAMAK_BODY_ID (pattern) or MELIPAYAMAK_FROM (dedicated line)");
  if (from && !/^\+?\d{3,20}$/.test(from)) throw new Error("MELIPAYAMAK_FROM must be the line's number");
  const doFetch = config.fetchImpl ?? fetch;
  const mode = bodyId ? "pattern" : "simple";

  return {
    name: "melipayamak",
    enabled: true,
    async send(message: SmsMessage): Promise<SmsSendResult> {
      const to = toMelipayamakReceiver(message.to);
      if (!to) return { ok: false, error: "melipayamak: not an Iranian mobile number" };
      if (!/^\d{4,10}$/.test(message.code)) return { ok: false, error: "melipayamak: invalid code" };

      const url = `${MELIPAYAMAK_API_BASE}/${mode === "pattern" ? "BaseServiceNumber" : "SendSMS"}`;
      const body =
        mode === "pattern"
          ? // The pattern's text holds the wording; the code is its only variable ({0}).
            new URLSearchParams({ username, password, to, text: message.code, bodyId })
          : new URLSearchParams({ username, password, to, from, text: message.text, isflash: "false" });

      let response: Response;
      try {
        response = await doFetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8", Accept: "application/json" },
          body: body.toString(),
          signal: AbortSignal.timeout(config.timeoutMs ?? TIMEOUT_MS),
          cache: "no-store",
          redirect: "error",
        });
      } catch (error) {
        // Only the error's name: a network error's cause could echo the request.
        const name = error instanceof Error ? error.name : "Error";
        return { ok: false, error: `melipayamak: request failed (${name})` };
      }

      let json: MelipayamakResponse | undefined;
      try {
        json = (await response.json()) as MelipayamakResponse;
      } catch {
        json = undefined;
      }
      const value = json?.Value !== undefined && json.Value !== null ? String(json.Value).trim() : undefined;
      // A recId is a long number; every error code is at most two digits.
      if (response.ok && json?.RetStatus === 1 && value !== undefined && /^\d{4,}$/.test(value)) {
        return { ok: true, providerMessageId: value };
      }
      return {
        ok: false,
        error: `melipayamak: refused (http ${response.status}, RetStatus ${json?.RetStatus ?? "none"}, ${describeMelipayamakError(value)})`,
      };
    },
  };
}
