import { describe, expect, it } from "vitest";
import { parseCheckoutInput } from "../domain/checkout-input";
import { parseOrderEdit } from "../domain/order-edit";

const base = {
  recipientName: "سارا",
  phone: "۰۹۱۲۱۲۳۴۵۶۷",
  delivery: "shipping",
  provinceCode: "IR-07",
  city: "شیراز",
  addressLine: "خیابان زند، کوچه ۴",
  plaque: "۱۲",
  unit: "۲",
  postalCode: "",
  note: "",
  saveAddress: true,
};

describe("checkout input", () => {
  it("accepts shipping with an optional postal code and normalized digits", () => {
    const parsed = parseCheckoutInput(base);
    expect(parsed).toMatchObject({ success: true, data: { delivery: "shipping", phone: "+989121234567", address: { provinceCode: "IR-07", city: "شیراز", plaque: "12", unit: "2", postalCode: null } } });
    expect(parseCheckoutInput({ ...base, postalCode: "۷۱۳۴۵-۶۷۸۹۰" })).toMatchObject({ success: true, data: { address: { postalCode: "7134567890" } } });
    expect(parseCheckoutInput({ ...base, postalCode: "123" })).toEqual({ success: false, field: "invalid_postal_code" });
  });

  it("requires every other address field; the city is free text", () => {
    expect(parseCheckoutInput({ ...base, plaque: "" })).toEqual({ success: false, field: "invalid_plaque" });
    expect(parseCheckoutInput({ ...base, unit: "" })).toEqual({ success: false, field: "invalid_unit" });
    expect(parseCheckoutInput({ ...base, addressLine: "" })).toEqual({ success: false, field: "invalid_address" });
    expect(parseCheckoutInput({ ...base, provinceCode: "" })).toEqual({ success: false, field: "invalid_province" });
    expect(parseCheckoutInput({ ...base, city: " " })).toEqual({ success: false, field: "invalid_city" });
    // Any town the customer types is accepted, with Persian letters normalized.
    expect(parseCheckoutInput({ ...base, city: "  كوار  " })).toMatchObject({ success: true, data: { address: { city: "کوار" } } });
    expect(parseCheckoutInput({ ...base, recipientName: "" })).toEqual({ success: false, field: "invalid_name" });
  });

  it("takes only two delivery methods; pickup needs no address", () => {
    expect(parseCheckoutInput({ ...base, delivery: "post" })).toEqual({ success: false, field: "choose_delivery" });
    expect(parseCheckoutInput({ ...base, delivery: "pickup", provinceCode: "", city: "", addressLine: "", plaque: "" })).toMatchObject({ success: true, data: { delivery: "pickup", address: null, saveAddress: false } });
  });
});

describe("admin order edit input", () => {
  const edit = { customerName: "علی", customerPhone: "09121234567", delivery: "shipping", note: "", recipientName: "علی", recipientPhone: "09121234567", provinceCode: "IR-23", city: "تهران", addressLine: "خیابان آزادی ۱", plaque: "", unit: "", postalCode: "" };
  it("checks the address only for shipping; amounts are not part of it", () => {
    expect(parseOrderEdit(edit)).toMatchObject({ success: true, data: { address: { plaque: null, unit: null, postalCode: null } } });
    expect(parseOrderEdit({ ...edit, addressLine: "" })).toEqual({ success: false, field: "invalid_address" });
    expect(parseOrderEdit({ ...edit, delivery: "pickup", addressLine: "" })).toMatchObject({ success: true, data: { address: null } });
    expect(parseOrderEdit({ ...edit, customerPhone: "1" })).toEqual({ success: false, field: "invalid_phone" });
    expect(Object.keys((parseOrderEdit(edit) as { data: object }).data)).not.toContain("grandTotal");
  });
});
