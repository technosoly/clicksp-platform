import "server-only";
import { cache } from "react";
import en from "../../../../messages/en.json";
import fa from "../../../../messages/fa.json";
import { db, transaction } from "@/lib/db";
import { logger } from "@/lib/logger";
import { recordAudit } from "@/modules/audit/service/audit";
import { mediaUrl } from "@/modules/media/domain/image-rules";
import { imageRenditions, storeImage } from "@/modules/media/service/images";
import { publicMediaKey } from "@/modules/media/service/media-info";
import { storeVideo } from "@/modules/media/service/videos";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize, AuthzError } from "@/modules/rbac/service/authorize";
import { codeOf, emptyDocument, readDocument, validateDocument, walk, type BuilderDocument, type DocProblem } from "../domain/document";
import { checkSlug, defaultDocument, isSystemPageKey, SYSTEM_PAGES, systemPage, type SlugProblem, type SystemPageKey } from "../domain/pages";
import {
  insertMissingSystemPages,
  insertPage,
  insertRevision,
  latestRevision,
  listPages,
  listRevisions,
  lockPage,
  pageById,
  pageBySystemKey,
  publishedBySlug,
  publishedById,
  publishedBySystemKey,
  publishedSlugs,
  revisionByNo,
  slugTaken,
  softDeletePage,
  updatePageMeta,
  writeDraft,
  type PageRow,
} from "../repo/builder-repo";

/**
 * The page builder (Super Admin only):
 * - appearance.edit     open the builder, save drafts, create pages, change titles;
 * - appearance.code     change custom CSS, custom HTML blocks or scripts (fresh two-factor check);
 * - appearance.publish  publish, unpublish, delete, change a live page's address, take back
 *                       an older version (fresh two-factor check).
 * All three can only be held at level 1. Visitors see the newest published
 * revision of a page; drafts reach only the builder's preview.
 */

type Perm = "appearance.edit" | "appearance.code" | "appearance.publish";

async function allow(actor: Actor, permission: Perm): Promise<string> {
  if (actor.kind !== "admin" || !actor.userId) throw new AuthzError(permission, "not_admin");
  await authorize(actor, permission);
  return actor.userId;
}

const TITLES = { fa: fa.Builder.pages, en: en.Builder.pages } as Record<"fa" | "en", Record<SystemPageKey, string>>;

/** Built-in parts a page may show (none on new pages). */
export function nativesOf(page: Pick<PageRow, "systemKey">): readonly string[] {
  return page.systemKey && isSystemPageKey(page.systemKey) ? systemPage(page.systemKey).natives : [];
}

async function ensureSystemPages(): Promise<void> {
  await insertMissingSystemPages(
    db(),
    SYSTEM_PAGES.map((p) => ({ key: p.key, titleFa: TITLES.fa[p.key], titleEn: TITLES.en[p.key], draft: defaultDocument(p.key) })),
  );
}

// Editor ----------------------------------------------------------------------------------------

export type PageSummary = PageRow & { lastRevision: number | null; lastPublishedAt: Date | null; region: boolean };

export async function builderPages(actor: Actor): Promise<PageSummary[]> {
  await allow(actor, "appearance.edit");
  await ensureSystemPages();
  const rows = await listPages(db());
  return rows.map((r) => ({ ...r, region: !!r.systemKey && isSystemPageKey(r.systemKey) && systemPage(r.systemKey).region }));
}

export type OpenedPage = {
  page: PageRow;
  natives: readonly string[];
  draft: BuilderDocument;
  published: BuilderDocument | null;
  publishedNo: number | null;
  history: { revisionNo: number; restoredFrom: number | null; publishedAt: Date; by: string }[];
};

