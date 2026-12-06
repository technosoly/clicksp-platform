import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { pageDef, type ContentPanel, type PageKey as LookPageKey } from "@/modules/appearance/domain/registry";
import { appearanceEditor } from "@/modules/appearance/service/appearance";
import { shopHome } from "@/modules/catalog/service/storefront";
import { shopInfoPageLinks } from "@/modules/content/service/info-pages";
import { adminPage } from "@/modules/identity/api/admin-page";
import { isSystemPageKey, systemPage } from "@/modules/pagebuilder/domain/pages";
import { builderPages, openBuilderPage } from "@/modules/pagebuilder/service/builder";
import { BuilderEditor } from "./builder-editor";
import { contentPanels } from "./legacy/content-panels";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("BuilderEditor");
  return { title: t("title"), robots: { index: false, follow: false } };
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

/**
 * The page builder (Website > Page builder), Super Admin only: the
 * appearance.* permissions can only be held at level 1, and every save,
 * publish and code change is authorized again by the services. Full-screen,
 * outside the panel's sidebar layout.
 */
export default async function BuilderPage({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<{ page?: string }> }) {
  const { locale: raw } = await params;
  const { page: wanted } = await searchParams;
  setRequestLocale(raw);
  const locale = raw === "en" ? "en" : "fa";
  const returnTo = `/admin/builder${wanted ? `?page=${encodeURIComponent(wanted)}` : ""}`;
  const { data, actor } = await adminPage(
    raw,
    async (a) => {
      const pages = await builderPages(a);
      const id = pages.find((p) => p.id === wanted)?.id ?? pages.find((p) => p.systemKey === "home")?.id ?? pages[0]!.id;
      const [opened, look] = await Promise.all([openBuilderPage(a, id), appearanceEditor(a)]);
      return { pages, opened: opened!, look };
    },
    returnTo,
  );
  const { pages, opened, look } = data;
  const system = opened.page.systemKey && isSystemPageKey(opened.page.systemKey) ? systemPage(opened.page.systemKey) : null;

  // A real product and category to show the product and category templates with.
  let previewPath: string | null = opened.page.slug ? `/${opened.page.slug}` : "/";
  if (system) {
    previewPath = system.path;
    // A written information page, when there is one (the canvas draws a sample otherwise).
    if (system.key === "infoPage") {
      const first = (await shopInfoPageLinks(locale))[0];
      if (first) previewPath = `/pages/${first.key}`;
    }
    if (previewPath.includes("{product}") || previewPath.includes("{category}")) {
      const sample = await shopHome(locale, { categories: 1, latest: 1 });
      const product = sample.latest[0]?.slug;
      const category = sample.categories[0]?.slug;
      previewPath = previewPath.includes("{product}") ? (product ? previewPath.replace("{product}", encodeURIComponent(product)) : null) : category ? previewPath.replace("{category}", encodeURIComponent(category)) : null;
    }
  }

  const lookKeys: LookPageKey[] = system ? [...system.look] : [];
  const panels = await contentPanels(actor);
  const panelsOf = (key: LookPageKey) => (pageDef(key).content ?? []).map((panel: ContentPanel) => <div key={panel}>{panels[panel]}</div>);
  const lookContent: Partial<Record<LookPageKey, ReactNode[]>> = Object.fromEntries(lookKeys.map((k) => [k, panelsOf(k)]));
  const globalContent = panelsOf("site");

  return (
    <BuilderEditor
      key={opened.page.id}
      pages={pages.map((p) => ({ id: p.id, systemKey: p.systemKey, slug: p.slug, titleFa: p.titleFa, titleEn: p.titleEn, isPublished: p.isPublished, region: p.region, lastRevision: p.lastRevision, lastPublishedAt: iso(p.lastPublishedAt) }))}
      page={{
        id: opened.page.id,
        systemKey: opened.page.systemKey,
        slug: opened.page.slug,
        titleFa: opened.page.titleFa,
        titleEn: opened.page.titleEn,
        isPublished: opened.page.isPublished,
        version: opened.page.draftVersion,
        natives: opened.natives,
        draft: opened.draft,
        published: opened.published,
        history: opened.history.map((h) => ({ ...h, publishedAt: h.publishedAt.toISOString() })),
      }}
      look={{ draft: look.draft, version: look.version, published: look.published, history: look.history.map((h) => ({ ...h, publishedAt: h.publishedAt.toISOString() })), texts: look.texts }}
      previewPath={previewPath}
      lookKeys={lookKeys}
      lookContent={lookContent}
      globalContent={globalContent}
      // eslint-disable-next-line react-hooks/purity -- a server page renders once per request: this marks that render
      renderedAt={Date.now()}
    />
  );
}
