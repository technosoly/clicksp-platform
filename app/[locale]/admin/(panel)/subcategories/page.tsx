import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { Badge, Card, Field, PageHeader } from "@/components/admin/admin-ui";
import { AutoEnglishInput } from "@/components/admin/auto-english";
import { InlineAction } from "@/components/admin/inline-action";
import { Input } from "@/components/ui/input";
import { createSubcategoryAction, deleteSubcategoryAction, updateSubcategoryAction } from "@/modules/catalog/api/catalog-actions";
import { SUBCATEGORY_KINDS } from "@/modules/catalog/domain/catalog-input";
import { listSubcategoriesForAdmin } from "@/modules/catalog/service/subcategories";
import { adminPage } from "@/modules/identity/api/admin-page";

/**
 * Sub-categories: the brand and model lists, apart from the main category
 * tree. Add, rename, hide and delete; products tick them on their own form.
 */
export default async function AdminSubcategoriesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { data: rows } = await adminPage(locale, (actor) => listSubcategoriesForAdmin(actor), "/admin/subcategories");
  const t = await getTranslations("AdminCatalog");
  const format = await getFormatter();
  const label = (r: (typeof rows)[number]) => (locale === "en" ? r.names.en?.name : undefined) ?? r.names.fa?.name ?? "";

  return (
    <>
      <PageHeader title={t("subcategoriesTitle")} description={t("subcategoriesIntro")} testId="admin-subcategories-heading" />
      <div className="grid gap-5 xl:grid-cols-2">
        {SUBCATEGORY_KINDS.map((kind) => {
          const list = rows.filter((r) => r.kind === kind);
          return (
            <Card key={kind} title={t(`subcategoryKinds.${kind}`)} testId={`admin-subcategories-${kind}`}>
              <div className="space-y-4">
                <ActionForm action={createSubcategoryAction} submitLabel={t("add")} testId={`admin-subcategory-create-${kind}`} namespace="AdminCatalog">
                  <input type="hidden" name="kind" value={kind} />
                  <div className="grid gap-3 sm:grid-cols-[1fr_1fr_6rem]">
                    <Field label={t("fields.name")} htmlFor={`new-${kind}-fa`}>
                      <Input id={`new-${kind}-fa`} name="faName" required maxLength={100} dir="rtl" lang="fa" placeholder={t(`subcategoryNamePlaceholder.${kind}`)} />
                    </Field>
                    <Field label={`${t("fields.nameEn")} (${t("english")})`} htmlFor={`new-${kind}-en`}>
                      <AutoEnglishInput sourceId={`new-${kind}-fa`} id={`new-${kind}-en`} name="enName" maxLength={100} />
                    </Field>
                    <Field label={t("fields.sortOrder")} htmlFor={`new-${kind}-sort`}>
                      <Input id={`new-${kind}-sort`} name="sortOrder" inputMode="numeric" dir="ltr" defaultValue="0" />
                    </Field>
                  </div>
                </ActionForm>

                {list.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-4 text-center text-sm text-muted-foreground" data-testid={`admin-subcategories-empty-${kind}`}>
                    {t(`subcategoriesEmpty.${kind}`)}
                  </p>
                ) : (
                  <ul className="divide-y rounded-lg border" data-testid={`admin-subcategory-list-${kind}`}>
                    {list.map((r) => (
                      <li key={r.id} className="p-3" data-testid="admin-subcategory-row">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="truncate font-medium">{label(r)}</span>
                            {r.names.en && locale !== "en" ? <span className="truncate text-xs text-muted-foreground" dir="ltr">{r.names.en.name}</span> : null}
                            {r.isActive ? null : <Badge tone="danger">{t("inactive")}</Badge>}
                          </span>
                          <span className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground">{t("productCount", { count: format.number(r.productCount) })}</span>
                            <InlineAction
                              action={deleteSubcategoryAction}
                              label={t("delete")}
                              tone="destructive"
                              confirm={t("deleteSubcategoryConfirm", { name: label(r), count: format.number(r.productCount) })}
                              testId="admin-subcategory-delete"
                            >
                              <input type="hidden" name="subcategoryId" value={r.id} />
                            </InlineAction>
                          </span>
                        </div>
                        <details className="group mt-2">
                          <summary className="inline-flex cursor-pointer items-center gap-1 text-sm text-brand-orange-strong hover:underline">{t("edit")}</summary>
                          <div className="mt-3">
                            <ActionForm action={updateSubcategoryAction} submitLabel={t("save")} testId="admin-subcategory-edit" namespace="AdminCatalog">
                              <input type="hidden" name="subcategoryId" value={r.id} />
                              <div className="grid gap-3 sm:grid-cols-[1fr_1fr_6rem]">
                                <Field label={t("fields.name")} htmlFor={`fa-${r.id}`}>
                                  <Input id={`fa-${r.id}`} name="faName" required maxLength={100} dir="rtl" lang="fa" defaultValue={r.names.fa?.name ?? ""} />
                                </Field>
                                <Field label={`${t("fields.nameEn")} (${t("english")})`} htmlFor={`en-${r.id}`}>
                                  <AutoEnglishInput sourceId={`fa-${r.id}`} id={`en-${r.id}`} name="enName" maxLength={100} defaultValue={r.names.en?.name ?? ""} />
                                </Field>
                                <Field label={t("fields.sortOrder")} htmlFor={`sort-${r.id}`}>
                                  <Input id={`sort-${r.id}`} name="sortOrder" inputMode="numeric" dir="ltr" defaultValue={String(r.sortOrder)} />
                                </Field>
                              </div>
                              <label className="flex items-center gap-2 text-sm">
                                <input type="checkbox" name="isActive" defaultChecked={r.isActive} className="size-4 accent-brand-orange" />
                                {t("fields.isActive")}
                              </label>
                            </ActionForm>
                          </div>
                        </details>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </Card>
          );
        })}
      </div>
    </>
  );
}
