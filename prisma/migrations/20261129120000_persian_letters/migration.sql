-- Persian letter fix for stored content (see src/lib/persian-text,
-- fixPersianLetters): "هٔ" (heh + combining hamza U+0654), "ۀ" and "ة" become
-- plain "ه"; Arabic yeh/kaf (ي ى ك) become Persian (ی ک); Arabic-Indic digits
-- (٠-٩) become Persian digits (۰-۹).
--
-- Only editable content and catalog text is touched: every *_translations
-- table plus menus, banners, pages, page sections/templates, settings and SEO
-- metadata. Append-only and immutable tables (ledgers, audit logs, orders,
-- page revisions) are left alone; page/menu documents are also fixed when read.
-- Slug, key and code columns are skipped so URLs and unique keys never change.
-- A column that cannot be updated is reported as a NOTICE and skipped, so the
-- migration never blocks a deploy.
DO $$
DECLARE
  c record;
  expr text;
BEGIN
  FOR c IN
    SELECT col.table_name, col.column_name, col.data_type
    FROM information_schema.columns col
    JOIN information_schema.tables t ON t.table_schema = col.table_schema AND t.table_name = col.table_name AND t.table_type = 'BASE TABLE'
    WHERE col.table_schema = current_schema()
      AND (col.table_name LIKE '%\_translations'
           OR col.table_name IN ('menus', 'banners', 'pages', 'page_sections', 'page_templates',
                                 'store_settings', 'system_settings', 'seo_metadata'))
      AND col.data_type IN ('text', 'character varying', 'jsonb', 'json')
      AND col.column_name NOT LIKE '%slug%'
      AND col.column_name NOT LIKE '%key'
      AND col.column_name NOT LIKE '%code'
      AND col.column_name NOT LIKE '%id'
  LOOP
    IF c.data_type IN ('jsonb', 'json') THEN
      expr := format('translate(replace(%I::text, %L, %L), %L, %L)::%s', c.column_name, 'هٔ', 'ه', 'يىكۀة٠١٢٣٤٥٦٧٨٩', 'ییکهه۰۱۲۳۴۵۶۷۸۹', c.data_type);
    ELSE
      expr := format('translate(replace(%I, %L, %L), %L, %L)', c.column_name, 'هٔ', 'ه', 'يىكۀة٠١٢٣٤٥٦٧٨٩', 'ییکهه۰۱۲۳۴۵۶۷۸۹');
    END IF;
    BEGIN
      EXECUTE format('UPDATE %I SET %I = %s WHERE %I::text ~ %L',
                     c.table_name, c.column_name, expr, c.column_name, '[ٔيىكۀة٠-٩]');
    EXCEPTION WHEN others THEN
      RAISE NOTICE 'persian_letters: skipped %.%: %', c.table_name, c.column_name, SQLERRM;
    END;
  END LOOP;
END $$;
