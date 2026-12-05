import type { DbClient } from "@/lib/db";

/** The only code that reads and writes the appearance tables. */

const KEY = "site";

export async function readDraft(client: DbClient): Promise<{ document: unknown; version: number; updatedAt: Date } | null> {
  return client.appearanceDraft.findUnique({ where: { key: KEY }, select: { document: true, version: true, updatedAt: true } });
}

/**
 * Saves the draft if it is still at `version` (0 = no draft yet); returns
 * the new version, or null when someone saved in between.
 */
export async function writeDraft(client: DbClient, input: { document: object; version: number; userId: string }): Promise<number | null> {
  if (input.version === 0) {
    const rows = await client.$queryRaw<{ version: number }[]>`
      INSERT INTO appearance_drafts (key, document, version, updated_by)
      VALUES (${KEY}, ${JSON.stringify(input.document)}::jsonb, 1, ${input.userId}::uuid)
      ON CONFLICT (key) DO NOTHING
      RETURNING version`;
    return rows[0]?.version ?? null;
  }
  const rows = await client.$queryRaw<{ version: number }[]>`
    UPDATE appearance_drafts
       SET document = ${JSON.stringify(input.document)}::jsonb, version = version + 1, updated_by = ${input.userId}::uuid, updated_at = now()
     WHERE key = ${KEY} AND version = ${input.version}
     RETURNING version`;
  return rows[0]?.version ?? null;
}

/** Locks the draft row for a publish (call inside a transaction). */
export async function lockDraft(client: DbClient): Promise<{ document: unknown; version: number } | null> {
  const rows = await client.$queryRaw<{ document: unknown; version: number }[]>`SELECT document, version FROM appearance_drafts WHERE key = ${KEY} FOR UPDATE`;
  return rows[0] ?? null;
}

export async function latestRevision(client: DbClient): Promise<{ revisionNo: number; document: unknown; publishedAt: Date } | null> {
  return client.appearanceRevision.findFirst({ orderBy: { revisionNo: "desc" }, select: { revisionNo: true, document: true, publishedAt: true } });
}

export async function revisionByNo(client: DbClient, revisionNo: number): Promise<{ revisionNo: number; document: unknown } | null> {
  return client.appearanceRevision.findUnique({ where: { revisionNo }, select: { revisionNo: true, document: true } });
}

export async function listRevisions(client: DbClient, limit: number) {
  return client.appearanceRevision.findMany({
    orderBy: { revisionNo: "desc" },
    take: limit,
    select: { revisionNo: true, restoredFrom: true, publishedAt: true, publishedBy: { select: { name: true, username: true } } },
  });
}

/** Appends a published revision; the advisory lock keeps revision numbers in order when two publishes race. */
export async function insertRevision(client: DbClient, input: { document: object; userId: string; restoredFrom: number | null }): Promise<number> {
  await client.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('appearance_revisions'))`;
  const rows = await client.$queryRaw<{ revision_no: number }[]>`
    INSERT INTO appearance_revisions (revision_no, document, restored_from, published_by)
    SELECT COALESCE(MAX(revision_no), 0) + 1, ${JSON.stringify(input.document)}::jsonb, ${input.restoredFrom}, ${input.userId}::uuid
      FROM appearance_revisions
    RETURNING revision_no`;
  return rows[0]!.revision_no;
}
