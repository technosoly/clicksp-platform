/**
 * Checks the JWT Torob sends with each Product API v3 request
 * (X-Torob-Token, X-Torob-Token-Version: 1), as the official token guide asks:
 * https://github.com/torob/Torob-Sync/blob/main/torob_api_token_guide.md
 *
 * - signature: EdDSA (Ed25519) with Torob's public key;
 * - exp: required, refused after it; nbf: refused before it;
 * - aud: must equal this API's host name exactly.
 *
 * Only node:crypto; no JWT library.
 */
import { createPublicKey, verify, type KeyObject } from "node:crypto";

/** Torob's public key, from the token guide above (public, not a secret). */
export const TOROB_PUBLIC_KEY_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAt6Mu4T0pBORY11W+QeM35UsmLO3vsf+6yKpFDEImFk0=
-----END PUBLIC KEY-----`;

export const TOROB_TOKEN_VERSION = "1";

let torobKey: KeyObject | null = null;
export function torobPublicKey(): KeyObject {
  torobKey ??= createPublicKey(TOROB_PUBLIC_KEY_PEM);
  return torobKey;
}

export type TokenCheck = { ok: true } | { ok: false; reason: "missing" | "version" | "malformed" | "algorithm" | "signature" | "expired" | "not_yet_valid" | "audience" };

const B64URL = /^[A-Za-z0-9_-]+$/;
/** A JWT is small; anything longer is refused before any work. */
const MAX_TOKEN = 4096;

function json(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(part, "base64url").toString("utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function checkTorobToken(input: { token: string | null; version: string | null; audience: string; now: Date; key?: KeyObject }): TokenCheck {
  const token = input.token?.trim() ?? "";
  if (!token) return { ok: false, reason: "missing" };
  if (input.version !== null && input.version.trim() !== TOROB_TOKEN_VERSION) return { ok: false, reason: "version" };
  if (token.length > MAX_TOKEN) return { ok: false, reason: "malformed" };
  const parts = token.split(".");
  if (parts.length !== 3 || !parts.every((p) => B64URL.test(p))) return { ok: false, reason: "malformed" };
  const [h, p, s] = parts as [string, string, string];
  const header = json(h);
  const payload = json(p);
  if (!header || !payload) return { ok: false, reason: "malformed" };
  if (header.alg !== "EdDSA") return { ok: false, reason: "algorithm" };

  const signature = Buffer.from(s, "base64url");
  let valid = false;
  try {
    valid = signature.length === 64 && verify(null, Buffer.from(`${h}.${p}`), input.key ?? torobPublicKey(), signature);
  } catch {
    valid = false;
  }
  if (!valid) return { ok: false, reason: "signature" };

  const nowSec = Math.floor(input.now.getTime() / 1000);
  if (typeof payload.exp !== "number" || nowSec > payload.exp) return { ok: false, reason: "expired" };
  if (payload.nbf !== undefined && (typeof payload.nbf !== "number" || nowSec < payload.nbf)) return { ok: false, reason: "not_yet_valid" };
  const aud = payload.aud;
  const audiences = typeof aud === "string" ? [aud] : Array.isArray(aud) ? aud : [];
  if (!input.audience || !audiences.includes(input.audience)) return { ok: false, reason: "audience" };
  return { ok: true };
}
