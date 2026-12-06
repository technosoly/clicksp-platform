import { afterAll, describe, expect, it } from "vitest";
import { db as prisma } from "@/lib/db";
import { createNode } from "@/modules/pagebuilder/domain/tree";
import { defaultDocument } from "@/modules/pagebuilder/domain/pages";
import type { BuilderDocument } from "@/modules/pagebuilder/domain/document";
import {
  builderPages,
  createBuilderPage,
  deleteBuilderPage,
  embedCode,
  openBuilderPage,
  publishBuilderPage,
  publishedCustomPage,
  publishedSystemDocument,
  restoreBuilderRevision,
  saveBuilderDraft,
  unpublishBuilderPage,
  updateBuilderPageMeta,
} from "@/modules/pagebuilder/service/builder";
import { formMessages, submitContactForm } from "@/modules/pagebuilder/service/forms";
import { AuthzError, MfaRequiredError } from "@/modules/rbac/service/authorize";
import { actorFor, meta, q } from "./admin-actors";

/**
 * The page builder's service: store pages start as their built-in parts,
 * drafts stay private until published, new pages, history, contact forms,
 * and who may do what. Published revisions are append-only (they stay).
 */
afterAll(async () => {
  await prisma().$disconnect();
});

const slug = () => `test-page-${Math.random().toString(36).slice(2, 8)}`;

