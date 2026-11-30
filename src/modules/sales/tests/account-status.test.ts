import { describe, expect, it } from "vitest";
import { documentKind, panelStatus } from "../domain/account-status";

describe("account panel order status", () => {
  it("names the three customer steps", () => {
    expect(panelStatus("pending_payment")).toBe("unpaid");
    expect(panelStatus("paid")).toBe("awaiting_shipment");
    expect(panelStatus("processing")).toBe("awaiting_shipment");
    expect(panelStatus("shipped")).toBe("shipped");
    expect(panelStatus("delivered")).toBe("shipped");
  });

  it("keeps cancellations and returns as they are", () => {
    expect(panelStatus("cancelled")).toBe("cancelled");
    expect(panelStatus("refunded")).toBe("refunded");
  });

  it("issues an invoice only for a paid order, a pro-forma otherwise", () => {
    expect(documentKind({ paidAt: new Date() })).toBe("invoice");
    expect(documentKind({ paidAt: null })).toBe("proforma");
  });
});