export async function openBuilderPage(actor: Actor, id: string): Promise<OpenedPage | null> {
  await allow(actor, "appearance.edit");
  const page = await pageById(db(), id);
  if (!page) return null;
  const natives = nativesOf(page);
  const [latest, history] = await Promise.all([latestRevision(db(), id), listRevisions(db(), id, 50)]);
  const fallback = page.systemKey && isSystemPageKey(page.systemKey) ? defaultDocument(page.systemKey) : emptyDocument();
  return {
    page: { id: page.id, systemKey: page.systemKey, slug: page.slug, titleFa: page.titleFa, titleEn: page.titleEn, isPublished: page.isPublished, draftVersion: page.draftVersion, updatedAt: page.updatedAt },
    natives,
    draft: readDocument(page.draft, natives) ?? fallback,
    published: latest ? readDocument(latest.document, natives) : null,
    publishedNo: latest?.revisionNo ?? null,
    history: history.map((h) => ({ revisionNo: h.revisionNo, restoredFrom: h.restoredFrom, publishedAt: h.publishedAt, by: h.publishedBy.name || h.publishedBy.username || "" })),
  };
}

/** The draft of a store page or the header / footer, for the builder's preview frame. */
export async function draftOfSystemPage(actor: Actor, key: SystemPageKey): Promise<{ id: string; document: BuilderDocument } | null> {
  await allow(actor, "appearance.edit");
  const page = await pageBySystemKey(db(), key);
  if (!page) return null;
  return { id: page.id, document: readDocument(page.draft, nativesOf(page)) ?? defaultDocument(key) };
}

/** The draft of a page by id, for the builder's preview frame. */
export async function draftOfPage(actor: Actor, id: string): Promise<{ page: PageRow; document: BuilderDocument } | null> {
  await allow(actor, "appearance.edit");
  const page = await pageById(db(), id);
  if (!page) return null;
  const { draft, ...meta } = page;
  return { page: meta, document: readDocument(draft, nativesOf(page)) ?? emptyDocument() };
}

export type SaveResult = { status: "ok"; version: number } | { status: "conflict" } | { status: "not_found" } | { status: "invalid"; error: DocProblem };

/** Saves a page's working draft. A change to its code (custom CSS, HTML or scripts) also needs appearance.code. */
export async function saveBuilderDraft(actor: Actor, id: string, input: unknown, version: number): Promise<SaveResult> {
  const userId = await allow(actor, "appearance.edit");
  const page = await pageById(db(), id);
  if (!page) return { status: "not_found" };
  const natives = nativesOf(page);
  const checked = validateDocument(input, natives);
  if ("error" in checked) return { status: "invalid", error: checked.error };
  const before = readDocument(page.draft, natives) ?? emptyDocument();
  const codeChanged = codeOf(before) !== codeOf(checked.document);
  if (codeChanged) await allow(actor, "appearance.code");
  return transaction(async (tx) => {
    const saved = await writeDraft(tx, { id, draft: checked.document, version, userId });
    if (saved === null) return { status: "conflict" } as const;
    if (codeChanged) {
      await recordAudit(tx, actor.meta, { actorUserId: userId, action: "builder.code_changed", entityType: "builder_page", entityId: id, before: { code: codeOf(before) }, after: { code: codeOf(checked.document) } });
    }
    return { status: "ok", version: saved } as const;
  });
}

export type PublishResult = { status: "ok"; revisionNo: number } | { status: "conflict" } | { status: "not_found" } | { status: "invalid"; error: DocProblem };

/** Publishes a page's draft as a new revision; a new page also goes live. */
export async function publishBuilderPage(actor: Actor, id: string, version: number): Promise<PublishResult> {
  const userId = await allow(actor, "appearance.publish");
  const result = await transaction(async (tx) => {
    const page = await lockPage(tx, id);
    if (!page) return { status: "not_found" } as const;
    if (page.draftVersion !== version) return { status: "conflict" } as const;
    const checked = validateDocument(page.draft, nativesOf(page));
    if ("error" in checked) return { status: "invalid", error: checked.error } as const;
    const before = await latestRevision(tx, id);
    const revisionNo = await insertRevision(tx, { pageId: id, document: checked.document, userId, restoredFrom: null });
    if (!page.isPublished) await updatePageMeta(tx, id, { isPublished: true, userId });
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "builder.published",
      entityType: "builder_page",
      entityId: id,
      before: before ? { revisionNo: before.revisionNo } : undefined,
      after: { revisionNo, slug: page.slug, systemKey: page.systemKey },
    });
    return { status: "ok", revisionNo } as const;
  });
  if (result.status === "ok") forgetPublished();
  return result;
}

