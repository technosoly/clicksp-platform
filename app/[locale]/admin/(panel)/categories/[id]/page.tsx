import { notFound } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { Card, Field, PageHeader, selectClass } from "@/components/admin/admin-ui";
import { CategoryOptions, categoryName, NameFields } from "@/components/admin/catalog-fields";
import { Input } from "@/components/ui/input";
import { Link } from "@/lib/i18n/navigation";
import { PictureCard } from "@/components/admin/picture-card";
import { InlineAction } from "@/components/admin/inline-action";
import { categoryImageAction, deleteCategoryAction, updateCategoryAction } from "@/modules/catalog/api/catalog-actions";
import { getCategoryForAdmin } from "@/modules/catalog/service/categories";
import { adminPage } from "@/modules/identity/api/admin-page";

export default async function AdminCategoryPage({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const { data } = await adminPage(locale, (actor) => getCategoryForAdmin(actor, id), `/admin/categories/${id}`);
  if (!data) notFound();
  const { category, parents, canMakeRoot, image, canSetImage, usage, canDelete } = data;
  const t = await getTranslations("AdminCatalog");
  const format = await getFormatter();
  const name = categoryName(category, locale);

  return (
    <>
      <PageHeader title={categoryName(category, locale)} description={t("categoryEditIntro")} testId="admin-category-heading" />
      <Card>
        <ActionForm action={updateCategoryAction} submitLabel={t("save")} testId="admin-category-edit" namespace="AdminCatalog">
          <input type="hidden" name="categoryId" value={category.id} />
          <NameFields names={category.names} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label={t("fields.parent")} htmlFor="parentId">
              <select id="parentId" name="parentId" className={selectClass} defaultValue={category.parentId ?? ""}>
                {canMakeRoot || category.parentId === null ? <option value="">{t("topLevel")}</option> : null}
                <CategoryOptions categories={parents} locale={locale} inactiveLabel={t("inactive")} />
              </select>
            </Field>
            <Field label={t("fields.sortOrder")} htmlFor="sortOrder" hint={t("fields.sortHint")}>
              <Input id="sortOrder" name="sortOrder" inputMode="numeric" dir="ltr" defaultValue={String(category.sortOrder)} />
            </Field>
          </div>
          <div className="flex flex-wrap gap-5 text-sm">
            <label className="flex items-center gap-2">
              <input type="checkbox" name="isActive" defaultChecked={category.isActive} />
              {t("fields.isActive")}
            </label>
          </div>
        </ActionForm>
      </Card>
      <PictureCard
        title={t("categoryImageTitle")}
        help={t("categoryImageHelp")}
        renditions={image}
        alt={categoryName(category, locale)}
        action={categoryImageAction}
        hidden={{ name: "categoryId", value: category.id }}
        canEdit={canSetImage}
        testId="admin-category-image"
      />
      {canDelete ? (
        <Card title={t("deleteCategoryTitle")} description={t("deleteCategoryHelp")} className="border-destructive/30" testId="admin-category-delete-card">
          {usage.children > 0 ? (
            <p className="text-sm text-muted-foreground">{t("deleteCategoryHasChildren")}</p>
          ) : (
            <InlineAction action={deleteCategoryAction} label={t("delete")} tone="destructive" confirm={t("deleteCategoryConfirm", { name })} testId="admin-category-delete">
              <input type="hidden" name="categoryId" value={category.id} />
              <input type="hidden" name="returnTo" value="list" />
              {usage.products > 0 ? (
                <span className="mb-2 block space-y-2 text-sm">
                  <span className="block text-muted-foreground">{t("deleteCategoryProducts", { count: format.number(usage.products) })}</span>
                  <label className="flex items-center gap-2 font-medium">
                    <input type="checkbox" name="detachProducts" required className="size-4 accent-brand-orange" />
                    {t("deleteCategoryDetach")}
                  </label>
                </span>
              ) : null}
            </InlineAction>
          )}
        </Card>
      ) : null}
      <Link href="/admin/categories" className="inline-block text-sm text-brand-orange-strong underline">
        {t("backToCategories")}
      </Link>
    </>
  );
}
