import "server-only";
import { db } from "@/lib/db";
import { normalizeForStorage, toEnDigits } from "@/lib/persian-text";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize } from "@/modules/rbac/service/authorize";
import { listCustomers } from "../repo/customers-repo";

/**
 * Customers: everyone who has signed in to the shop with their phone number
 * (the first sign-in creates the account with the customer role). Read-only,
 * customer.view (Super and Business Admin).
 */
export async function listCustomersForAdmin(actor: Actor, query: { q?: string; page?: string }) {
  await authorize(actor, "customer.view", undefined, { stepUp: false });
  const q = normalizeForStorage(toEnDigits(query.q ?? "")).slice(0, 60).trim();
  // "0912 123 4567" and "+98912..." both match the stored +98 form by their digits after the leading 0.
  const digits = q.replace(/\D/g, "").replace(/^(0098|98|0)/, "");
  const pageNumber = Number(query.page);
  const page = Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= 1000 ? pageNumber : 1;
  const result = await listCustomers(db(), { phoneDigits: digits.length >= 3 ? digits : null, name: q && !/^[\d\s+]+$/.test(q) ? q : null, page });
  return { ...result, page, q };
}
