import { describe, expect, it } from "vitest";
import { defaultGrants, SYSTEM_ROLES } from "@/modules/rbac/domain/permission-catalogue";
import { ADMIN_NAV, UPCOMING_SECTIONS, visibleNav } from "./admin-nav";

const hrefsFor = (key: string) => {
  const held = new Set(defaultGrants(SYSTEM_ROLES.find((r) => r.key === key)!).map((g) => g.key));
  return visibleNav(ADMIN_NAV, (k) => held.has(k)).flatMap((g) => g.items.map((i) => i.href));
};

describe("admin navigation per level (default bundles)", () => {
  it("Super Admin sees everything", () => {
    expect(hrefsFor("super_admin")).toEqual(ADMIN_NAV.flatMap((g) => g.items.map((i) => i.href)));
  });

  it("Business Admin: no roles, page appearance editor or technical area", () => {
    const hrefs = hrefsFor("business_admin");
    expect(hrefs).toEqual(expect.arrayContaining(["/admin/people/users", "/admin/orders", "/admin/customers", "/admin/audit"]));
    expect(hrefs).toContain("/admin/channels");
    expect(hrefs).toContain("/admin/reviews");
    for (const hidden of ["/admin/people/roles", "/admin/builder", "/admin/system"]) expect(hrefs).not.toContain(hidden);
  });

  it("Store Staff: catalog and orders; no approvals inbox", () => {
    const hrefs = hrefsFor("store_staff");
    expect(hrefs).toEqual(expect.arrayContaining(["/admin", "/admin/products", "/admin/orders", "/admin/account"]));
    for (const hidden of ["/admin/builder", "/admin/people/users", "/admin/people/roles", "/admin/customers", "/admin/audit", "/admin/system", "/admin/payments", "/admin/imports", "/admin/approvals", "/admin/reviews", "/admin/channels"]) {
      expect(hrefs).not.toContain(hidden);
    }
  });

  it("the website area holds the Super Admin page appearance editor and the store's channels", () => {
    expect(ADMIN_NAV.find((g) => g.labelKey === "website")!.items.map((i) => i.href)).toEqual(["/admin/builder", "/admin/channels"]);
    for (const gone of ["/admin/settings", "/admin/content", "/admin/articles", "/admin/banners", "/admin/menus", "/admin/page-builder"]) {
      expect(ADMIN_NAV.flatMap((g) => g.items.map((i) => i.href))).not.toContain(gone);
    }
  });

  it("has no accounting, reports or shipping set-up in the panel; finance holds customer orders", () => {
    const hrefs = ADMIN_NAV.flatMap((g) => g.items.map((i) => i.href));
    for (const gone of ["/admin/accounting", "/admin/reports", "/admin/shipping"]) expect(hrefs).not.toContain(gone);
    expect(ADMIN_NAV.find((g) => g.labelKey === "finance")!.items.map((i) => i.href)).toEqual(["/admin/orders", "/admin/customers", "/admin/payments"]);
  });

  it("an admin with no permissions sees only the dashboard and their account", () => {
    expect(visibleNav(ADMIN_NAV, () => false).flatMap((g) => g.items.map((i) => i.href))).toEqual(["/admin", "/admin/account"]);
  });

  it("upcoming areas are single URL segments that don't clash with built screens", () => {
    for (const segment of UPCOMING_SECTIONS.keys()) expect(segment).toMatch(/^[a-z-]+$/);
    expect(UPCOMING_SECTIONS.has("people")).toBe(false);
    expect(UPCOMING_SECTIONS.has("account")).toBe(false);
  });
});