/** Takes a new page off the site (its drafts and history stay). Store pages can't be unpublished. */
export async function unpublishBuilderPage(actor: Actor, id: string): Promise<{ status: "ok" | "not_found" | "system" }> {
  const userId = await allow(actor, "appearance.publish");
  const result = await transaction(async (tx) => {
    const page = await lockPage(tx, id);
    if (!page) return { status: "not_found" } as const;
    if (page.systemKey) return { status: "system" } as const;
    await updatePageMeta(tx, id, { isPublished: false, userId });
    await recordAudit(tx, actor.meta, { actorUserId: userId, action: "builder.unpublished", entityType: "builder_page", entityId: id, after: { slug: page.slug } });
    return { status: "ok" } as const;
  });
  forgetPublished();
  return result;
}

/** Puts an older published version back in the draft; publishing it is a separate step. */
export async function restoreBuilderRevision(actor: Actor, id: string, revisionNo: number, version: number): Promise<SaveResult> {
  const userId = await allow(actor, "appearance.publish");
  const page = await pageById(db(), id);
  if (!page) return { status: "not_found" };
  const revision = Number.isInteger(revisionNo) && revisionNo > 0 ? await revisionByNo(db(), id, revisionNo) : null;
  if (!revision) return { status: "not_found" };
  const natives = nativesOf(page);
  const document = readDocument(revision.document, natives);
  if (!document) return { status: "invalid", error: { path: "", problem: "invalid" } };
  // Taking back older code is a code change like any other.
  const before = readDocument(page.draft, natives) ?? emptyDocument();
  const codeChanged = codeOf(before) !== codeOf(document);
  if (codeChanged) await allow(actor, "appearance.code");
  return transaction(async (tx) => {
    const saved = await writeDraft(tx, { id, draft: document, version, userId });
    if (saved === null) return { status: "conflict" } as const;
    if (codeChanged) {
      await recordAudit(tx, actor.meta, { actorUserId: userId, action: "builder.code_changed", entityType: "builder_page", entityId: id, before: { code: codeOf(before) }, after: { code: codeOf(document), revisionNo } });
    }
    await recordAudit(tx, actor.meta, { actorUserId: userId, action: "builder.restored_to_draft", entityType: "builder_page", entityId: id, after: { revisionNo } });
    return { status: "ok", version: saved } as const;
  });
}

export type MetaInput = { titleFa: string; titleEn: string; slug?: string };
export type MetaResult = { status: "ok"; id: string } | { status: "not_found" | "system" | "slug_taken" | "title" } | { status: SlugProblem };

function checkTitles(input: MetaInput): boolean {
  const fa = input.titleFa.trim();
  return fa.length >= 1 && fa.length <= 200 && input.titleEn.trim().length <= 200;
}

/** Creates an unpublished page, empty or as a copy of another page's draft (built-in parts left out). */
export async function createBuilderPage(actor: Actor, input: MetaInput, copyOf: string | null = null): Promise<MetaResult> {
  const userId = await allow(actor, "appearance.edit");
  const slug = (input.slug ?? "").trim().toLowerCase();
  if (!checkTitles(input)) return { status: "title" };
  const problem = checkSlug(slug);
  if (problem) return { status: problem };
  let draft = emptyDocument();
  if (copyOf) {
    const source = await pageById(db(), copyOf);
    if (!source) return { status: "not_found" };
    const doc = readDocument(source.draft, nativesOf(source)) ?? emptyDocument();
    const strip = (nodes: BuilderDocument["nodes"]): BuilderDocument["nodes"] => nodes.filter((n) => n.type !== "native").map((n) => (n.children ? { ...n, children: strip(n.children) } : n));
    draft = { ...doc, nodes: strip(doc.nodes) };
    // Code copied into a new page is a code change.
    if (codeOf(draft) !== codeOf(emptyDocument())) await allow(actor, "appearance.code");
  }
  return transaction(async (tx) => {
    if (await slugTaken(tx, slug, null)) return { status: "slug_taken" } as const;
    const id = await insertPage(tx, { slug, titleFa: input.titleFa.trim(), titleEn: input.titleEn.trim(), draft, userId });
    await recordAudit(tx, actor.meta, { actorUserId: userId, action: "builder.page_created", entityType: "builder_page", entityId: id, after: { slug, copyOf } });
    return { status: "ok", id } as const;
  });
}

