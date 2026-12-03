import { getTranslations, setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { Badge, Card, Field, PageHeader, selectClass } from "@/components/admin/admin-ui";
import { AutoEnglishInput } from "@/components/admin/auto-english";
import { CategoryChecklist, CategoryOptions, categoryName, money, moneyInputValue } from "@/components/admin/catalog-fields";
import { InlineAction } from "@/components/admin/inline-action";
import { CatalogImage } from "@/components/media/catalog-image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/lib/i18n/navigation";
import { quickEditProductAction, setProductStatusAction } from "@/modules/catalog/api/catalog-actions";
import { PRODUCT_STATUSES } from "@/modules/catalog/domain/catalog-input";
import { categoryOptions } from "@/modules/catalog/service/categories";
import { listProductsForAdmin } from "@/modules/catalog/service/products";
import { adminPage } from "@/modules/identity/api/admin-page";
import { stockForAdmin } from "@/modules/inventory/service/stock";
import { formatCount } from "@/lib/i18n/numbers";
import type { Rendition } from "@/modules/media/domain/image-rules";

const STATUS_TONE = { draft: "neutral", active: "success", archived: "danger" } as const;

export default async function AdminProductsPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const sp = await searchParams;
  const one = (key: string) => (typeof sp[key] === "string" ? (sp[key] as string) : undefined);
  const query = { q: one("q"), status: one("status"), categoryId: one("category"), page: one("page") };
  const { data } = await adminPage(
    locale,
    async (actor) => {
      const list = await listProductsForAdmin(actor, query);
      const variantIds = list.rows.map((r) => r.variantId).filter((id): id is string => typeof id === "string");
      return {
        list,
        categories: await categoryOptions(actor, "product.view"),
        stock: await stockForAdmin(variantIds),
        canStock: actor.permissions.has("inventory.adjust"),
      };
    },
    "/admin/products",
  );
  const t = await getTranslations("AdminCatalog");
  const { list } = data;
  const unit = list.unit;
  const unitLabel = t(`units.${unit}`);
  const categoryById = new Map(data.categories.map((c) => [c.id, c]));
  const pageHref = (page: number) => {
    const p = new URLSearchParams();
    if (query.q) p.set("q", query.q);
    if (query.status) p.set("status", query.status);
    if (query.categoryId) p.set("category", query.categoryId);
    p.set("page", String(page));
    return `/admin/products?${p.toString()}`;
  };

  return (
    <>
      <PageHeader
        title={t("productsTitle")}
        description={t("productsIntro")}
        testId="admin-products-heading"
        actions={
          list.canCreate ? (
            <Button asChild data-testid="admin-product-new-link">
              <Link href="/admin/products/new">{t("newProduct")}</Link>
            </Button>
          ) : undefined
        }
      />
      <Card>
        <form method="get" className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto]" role="search" data-testid="admin-products-filter">
          <Input name="q" defaultValue={query.q ?? ""} placeholder={t("searchPlaceholder")} aria-label={t("searchPlaceholder")} maxLength={100} />
          <select name="status" defaultValue={query.status ?? ""} className={selectClass} aria-label={t("fields.status")}>
            <option value="">{t("allStatuses")}</option>
            {PRODUCT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {t(`status.${s}`)}
              </option>
            ))}
          </select>
          <select name="category" defaultValue={query.categoryId ?? ""} className={selectClass} aria-label={t("fields.categories")}>
            <option value="">{t("allCategories")}</option>
            <CategoryOptions categories={data.categories} locale={locale} inactiveLabel={t("inactive")} />
          </select>
          <Button type="submit" variant="secondary">
            {t("search")}
          </Button>
        </form>
      </Card>
      <Card className="p-0 sm:p-0">
        {list.rows.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground" data-testid="admin-products-empty">
            {t("productsEmpty")}
          </p>
        ) : (
          <div data-testid="admin-products-table">
            <div className="hidden grid-cols-[3.5rem_minmax(0,1fr)_10rem_10rem_6rem_14rem_1.5rem] items-center gap-3 border-b px-4 py-2 text-xs text-muted-foreground lg:grid">
              <span />
              <span>{t("fields.title")}</span>
              <span>{t("fields.sku")}</span>
              <span>{t("fields.price")}</span>
              <span>{t("fields.status")}</span>
              <span>{t("actions")}</span>
              <span />
            </div>
            {list.rows.map((p) => {
              const title = (locale === "en" ? p.enTitle : null) ?? p.faTitle ?? "";
              const categories = p.categoryIds.map((id) => categoryById.get(id)).filter((c) => c !== undefined);
              const thumb = Array.isArray(p.thumbnail) ? (p.thumbnail as Rendition[]) : [];
              const canPrice = p.can.setPrice || p.can.proposePrice;
              const stock = p.variantId ? data.stock.get(p.variantId) : undefined;
              return (
                <details key={p.id} className="group border-b last:border-0" data-testid="admin-product-row">
                  <summary className="grid cursor-pointer list-none grid-cols-[3.5rem_minmax(0,1fr)_1.5rem] items-center gap-x-3 gap-y-2 px-4 py-3 hover:bg-muted/40 lg:grid-cols-[3.5rem_minmax(0,1fr)_10rem_10rem_6rem_14rem_1.5rem] [&::-webkit-details-marker]:hidden">
                    <span className="row-span-2 size-14 overflow-hidden rounded-md border bg-muted lg:row-span-1">
                      {thumb.length > 0 ? <CatalogImage renditions={thumb} alt="" sizes="56px" width={320} className="aspect-square" /> : null}
                    </span>
                    <span className="min-w-0">
                      <Link href={`/admin/products/${p.id}`} className="block truncate font-medium hover:text-brand-orange-strong">
                        {title}
                      </Link>
                      {locale !== "en" && p.enTitle ? (
                        <span dir="ltr" className="block truncate text-start text-xs text-muted-foreground">
                          {p.enTitle}
                        </span>
                      ) : null}
                      {categories.length > 0 ? <span className="block truncate text-xs text-muted-foreground">{categories.map((c) => categoryName(c, locale)).join(" · ")}</span> : null}
                    </span>
                    <span aria-hidden className="text-muted-foreground transition-transform group-open:rotate-180 lg:order-last">
                      ▾
                    </span>
                    {/* The SKU sits in its own padded cell, written left to right, so it never runs into the price. */}
                    <span className="col-span-2 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm lg:contents">
                      <span className="min-w-0 truncate font-mono text-xs text-muted-foreground lg:px-1" title={p.sku ?? ""}>
                        <bdi dir="ltr">{p.sku}</bdi>
                      </span>
                      <span className="whitespace-nowrap">
                        {p.price && p.price > 0n ? (
                          <>
                            <span className="font-semibold">{money(p.price, locale, unit)}</span>
                            {p.compareAtPrice ? <span className="ms-2 text-xs text-muted-foreground line-through">{money(p.compareAtPrice, locale, unit)}</span> : null}
                          </>
                        ) : (
                          <Badge>{t("noPrice")}</Badge>
                        )}
                        {stock ? (
                          <span className={`block text-xs ${stock.onHand > 0 ? "text-muted-foreground" : "text-destructive"}`} data-testid="admin-row-stock">
                            {t("stockShort", { count: formatCount(stock.onHand, locale) })}
                          </span>
                        ) : null}
                      </span>
                      <span>
                        <Badge tone={STATUS_TONE[p.status]}>{t(`status.${p.status}`)}</Badge>
                      </span>
                      <span className="flex flex-wrap gap-1.5">
                        {p.can.edit && p.status !== "active" && p.status !== "archived" ? (
                          <InlineAction action={setProductStatusAction} label={t("publish")} tone="default" testId="admin-row-publish">
                            <input type="hidden" name="productId" value={p.id} />
                            <input type="hidden" name="status" value="active" />
                          </InlineAction>
                        ) : null}
                        {p.can.edit && p.status === "active" ? (
                          <InlineAction action={setProductStatusAction} label={t("unpublish")} testId="admin-row-unpublish">
                            <input type="hidden" name="productId" value={p.id} />
                            <input type="hidden" name="status" value="draft" />
                          </InlineAction>
                        ) : null}
                        {p.can.archive && p.status !== "archived" ? (
                          <InlineAction action={setProductStatusAction} label={t("archive")} tone="destructive" testId="admin-row-archive">
                            <input type="hidden" name="productId" value={p.id} />
                            <input type="hidden" name="status" value="archived" />
                          </InlineAction>
                        ) : null}
                        {p.can.archive && p.status === "archived" ? (
                          <InlineAction action={setProductStatusAction} label={t("restore")} testId="admin-row-restore">
                            <input type="hidden" name="productId" value={p.id} />
                            <input type="hidden" name="status" value="draft" />
                          </InlineAction>
                        ) : null}
                      </span>
                    </span>
                  </summary>
                  <div className="border-t bg-muted/30 px-4 py-4">
                    {p.can.edit ? (
                      <ActionForm action={quickEditProductAction} submitLabel={t("save")} testId="admin-quick-edit" namespace="AdminCatalog">
                        <input type="hidden" name="productId" value={p.id} />
                        <div className="grid gap-3 lg:grid-cols-2">
                          <Field label={t("fields.title")} htmlFor={`qfa-${p.id}`}>
                            <Input id={`qfa-${p.id}`} name="faTitle" defaultValue={p.faTitle ?? ""} required maxLength={250} dir="rtl" lang="fa" />
                          </Field>
                          <Field label={t("fields.titleEn")} htmlFor={`qen-${p.id}`} hint={t("fields.autoEnHint")}>
                            <AutoEnglishInput sourceId={`qfa-${p.id}`} id={`qen-${p.id}`} name="enTitle" defaultValue={p.enTitle ?? ""} maxLength={250} />
                          </Field>
                          {canPrice ? (
                            <>
                              <Field label={t("fields.priceBeforeIn", { unit: unitLabel })} htmlFor={`qpb-${p.id}`} hint={p.variantCount > 1 ? t("fields.mainVariantPriceHint") : undefined}>
                                <Input
                                  id={`qpb-${p.id}`}
                                  name="priceBefore"
                                  inputMode="decimal"
                                  dir="ltr"
                                  defaultValue={moneyInputValue(p.compareAtPrice ?? p.price, unit)}
                                />
                              </Field>
                              <Field label={t("fields.priceAfterIn", { unit: unitLabel })} htmlFor={`qpa-${p.id}`} hint={p.can.setPrice ? t("fields.priceAfterHint") : t("proposeHelp")}>
                                <Input id={`qpa-${p.id}`} name="priceAfter" inputMode="decimal" dir="ltr" defaultValue={p.compareAtPrice ? moneyInputValue(p.price, unit) : ""} />
                              </Field>
                            </>
                          ) : null}
                          {data.canStock && p.variantId ? (
                            <Field label={t("fields.stock")} htmlFor={`qst-${p.id}`} hint={p.variantCount > 1 ? t("fields.mainVariantStockHint") : t("fields.stockHint")}>
                              <input type="hidden" name="variantId" value={p.variantId} />
                              <Input id={`qst-${p.id}`} name="stock" inputMode="numeric" dir="ltr" defaultValue={stock ? String(stock.onHand) : ""} />
                            </Field>
                          ) : null}
                        </div>
                        <Field label={t("fields.categories")} htmlFor={`q-${p.id}-${data.categories[0]?.id ?? "none"}`} hint={t("fields.categoriesHint")}>
                          <CategoryChecklist categories={data.categories} selected={p.categoryIds} locale={locale} idPrefix={`q-${p.id}`} inactiveLabel={t("inactive")} />
                        </Field>
                      </ActionForm>
                    ) : (
                      <p className="text-sm text-muted-foreground">{t("readOnly")}</p>
                    )}
                    <Link href={`/admin/products/${p.id}`} className="mt-3 inline-block text-sm text-brand-orange-strong underline">
                      {t("fullEdit")}
                    </Link>
                  </div>
                </details>
              );
            })}
          </div>
        )}
        {list.page > 1 || list.hasMore ? (
          <nav className="flex justify-between p-4 text-sm" aria-label={t("pages")}>
            {list.page > 1 ? <Link href={pageHref(list.page - 1)}>{t("previous")}</Link> : <span />}
            {list.hasMore ? <Link href={pageHref(list.page + 1)}>{t("next")}</Link> : null}
          </nav>
        ) : null}
      </Card>
    </>
  );
}
