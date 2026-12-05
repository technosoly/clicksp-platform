"use server";

import { z } from "zod";
import { requireAdmin } from "@/modules/identity/api/admin-guard";
import { logger } from "@/lib/logger";
import { AuthzError, MfaRequiredError } from "@/modules/rbac/service/authorize";
import type { Actor } from "@/modules/rbac/domain/actor";
import type { DocumentProblem } from "../domain/document";
import { publishAppearance, restoreAppearanceRevision, saveAppearanceDraft } from "../service/appearance";

/**
 * Server Actions of the page appearance editor. The services authorize every
 * call (appearance.* permissions, Super Admin only); this is only glue that
 * turns errors into plain results the editor can show.
 */

export type EditorActionResult =
  | { ok: true; version?: number; revisionNo?: number }
  | { ok: false; error: "mfa_required" | "forbidden" | "conflict" | "invalid" | "not_found" | "nothing" | "unexpected"; problem?: DocumentProblem };

const Version = z.number().int().min(0).max(2_147_483_647);
const Locale = z.enum(["fa", "en"]).catch("fa");

async function run(locale: unknown, fn: (actor: Actor) => Promise<EditorActionResult>): Promise<EditorActionResult> {
  const { actor } = await requireAdmin(Locale.parse(locale));
  try {
    return await fn(actor);
  } catch (error) {
    if (error instanceof MfaRequiredError) return { ok: false, error: "mfa_required" };
    if (error instanceof AuthzError) return { ok: false, error: "forbidden" };
    logger.error("appearance action failed", { error: String(error) });
    return { ok: false, error: "unexpected" };
  }
}

export async function saveDraftAction(locale: string, document: unknown, version: number): Promise<EditorActionResult> {
  return run(locale, async (actor) => {
    const v = Version.safeParse(version);
    if (!v.success) return { ok: false, error: "invalid" };
    const r = await saveAppearanceDraft(actor, document, v.data);
    if (r.status === "ok") return { ok: true, version: r.version };
    if (r.status === "conflict") return { ok: false, error: "conflict" };
    return { ok: false, error: "invalid", problem: r.error };
  });
}

export async function publishAction(locale: string, version: number): Promise<EditorActionResult> {
  return run(locale, async (actor) => {
    const v = Version.safeParse(version);
    if (!v.success) return { ok: false, error: "invalid" };
    const r = await publishAppearance(actor, v.data);
    if (r.status === "ok") return { ok: true, revisionNo: r.revisionNo };
    return { ok: false, error: r.status };
  });
}

export async function restoreAction(locale: string, revisionNo: number, version: number): Promise<EditorActionResult> {
  return run(locale, async (actor) => {
    const v = Version.safeParse(version);
    if (!v.success || !Number.isInteger(revisionNo)) return { ok: false, error: "invalid" };
    const r = await restoreAppearanceRevision(actor, revisionNo, v.data);
    if (r.status === "ok") return { ok: true, version: r.version };
    if (r.status === "invalid") return { ok: false, error: "invalid", problem: r.error };
    return { ok: false, error: r.status };
  });
}