/** Renames a page or changes a new page's address (the address of a live page needs appearance.publish). */
export async function updateBuilderPageMeta(actor: Actor, id: string, input: MetaInput): Promise<MetaResult> {
  const userId = await allow(actor, "appearance.edit");
  if (!checkTitles(input)) return { status: "title" };
  const page = await pageById(db(), id);
  if (!page) return { status: "not_found" };
  let slug: string | undefined;
  if (input.slug !== undefined && !page.systemKey) {
    slug = input.slug.trim().toLowerCase();
    const problem = checkSlug(slug);
    if (problem) return { status: problem };
    if (slug === page.slug) slug = undefined;
    else if (page.isPublished) await allow(actor, "appearance.publish");
  }
  const result = await transaction(async (tx) => {
    if (slug && (await slugTaken(tx, slug, id))) return { status: "slug_taken" } as const;
    await updatePageMeta(tx, id, { titleFa: input.titleFa.trim(), titleEn: input.titleEn.trim(), ...(slug ? { slug } : {}), userId });
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "builder.page_renamed",
      entityType: "builder_page",
      entityId: id,
      before: { titleFa: page.titleFa, titleEn: page.titleEn, slug: page.slug },
      after: { titleFa: input.titleFa.trim(), titleEn: input.titleEn.trim(), slug: slug ?? page.slug },
    });
    return { status: "ok", id } as const;
  });
  forgetPublished();
  return result;
}

/** Deletes a new page (kept in the database, gone from the site and the builder). Store pages can't be deleted. */
export async function deleteBuilderPage(actor: Actor, id: string): Promise<{ status: "ok" | "not_found" | "system" }> {
  const userId = await allow(actor, "appearance.publish");
  const result = await transaction(async (tx) => {
    const page = await lockPage(tx, id);
    if (!page) return { status: "not_found" } as const;
    if (page.systemKey) return { status: "system" } as const;
    await softDeletePage(tx, id, userId);
    await recordAudit(tx, actor.meta, { actorUserId: userId, action: "builder.page_deleted", entityType: "builder_page", entityId: id, before: { slug: page.slug, titleFa: page.titleFa } });
    return { status: "ok" } as const;
  });
  forgetPublished();
  return result;
}

// Visitors --------------------------------------------------------------------------------------

const TTL_MS = 30_000;
const memo = new Map<string, { at: number; value: unknown }>();

function forgetPublished() {
  memo.clear();
}

async function remembered<T>(key: string, load: () => Promise<T>, fallback: T, now = Date.now()): Promise<T> {
  const hit = memo.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.value as T;
  if (process.env.NEXT_PHASE === "phase-production-build") return fallback;
  try {
    const value = await load();
    memo.set(key, { at: now, value });
    return value;
  } catch (error) {
    logger.error("builder: published page unavailable", { key, error: String(error) });
    return (hit?.value as T | undefined) ?? fallback;
  }
}

/**
 * The published document of a store page, the header or the footer (no
 * actor: public). Until one is published, or if it no longer validates,
 * the page shows its built-in parts as before.
 */
export async function publishedSystemDocument(key: SystemPageKey): Promise<{ id: string | null; document: BuilderDocument }> {
  return remembered(
    `sys:${key}`,
    async () => {
      const row = await publishedBySystemKey(db(), key);
      const doc = row ? readDocument(row.document, systemPage(key).natives) : null;
      return { id: row?.id ?? null, document: doc ?? defaultDocument(key) };
    },
    { id: null, document: defaultDocument(key) },
  );
}

