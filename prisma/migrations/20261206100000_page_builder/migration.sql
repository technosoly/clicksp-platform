-- Page builder (Super Admin only): pages with a working draft and an append-only
-- history of published versions, and messages sent with builder contact
-- forms. Additive: no existing table or row is changed or removed.
-- CreateTable
CREATE TABLE "builder_pages" (
    "id" UUID NOT NULL DEFAULT gen_uuid_v7(),
    "system_key" VARCHAR(30),
    "slug" VARCHAR(80),
    "title_fa" VARCHAR(200) NOT NULL,
    "title_en" VARCHAR(200) NOT NULL DEFAULT '',
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "draft" JSONB NOT NULL,
    "draft_version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID,
    "updated_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "builder_pages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "builder_page_revisions" (
    "id" UUID NOT NULL DEFAULT gen_uuid_v7(),
    "page_id" UUID NOT NULL,
    "revision_no" INTEGER NOT NULL,
    "document" JSONB NOT NULL,
    "restored_from" INTEGER,
    "published_by" UUID NOT NULL,
    "published_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "builder_page_revisions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "builder_form_submissions" (
    "id" UUID NOT NULL DEFAULT gen_uuid_v7(),
    "page_id" UUID NOT NULL,
    "node_id" VARCHAR(16) NOT NULL,
    "fields" JSONB NOT NULL,
    "ip_hash" CHAR(64) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "read_at" TIMESTAMPTZ(6),

    CONSTRAINT "builder_form_submissions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "builder_pages_system_key_key" ON "builder_pages"("system_key");

-- CreateIndex
CREATE INDEX "builder_pages_created_by_idx" ON "builder_pages"("created_by");

-- CreateIndex
CREATE INDEX "builder_pages_updated_by_idx" ON "builder_pages"("updated_by");

-- CreateIndex
CREATE UNIQUE INDEX "builder_pages_slug_live_key" ON "builder_pages"("slug") WHERE (deleted_at IS NULL);

-- CreateIndex
CREATE INDEX "builder_page_revisions_published_by_idx" ON "builder_page_revisions"("published_by");

-- CreateIndex
CREATE UNIQUE INDEX "builder_page_revisions_page_id_revision_no_key" ON "builder_page_revisions"("page_id", "revision_no");

-- CreateIndex
CREATE INDEX "builder_form_submissions_page_id_created_at_idx" ON "builder_form_submissions"("page_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "builder_form_submissions_ip_hash_created_at_idx" ON "builder_form_submissions"("ip_hash", "created_at");

-- AddForeignKey
ALTER TABLE "builder_pages" ADD CONSTRAINT "builder_pages_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "builder_pages" ADD CONSTRAINT "builder_pages_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "builder_page_revisions" ADD CONSTRAINT "builder_page_revisions_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "builder_pages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "builder_page_revisions" ADD CONSTRAINT "builder_page_revisions_published_by_fkey" FOREIGN KEY ("published_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "builder_form_submissions" ADD CONSTRAINT "builder_form_submissions_page_id_fkey" FOREIGN KEY ("page_id") REFERENCES "builder_pages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- A store page has a system key and no address of its own; a new page has an address.
ALTER TABLE "builder_pages" ADD CONSTRAINT "builder_pages_kind_check" CHECK (("system_key" IS NULL) <> ("slug" IS NULL));
ALTER TABLE "builder_pages" ADD CONSTRAINT "builder_pages_slug_check" CHECK ("slug" IS NULL OR "slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$');
ALTER TABLE "builder_pages" ADD CONSTRAINT "builder_pages_system_kept_check" CHECK ("system_key" IS NULL OR "deleted_at" IS NULL);
ALTER TABLE "builder_pages" ADD CONSTRAINT "builder_pages_version_check" CHECK ("draft_version" > 0);
ALTER TABLE "builder_pages" ADD CONSTRAINT "builder_pages_draft_check" CHECK (jsonb_typeof("draft") = 'object');
ALTER TABLE "builder_page_revisions" ADD CONSTRAINT "builder_page_revisions_no_check" CHECK ("revision_no" > 0 AND ("restored_from" IS NULL OR ("restored_from" > 0 AND "restored_from" < "revision_no")));
ALTER TABLE "builder_page_revisions" ADD CONSTRAINT "builder_page_revisions_document_check" CHECK (jsonb_typeof("document") = 'object');
ALTER TABLE "builder_form_submissions" ADD CONSTRAINT "builder_form_submissions_fields_check" CHECK (jsonb_typeof("fields") = 'object');

-- Published history is append-only: going back publishes an older document as a new revision.
CREATE TRIGGER builder_page_revisions_append_only
  BEFORE UPDATE OR DELETE ON "builder_page_revisions"
  FOR EACH ROW EXECUTE FUNCTION forbid_update_delete();
