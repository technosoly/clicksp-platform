import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import type { Menu } from "@/modules/appearance/domain/document";
import { shopLook } from "@/modules/appearance/service/appearance";
import { documentCss } from "@/modules/pagebuilder/domain/css";
import { walk, type BuilderDocument, type Node } from "@/modules/pagebuilder/domain/document";
import { elementDef } from "@/modules/pagebuilder/domain/elements";
import type { SystemPageKey } from "@/modules/pagebuilder/domain/pages";
import { shopSystemDocument, type PublishedCustomPage } from "@/modules/pagebuilder/service/builder";
import { ActionsRuntime } from "./render/interactive";
import { BuilderNodes, type RenderCtx } from "./render/nodes";
import { StoreElement } from "./render/store";

/**
 * The store's pages, header and footer as the page builder made them. Until
 * the Super Admin publishes a change, a page's document is its built-in
 * parts (`natives`) in their usual order, so it shows exactly as before.
 */

export type Natives = Record<string, ReactNode>;

/** The nonce of this request's strict Content-Security-Policy, for the <style> element. */
export async function styleNonce(): Promise<string | undefined> {
  const csp = (await headers()).get("content-security-policy") ?? "";
  return /'nonce-([A-Za-z0-9+/=]+)'/.exec(csp)?.[1];
}

export async function renderLabels(): Promise<RenderCtx["labels"]> {
  const t = await getTranslations("Builder.ui");
  return { search: t("search"), searchPlaceholder: t("searchPlaceholder"), embedTitle: t("embedTitle") };
}

const usesActions = (doc: BuilderDocument) => {
  for (const { node } of walk(doc.nodes)) if (node.action) return true;
  return false;
};

/** A document as visitors see it: its CSS in one <style> element, then its elements. */
export async function PublishedDocument({ doc, pageId, natives, locale, productSlug = null, menus }: { doc: BuilderDocument; pageId: string | null; natives: Natives; locale: "fa" | "en"; productSlug?: string | null; menus?: readonly Menu[] }) {
  const css = documentCss(doc, "site");
  const ctx: RenderCtx = {
    locale,
    pageId,
    natives,
    menus: menus ?? (await shopLook()).global?.menus ?? [],
    store: (node: Node) => (elementDef(node.type)?.data ? <StoreElement key={node.id} node={node} locale={locale} productSlug={productSlug} /> : null),
    labels: await renderLabels(),
  };
  return (
    <>
      {css ? <style nonce={await styleNonce()} data-pb-css="" dangerouslySetInnerHTML={{ __html: css }} /> : null}
      <BuilderNodes nodes={doc.nodes} ctx={ctx} />
      {usesActions(doc) ? <ActionsRuntime /> : null}
    </>
  );
}

/** A store page (home, shop, product...): its published document around its built-in parts. */
export async function BuilderPage({ page, natives, locale, productSlug = null }: { page: SystemPageKey; natives: Natives; locale: "fa" | "en"; productSlug?: string | null }) {
  const published = await shopSystemDocument(page);
  return <PublishedDocument doc={published.document} pageId={published.id} natives={natives} locale={locale} productSlug={productSlug} />;
}

/** The site header or footer (shared by every store page); a page can hide it in its settings. */
export async function BuilderRegion({ region, natives, locale }: { region: "header" | "footer"; natives: Natives; locale: "fa" | "en" }) {
  const published = await shopSystemDocument(region);
  return (
    <div className="contents" data-pb-region={region}>
      <PublishedDocument doc={published.document} pageId={published.id} natives={natives} locale={locale} />
    </div>
  );
}

/** A new page made in the builder. */
export async function BuilderCustomPage({ page, locale }: { page: PublishedCustomPage; locale: "fa" | "en" }) {
  return <PublishedDocument doc={page.document} pageId={page.id} natives={{}} locale={locale} />;
}

/** The site-wide custom code (global settings), run only in an isolated, invisible frame (ADR 0005). */
export async function GlobalCodeFrame() {
  const code = (await shopLook()).global?.code ?? "";
  if (!code.trim()) return null;
  return <iframe src="/api/builder/embed/global/code" title="" aria-hidden="true" tabIndex={-1} sandbox="allow-scripts allow-popups allow-forms allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" className="pointer-events-none fixed size-0 border-0 opacity-0" />;
}