export const shopSystemDocument = cache((key: SystemPageKey) => publishedSystemDocument(key));

export type PublishedCustomPage = { id: string; title: { fa: string; en: string }; document: BuilderDocument; publishedAt: Date };

/** A live new page by its address (no actor: public). */
export const publishedCustomPage = cache(async (slug: string): Promise<PublishedCustomPage | null> => {
  if (checkSlug(slug) !== null) return null;
  return remembered(
    `page:${slug}`,
    async () => {
      const row = await publishedBySlug(db(), slug);
      const doc = row ? readDocument(row.document, []) : null;
      return row && doc ? { id: row.id, title: { fa: row.titleFa, en: row.titleEn }, document: doc, publishedAt: row.publishedAt } : null;
    },
    null,
  );
});

/** Live new pages for the sitemap. */
export async function customPagesSitemap(): Promise<{ slug: string; updatedAt: Date }[]> {
  try {
    return await publishedSlugs(db());
  } catch (error) {
    logger.error("builder: sitemap pages unavailable", { error: String(error) });
    return [];
  }
}

/** True when a published document holds a contact form with this node id (contact form sending). */
export function hasContactForm(doc: BuilderDocument, nodeId: string): boolean {
  for (const { node } of walk(doc.nodes)) if (node.id === nodeId && node.type === "contactForm") return true;
  return false;
}

/**
 * The code of an "HTML / custom code" element, for its isolated frame:
 * from the published page (public), or from the draft for the builder's
 * preview (an actor with appearance.edit).
 */
export async function embedCode(pageId: string, nodeId: string, draftFor: Actor | null): Promise<string | null> {
  if (!/^[0-9a-f-]{36}$/i.test(pageId) || !/^[a-z0-9]{6,16}$/.test(nodeId)) return null;
  let doc: BuilderDocument | null = null;
  if (draftFor) {
    const draft = await draftOfPage(draftFor, pageId);
    doc = draft?.document ?? null;
  } else {
    const row = await publishedById(db(), pageId);
    if (!row || (!row.systemKey && !row.isPublished)) return null;
    doc = readDocument(row.document, nativesOf(row));
  }
  if (!doc) return null;
  for (const { node } of walk(doc.nodes)) if (node.id === nodeId && node.type === "html") return String(node.props.code ?? "");
  return null;
}

/** Refuses anyone but a Super Admin with appearance.edit (builder preview helpers). */
export async function assertBuilderAccess(actor: Actor): Promise<void> {
  await allow(actor, "appearance.edit");
}

// Uploads -----------------------------------------------------------------------------------------

export type UploadResult = { status: "ok"; src: string; w?: number; h?: number } | { status: "invalid"; problem: string };

/**
 * A picture or a short video for a builder element (appearance.edit and
 * media.upload). Pictures are checked and re-encoded by the media module;
 * the largest rendition is used (pages are already sized by their CSS).
 */
export async function uploadBuilderMedia(actor: Actor, file: { name: string; bytes: Uint8Array }, kind: "image" | "video"): Promise<UploadResult> {
  await allow(actor, "appearance.edit");
  if (kind === "video") {
    const stored = await storeVideo(actor, file, { categoryIds: [] });
    if (stored.status !== "ok") return { status: "invalid", problem: stored.field };
    const key = await publicMediaKey(stored.mediaId);
    return key ? { status: "ok", src: mediaUrl(key) } : { status: "invalid", problem: "video_type" };
  }
  const stored = await storeImage(actor, file, { categoryIds: [] });
  if (stored.status !== "ok") return { status: "invalid", problem: stored.field };
  const largest = (await imageRenditions(stored.mediaId)).at(-1);
  if (!largest) return { status: "invalid", problem: "image_type" };
  return { status: "ok", src: mediaUrl(largest.key), w: largest.width, h: largest.height };
}
