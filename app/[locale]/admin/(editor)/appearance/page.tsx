import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { adminPage } from "@/modules/identity/api/admin-page";
import { pageDef, PAGE_KEYS, type ContentPanel, type PageKey } from "@/modules/appearance/domain/registry";
import { appearanceEditor } from "@/modules/appearance/service/appearance";
import { shopHome } from "@/modules/catalog/service/storefront";
import { AppearanceEditor } from "./appearance-editor";
import { contentPanels } from "./content-panels";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("AdminAppearance");
  return { title: t("title"), robots: { index: false, follow: false } };
}

/**
 * The page appearance editor (Website > Page appearance), Super Admin only:
 * appearance.edit can only be held at level 1, and every save, publish and
 * code change is authorized again by the service. Full-screen, outside the
 * panel's sidebar layout, so the live preview gets the room.
 */
export default async function AppearanceEditorPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale: raw } = await params;
  setRequestLocale(raw);
  const locale = raw === "en" ? "en" : "fa";
  const { data, actor } = await adminPage(raw, (a) => appearanceEditor(a), "/admin/appearance");
  const [panels, sample] = await Promise.all([contentPanels(actor), shopHome(locale, { categories: 1, latest: 1 })]);
  // Real pages to preview the product and category templates with.
  const product = sample.latest[0]?.slug ?? null;
  const category = sample.categories[0]?.slug ?? null;
  const paths = Object.fromEntries(
    PAGE_KEYS.map((key) => {
      const path = pageDef(key).path;
      if (path.includes("{product}")) return [key, product ? path.replace("{product}", encodeURIComponent(product)) : null];
      if (path.includes("{category}")) return [key, category ? path.replace("{category}", encodeURIComponent(category)) : null];
      return [key, path];
    }),
  ) as Record<PageKey, string | null>;
  const content = Object.fromEntries(PAGE_KEYS.map((key) => [key, (pageDef(key).content ?? []).map((panel: ContentPanel) => <div key={panel}>{panels[panel]}</div>)])) as Record<PageKey, React.ReactNode[]>;
  return <AppearanceEditor data={data} paths={paths} content={content} renderedAt={Date.now()} />;
}
