import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import type { Menu } from "@/modules/appearance/domain/document";
import { draftLook, shopLook } from "@/modules/appearance/service/appearance";
import { documentCss } from "@/modules/pagebuilder/domain/css";
import { walk, type BuilderDocument, type Node } from "@/modules/pagebuilder/domain/document";
import { elementDef } from "@/modules/pagebuilder/domain/elements";
import type { SystemPageKey } from "@/modules/pagebuilder/domain/pages";
import { draftOfPage, draftOfSystemPage, shopSystemDocument, type PublishedCustomPage } from "@/modules/pagebuilder/service/builder";
import { CanvasLoader } from "./canvas/canvas-loader";
import { builderEditContext } from "./canvas/edit-context";
import { storeKey } from "./canvas/protocol";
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
export async function PublishedDocument({ doc, pageId, natives, locale, productSlug = null, menus, draft = false }: { doc: BuilderDocument; pageId: string | null; natives: Natives; locale: "fa" | "en"; productSlug?: string | null; menus?: readonly Menu[]; draft?: boolean }) {
  const css = documentCss(doc, "site");
  const ctx: RenderCtx = {
    locale,
    pageId,
    natives,
    menus: menus ?? (await shopLook()).global?.menus ?? [],
    store: (node: Node) => (elementDef(node.type)?.data ? <StoreElement key={node.id} node={node} locale={locale} productSlug={productSlug} /> : null),
    labels: await renderLabels(),
    ...(draft ? { draft: true } : {}),
  };
  return (
    <>
      {css ? <style nonce={await styleNonce()} data-pb-css="" dangerouslySetInnerHTML={{ __html: css }} /> : null}
      <BuilderNodes nodes={doc.nodes} ctx={ctx} />
      {usesActions(doc) ? <ActionsRuntime /> : null}
    </>
  );
}

/**
 * In the builder's canvas, every page and region shows its draft; the one
 * being edited is drawn in the browser by the canvas, which redraws it as
 * the Super Admin changes it.
 */
type Shown = { id: string | null; document: BuilderDocument; draft: boolean; editing: boolean; menus?: readonly Menu[] };

async function canvasMenus(): Promise<readonly Menu[]> {
  const edit = await builderEditContext();
  return edit ? ((await draftLook(edit.actor)).global?.menus ?? []) : [];
}

async function shownSystemDocument(key: SystemPageKey): Promise<Shown> {
  const edit = await builderEditContext();
  if (edit) {
    const draft = await draftOfSystemPage(edit.actor, key);
    if (draft) return { id: draft.id, document: draft.document, draft: true, editing: draft.id === edit.pageId, menus: await canvasMenus() };
  }
  const published = await shopSystemDocument(key);
  return { ...published, draft: false, editing: false };
}

async function Shown({ shown, natives, locale, productSlug = null }: { shown: Shown; natives: Natives; locale: "fa" | "en"; productSlug?: string | null }) {
  if (shown.editing && shown.id) {
    const initialStore: Record<string, ReactNode> = {};
    for (const { node } of walk(shown.document.nodes)) {
      if (elementDef(node.type)?.data) initialStore[storeKey(node)] = <StoreElement node={node} locale={locale} productSlug={productSlug} />;
    }
    return <CanvasLoader pageId={shown.id} initial={shown.document} menus={shown.menus ?? []} natives={natives} initialStore={initialStore} locale={locale} productSlug={productSlug} labels={await renderLabels()} nonce={await styleNonce()} />;
  }
  return <PublishedDocument doc={shown.document} pageId={shown.id} natives={natives} locale={locale} productSlug={productSlug} menus={shown.menus} draft={shown.draft} />;
}

/** A store page (home, shop, product...): its published document around its built-in parts. */
export async function BuilderPage({ page, natives, locale, productSlug = null }: { page: SystemPageKey; natives: Natives; locale: "fa" | "en"; productSlug?: string | null }) {
  return <Shown shown={await shownSystemDocument(page)} natives={natives} locale={locale} productSlug={productSlug} />;
}

/** The site header or footer (shared by every store page); a page can hide it in its settings. */
export async function BuilderRegion({ region, natives, locale }: { region: "header" | "footer"; natives: Natives; locale: "fa" | "en" }) {
  return (
    <div className="contents" data-pb-region={region}>
      <Shown shown={await shownSystemDocument(region)} natives={natives} locale={locale} />
    </div>
  );
}

/** A new page made in the builder. */
export async function BuilderCustomPage({ page, locale }: { page: PublishedCustomPage; locale: "fa" | "en" }) {
  return <PublishedDocument doc={page.document} pageId={page.id} natives={{}} locale={locale} />;
}

/**
 * The builder's canvas for a page made in the builder (published or not),
 * when its address is opened in the builder's frame; null otherwise.
 */
export async function builderCanvasPage(slug: string): Promise<{ id: string; title: { fa: string; en: string }; document: BuilderDocument } | null> {
  const edit = await builderEditContext();
  if (!edit) return null;
  const draft = await draftOfPage(edit.actor, edit.pageId);
  if (!draft || draft.page.systemKey || draft.page.slug !== slug) return null;
  return { id: draft.page.id, title: { fa: draft.page.titleFa, en: draft.page.titleEn }, document: draft.document };
}

export async function BuilderCanvasPage({ page, locale }: { page: { id: string; document: BuilderDocument }; locale: "fa" | "en" }) {
  return <Shown shown={{ id: page.id, document: page.document, draft: true, editing: true, menus: await canvasMenus() }} natives={{}} locale={locale} />;
}

/** True in the builder's canvas (no site-wide custom code runs there). */
export async function inBuilderCanvas(): Promise<boolean> {
  return (await builderEditContext()) !== null;
}

/** The site-wide custom code (global settings), run only in an isolated, invisible frame (ADR 0005). */
export async function GlobalCodeFrame() {
  if (await inBuilderCanvas()) return null;
  const code = (await shopLook()).global?.code ?? "";
  if (!code.trim()) return null;
  return <iframe src="/api/builder/embed/global/code" title="" aria-hidden="true" tabIndex={-1} sandbox="allow-scripts allow-popups allow-forms allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" className="pointer-events-none fixed size-0 border-0 opacity-0" />;
}
