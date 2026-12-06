import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { currentRequestMeta } from "@/lib/http/server";
import { currentAdmin } from "@/modules/identity/api/admin-guard";
import { adminActor } from "@/modules/identity/service/admin-auth";
import { assertBuilderAccess } from "@/modules/pagebuilder/service/builder";
import type { Actor } from "@/modules/rbac/domain/actor";

/**
 * The page builder's canvas: a store page opened in the builder's frame with
 * ?look-preview=1&pb-edit=<page id> (the proxy turns that into the
 * x-pb-edit request header). Drafts are shown only to a signed-in admin
 * whose two-factor check is done and who may use the builder
 * (appearance.edit, Super Admin); anyone else gets the published page.
 */
export const builderEditContext = cache(async (): Promise<{ actor: Actor; pageId: string } | null> => {
  const h = await headers();
  const pageId = h.get("x-pb-edit");
  if (!pageId) return null;
  // Only the builder's own frame: the proxy sets the header together with the strict policy, and a
  // browser that says what it is loading must say "iframe" (some proxies and CDNs drop the header,
  // so its absence is allowed: the signed-in Super Admin check below is what guards drafts).
  const dest = h.get("sec-fetch-dest");
  if ((dest && dest !== "iframe") || !h.get("content-security-policy")?.includes("'strict-dynamic'")) return null;
  const ctx = await currentAdmin();
  if (!ctx || ctx.mfa !== "ok") return null;
  const actor = adminActor(ctx, await currentRequestMeta());
  try {
    await assertBuilderAccess(actor);
  } catch {
    return null;
  }
  return { actor, pageId };
});
