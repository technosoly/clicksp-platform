import { afterAll, describe, expect, it } from "vitest";
import { db as prisma } from "@/lib/db";
import { EMPTY_DOCUMENT, type LookDocument } from "@/modules/appearance/domain/document";
import { appearanceEditor, publishAppearance, publishedLook, restoreAppearanceRevision, saveAppearanceDraft } from "@/modules/appearance/service/appearance";
import { AuthzError, MfaRequiredError } from "@/modules/rbac/service/authorize";
import { actorFor, q } from "./admin-actors";

/**
 * The page appearance editor's service: draft, publish, history, and who may
 * do what. Revisions are append-only, so the tests end by publishing an
 * empty look; the draft row is removed.
 */
afterAll(async () => {
  const admin = await actorFor("super_admin");
  const { version } = await appearanceEditor(admin);
  const saved = await saveAppearanceDraft(admin, EMPTY_DOCUMENT, version);
  if (saved.status === "ok") await publishAppearance(admin, saved.version);
  await q("DELETE FROM appearance_drafts");
  await prisma().$disconnect();
});

const look = (fontSize: number, css = ""): LookDocument => ({
  v: 1,
  tokens: { "brand-orange": "#aa5500" },
  pages: { home: { elements: { latestHeading: { desktop: { fontSize }, mobile: { hidden: true } } }, ...(css ? { css } : {}) } },
  text: { "Shop.categories": { fa: "TEST گروه‌ها" } },
});

describe("appearance editor", () => {
  it("saves a draft that visitors don't see until it is published, then audits the publish", async () => {
    const admin = await actorFor("super_admin");
    const before = await appearanceEditor(admin);
    const saved = await saveAppearanceDraft(admin, look(33), before.version);
    expect(saved.status).toBe("ok");
    const version = (saved as { version: number }).version;
    expect((await appearanceEditor(admin)).draft).toEqual(look(33));
    expect((await publishedLook(Date.now() + 60_000)).pages.home?.elements?.latestHeading?.desktop?.fontSize).not.toBe(33);

    // A save from an out-of-date editor is refused instead of overwriting.
    expect(await saveAppearanceDraft(admin, look(34), before.version)).toEqual({ status: "conflict" });
    expect(await publishAppearance(admin, before.version)).toEqual({ status: "conflict" });

    const published = await publishAppearance(admin, version);
    expect(published.status).toBe("ok");
    const revisionNo = (published as { revisionNo: number }).revisionNo;
    expect(await publishedLook()).toEqual(look(33));
    const after = await appearanceEditor(admin);
    expect(after.publishedNo).toBe(revisionNo);
    expect(after.history[0]?.revisionNo).toBe(revisionNo);
    const [audit] = await q<{ after: { revisionNo: number } }>("SELECT after FROM audit_logs WHERE action = 'appearance.published' AND actor_user_id = $1 ORDER BY occurred_at DESC LIMIT 1", [admin.userId]);
    expect(audit?.after.revisionNo).toBe(revisionNo);
  });

  it("refuses unsafe documents without writing", async () => {
    const admin = await actorFor("super_admin");
    const { version, draft } = await appearanceEditor(admin);
    expect(await saveAppearanceDraft(admin, look(33, "body { background: url(https://evil.test/x) }"), version)).toMatchObject({ status: "invalid", error: { problem: "css_forbidden" } });
    expect(await saveAppearanceDraft(admin, { ...look(33), pages: { nowhere: {} } }, version)).toMatchObject({ status: "invalid", error: { problem: "unknown_page" } });
    expect(await saveAppearanceDraft(admin, { ...look(33), text: { "Admin.nav.appearance": { fa: "x" } } }, version)).toMatchObject({ status: "invalid", error: { problem: "not_editable" } });
    expect((await appearanceEditor(admin)).draft).toEqual(draft);
  });

  it("asks for a fresh two-factor check to change custom CSS or publish, and audits code changes", async () => {
    const admin = await actorFor("super_admin");
    const stale = { ...admin, mfaVerifiedAt: new Date(0) };
    const { version } = await appearanceEditor(admin);
    await expect(saveAppearanceDraft(stale, look(35, "a { gap: 3px }"), version)).rejects.toBeInstanceOf(MfaRequiredError);
    await expect(publishAppearance(stale, version)).rejects.toBeInstanceOf(MfaRequiredError);
    // Element styles alone need only appearance.edit.
    const styled = await saveAppearanceDraft(stale, look(35), version);
    expect(styled.status).toBe("ok");

    const coded = await saveAppearanceDraft(admin, look(35, "a { gap: 3px }"), (styled as { version: number }).version);
    expect(coded.status).toBe("ok");
    const [audit] = await q<{ after: { pages: Record<string, string> } }>("SELECT after FROM audit_logs WHERE action = 'appearance.code_changed' AND actor_user_id = $1 ORDER BY occurred_at DESC LIMIT 1", [admin.userId]);
    expect(audit?.after.pages.home).toBe("a { gap: 3px }");
  });

  it("puts an older version back in the draft without publishing it", async () => {
    const admin = await actorFor("super_admin");
    const { history, version, published } = await appearanceEditor(admin);
    const oldest = history.at(-1)!;
    const restored = await restoreAppearanceRevision(admin, oldest.revisionNo, version);
    expect(restored.status).toBe("ok");
    expect(await restoreAppearanceRevision(admin, 999_999, (restored as { version: number }).version)).toEqual({ status: "not_found" });
    const now = await appearanceEditor(admin);
    expect(now.published).toEqual(published);
    const [audit] = await q<{ after: { revisionNo: number } }>("SELECT after FROM audit_logs WHERE action = 'appearance.restored_to_draft' AND actor_user_id = $1 ORDER BY occurred_at DESC LIMIT 1", [admin.userId]);
    expect(audit?.after.revisionNo).toBe(oldest.revisionNo);
  });

  it("keeps published revisions append-only", async () => {
    await expect(q("UPDATE appearance_revisions SET document = '{}'::jsonb")).rejects.toThrow();
    await expect(q("DELETE FROM appearance_revisions")).rejects.toThrow();
  });

  it("is closed to Business Admins and Store Staff, and a level-2 role can't be given its permissions", async () => {
    for (const level of ["business_admin", "store_staff"] as const) {
      const actor = await actorFor(level);
      await expect(appearanceEditor(actor)).rejects.toBeInstanceOf(AuthzError);
      await expect(saveAppearanceDraft(actor, look(36), 1)).rejects.toBeInstanceOf(AuthzError);
      await expect(publishAppearance(actor, 1)).rejects.toBeInstanceOf(AuthzError);
      await expect(restoreAppearanceRevision(actor, 1, 1)).rejects.toBeInstanceOf(AuthzError);
    }
    await expect(
      q("INSERT INTO role_permissions (role_id, permission_id) SELECT r.id, p.id FROM roles r, permissions p WHERE r.key = 'business_admin' AND p.key = 'appearance.edit'"),
    ).rejects.toThrow();
  });
});
