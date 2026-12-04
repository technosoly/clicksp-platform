import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { CategoryTree } from "@/components/admin/category-tree";
import { Card, Field, PageHeader, selectClass } from "@/components/admin/admin-ui";
import { CategoryOptions, categoryName, NameFields } from "@/components/admin/catalog-fields";
import { Input } from "@/components/ui/input";
import { Link } from "@/lib/i18n/navigation";
import { createCategoryAction, moveCategoryAction } from "@/modules/catalog/api/catalog-actions";
import { listCategoriesForAdmin } from "@/modules/catalog/service/categories";
import { adminPage } from "@/modules/identity/api/admin-page";

export default async function AdminCategoriesPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  const deleted = (await searchParams).deleted === "1";
  setRequestLocale(locale);
  const { data } = await adminPage(locale, (actor) => listCategoriesForAdmin(actor), "/admin/categories");
  const t = await getTranslations("AdminCatalog");
  const format = await getFormatter();
  const parents = data.rows.filter((r) => r.editable);

  return (
    <>
      <PageHeader
        title={t("categoriesTitle")}
        description={t("categoriesIntro")}
        testId="admin-categories-heading"
        actions={
          data.canCreateRoot ? (
            <Link href="/admin/subcategories" className="inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium transition-colors hover:border-brand-orange/60 hover:bg-accent">
              {t("subcategoriesManage")}
            </Link>
          ) : null
        }
      />
      {deleted ? (
        <p role="status" className="rounded-md bg-success/10 px-3 py-2 text-sm text-success" data-testid="admin-category-deleted">
          {t("categoryDeletedNote")}
        </p>
      ) : null}
      <Card>
        {data.rows.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="admin-categories-empty">
            {t("categoriesEmpty")}
          </p>
        ) : (
          <CategoryTree
            action={moveCategoryAction}
            canMove={data.canCreateRoot}
            rows={data.rows.map((c) => ({
              id: c.id,
              parentId: c.parentId,
              name: categoryName(c, locale),
              isActive: c.isActive,
              missingEnglish: !c.names.en,
              productCount: t("productCount", { count: format.number(c.productCount) }),
              editable: c.editable,
            }))}
          />
        )}
      </Card>
      {data.canCreateRoot || parents.length > 0 ? (
        <Card title={t("newCategory")} description={t("newCategoryHelp")}>
          <ActionForm action={createCategoryAction} submitLabel={t("create")} testId="admin-category-create" namespace="AdminCatalog">
            <NameFields />
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t("fields.parent")} htmlFor="parentId">
                <select id="parentId" name="parentId" className={selectClass} defaultValue={data.canCreateRoot ? "" : parents[0]?.id}>
                  {data.canCreateRoot ? <option value="">{t("topLevel")}</option> : null}
                  <CategoryOptions categories={parents} locale={locale} inactiveLabel={t("inactive")} />
                </select>
              </Field>
              <Field label={t("fields.sortOrder")} htmlFor="sortOrder" hint={t("fields.sortHint")}>
                <Input id="sortOrder" name="sortOrder" inputMode="numeric" dir="ltr" defaultValue="0" />
              </Field>
            </div>
          </ActionForm>
        </Card>
      ) : null}
    </>
  );
}
