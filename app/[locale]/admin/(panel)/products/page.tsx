import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { Badge, Card, PageHeader, selectClass } from "@/components/admin/admin-ui";
import { AutoEnglishInput } from "@/components/admin/auto-english";
import { CategoryChecklist, CategoryOptions, categoryName, money, moneyInputValue, SubcategoryChecklist } from "@/components/admin/catalog-fields";
import { InlineAction } from "@/components/admin/inline-action";
import { ProductBulkActions } from "@/components/admin/product-bulk-actions";
import { ProductRow } from "@/components/admin/product-row";
import { PRODUCT_ROW_COLUMNS } from "@/components/admin/product-row-columns";
import { CatalogImage } from "@/components/media/catalog-image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link } from "@/lib/i18n/navigation";
import { archiveProductsAction, deleteProductAction, deleteProductsAction, quickEditProductAction, setProductStatusAction } from "@/modules/catalog/api/catalog-actions";
import { resendProductAction } from "@/modules/channels/api/channel-actions";
import { channelsForProductList } from "@/modules/channels/service/autopost";
import { PRODUCT_STATUSES } from "@/modules/catalog/domain/catalog-input";
import { categoryOptions } from "@/modules/catalog/service/categories";
import { subcategoryOptions } from "@/modules/catalog/service/subcategories";
import { listProductsForAdmin } from "@/modules/catalog/service/products";
import { adminPage } from "@/modules/identity/api/admin-page";
import { stockForAdmin } from "@/modules/inventory/service/stock";
import { formatCount } from "@/lib/i18n/numbers";
import { cn } from "@/lib/utils/cn";
import type { Rendition } from "@/modules/media/domain/image-rules";

const STATUS_TONE = { draft: "neutral", active: "success", archived: "danger" } as const;

const QUICK_INPUT = "h-9 px-2 text-base sm:text-sm";

