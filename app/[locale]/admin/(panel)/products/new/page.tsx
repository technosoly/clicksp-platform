import { getTranslations, setRequestLocale } from "next-intl/server";
import { Card, PageHeader } from "@/components/admin/admin-ui";
import { ProductDetailsFields } from "@/components/admin/catalog-fields";
import { NewProductForm } from "@/components/admin/new-product-form";
import { VariantFields } from "@/components/admin/variant-fields";
import { Link } from "@/lib/i18n/navigation";
import { categoryOptions } from "@/modules/catalog/service/categories";
import { PRODUCT_MEDIA_LIMIT } from "@/modules/catalog/service/product-images";
import { subcategoryOptions } from "@/modules/catalog/service/subcategories";
import { adminPage } from "@/modules/identity/api/admin-page";
import { authorizeAny } from "@/modules/rbac/service/authorize";
import { getDisplayUnit } from "@/modules/settings/service/catalog-settings";

/** Extra versions (models / colours) the form offers besides the main one. */
const EXTRA_VERSIONS = 10;

export default async function AdminNewProductPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { data, actor } = await adminPage(
    locale,
    async (actor) => {
      await authorizeAny(actor, ["product.create"], "products.new");
      return { categories: await categoryOptions(actor, "product.create"), subcategories: await subcategoryOptions(actor, "product.create"), unit: await getDisplayUnit() };
    },
    "/admin/products/new",
  );
  const t = await getTranslations("AdminCatalog");
  const canPrice = actor.permissions.has("price.update") || actor.permissions.has("price.update.propose");
  const canStock = actor.permissions.has("inventory.adjust");

  return (
    <>
      <PageHeader title={t("newProduct")} description={t("newProductIntro")} testId="admin-product-new-heading" />
      {data.categories.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground" data-testid="admin-product-no-categories">
            {t("needCategoryFirst")}
          </p>
        </Card>
      ) : (
        <NewProductForm
          testId="admin-product-create"
          details={<ProductDetailsFields categories={data.categories} subcategories={data.subcategories} locale={locale} />}
          mainVersion={<VariantFields idPrefix="main" unit={data.unit} canPrice={canPrice} canStock={canStock} />}
          extraVersions={Array.from({ length: EXTRA_VERSIONS }, (_, i) => (
            <VariantFields key={i} idPrefix={`v${i + 1}`} namePrefix={`v${i + 1}-`} unit={data.unit} canPrice={canPrice} canStock={canStock} />
          ))}
          mediaLimit={PRODUCT_MEDIA_LIMIT}
          canPublish={actor.permissions.has("product.update")}
        />
      )}
      <Link href="/admin/products" className="inline-block text-sm text-brand-orange-strong underline">
        {t("backToProducts")}
      </Link>
    </>
  );
}