describe("page builder", () => {
  it("creates the store pages with their built-in parts and keeps drafts private until published", async () => {
    const admin = await actorFor("super_admin");
    const pages = await builderPages(admin);
    const home = pages.find((p) => p.systemKey === "home")!;
    expect(pages.find((p) => p.systemKey === "header")?.region).toBe(true);
    const opened = (await openBuilderPage(admin, home.id))!;
    expect(opened.draft.nodes.map((n) => n.props.key)).toEqual(defaultDocument("home").nodes.map((n) => n.props.key));

    const heading = createNode("heading");
    const draft: BuilderDocument = { ...opened.draft, nodes: [heading, ...opened.draft.nodes] };
    const saved = await saveBuilderDraft(admin, home.id, draft, opened.page.draftVersion);
    expect(saved.status).toBe("ok");
    const version = (saved as { version: number }).version;
    expect((await publishedSystemDocument("home")).document.nodes.some((n) => n.id === heading.id)).toBe(false);

    // Out-of-date editors can't overwrite or publish.
    expect(await saveBuilderDraft(admin, home.id, draft, opened.page.draftVersion)).toEqual({ status: "conflict" });
    expect(await publishBuilderPage(admin, home.id, opened.page.draftVersion)).toEqual({ status: "conflict" });

    const published = await publishBuilderPage(admin, home.id, version);
    expect(published.status).toBe("ok");
    expect((await publishedSystemDocument("home")).document.nodes[0]?.id).toBe(heading.id);
    const [audit] = await q<{ after: { revisionNo: number } }>("SELECT after FROM audit_logs WHERE action = 'builder.published' AND entity_id = $1 ORDER BY occurred_at DESC LIMIT 1", [home.id]);
    expect(audit?.after.revisionNo).toBe((published as { revisionNo: number }).revisionNo);

    // Back to the built-in parts only, published again; the earlier version can be restored to the draft.
    const reset = await saveBuilderDraft(admin, home.id, defaultDocument("home"), version);
    const again = await publishBuilderPage(admin, home.id, (reset as { version: number }).version);
    expect(again.status).toBe("ok");
    const restored = await restoreBuilderRevision(admin, home.id, (published as { revisionNo: number }).revisionNo, (reset as { version: number }).version);
    expect(restored.status).toBe("ok");
    expect((await openBuilderPage(admin, home.id))!.draft.nodes[0]?.id).toBe(heading.id);
    expect((await publishedSystemDocument("home")).document.nodes[0]?.id).not.toBe(heading.id);
    expect(await q("UPDATE builder_page_revisions SET document = '{}' WHERE page_id = $1", [home.id]).catch((e: Error) => e.message)).toMatch(/append-only|not allowed|forbid/i);
  });

  it("refuses invalid documents and built-in parts of other pages", async () => {
    const admin = await actorFor("super_admin");
    const pages = await builderPages(admin);
    const cart = pages.find((p) => p.systemKey === "cart")!;
    const v = cart.draftVersion;
    expect(await saveBuilderDraft(admin, cart.id, defaultDocument("home"), v)).toMatchObject({ status: "invalid", error: { problem: "native" } });
    expect(await saveBuilderDraft(admin, cart.id, { v: 1, nodes: [{ id: "x", type: "heading", props: {} }], settings: {} }, v)).toMatchObject({ status: "invalid" });
  });

  it("needs a fresh two-factor check for code and publishing, and audits code changes", async () => {
    const admin = await actorFor("super_admin");
    const stale = { ...admin, mfaVerifiedAt: new Date(0) };
    const created = await createBuilderPage(admin, { titleFa: "TEST صفحه", titleEn: "TEST", slug: slug() });
    const id = (created as { id: string }).id;
    const page = (await openBuilderPage(admin, id))!;
    const html = { ...createNode("html"), props: { code: "<script>1</script>", height: 0, title: {} } };
    await expect(saveBuilderDraft(stale, id, { ...page.draft, nodes: [html] }, page.page.draftVersion)).rejects.toBeInstanceOf(MfaRequiredError);
    await expect(publishBuilderPage(stale, id, page.page.draftVersion)).rejects.toBeInstanceOf(MfaRequiredError);
    expect((await saveBuilderDraft(stale, id, { ...page.draft, nodes: [createNode("heading")] }, page.page.draftVersion)).status).toBe("ok");
    const coded = await saveBuilderDraft(admin, id, { ...page.draft, nodes: [html] }, page.page.draftVersion + 1);
    expect(coded.status).toBe("ok");
    const [audit] = await q("SELECT 1 FROM audit_logs WHERE action = 'builder.code_changed' AND entity_id = $1", [id]);
    expect(audit).toBeTruthy();
    // The draft's code reaches only the Super Admin's preview; visitors get nothing until it is published.
    expect(await embedCode(id, html.id, admin)).toBe("<script>1</script>");
    expect(await embedCode(id, html.id, null)).toBeNull();
    // Taking back a version with other code needs the code permission too.
    const v = (coded as { version: number }).version;
    const pub = await publishBuilderPage(admin, id, v);
    const plain = await saveBuilderDraft(admin, id, { ...page.draft, nodes: [] }, v);
    await expect(restoreBuilderRevision(stale, id, (pub as { revisionNo: number }).revisionNo, (plain as { version: number }).version)).rejects.toBeInstanceOf(MfaRequiredError);
  });

  it("creates, renames, publishes, unpublishes and deletes new pages", async () => {
    const admin = await actorFor("super_admin");
    const address = slug();
    expect(await createBuilderPage(admin, { titleFa: "x", titleEn: "", slug: "shop" })).toEqual({ status: "slug_reserved" });
    expect(await createBuilderPage(admin, { titleFa: "", titleEn: "", slug: address })).toEqual({ status: "title" });
    const created = await createBuilderPage(admin, { titleFa: "TEST فروش ویژه", titleEn: "TEST Sale", slug: address });
    const id = (created as { id: string }).id;
    expect(await createBuilderPage(admin, { titleFa: "TEST", titleEn: "", slug: address })).toEqual({ status: "slug_taken" });
    expect(await publishedCustomPage(address)).toBeNull();

    const page = (await openBuilderPage(admin, id))!;
    const form = createNode("contactForm");
    const saved = await saveBuilderDraft(admin, id, { ...page.draft, nodes: [form], settings: { seoTitle: { fa: "TEST سئو" } } }, page.page.draftVersion);
    expect((await publishBuilderPage(admin, id, (saved as { version: number }).version)).status).toBe("ok");
    const live = await publishedCustomPage(address);
    expect(live?.document.settings.seoTitle?.fa).toBe("TEST سئو");

    // Contact form: only real forms on live pages, with the fields they ask for, a few per hour.
    expect(await submitContactForm({ pageId: id, nodeId: form.id, fields: { name: "علی", phone: "09120000000" } }, meta())).toEqual({ status: "invalid", field: "message" });
    expect(await submitContactForm({ pageId: id, nodeId: "zzzzzz", fields: { name: "a", phone: "0912", message: "m" } }, meta())).toEqual({ status: "invalid", field: null });
    const sender = { ...meta(), ipAddress: "203.0.113.77" };
    for (let i = 0; i < 5; i++) expect(await submitContactForm({ pageId: id, nodeId: form.id, fields: { name: "TEST", phone: "09120000000", message: `سلام ${i}` } }, sender)).toEqual({ status: "ok" });
    expect(await submitContactForm({ pageId: id, nodeId: form.id, fields: { name: "TEST", phone: "09120000000", message: "6" } }, sender)).toEqual({ status: "limited" });
    expect((await formMessages(admin)).some((m) => m.fields.message === "سلام 0")).toBe(true);

    const renamed = slug();
    expect((await updateBuilderPageMeta(admin, id, { titleFa: "TEST نو", titleEn: "", slug: renamed })).status).toBe("ok");
    expect(await publishedCustomPage(renamed)).not.toBeNull();
    expect((await unpublishBuilderPage(admin, id)).status).toBe("ok");
    expect(await publishedCustomPage(renamed)).toBeNull();
    expect((await deleteBuilderPage(admin, id)).status).toBe("ok");
    expect(await openBuilderPage(admin, id)).toBeNull();
    // Store pages can't be deleted or unpublished.
    const home = (await builderPages(admin)).find((p) => p.systemKey === "home")!;
    expect(await deleteBuilderPage(admin, home.id)).toEqual({ status: "system" });
    expect(await unpublishBuilderPage(admin, home.id)).toEqual({ status: "system" });
  });

  it("is Super Admin only", async () => {
    for (const level of ["business_admin", "store_staff"] as const) {
      const actor = await actorFor(level);
      await expect(builderPages(actor)).rejects.toBeInstanceOf(AuthzError);
      await expect(createBuilderPage(actor, { titleFa: "x", titleEn: "", slug: slug() })).rejects.toBeInstanceOf(AuthzError);
      await expect(formMessages(actor)).rejects.toBeInstanceOf(AuthzError);
      await expect(saveBuilderDraft(actor, "00000000-0000-7000-8000-000000000000", defaultDocument("home"), 1)).rejects.toBeInstanceOf(AuthzError);
      await expect(publishBuilderPage(actor, "00000000-0000-7000-8000-000000000000", 1)).rejects.toBeInstanceOf(AuthzError);
    }
    await expect(builderPages({ kind: "customer", userId: null, sessionId: null, level: null, permissions: [], mfaVerifiedAt: null, meta: meta() } as never)).rejects.toBeInstanceOf(AuthzError);
  });
});
