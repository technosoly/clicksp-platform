import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { BuilderCanvasPage, BuilderCustomPage, builderCanvasPage } from "@/components/builder/builder-page";
import { shopLocale } from "@/components/store/shop-locale";
import { publishedCustomPage } from "@/modules/pagebuilder/service/builder";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ locale: string; rest: string[] }> };

function slugOf(rest: string[]): string | null {
  if (rest.length !== 1) return null;
  try {
    return decodeURIComponent(rest[0]!);
  } catch {
    return null;
  }
}

/** A one-segment address can be a page made in the page builder; anything else is not found. */
async function pageFor(rest: string[]) {
  const slug = slugOf(rest);
  return slug ? publishedCustomPage(slug) : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale: raw, rest } = await params;
  const page = await pageFor(rest);
  if (!page) return {};
  const locale = shopLocale(raw);
  const s = page.document.settings;
  const title = s.seoTitle?.[locale] || s.seoTitle?.fa || page.title[locale] || page.title.fa;
  const description = s.seoDescription?.[locale] || s.seoDescription?.fa || undefined;
  const slug = rest[0]!;
  return {
    title,
    description,
    alternates: { canonical: `/${locale}/${slug}`, languages: { fa: `/fa/${slug}`, en: `/en/${slug}`, "x-default": `/fa/${slug}` } },
    ...(s.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

// Unknown paths under a locale render the localized not-found page.
export default async function CatchAllPage({ params }: Props) {
  const { locale: raw, rest } = await params;
  setRequestLocale(raw);
  // In the page builder's frame: the draft, published or not.
  const slug = slugOf(rest);
  const canvas = slug ? await builderCanvasPage(slug) : null;
  if (canvas) return <BuilderCanvasPage page={canvas} locale={shopLocale(raw)} />;
  const page = await pageFor(rest);
  if (!page) notFound();
  return <BuilderCustomPage page={page} locale={shopLocale(raw)} />;
}
