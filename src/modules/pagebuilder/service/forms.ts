import "server-only";
import { z } from "zod";
import { db, transaction } from "@/lib/db";
import { authSecret, env } from "@/lib/env";
import type { RequestMeta } from "@/lib/http/request-meta";
import { deriveKey } from "@/lib/security/encryption";
import { hmacSha256Hex } from "@/lib/security/tokens";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize, AuthzError } from "@/modules/rbac/service/authorize";
import { readDocument, walk } from "../domain/document";
import { isSystemPageKey, systemPage } from "../domain/pages";
import { countRecentSubmissions, insertSubmission, listSubmissions, lockSender, markSubmissionsRead, publishedById } from "../repo/builder-repo";

/**
 * Contact forms placed with the page builder. A message is accepted only for
 * a form that is on a published page, with the fields that form asks for;
 * each sender (by a keyed hash of the IP address) may send a few per hour.
 * The Super Admin reads them in the builder (appearance.edit).
 */

export const FORM_FIELDS = ["name", "phone", "email", "subject", "message"] as const;
export type FormField = (typeof FORM_FIELDS)[number];
const MAX: Record<FormField, number> = { name: 120, phone: 20, email: 200, subject: 200, message: 4000 };
const CHECK: Partial<Record<FormField, RegExp>> = { phone: /^[+0-9۰-۹٠-٩ -]{5,20}$/, email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/ };
export const SEND_LIMIT = { perHour: 5, sitePerHour: 200 } as const;

export type SubmitResult = { status: "ok" } | { status: "invalid"; field: FormField | null } | { status: "limited" };

const Input = z.object({ pageId: z.uuid(), nodeId: z.string().regex(/^[a-z0-9]{6,16}$/), fields: z.record(z.string(), z.string().max(5000)), trap: z.string().max(500).optional() });

export async function submitContactForm(raw: unknown, meta: RequestMeta, now = new Date()): Promise<SubmitResult> {
  const parsed = Input.safeParse(raw);
  if (!parsed.success) return { status: "invalid", field: null };
  const { pageId, nodeId, fields, trap } = parsed.data;
  // A hidden field people never fill: a bot that fills it is told "sent" and nothing is kept.
  if (trap) return { status: "ok" };
  // Behind the production proxy every request has an IP; without one, senders can't be told apart.
  if (!meta.ipAddress && env().APP_ENV === "production") return { status: "limited" };
  const page = await publishedById(db(), pageId);
  if (!page || (!page.systemKey && !page.isPublished)) return { status: "invalid", field: null };
  const natives = page.systemKey && isSystemPageKey(page.systemKey) ? systemPage(page.systemKey).natives : [];
  const doc = readDocument(page.document, natives);
  const form = doc ? [...walk(doc.nodes)].map((w) => w.node).find((n) => n.id === nodeId && n.type === "contactForm") : undefined;
  if (!form) return { status: "invalid", field: null };
  const values: Record<string, string> = {};
  for (const f of FORM_FIELDS) {
    const mode = form.props[f];
    if (mode === "off") continue;
    const value = (fields[f] ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
    if (!value) {
      if (mode === "required") return { status: "invalid", field: f };
      continue;
    }
    if (value.length > MAX[f] || (CHECK[f] && !CHECK[f]!.test(value))) return { status: "invalid", field: f };
    values[f] = value;
  }
  if (Object.keys(values).length === 0) return { status: "invalid", field: null };
  const ipHash = hmacSha256Hex(deriveKey(authSecret(), "builder-form-ip"), meta.ipAddress ?? "unknown");
  const since = new Date(now.getTime() - 3_600_000);
  return transaction(async (tx) => {
    await lockSender(tx, ipHash);
    if ((await countRecentSubmissions(tx, since, ipHash)) >= SEND_LIMIT.perHour) return { status: "limited" } as const;
    if ((await countRecentSubmissions(tx, since)) >= SEND_LIMIT.sitePerHour) return { status: "limited" } as const;
    await insertSubmission(tx, { pageId, nodeId, fields: values, ipHash });
    return { status: "ok" } as const;
  });
}

export type FormMessage = { id: string; page: string; fields: Record<string, string>; createdAt: Date; read: boolean };

/** The newest messages (appearance.edit); listing them marks them read. */
export async function formMessages(actor: Actor, limit = 100): Promise<FormMessage[]> {
  if (actor.kind !== "admin" || !actor.userId) throw new AuthzError("appearance.edit", "not_admin");
  await authorize(actor, "appearance.edit");
  const rows = await listSubmissions(db(), limit);
  await markSubmissionsRead(db(), rows.filter((r) => !r.readAt).map((r) => r.id));
  return rows.map((r) => ({ id: r.id, page: r.page.titleFa || r.page.slug || r.page.systemKey || "", fields: r.fields as Record<string, string>, createdAt: r.createdAt, read: r.readAt !== null }));
}
