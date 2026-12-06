import type { DbClient } from "@/lib/db";

/** The only code that reads and writes the page builder tables. */

export type PageRow = {
  id: string;
  systemKey: string | null;
  slug: string | null;
  titleFa: string;
  titleEn: string;
  isPublished: boolean;
  draftVersion: number;
  updatedAt: Date;
};

const PAGE = { id: true, systemKey: true, slug: true, titleFa: true, titleEn: true, isPublished: true, draftVersion: true, updatedAt: true } as const;

export async function listPages(client: DbClient): Promise<(PageRow & { lastRevision: number | null; lastPublishedAt: Date | null })[]> {
  const rows = await client.builderPage.findMany({
    where: { deletedAt: null },
    orderBy: [{ systemKey: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }],
    select: { ...PAGE, revisions: { orderBy: { revisionNo: "desc" }, take: 1, select: { revisionNo: true, publishedAt: true } } },
  });
  return rows.map(({ revisions, ...r }) => ({ ...r, lastRevision: revisions[0]?.revisionNo ?? null, lastPublishedAt: revisions[0]?.publishedAt ?? null }));
}

export async function pageById(client: DbClient, id: string): Promise<(PageRow & { draft: unknown }) | null> {
  return client.builderPage.findFirst({ where: { id, deletedAt: null }, select: { ...PAGE, draft: true } });
}

export async function pageBySystemKey(client: DbClient, key: string): Promise<(PageRow & { draft: unknown }) | null> {
  return client.builderPage.findFirst({ where: { systemKey: key, deletedAt: null }, select: { ...PAGE, draft: true } });
}

export async function pageBySlug(client: DbClient, slug: string): Promise<(PageRow & { draft: unknown }) | null> {
  return client.builderPage.findFirst({ where: { slug, deletedAt: null }, select: { ...PAGE, draft: true } });
}

export async function slugTaken(client: DbClient, slug: string, exceptId: string | null): Promise<boolean> {
  const row = await client.builderPage.findFirst({ where: { slug, deletedAt: null, ...(exceptId ? { NOT: { id: exceptId } } : {}) }, select: { id: true } });
  return row !== null;
}

/** Creates the store pages that have no row yet (each with its starting document). */
export async function insertMissingSystemPages(client: DbClient, pages: { key: string; titleFa: string; titleEn: string; draft: object }[]): Promise<void> {
  for (const p of pages) {
    await client.$executeRaw`
      INSERT INTO builder_pages (system_key, title_fa, title_en, is_published, draft)
      VALUES (${p.key}, ${p.titleFa}, ${p.titleEn}, true, ${JSON.stringify(p.draft)}::jsonb)
      ON CONFLICT (system_key) DO NOTHING`;
  }
}

export async function insertPage(client: DbClient, input: { slug: string; titleFa: string; titleEn: string; draft: object; userId: string }): Promise<string> {
  const row = await client.builderPage.create({
    data: { slug: input.slug, titleFa: input.titleFa, titleEn: input.titleEn, draft: input.draft, isPublished: false, createdById: input.userId, updatedById: input.userId },
    select: { id: true },
  });
  return row.id;
}

/** Saves the draft if it is still at `version`; returns the new version, or null when someone saved in between. */
export async function writeDraft(client: DbClient, input: { id: string; draft: object; version: number; userId: string }): Promise<number | null> {
  const rows = await client.$queryRaw<{ draft_version: number }[]>`
    UPDATE builder_pages
       SET draft = ${JSON.stringify(input.draft)}::jsonb, draft_version = draft_version + 1, updated_by = ${input.userId}::uuid, updated_at = now()
     WHERE id = ${input.id}::uuid AND draft_version = ${input.version} AND deleted_at IS NULL
     RETURNING draft_version`;
  return rows[0]?.draft_version ?? null;
}

export async function lockPage(client: DbClient, id: string): Promise<(PageRow & { draft: unknown }) | null> {
  const rows = await client.$queryRaw<{ id: string }[]>`SELECT id FROM builder_pages WHERE id = ${id}::uuid AND deleted_at IS NULL FOR UPDATE`;
  if (!rows[0]) return null;
  return pageById(client, id);
}

export async function updatePageMeta(client: DbClient, id: string, data: { titleFa?: string; titleEn?: string; slug?: string; isPublished?: boolean; userId: string }): Promise<void> {
  const { userId, ...rest } = data;
  await client.builderPage.update({ where: { id }, data: { ...rest, updatedById: userId } });
}

export async function softDeletePage(client: DbClient, id: string, userId: string): Promise<void> {
  await client.builderPage.update({ where: { id }, data: { deletedAt: new Date(), isPublished: false, updatedById: userId } });
}

export async function latestRevision(client: DbClient, pageId: string): Promise<{ revisionNo: number; document: unknown; publishedAt: Date } | null> {
  return client.builderPageRevision.findFirst({ where: { pageId }, orderBy: { revisionNo: "desc" }, select: { revisionNo: true, document: true, publishedAt: true } });
}

export async function revisionByNo(client: DbClient, pageId: string, revisionNo: number): Promise<{ revisionNo: number; document: unknown } | null> {
  return client.builderPageRevision.findUnique({ where: { pageId_revisionNo: { pageId, revisionNo } }, select: { revisionNo: true, document: true } });
}

