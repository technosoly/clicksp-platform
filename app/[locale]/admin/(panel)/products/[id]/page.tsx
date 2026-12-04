import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ActionForm } from "@/components/admin/action-form";
import { Badge, Card, Field, PageHeader } from "@/components/admin/admin-ui";
import { money, moneyInputValue, ProductDetailsFields } from "@/components/admin/catalog-fields";
import { InlineAction } from "@/components/admin/inline-action";
import { MediaUploadSlot } from "@/components/admin/media-upload-slot";
import { VariantFields } from "@/components/admin/variant-fields";
import { CatalogImage } from "@/components/media/catalog-image";
import { Input } from "@/components/ui/input";
import { isLocale } from "@/lib/i18n/config";
import { formatDate } from "@/lib/i18n/dates";
import { formatCount } from "@/lib/i18n/numbers";
import { Link } from "@/lib/i18n/navigation";
import {
  addIdentifierAction,
  addOptionVariantAction,
  addProductImageAction,
  changeCostAction,
  productImageCommandAction,
  removeIdentifierAction,
  removeVariantAction,
  setProductStatusAction,
  updateOptionVariantAction,
  updateProductAction,
  variantImageAction,
} from "@/modules/catalog/api/catalog-actions";
import { IDENTIFIER_TYPES } from "@/modules/catalog/domain/catalog-input";
import { categoryOptions } from "@/modules/catalog/service/categories";
import { subcategoryOptions } from "@/modules/catalog/service/subcategories";
import { listProductImagesForAdmin, PRODUCT_MEDIA_LIMIT } from "@/modules/catalog/service/product-images";
import { getProductForAdmin } from "@/modules/catalog/service/products";
import { adminPage } from "@/modules/identity/api/admin-page";
import { stockForAdmin } from "@/modules/inventory/service/stock";
import { mediaUrl } from "@/modules/media/domain/image-rules";

const STATUS_TONE = { draft: "neutral", active: "success", archived: "danger" } as const;
const CREATED_MESSAGES = new Set(["productCreated", "productCreatedPriceProposed", "productCreatedStockFailed"]);

