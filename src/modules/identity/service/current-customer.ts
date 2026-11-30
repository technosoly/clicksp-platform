import "server-only";
import { db, transaction } from "@/lib/db";
import { normalizeForStorage } from "@/lib/persian-text";
import { readSessionToken } from "../api/cookies";
import { fullName, profileInputSchema, type Gender, type ProfileInput } from "../domain/profile";
import { getProfile, saveProfile, setUserName } from "../repo/identity-repo";
import { getCustomer } from "./customer-auth";

export interface CurrentCustomer {
  userId: string;
  /** Verified mobile number (E.164). */
  phone: string;
  name: string | null;
}

/** The signed-in customer, from the session cookie only; null for guests. */
export async function currentCustomer(): Promise<CurrentCustomer | null> {
  const customer = await getCustomer(await readSessionToken("customer"));
  if (!customer?.user.phoneNumber) return null;
  return { userId: customer.user.id, phone: customer.user.phoneNumber, name: customer.user.name || null };
}

export async function currentCustomerId(): Promise<string | null> {
  return (await currentCustomer())?.userId ?? null;
}

/** The customer's own display name (shown on the account page, used to prefill checkout). */
export async function setMyName(customer: CurrentCustomer, input: string): Promise<{ status: "ok" } | { status: "invalid" }> {
  const name = normalizeForStorage(input).trim();
  if (name.length > 120) return { status: "invalid" };
  await setUserName(db(), customer.userId, name);
  return { status: "ok" };
}

export interface MyProfile {
  firstName: string;
  lastName: string;
  gender: Gender | null;
}

/** The signed-in customer's own profile (empty fields until they fill them in). */
export async function myProfile(customer: CurrentCustomer): Promise<MyProfile> {
  const p = await getProfile(db(), customer.userId);
  const gender = p?.gender === "female" || p?.gender === "male" ? p.gender : null;
  // Before the profile existed only the display name was kept: show it as the first name.
  if (!p?.firstName && !p?.lastName) return { firstName: customer.name ?? "", lastName: "", gender };
  return { firstName: p.firstName ?? "", lastName: p.lastName ?? "", gender };
}

export type ProfileSaveResult = { status: "ok"; name: string } | { status: "invalid"; field: string };

/** The customer saves their own first and last name and gender; the display name follows. */
export async function saveMyProfile(customer: CurrentCustomer, input: ProfileInput): Promise<ProfileSaveResult> {
  const parsed = profileInputSchema.safeParse(input);
  if (!parsed.success) return { status: "invalid", field: String(parsed.error.issues[0]?.path[0] ?? "unknown") };
  const d = parsed.data;
  const name = fullName(d);
  await transaction((tx) => saveProfile(tx, customer.userId, { firstName: d.firstName || null, lastName: d.lastName || null, gender: d.gender, name }));
  return { status: "ok", name };
}