export async function listRevisions(client: DbClient, pageId: string, limit: number) {
  return client.builderPageRevision.findMany({
    where: { pageId },
    orderBy: { revisionNo: "desc" },
    take: limit,
    select: { revisionNo: true, restoredFrom: true, publishedAt: true, publishedBy: { select: { name: true, username: true } } },
  });
}

/** Appends a published revision (call inside a transaction that locked the page row, which keeps numbers in order). */
export async function insertRevision(client: DbClient, input: { pageId: string; document: object; userId: string; restoredFrom: number | null }): Promise<number> {
  const rows = await client.$queryRaw<{ revision_no: number }[]>`
    INSERT INTO builder_page_revisions (page_id, revision_no, document, restored_from, published_by)
    SELECT ${input.pageId}::uuid, COALESCE(MAX(revision_no), 0) + 1, ${JSON.stringify(input.document)}::jsonb, ${input.restoredFrom}, ${input.userId}::uuid
      FROM builder_page_revisions WHERE page_id = ${input.pageId}::uuid
    RETURNING revision_no`;
  return rows[0]!.revision_no;
}

/** What visitors see: published documents of the store pages and of live new pages. */
export async function publishedBySystemKey(client: DbClient, key: string): Promise<{ id: string; document: unknown } | null> {
  const rows = await client.$queryRaw<{ id: string; document: unknown }[]>`
    SELECT p.id, r.document FROM builder_pages p
      JOIN LATERAL (SELECT document FROM builder_page_revisions WHERE page_id = p.id ORDER BY revision_no DESC LIMIT 1) r ON true
     WHERE p.system_key = ${key} AND p.deleted_at IS NULL`;
  return rows[0] ?? null;
}

export async function publishedBySlug(client: DbClient, slug: string): Promise<{ id: string; titleFa: string; titleEn: string; document: unknown; publishedAt: Date } | null> {
  const rows = await client.$queryRaw<{ id: string; title_fa: string; title_en: string; document: unknown; published_at: Date }[]>`
    SELECT p.id, p.title_fa, p.title_en, r.document, r.published_at FROM builder_pages p
      JOIN LATERAL (SELECT document, published_at FROM builder_page_revisions WHERE page_id = p.id ORDER BY revision_no DESC LIMIT 1) r ON true
     WHERE p.slug = ${slug} AND p.deleted_at IS NULL AND p.is_published`;
  const r = rows[0];
  return r ? { id: r.id, titleFa: r.title_fa, titleEn: r.title_en, document: r.document, publishedAt: r.published_at } : null;
}

export async function publishedSlugs(client: DbClient): Promise<{ slug: string; updatedAt: Date }[]> {
  const rows = await client.$queryRaw<{ slug: string; published_at: Date }[]>`
    SELECT p.slug, MAX(r.published_at) AS published_at FROM builder_pages p JOIN builder_page_revisions r ON r.page_id = p.id
     WHERE p.slug IS NOT NULL AND p.deleted_at IS NULL AND p.is_published GROUP BY p.slug`;
  return rows.map((r) => ({ slug: r.slug, updatedAt: r.published_at }));
}

// Contact form messages ---------------------------------------------------------------------------

/** Serializes sending for one sender (call inside a transaction, before counting). */
export async function lockSender(client: DbClient, ipHash: string): Promise<void> {
  await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`builder-form:${ipHash}`}))`;
}

export async function countRecentSubmissions(client: DbClient, since: Date, ipHash?: string): Promise<number> {
  return client.builderFormSubmission.count({ where: { ...(ipHash ? { ipHash } : {}), createdAt: { gte: since } } });
}

export async function insertSubmission(client: DbClient, input: { pageId: string; nodeId: string; fields: Record<string, string>; ipHash: string }): Promise<void> {
  await client.builderFormSubmission.create({ data: input });
}

export async function listSubmissions(client: DbClient, limit: number) {
  return client.builderFormSubmission.findMany({
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, nodeId: true, fields: true, createdAt: true, readAt: true, page: { select: { titleFa: true, titleEn: true, slug: true, systemKey: true } } },
  });
}

export async function markSubmissionsRead(client: DbClient, ids: string[]): Promise<void> {
  await client.builderFormSubmission.updateMany({ where: { id: { in: ids }, readAt: null }, data: { readAt: new Date() } });
}

/** A page's newest published document and its system key (contact form sending). */
export async function publishedById(client: DbClient, id: string): Promise<{ systemKey: string | null; isPublished: boolean; document: unknown } | null> {
  const rows = await client.$queryRaw<{ system_key: string | null; is_published: boolean; document: unknown }[]>`
    SELECT p.system_key, p.is_published, r.document FROM builder_pages p
      JOIN LATERAL (SELECT document FROM builder_page_revisions WHERE page_id = p.id ORDER BY revision_no DESC LIMIT 1) r ON true
     WHERE p.id = ${id}::uuid AND p.deleted_at IS NULL`;
  const r = rows[0];
  return r ? { systemKey: r.system_key, isPublished: r.is_published, document: r.document } : null;
}