/** A label over a short field, for the compact quick-edit form. */
function QuickField({ label, htmlFor, children }: { label: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="min-w-0 space-y-1">
      <label htmlFor={htmlFor} className="block text-xs font-medium text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

/** Status changes in the quick-edit panel (the list rows don't carry them). */
function QuickStatusActions({
  productId,
  status,
  can,
  labels,
}: {
  productId: string;
  status: string;
  can: { edit: boolean; archive: boolean };
  labels: { heading: string; publish: string; unpublish: string; archive: string; restore: string };
}) {
  const actions: { status: string; label: string; tone: "outline" | "secondary" | "destructive"; testId: string }[] = [];
  if (can.edit && status === "draft") actions.push({ status: "active", label: labels.publish, tone: "outline", testId: "admin-quick-publish" });
  if (can.edit && status === "active") actions.push({ status: "draft", label: labels.unpublish, tone: "secondary", testId: "admin-quick-unpublish" });
  if (can.archive && status !== "archived") actions.push({ status: "archived", label: labels.archive, tone: "destructive", testId: "admin-quick-archive" });
  if (can.archive && status === "archived") actions.push({ status: "draft", label: labels.restore, tone: "secondary", testId: "admin-quick-restore" });
  if (actions.length === 0) return null;
  return (
    <div className="mt-3 flex flex-wrap items-start gap-2 border-t pt-3">
      <span className="text-xs font-semibold leading-7">{labels.heading}</span>
      {actions.map((a) => (
        <InlineAction key={a.testId} action={setProductStatusAction} label={a.label} tone={a.tone} size="sm" testId={a.testId}>
          <input type="hidden" name="productId" value={productId} />
          <input type="hidden" name="status" value={a.status} />
        </InlineAction>
      ))}
    </div>
  );
}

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
        // Brand and model boxes for quick edit; only loaded when some row can be edited.
        subcategories: list.rows.some((r) => r.can.edit) ? await subcategoryOptions(actor, "product.update") : [],
        stock: await stockForAdmin(variantIds),
        canStock: actor.permissions.has("inventory.adjust"),
        // "Send to Telegram / Bale" on published rows (settings.store, bot set up on the server).
        channels: await channelsForProductList(actor),
      };
    },
    "/admin/products",
  );
  const t = await getTranslations("AdminCatalog");
  const { list } = data;
  const unit = list.unit;
  const unitLabel = t(`units.${unit}`);
  const categoryById = new Map(data.categories.map((c) => [c.id, c]));
  const listHref = (status: string | undefined, page?: number) => {
    const p = new URLSearchParams();
    if (query.q) p.set("q", query.q);
    if (status) p.set("status", status);
    if (query.categoryId) p.set("category", query.categoryId);
    if (page) p.set("page", String(page));
    const qs = p.toString();
    return qs ? `/admin/products?${qs}` : "/admin/products";
  };
  const pageHref = (page: number) => listHref(query.status, page);
  const currentStatus = PRODUCT_STATUSES.find((s) => s === query.status);
  const tabs = [{ key: undefined, label: t("tabAll") }, ...PRODUCT_STATUSES.map((s) => ({ key: s, label: t(`status.${s}`) }))];
  // Many at once: "move to archive" outside the archive tab, "delete" inside it.
  const archiveView = currentStatus === "archived";
  const BULK_FORM = "admin-products-bulk";
  const selectable = (p: (typeof list.rows)[number]) => (archiveView ? p.status === "archived" && p.can.delete : p.status !== "archived" && p.can.archive);
  const showBulk = list.rows.some(selectable);
  const statusLabels = { heading: t("quickStatus"), publish: t("publish"), unpublish: t("unpublish"), archive: t("archive"), restore: t("restore") };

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
        <form method="get" className="grid gap-3 sm:grid-cols-[2fr_1fr_auto]" role="search" data-testid="admin-products-filter">
          <Input name="q" defaultValue={query.q ?? ""} placeholder={t("searchPlaceholder")} aria-label={t("searchPlaceholder")} maxLength={100} />
          {currentStatus ? <input type="hidden" name="status" value={currentStatus} /> : null}
          <select name="category" defaultValue={query.categoryId ?? ""} className={selectClass} aria-label={t("fields.categories")}>
            <option value="">{t("allCategories")}</option>
            <CategoryOptions categories={data.categories} locale={locale} inactiveLabel={t("inactive")} />
          </select>
          <Button type="submit" variant="secondary">
            {t("search")}
          </Button>
        </form>
      </Card>
      <nav className="flex flex-wrap gap-1.5" aria-label={t("fields.status")} data-testid="admin-products-tabs">
        {tabs.map((tab) => {
          const current = tab.key === currentStatus;
          return (
            <Link
              key={tab.key ?? "all"}
              href={listHref(tab.key)}
              aria-current={current ? "page" : undefined}
              className={cn(
                "inline-flex h-9 items-center rounded-md border px-3 text-sm font-medium",
                current ? "border-brand-charcoal bg-brand-charcoal text-brand-offwhite" : "bg-background hover:bg-accent",
              )}
              data-testid={`admin-products-tab-${tab.key ?? "all"}`}
            >
              {tab.label}
            </Link>
          );
        })}
      </nav>
      <Card className="p-0 sm:p-0">
        {showBulk ? (
          archiveView ? (
            <ProductBulkActions formId={BULK_FORM} action={deleteProductsAction} label={t("bulkDelete")} confirmKey="bulkDeleteConfirm" tone="destructive" testId="admin-bulk-delete" />
          ) : (
            <ProductBulkActions formId={BULK_FORM} action={archiveProductsAction} label={t("bulkArchive")} confirmKey="bulkArchiveConfirm" tone="secondary" testId="admin-bulk-archive" />
          )
        ) : null}
        {list.rows.length === 0 ? (
          <p className="p-5 text-sm text-muted-foreground" data-testid="admin-products-empty">
            {t("productsEmpty")}
          </p>
        ) : (
          <div data-testid="admin-products-table">
            <div className={`hidden items-center gap-3 border-b px-4 py-2 text-xs font-medium text-muted-foreground xl:grid ${PRODUCT_ROW_COLUMNS}`}>
              <span />
              <span>{t("fields.title")}</span>
              <span>{t("fields.sku")}</span>
              <span>{t("fields.price")}</span>
              <span>{t("fields.status")}</span>
              <span className="text-end">{t("actions")}</span>
            </div>
            {list.rows.map((p) => {
              const title = (locale === "en" ? p.enTitle : null) ?? p.faTitle ?? "";
              const categories = p.categoryIds.map((id) => categoryById.get(id)).filter((c) => c !== undefined);
              const thumb = Array.isArray(p.thumbnail) ? (p.thumbnail as Rendition[]) : [];
              const canPrice = p.can.setPrice || p.can.proposePrice;
              const stock = p.variantId ? data.stock.get(p.variantId) : undefined;
              const notes = [
                canPrice && !p.can.setPrice ? t("proposeHelp") : null,
                canPrice && p.variantCount > 1 ? t("fields.mainVariantPriceHint") : null,
                data.canStock && p.variantId && p.variantCount > 1 ? t("fields.mainVariantStockHint") : null,
              ].filter((n): n is string => n !== null);
              return (
                <ProductRow
                  key={p.id}
                  testId="admin-product-row"
                  quickEditLabel={t("quickEdit")}
                  cells={
                    <>
                      <span className="relative row-span-2 size-12 xl:row-span-1">
                        <span className="block size-12 overflow-hidden rounded-md border bg-muted">
                          {thumb.length > 0 ? <CatalogImage renditions={thumb} alt="" sizes="48px" width={320} className="aspect-square" /> : null}
                        </span>
                        {showBulk && selectable(p) ? (
                          <input
                            type="checkbox"
                            name="productIds"
                            value={p.id}
                            form={BULK_FORM}
                            aria-label={t("bulkSelectOne", { title })}
                            className="absolute -start-1.5 -top-1.5 size-4 rounded accent-brand-orange-strong shadow"
                            data-testid="admin-row-select"
                          />
                        ) : null}
                      </span>
                      <span className="min-w-0">
                        <Link href={`/admin/products/${p.id}`} className="block truncate text-sm font-semibold hover:text-brand-orange-strong">
                          {title}
                        </Link>
                        {locale !== "en" && p.enTitle ? (
                          <span dir="ltr" className="block truncate text-start text-xs text-muted-foreground">
                            {p.enTitle}
                          </span>
                        ) : null}
                        {categories.length > 0 ? <span className="block truncate text-xs text-muted-foreground">{categories.map((c) => categoryName(c, locale)).join(" · ")}</span> : null}
                      </span>
                      {/* Below wide screens SKU, price and status share one line under the title. */}
                      <span className="col-start-2 flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm xl:contents">
                        <span className="min-w-0 truncate font-mono text-xs text-muted-foreground" title={p.sku ?? ""}>
                          <bdi dir="ltr">{p.sku}</bdi>
                        </span>
                        <span className="whitespace-nowrap">
                          {p.price && p.price > 0n ? (
                            <>
                              <span className="font-semibold">{money(p.price, locale, unit)}</span>
                              {p.compareAtPrice ? <span className="block text-xs text-muted-foreground line-through">{money(p.compareAtPrice, locale, unit)}</span> : null}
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
                      </span>
                    </>
                  }
                  statusActions={
                    <>
                      {p.can.edit && p.status === "draft" ? (
                        <InlineAction action={setProductStatusAction} label={t("publish")} tone="outline" size="sm" testId="admin-row-publish">
                          <input type="hidden" name="productId" value={p.id} />
                          <input type="hidden" name="status" value="active" />
                        </InlineAction>
                      ) : null}
                      {p.status === "active"
                        ? data.channels.map((channel) => (
                            <InlineAction
                              key={channel}
                              action={resendProductAction}
                              label={t(`sendTo.${channel}`)}
                              doneLabel={t("sendQueued")}
                              namespace="AdminChannels"
                              tone="outline"
                              size="sm"
                              testId={`admin-row-send-${channel}`}
                            >
                              <input type="hidden" name="productId" value={p.id} />
                              <input type="hidden" name="channel" value={channel} />
                            </InlineAction>
                          ))
                        : null}
                      {p.status === "archived" && p.can.delete ? (
                        <InlineAction action={deleteProductAction} label={t("deleteProduct")} confirm={t("deleteProductConfirm", { title })} tone="destructive" size="sm" testId="admin-row-delete">
                          <input type="hidden" name="productId" value={p.id} />
                        </InlineAction>
                      ) : null}
                    </>
                  }
                  fullEdit={
                    <Link
                      href={`/admin/products/${p.id}`}
                      className="inline-flex h-8 items-center whitespace-nowrap rounded-md bg-brand-charcoal px-3 text-sm font-medium text-brand-offwhite hover:bg-brand-charcoal/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
                      data-testid="admin-row-full-edit"
                    >
                      {t("fullEdit")}
                    </Link>
                  }
                  panel={
                    p.can.edit ? (
                      <>
                      <ActionForm action={quickEditProductAction} submitLabel={t("save")} testId="admin-quick-edit" namespace="AdminCatalog" className="space-y-2.5">
                        <input type="hidden" name="productId" value={p.id} />
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.75fr)]">
                          <QuickField label={t("fields.title")} htmlFor={`qfa-${p.id}`}>
                            <Input id={`qfa-${p.id}`} name="faTitle" defaultValue={p.faTitle ?? ""} required maxLength={250} dir="rtl" lang="fa" className={QUICK_INPUT} />
                          </QuickField>
                          <QuickField label={t("fields.titleEn")} htmlFor={`qen-${p.id}`}>
                            <AutoEnglishInput sourceId={`qfa-${p.id}`} id={`qen-${p.id}`} name="enTitle" defaultValue={p.enTitle ?? ""} maxLength={250} inputClassName={QUICK_INPUT} />
                          </QuickField>
                          {canPrice ? (
                            <>
                              <QuickField label={t("fields.priceBeforeIn", { unit: unitLabel })} htmlFor={`qpb-${p.id}`}>
                                <Input id={`qpb-${p.id}`} name="priceBefore" inputMode="decimal" dir="ltr" defaultValue={moneyInputValue(p.compareAtPrice ?? p.price, unit)} className={QUICK_INPUT} />
                              </QuickField>
                              <QuickField label={t("fields.priceAfterIn", { unit: unitLabel })} htmlFor={`qpa-${p.id}`}>
                                <Input id={`qpa-${p.id}`} name="priceAfter" inputMode="decimal" dir="ltr" defaultValue={p.compareAtPrice ? moneyInputValue(p.price, unit) : ""} className={QUICK_INPUT} />
                              </QuickField>
                            </>
                          ) : null}
                          {data.canStock && p.variantId ? (
                            <QuickField label={t("fields.stock")} htmlFor={`qst-${p.id}`}>
                              <input type="hidden" name="variantId" value={p.variantId} />
                              <Input id={`qst-${p.id}`} name="stock" inputMode="numeric" dir="ltr" defaultValue={stock ? String(stock.onHand) : ""} className={QUICK_INPUT} />
                            </QuickField>
                          ) : null}
                        </div>
                        {notes.length > 0 ? <p className="text-xs text-muted-foreground">{notes.join(" ")}</p> : null}
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          <fieldset className="min-w-0 rounded-md border bg-background p-1.5">
                            <legend className="px-1 text-xs font-semibold">{t("fields.categories")}</legend>
                            <CategoryChecklist categories={data.categories} selected={p.categoryIds} locale={locale} idPrefix={`q-${p.id}`} inactiveLabel={t("inactive")} compact />
                          </fieldset>
                          <SubcategoryChecklist options={data.subcategories} selected={p.subcategoryIds} locale={locale} idPrefix={`qs-${p.id}`} compact />
                        </div>
                      </ActionForm>
                      <QuickStatusActions productId={p.id} status={p.status} can={p.can} labels={statusLabels} />
                      </>
                    ) : undefined
                  }
                />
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
