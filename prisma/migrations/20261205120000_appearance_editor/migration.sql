-- Page appearance editor (Super Admin only): one working draft for the whole
-- site and an append-only history of published versions. Additive: no
-- existing table or row is changed or removed. The article, banner, menu and
-- page builder tables stay (their screens were removed) so no data is lost.
-- CreateTable
CREATE TABLE "appearance_drafts" (
    "key" VARCHAR(20) NOT NULL,
    "document" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appearance_drafts_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "appearance_revisions" (
    "id" UUID NOT NULL DEFAULT gen_uuid_v7(),
    "revision_no" INTEGER NOT NULL,
    "document" JSONB NOT NULL,
    "restored_from" INTEGER,
    "published_by" UUID NOT NULL,
    "published_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appearance_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "appearance_drafts_updated_by_idx" ON "appearance_drafts"("updated_by");

-- CreateIndex
CREATE UNIQUE INDEX "appearance_revisions_revision_no_key" ON "appearance_revisions"("revision_no");

-- CreateIndex
CREATE INDEX "appearance_revisions_published_by_idx" ON "appearance_revisions"("published_by");

-- AddForeignKey
ALTER TABLE "appearance_drafts" ADD CONSTRAINT "appearance_drafts_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "appearance_revisions" ADD CONSTRAINT "appearance_revisions_published_by_fkey" FOREIGN KEY ("published_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- One draft row, a positive version, JSON objects only.
ALTER TABLE "appearance_drafts" ADD CONSTRAINT "appearance_drafts_key_check" CHECK ("key" = 'site');
ALTER TABLE "appearance_drafts" ADD CONSTRAINT "appearance_drafts_version_check" CHECK ("version" > 0);
ALTER TABLE "appearance_drafts" ADD CONSTRAINT "appearance_drafts_document_check" CHECK (jsonb_typeof("document") = 'object');
ALTER TABLE "appearance_revisions" ADD CONSTRAINT "appearance_revisions_no_check" CHECK ("revision_no" > 0 AND ("restored_from" IS NULL OR ("restored_from" > 0 AND "restored_from" < "revision_no")));
ALTER TABLE "appearance_revisions" ADD CONSTRAINT "appearance_revisions_document_check" CHECK (jsonb_typeof("document") = 'object');

-- Published history is append-only: going back publishes an older document as a new revision.
CREATE TRIGGER appearance_revisions_append_only
  BEFORE UPDATE OR DELETE ON "appearance_revisions"
  FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
