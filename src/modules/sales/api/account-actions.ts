"use server";

import { refresh } from "next/cache";
import { currentCustomer, saveMyProfile } from "@/modules/identity/service/current-customer";
import { shopLocale } from "@/components/store/shop-locale";
import { makeMyDefaultAddress, removeMyAddress, saveMyAddress } from "../service/addresses";
import { buildInvoice, type InvoiceData } from "./invoice";

/** The customer's account panel; the customer always comes from the session, never from the form. */

const field = (form: FormData, key: string) => {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
};

export async function addressAction(form: FormData): Promise<void> {
  const customer = await currentCustomer();
  if (!customer) return;
  const id = field(form, "addressId");
  if (form.get("intent") === "remove") await removeMyAddress(customer, id);
  else await makeMyDefaultAddress(customer, id);
  refresh();
}

export type ProfileFormState = { status?: "saved" | "error"; error?: string; at?: number };

const ADDRESS_FIELDS = ["provinceCode", "city", "addressLine", "plaque", "unit", "postalCode"] as const;

/** «User information»: first and last name, gender and the delivery address, saved together (profile first, then the address). */
export async function accountProfileAction(_prev: ProfileFormState, form: FormData): Promise<ProfileFormState> {
  const customer = await currentCustomer();
  if (!customer) return { status: "error", error: "signed_out", at: Date.now() };
  const address = Object.fromEntries(ADDRESS_FIELDS.map((k) => [k, field(form, k)])) as Record<(typeof ADDRESS_FIELDS)[number], string>;
  // Required here: first and last name (checked in the browser too). The address is optional on the
  // panel (checkout requires one), but a saved address needs its province, city and full address together.
  if (!field(form, "firstName").trim() || !field(form, "lastName").trim()) return { status: "error", error: "required", at: Date.now() };
  const anyAddress = ADDRESS_FIELDS.some((k) => address[k].trim() !== "");
  if (anyAddress && (!address.provinceCode || !address.city.trim() || !address.addressLine.trim())) return { status: "error", error: "incomplete_address", at: Date.now() };
  const profile = await saveMyProfile(customer, { firstName: field(form, "firstName"), lastName: field(form, "lastName"), gender: field(form, "gender") });
  if (profile.status !== "ok") return { status: "error", error: profile.field === "gender" ? "invalid_gender" : "invalid_name", at: Date.now() };
  if (anyAddress) {
    const saved = await saveMyAddress(customer, address, profile.name);
    if (saved.status !== "ok") return { status: "error", error: saved.field, at: Date.now() };
  }
  refresh();
  return { status: "saved", at: Date.now() };
}

/** The details of one of the customer's own orders, for the order popup (null for anyone else's). */
export async function orderDetailsAction(locale: string, orderNumber: string): Promise<InvoiceData | null> {
  const customer = await currentCustomer();
  if (!customer) return null;
  return buildInvoice(customer, orderNumber, shopLocale(locale));
}
