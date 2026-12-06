"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { searchShop, shopMenuCategories } from "@/modules/catalog/service/storefront";
import { requireAdmin } from "@/modules/identity/api/admin-guard";
import type { Actor } from "@/modules/rbac/domain/actor";
import { AuthzError, MfaRequiredError } from "@/modules/rbac/service/authorize";
import type { DocProblem } from "../domain/document";
import {
  assertBuilderAccess,
  createBuilderPage,
  deleteBuilderPage,
  publishBuilderPage,
  restoreBuilderRevision,
  saveBuilderDraft,
  unpublishBuilderPage,
  updateBuilderPageMeta,
  uploadBuilderMedia,
} from "../service/builder";

/**
 * Server Actions of the page builder. The services authorize every call
 * (appearance.* permissions, Super Admin only); this is glue that checks the
 * shape of the input and turns errors into plain results the editor shows.
 */

export type BuilderError = "mfa_required" | "forbidden" | "conflict" | "invalid" | "not_found" | "system" | "slug_taken" | "slug_format" | "slug_reserved" | "title" | "unexpected";
export type BuilderActionResult = { ok: true; version?: number; revisionNo?: number; id?: string } | { ok: false; error: BuilderError; problem?: DocProblem | string };

const Version = z.number().int().min(0).max(2_147_483_647);
const Id = z.string().uuid();
const Locale = z.enum(["fa", "en"]).catch("fa");

async function run(locale: unknown, fn: (actor: Actor) => Promise<BuilderActionResult>): Promise<BuilderActionResult> {
  const { actor } = await requireAdmin(Locale.parse(locale));
  try {
    return await fn(actor);
  } catch (error) {
    if (error instanceof MfaRequiredError) return { ok: false, error: "mfa_required" };
    if (error instanceof AuthzError) return { ok: false, error: "forbidden" };
    logger.error("page builder action failed", { error: String(error) });
    return { ok: false, error: "unexpected" };
  }
}

/** Store pages read published documents on every request; nothing is cached across requests. */
const refresh = () => revalidatePath("/", "layout");

export async function saveBuilderDraftAction(locale: string, id: string, document: unknown, version: number): Promise<BuilderActionResult> {
  return run(locale, async (actor) => {
    const i = Id.safeParse(id);
    const v = Version.safeParse(version);
    if (!i.success || !v.success) return { ok: false, error: "invalid" };
    const r = await saveBuilderDraft(actor, i.data, document, v.data);
    if (r.status === "ok") return { ok: true, version: r.version };
    if (r.status === "invalid") return { ok: false, error: "invalid", problem: r.error };
    return { ok: false, error: r.status };
  });
}

export async function publishBuilderPageAction(locale: string, id: string, version: number): Promise<BuilderActionResult> {
  return run(locale, async (actor) => {
    const i = Id.safeParse(id);
    const v = Version.safeParse(version);
    if (!i.success || !v.success) return { ok: false, error: "invalid" };
    const r = await publishBuilderPage(actor, i.data, v.data);
    if (r.status === "ok") {
      refresh();
      return { ok: true, revisionNo: r.revisionNo };
    }
    if (r.status === "invalid") return { ok: false, error: "invalid", problem: r.error };
    return { ok: false, error: r.status };
  });
}

export async function unpublishBuilderPageAction(locale: string, id: string): Promise<BuilderActionResult> {
  return run(locale, async (actor) => {
    const i = Id.safeParse(id);
    if (!i.success) return { ok: false, error: "invalid" };
    const r = await unpublishBuilderPage(actor, i.data);
    if (r.status !== "ok") return { ok: false, error: r.status };
    refresh();
    return { ok: true };
  });
}

export async function restoreBuilderRevisionAction(locale: string, id: string, revisionNo: number, version: number): Promise<BuilderActionResult> {
  return run(locale, async (actor) => {
    const i = Id.safeParse(id);
    const v = Version.safeParse(version);
    const n = Version.safeParse(revisionNo);
    if (!i.success || !v.success || !n.success) return { ok: false, error: "invalid" };
    const r = await restoreBuilderRevision(actor, i.data, n.data, v.data);
    if (r.status === "ok") return { ok: true, version: r.version };
    if (r.status === "invalid") return { ok: false, error: "invalid", problem: r.error };
    return { ok: false, error: r.status };
  });
}