export default async function AdminProductPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const created = (await searchParams).created;
  const { data } = await adminPage(
    locale,
    async (actor) => {
      const detail = await getProductForAdmin(actor, id);
      if (!detail) return null;
      return {
        detail,
        images: await listProductImagesForAdmin(actor, id),
        stock: await stockForAdmin(detail.product.variants.map((v) => v.id)),
        canStock: actor.permissions.has("inventory.adjust"),
        categories: detail.can.edit ? await categoryOptions(actor, "product.update") : [],
        subcategories: detail.can.edit ? await subcategoryOptions(actor, "product.update") : [],
      };
    },
    `/admin/products/${id}`,
  );
  if (!data) notFound();
  const { product, unit, can, publishProblems } = data.detail;
  const t = await getTranslations("AdminCatalog");
  const loc = isLocale(locale) ? locale : "fa";
  const title = (locale === "en" ? product.translations.find((x) => x.locale === "en")?.title : undefined) ?? product.translations.find((x) => x.locale === "fa")?.title ?? "";
  const hiddenProduct = <input type="hidden" name="productId" value={product.id} />;
  const unitLabel = t(`units.${unit}`);
  const canPrice = can.setPrice || can.proposePrice;
  const statusActions: { status: string; label: string; tone: "default" | "secondary" | "destructive" }[] = [];
  if (can.edit && product.status === "draft") statusActions.push({ status: "active", label: t("publish"), tone: "default" });
  if (can.edit && product.status === "active") statusActions.push({ status: "draft", label: t("unpublish"), tone: "secondary" });
  if (can.archive && product.status !== "archived") statusActions.push({ status: "archived", label: t("archive"), tone: "destructive" });
  if (can.archive && product.status === "archived") statusActions.push({ status: "draft", label: t("restore"), tone: "secondary" });
  const emptySlots = Math.max(0, PRODUCT_MEDIA_LIMIT - data.images.length);
  const variantLabel = (v: (typeof product.variants)[number]) => {
    const tr = v.translations.find((x) => x.locale === loc) ?? v.translations.find((x) => x.locale === "fa");
    return [tr?.modelName, tr?.colorName].filter(Boolean).join(" · ");
  };
  const photos = data.images.filter((i) => i.kind === "image");
  const variantName = new Map(product.variants.map((v) => [v.id, variantLabel(v) || t("mainVariant")]));
  // Choosing a photo per version only matters when there is more than one version.
  const pickPhotos = can.edit && product.variants.length > 1;

  return (
    <>
      <PageHeader
        title={title}
        description={t("productEditIntro")}
        testId="admin-product-heading"
        actions={
          <span className="flex flex-wrap items-start gap-2">
            <Badge tone={STATUS_TONE[product.status]} testId="admin-product-status">
              {t(`status.${product.status}`)}
            </Badge>
            {statusActions.map((a) => (
              <InlineAction key={a.status} action={setProductStatusAction} label={a.label} tone={a.tone} testId={`admin-product-status-${a.status}`}>
                {hiddenProduct}
                <input type="hidden" name="status" value={a.status} />
              </InlineAction>
            ))}
          </span>
        }
      />
      {typeof created === "string" && CREATED_MESSAGES.has(created) ? (
        <p role="status" className="rounded-md bg-success/10 px-3 py-2 text-sm text-success" data-testid="admin-product-created">
          {t(`messages.${created}`)}
        </p>
      ) : null}
      {product.status === "draft" && publishProblems.length > 0 ? <p className="rounded-md bg-accent px-3 py-2 text-sm">{t(`problems.${publishProblems[0]}`)}</p> : null}

      {can.edit ? (
        <Card title={t("detailsTitle")}>
          <ActionForm action={updateProductAction} submitLabel={t("save")} testId="admin-product-details" namespace="AdminCatalog">
            {hiddenProduct}
            <ProductDetailsFields
              values={{ ...product, categoryIds: product.categories.map((c) => c.categoryId), subcategoryIds: product.subcategories.map((s) => s.subcategoryId) }}
              categories={data.categories}
              subcategories={data.subcategories}
              locale={locale}
            />
          </ActionForm>
        </Card>
      ) : null}

      <Card title={t("galleryTitle")} description={t("galleryHelp", { count: formatCount(PRODUCT_MEDIA_LIMIT, loc) })} testId="admin-product-images">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {data.images.map((item, index) => (
            <li key={item.id} className="space-y-2" data-testid="admin-image-row">
              <div className="relative aspect-square overflow-hidden rounded-lg border bg-muted">
                {item.kind === "video" && item.videoKey ? (
                  <video src={mediaUrl(item.videoKey)} className="size-full object-cover" muted playsInline preload="metadata" controls />
                ) : (
                  <CatalogImage renditions={item.renditions} alt={(loc === "en" ? item.alt.en : undefined) ?? item.alt.fa} sizes="(min-width: 640px) 12rem, 50vw" width={320} className="aspect-square" />
                )}
                <span className="absolute start-1.5 top-1.5 flex gap-1">
                  {item.isPrimary ? (
                    <Badge tone="success" testId="admin-image-primary">
                      {t("primaryImage")}
                    </Badge>
                  ) : null}
                  {item.kind === "video" ? <Badge tone="brand">{t("video")}</Badge> : null}
                </span>
                {item.variantId && variantName.has(item.variantId) ? (
                  <span className="absolute inset-x-1.5 bottom-1.5 truncate rounded-md bg-brand-charcoal/80 px-2 py-0.5 text-center text-xs text-white" data-testid="admin-image-variant">
                    {t("imageOfVariant", { name: variantName.get(item.variantId)! })}
                  </span>
                ) : null}
              </div>
              {can.edit ? (
                <div className="flex flex-wrap gap-1">
                  {(
                    [
                      ["primary", t("makePrimary"), item.kind === "image" && !item.isPrimary],
                      ["up", "→", index > 0],
                      ["down", "←", index < data.images.length - 1],
                      ["remove", t("remove"), true],
                    ] as const
                  )
                    .filter(([, , shown]) => shown)
                    .map(([command, label]) => (
                      <InlineAction key={command} action={productImageCommandAction} label={label} tone={command === "remove" ? "destructive" : "secondary"} testId={`admin-image-${command}`}>
                        {hiddenProduct}
                        <input type="hidden" name="imageId" value={item.id} />
                        <input type="hidden" name="command" value={command} />
                      </InlineAction>
                    ))}
                </div>
              ) : null}
            </li>
          ))}
          {can.edit
            ? Array.from({ length: emptySlots }, (_, i) => (
                <li key={`empty-${i}`}>
                  <MediaUploadSlot action={addProductImageAction} productId={product.id} testId={i === 0 ? "admin-image-add" : undefined} />
                </li>
              ))
            : null}
        </ul>
      </Card>

      <section className="space-y-3" data-testid="admin-product-variants">
        <div>
          <h2 className="text-lg font-semibold">{t("variantsTitle")}</h2>
          <p className="text-sm text-muted-foreground">{t("variantsHelp")}</p>
        </div>
        {product.variants.map((v) => {
          const stock = data.stock.get(v.id);
          const label = variantLabel(v);
          return (
            <Card key={v.id} testId="admin-variant">
              <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-0.5">
                  <p className="flex items-center gap-2 font-semibold">
                    {v.colorHex ? <span aria-hidden className="inline-block size-4 rounded-full border" style={{ backgroundColor: v.colorHex }} /> : null}
                    {label || t("mainVariant")}
                  </p>
                  <p className="font-mono text-xs text-muted-foreground">
                    <bdi dir="ltr">{v.sku}</bdi>
                  </p>
                  <p className="text-sm" data-testid="admin-variant-price">
                    {v.price > 0n ? money(v.price, locale, unit) : t("noPrice")}
                    {v.compareAtPrice ? <span className="ms-2 text-xs text-muted-foreground line-through">{money(v.compareAtPrice, locale, unit)}</span> : null}
                    {stock ? <span className="ms-3 text-xs text-muted-foreground">{t("stockLine", { onHand: formatCount(stock.onHand, loc), available: formatCount(stock.available, loc) })}</span> : null}
                  </p>
                </div>
                <span className="flex flex-wrap gap-1">
                  {v.isDefault ? <Badge tone="brand">{t("mainVariant")}</Badge> : null}
                  {v.isActive ? null : <Badge tone="danger">{t("inactive")}</Badge>}
                  {v.pendingApproval ? (
                    <Badge tone="orange" testId="admin-variant-pending">
                      {t("pricePending")}
                    </Badge>
                  ) : null}
                </span>
              </div>
              {can.edit ? (
                <ActionForm action={updateOptionVariantAction} submitLabel={t("save")} submitVariant="secondary" testId="admin-variant-edit" namespace="AdminCatalog">
                  {hiddenProduct}
                  <input type="hidden" name="variantId" value={v.id} />
                  <VariantFields idPrefix={v.id} values={v} unit={unit} canPrice={canPrice} canStock={data.canStock} stock={stock?.onHand} />
                  {v.isDefault ? (
                    <input type="hidden" name="isActive" value="on" />
                  ) : (
                    <label className="flex items-center gap-2 text-sm">
                      <input type="checkbox" name="isActive" defaultChecked={v.isActive} className="size-4" />
                      {t("fields.onSale")}
                    </label>
                  )}
                </ActionForm>
              ) : null}
              {pickPhotos ? (
                <details className="group/photo mt-3 rounded-lg border bg-muted/30 p-3" open={photos.some((p) => p.variantId === v.id) || undefined} data-testid="admin-variant-image">
                  <summary className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                    {t("variantImageTitle")}
                    {photos.some((p) => p.variantId === v.id) ? <Badge tone="success">✓</Badge> : null}
                  </summary>
                  <p className="mt-1 text-xs text-muted-foreground">{t("variantImageHelp")}</p>
                  {photos.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">{t("variantImageEmpty")}</p>
                  ) : (
                    <ActionForm action={variantImageAction} submitLabel={t("variantImageSave")} submitVariant="secondary" testId="admin-variant-image-form" namespace="AdminCatalog" className="mt-3">
                      {hiddenProduct}
                      <input type="hidden" name="variantId" value={v.id} />
                      <fieldset className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                        <legend className="sr-only">{t("variantImageTitle")}</legend>
                        <label className="flex aspect-square cursor-pointer items-center justify-center rounded-lg border-2 bg-background p-1 text-center text-xs text-muted-foreground transition-all hover:border-brand-orange/60 has-[:checked]:border-brand-orange-strong has-[:checked]:bg-brand-orange/10 has-[:checked]:text-foreground has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring">
                          <input type="radio" name="imageId" value="" defaultChecked={!photos.some((p) => p.variantId === v.id)} className="sr-only" />
                          {t("variantImageNone")}
                        </label>
                        {photos.map((p, i) => (
                          <label
                            key={p.id}
                            className="relative block aspect-square cursor-pointer overflow-hidden rounded-lg border-2 bg-background transition-all hover:-translate-y-0.5 hover:border-brand-orange/60 has-[:checked]:border-brand-orange-strong has-[:checked]:shadow-md has-[:checked]:shadow-brand-orange/25 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
                          >
                            <input type="radio" name="imageId" value={p.id} defaultChecked={p.variantId === v.id} className="peer sr-only" data-testid="admin-variant-image-option" />
                            <CatalogImage renditions={p.renditions} alt={t("variantImageFor", { name: formatCount(i + 1, loc) })} sizes="6rem" width={160} className="aspect-square" />
                            <span aria-hidden className="absolute end-1 top-1 hidden size-5 items-center justify-center rounded-full bg-brand-orange-strong text-xs text-white peer-checked:flex">
                              ✓
                            </span>
                          </label>
                        ))}
                      </fieldset>
                    </ActionForm>
                  )}
                </details>
              ) : null}
              <div className="mt-3 flex flex-wrap items-start gap-3">
                {can.edit && !v.isDefault ? (
                  <InlineAction action={removeVariantAction} label={t("removeVariant")} tone="destructive" confirm={t("removeVariantConfirm")} testId="admin-variant-remove">
                    {hiddenProduct}
                    <input type="hidden" name="variantId" value={v.id} />
                  </InlineAction>
                ) : null}
              </div>
              {v.history.length > 0 || can.seeCost ? (
                <details className="mt-3">
                  <summary className="cursor-pointer text-sm font-medium">{t("priceHistory")}</summary>
                  {can.editCost ? (
                    <ActionForm action={changeCostAction} submitLabel={t("saveCost")} submitVariant="secondary" testId="admin-variant-cost-form" namespace="AdminCatalog" className="mt-2 max-w-sm">
                      <input type="hidden" name="variantId" value={v.id} />
                      <Field label={t("fields.costIn", { unit: unitLabel })} htmlFor={`cost-${v.id}`} hint={t("fields.costHint")}>
                        <Input id={`cost-${v.id}`} name="costPrice" inputMode="decimal" dir="ltr" defaultValue={moneyInputValue(v.costPrice, unit)} />
                      </Field>
                    </ActionForm>
                  ) : null}
                  <ul className="mt-2 divide-y text-sm" data-testid="admin-variant-history">
                    {v.history.map((h) => (
                      <li key={h.id} className="flex flex-wrap justify-between gap-2 py-1.5">
                        <span>
                          {money(h.price, locale, unit)}
                          {h.approvalId ? <Badge tone="brand">{t("viaApproval")}</Badge> : null}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {h.changedBy ? h.changedBy.name || h.changedBy.username : t("system")} · {formatDate(h.createdAt, loc, { dateStyle: "medium", timeStyle: "short" })}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </Card>
          );
        })}
        {can.edit ? (
          <Card title={t("addVariant")} description={t("addVariantHelp")}>
            <ActionForm action={addOptionVariantAction} submitLabel={t("addVariant")} submitVariant="secondary" testId="admin-variant-add" namespace="AdminCatalog">
              {hiddenProduct}
              <VariantFields idPrefix="new" unit={unit} canPrice={canPrice} canStock={data.canStock} />
            </ActionForm>
          </Card>
        ) : null}
      </section>

      <details className="rounded-xl border bg-card p-5" data-testid="admin-product-identifiers">
        <summary className="cursor-pointer font-semibold">{t("identifiersTitle")}</summary>
        <p className="mt-1 text-sm text-muted-foreground">{t("identifiersHelp")}</p>
        {product.identifiers.length === 0 ? (
          <p className="mt-3 text-sm text-muted-foreground">{t("identifiersEmpty")}</p>
        ) : (
          <ul className="mt-3 divide-y text-sm">
            {product.identifiers.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 py-2" data-testid="admin-identifier-row">
                <span>
                  <Badge>{t(`identifierTypes.${i.type}`)}</Badge>{" "}
                  <bdi dir="ltr" className="font-mono">
                    {i.value}
                  </bdi>
                </span>
                {can.edit ? (
                  <InlineAction action={removeIdentifierAction} label={t("remove")} tone="destructive">
                    {hiddenProduct}
                    <input type="hidden" name="identifierId" value={i.id} />
                  </InlineAction>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {can.edit ? (
          <ActionForm action={addIdentifierAction} submitLabel={t("addIdentifier")} submitVariant="secondary" testId="admin-identifier-add" namespace="AdminCatalog" className="mt-4">
            {hiddenProduct}
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label={t("fields.identifierType")} htmlFor="identifierType">
                <select id="identifierType" name="type" className="flex h-11 w-full rounded-md border border-input bg-background px-3 text-base">
                  {IDENTIFIER_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {t(`identifierTypes.${type}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t("fields.identifierValue")} htmlFor="identifierValue" hint={t("fields.identifierHint")}>
                <Input id="identifierValue" name="value" dir="ltr" maxLength={100} required spellCheck={false} />
              </Field>
            </div>
          </ActionForm>
        ) : null}
      </details>

      <Link href="/admin/products" className="inline-block text-sm text-brand-orange-strong underline">
        {t("backToProducts")}
      </Link>
    </>
  );
}