const Meta = z.object({ titleFa: z.string().max(200), titleEn: z.string().max(200), slug: z.string().max(200).optional() }).strict();

export async function createBuilderPageAction(locale: string, input: unknown, copyOf: string | null): Promise<BuilderActionResult> {
  return run(locale, async (actor) => {
    const m = Meta.safeParse(input);
    const c = copyOf === null ? null : Id.safeParse(copyOf);
    if (!m.success || (c && !c.success)) return { ok: false, error: "invalid" };
    const r = await createBuilderPage(actor, m.data, c?.data ?? null);
    return r.status === "ok" ? { ok: true, id: r.id } : { ok: false, error: r.status };
  });
}

export async function updateBuilderPageMetaAction(locale: string, id: string, input: unknown): Promise<BuilderActionResult> {
  return run(locale, async (actor) => {
    const i = Id.safeParse(id);
    const m = Meta.safeParse(input);
    if (!i.success || !m.success) return { ok: false, error: "invalid" };
    const r = await updateBuilderPageMeta(actor, i.data, m.data);
    if (r.status !== "ok") return { ok: false, error: r.status };
    refresh();
    return { ok: true, id: r.id };
  });
}

export async function deleteBuilderPageAction(locale: string, id: string): Promise<BuilderActionResult> {
  return run(locale, async (actor) => {
    const i = Id.safeParse(id);
    if (!i.success) return { ok: false, error: "invalid" };
    const r = await deleteBuilderPage(actor, i.data);
    if (r.status !== "ok") return { ok: false, error: r.status };
    refresh();
    return { ok: true };
  });
}

export type UploadActionResult = { ok: true; src: string; w?: number; h?: number } | { ok: false; error: BuilderError | string };

/** One picture or video file (form field "file", kind "image" or "video"). */
export async function uploadBuilderMediaAction(locale: string, form: FormData): Promise<UploadActionResult> {
  const { actor } = await requireAdmin(Locale.parse(locale));
  const file = form.get("file");
  const kind = form.get("kind") === "video" ? "video" : "image";
  if (!(file instanceof File) || file.size === 0) return { ok: false, error: "invalid" };
  if (file.size > 10 * 1024 * 1024) return { ok: false, error: kind === "video" ? "video_too_large" : "image_too_large" };
  try {
    const r = await uploadBuilderMedia(actor, { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }, kind);
    return r.status === "ok" ? { ok: true, src: r.src, w: r.w, h: r.h } : { ok: false, error: r.problem };
  } catch (error) {
    if (error instanceof MfaRequiredError) return { ok: false, error: "mfa_required" };
    if (error instanceof AuthzError) return { ok: false, error: "forbidden" };
    logger.error("page builder upload failed", { error: String(error) });
    return { ok: false, error: "unexpected" };
  }
}

export type PickOption = { value: string; label: string };

/** Products (by search) and categories for the product and category pickers of store elements. */
export async function builderPickOptionsAction(locale: string, kind: "product" | "category", query: string): Promise<PickOption[]> {
  const l = Locale.parse(locale);
  const { actor } = await requireAdmin(l);
  try {
    await assertBuilderAccess(actor);
  } catch {
    return [];
  }
  const q = String(query ?? "").slice(0, 100);
  if (kind === "category") {
    const cats = await shopMenuCategories(l);
    const all = cats.flatMap((c) => [{ value: c.slug, label: c.name }, ...c.children.map((s) => ({ value: s.slug, label: `${c.name} › ${s.name}` }))]);
    return (q ? all.filter((o) => o.label.includes(q) || o.value.includes(q)) : all).slice(0, 50);
  }
  if (q.trim().length < 2) return [];
  const found = await searchShop(l, q, 1);
  return found.products.slice(0, 20).map((p) => ({ value: p.slug, label: `${p.title} (${p.sku})` }));
}
