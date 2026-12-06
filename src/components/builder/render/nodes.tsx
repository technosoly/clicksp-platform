/* eslint-disable @next/next/no-img-element -- builder pictures are already-sized uploads served by /media */
import type { ComponentType, CSSProperties, ReactNode } from "react";
import type { Menu } from "@/modules/appearance/domain/document";
import { nodeClass } from "@/modules/pagebuilder/domain/css";
import type { Node } from "@/modules/pagebuilder/domain/document";
import { elementDef, type Img, type LRich, type LText, type Link } from "@/modules/pagebuilder/domain/elements";
import { sanitizeHtml } from "@/modules/pagebuilder/domain/html";
import { ICONS, type IconKey } from "@/modules/pagebuilder/domain/icons";
import { safeHref, type RichText } from "@/modules/pagebuilder/domain/rich-text";
import { CarouselView, ContactFormView, CountdownView, EmbedFrame, LightboxImages, TabsView } from "./interactive";
import { RichView } from "./rich";

/**
 * Renders a builder element tree. The same code draws the published page
 * (as Server Components) and the editor's live preview (in the browser), so
 * what the Super Admin sees is what visitors get. Store elements and the
 * page's built-in parts come from the caller (ctx.store, ctx.natives),
 * because they need the server.
 */

export type RenderCtx = {
  locale: "fa" | "en";
  /** The page the elements belong to (contact forms, custom code frames). */
  pageId: string | null;
  natives: Readonly<Record<string, ReactNode>>;
  menus: readonly Menu[];
  store: (node: Node) => ReactNode;
  /** The editor's preview: marks elements for selection and inline editing. */
  editor?: {
    embedVersion: number;
    nativeLabel: (key: string) => string;
    emptyLabel: string;
    nonces?: Readonly<Record<string, number>>;
    /** Keeps one element that fails to draw (a half-typed setting) from taking the whole canvas down. */
    Guard?: ComponentType<{ id: string; children: ReactNode }>;
  };
  /** Drafts shown in the builder's canvas (code frames load the draft). */
  draft?: boolean;
  /** Labels for the search bar and other built-in wording. */
  labels: { search: string; searchPlaceholder: string; embedTitle: string };
};

/** React key of an element: the editor bumps a nonce to draw an element afresh after editing its text in place. */
const keyOf = (node: Node, ctx: RenderCtx) => (ctx.editor?.nonces?.[node.id] ? `${node.id}:${ctx.editor.nonces[node.id]}` : node.id);

export const pick = (l: LText | undefined, locale: "fa" | "en"): string => l?.[locale] || l?.fa || l?.en || "";
const pickRich = (l: LRich | undefined, locale: "fa" | "en"): RichText => (l?.[locale]?.length ? l[locale]! : l?.fa?.length ? l.fa : (l?.en ?? []));

function linkProps(link: Link | undefined): { href: string; target?: string; rel?: string } | null {
  const href = link ? safeHref(link.href) : null;
  if (!href) return null;
  const rel = [link!.newTab ? "noopener noreferrer" : "", link!.nofollow ? "nofollow" : ""].filter(Boolean).join(" ");
  return { href, ...(link!.newTab ? { target: "_blank" } : {}), ...(rel ? { rel } : {}) };
}

export function IconSvg({ icon, size, strokeWidth = 1.8, className, label }: { icon: IconKey; size?: number; strokeWidth?: number; className?: string; label?: string }) {
  const d = ICONS[icon] ?? ICONS.star;
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" className={className} {...(label ? { role: "img", "aria-label": label } : { "aria-hidden": true })}>
      <path d={d} />
    </svg>
  );
}

const imgOf = (img: Img | undefined, alt: string, className = "pb-in block h-auto max-w-full", eager = false) =>
  img ? <img src={img.src} alt={alt} width={img.w} height={img.h} loading={eager ? "eager" : "lazy"} decoding="async" className={className} /> : null;

function field(ctx: RenderCtx, name: string): Record<string, string> {
  return ctx.editor ? { "data-pb-field": name } : {};
}

function Placeholder({ ctx, text }: { ctx: RenderCtx; text: string }) {
  if (!ctx.editor) return null;
  return <div className="grid min-h-16 place-items-center rounded-md border border-dashed border-current/30 p-3 text-center text-sm opacity-60">{text}</div>;
}

function content(node: Node, ctx: RenderCtx): ReactNode {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- props were checked against the element schema
  const p = node.props as Record<string, any>;
  const L = (k: string) => pick(p[k] as LText | undefined, ctx.locale);
  switch (node.type) {
    case "heading": {
      const Tag = (p.tag as "h2") || "h2";
      const link = linkProps(p.link);
      const text = <span {...field(ctx, "text")}>{L("text")}</span>;
      return <Tag className="pb-in">{link && !ctx.editor ? <a {...link}>{text}</a> : text}</Tag>;
    }
    case "text":
      return (
        <div className="pb-rich" {...field(ctx, "content")}>
          <RichView blocks={pickRich(p.content, ctx.locale)} />
        </div>
      );
    case "image": {
      const img = p.image as Img | undefined;
      if (!img) return <Placeholder ctx={ctx} text={ctx.editor?.emptyLabel ?? ""} />;
      const alt = L("alt");
      const caption = L("caption");
      const link = linkProps(p.link);
      let body: ReactNode;
      if (p.lightbox && !link && !ctx.editor) {
        body = <LightboxImages images={[{ src: img.src, alt }]}>{(open) => <button type="button" onClick={() => open(0)} className="pb-in block cursor-zoom-in overflow-hidden">{imgOf(img, alt, "block h-full w-full object-[inherit]")}</button>}</LightboxImages>;
      } else if (link && !ctx.editor) {
        body = <a {...link}>{imgOf(img, alt)}</a>;
      } else body = imgOf(img, alt);
      return (
        <>
          {body}
          {caption ? <figcaption className="mt-2 text-sm opacity-75">{caption}</figcaption> : null}
        </>
      );
    }
    case "video": {
      const src = p.src as string | undefined;
      if (!src) return <Placeholder ctx={ctx} text={ctx.editor?.emptyLabel ?? ""} />;
      const poster = (p.poster as Img | undefined)?.src;
      return <video className="pb-in block h-auto w-full" src={src} poster={poster} controls={!!p.controls} autoPlay={!!p.autoplay && !ctx.editor} loop={!!p.loop} muted={!!p.muted || !!p.autoplay} playsInline preload={p.autoplay ? "auto" : "metadata"} />;
    }
    case "button": {
      const link = linkProps(p.link);
      const icon = p.icon ? <IconSvg icon={p.icon} className="size-[1.15em]" /> : null;
      const cls = `pb-in pb-btn pb-btn-${p.variant || "primary"} pb-btn-${p.size || "md"}`;
      const inside = (
        <>
          {p.iconPosition !== "end" ? icon : null}
          <span {...field(ctx, "text")}>{L("text")}</span>
          {p.iconPosition === "end" ? icon : null}
        </>
      );
      return link && !ctx.editor ? <a {...link} className={cls}>{inside}</a> : link || ctx.editor ? <span className={cls}>{inside}</span> : <button type="button" className={cls}>{inside}</button>;
    }
    case "icon": {
      const svg = <IconSvg icon={p.icon} size={p.size as number} strokeWidth={p.strokeWidth as number} label={L("label") || undefined} className="inline-block" />;
      const link = linkProps(p.link);
      return link && !ctx.editor ? <a {...link} className="inline-block">{svg}</a> : svg;
    }
    case "divider": {
      const style: CSSProperties = { borderTop: `${p.thickness}px ${p.lineStyle} ${p.color || "currentColor"}`, width: `${p.width}%`, marginInline: "auto", opacity: p.color ? 1 : 0.2 };
      return <hr className="border-0" style={style} />;
    }
    case "spacer":
      return null;
    case "menu": {
      const menu = ctx.menus.find((m) => m.id === p.menu);
      if (!menu) return <Placeholder ctx={ctx} text={ctx.editor?.emptyLabel ?? ""} />;
      const row = p.direction !== "column";
      return (
        <nav>
          <ul className={`flex ${row ? "flex-row flex-wrap items-center gap-x-6 gap-y-2" : "flex-col gap-2"}`}>
            {menu.items.map((item, i) => {
              const href = safeHref(item.href);
              return (
                <li key={i} className="group relative">
                  {href ? (
                    <a href={ctx.editor ? undefined : href} {...(item.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="font-medium hover:text-brand-orange-strong">
                      {pick(item.label, ctx.locale)}
                    </a>
                  ) : (
                    <span>{pick(item.label, ctx.locale)}</span>
                  )}
                  {item.children?.length ? (
                    <ul className={row ? "invisible absolute start-0 top-full z-40 min-w-48 rounded-lg border bg-card p-2 opacity-0 shadow-lg transition group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100" : "mt-2 flex flex-col gap-1 ps-4"}>
                      {item.children.map((c, j) => {
                        const ch = safeHref(c.href);
                        return (
                          <li key={j}>
                            <a href={ctx.editor ? undefined : (ch ?? undefined)} {...(c.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})} className="block rounded px-2 py-1.5 hover:bg-muted">
                              {pick(c.label, ctx.locale)}
                            </a>
                          </li>
                        );
                      })}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </nav>
      );
    }
    case "html": {
      if (!String(p.code ?? "").trim() || !ctx.pageId) return <Placeholder ctx={ctx} text={ctx.editor?.emptyLabel ?? ""} />;
      const src = `/api/builder/embed/${ctx.pageId}/${node.id}${ctx.editor ? `?draft=1&v=${ctx.editor.embedVersion}` : ctx.draft ? "?draft=1" : ""}`;
      return <EmbedFrame key={src} src={src} title={L("title") || ctx.labels.embedTitle} height={p.height as number} />;
    }
    case "customHtml": {
      const html = sanitizeHtml(String(p.html ?? ""));
      if (!html.trim()) return <Placeholder ctx={ctx} text={ctx.editor?.emptyLabel ?? ""} />;
      return <div className="pb-html" dangerouslySetInnerHTML={{ __html: html }} />;
    }
    case "gallery": {
      const images = (p.images as { image: Img; alt: LText }[]).map((g) => ({ ...g.image, alt: pick(g.alt, ctx.locale) }));
      if (!images.length) return <Placeholder ctx={ctx} text={ctx.editor?.emptyLabel ?? ""} />;
      const cell = "block aspect-square h-full w-full overflow-hidden rounded-[inherit] object-cover";
      if (!p.lightbox || ctx.editor) return images.map((img, i) => <img key={i} src={img.src} alt={img.alt} width={img.w} height={img.h} loading="lazy" decoding="async" className={cell} />);
      return (
        <LightboxImages images={images}>
          {(open) =>
            images.map((img, i) => (
              <button key={i} type="button" onClick={() => open(i)} className="block cursor-zoom-in overflow-hidden rounded-[inherit]">
                <img src={img.src} alt={img.alt} width={img.w} height={img.h} loading="lazy" decoding="async" className={cell} />
              </button>
            ))
          }
        </LightboxImages>
      );
    }
    case "carousel": {
      const slides = (p.slides as { image: Img; alt: LText; caption: LText; link?: Link }[]).map((s) => ({ src: s.image.src, w: s.image.w, h: s.image.h, alt: pick(s.alt, ctx.locale), caption: pick(s.caption, ctx.locale), href: ctx.editor ? null : (linkProps(s.link)?.href ?? null) }));
      if (!slides.length) return <Placeholder ctx={ctx} text={ctx.editor?.emptyLabel ?? ""} />;
      return <CarouselView slides={slides} autoplay={!!p.autoplay && !ctx.editor} interval={p.interval as number} arrows={!!p.arrows} dots={!!p.dots} />;
    }
    case "tabs": {
      const items = p.items as { title: LText; content: LRich }[];
      return <TabsView id={node.id} titles={items.map((i) => pick(i.title, ctx.locale))} panels={items.map((i, k) => <RichView key={k} blocks={pickRich(i.content, ctx.locale)} />)} />;
    }
    case "accordion": {
      const items = p.items as { title: LText; content: LRich }[];
      return (
        <div className="divide-y rounded-[inherit] border">
          {items.map((item, i) => (
            <details key={i} name={p.multiple ? undefined : `pb-${node.id}`} open={!!p.openFirst && i === 0} className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-semibold [&::-webkit-details-marker]:hidden">
                {pick(item.title, ctx.locale)}
                <IconSvg icon="chevronDown" className="size-4 shrink-0 transition-transform group-open:rotate-180" />
              </summary>
              <div className="px-4 pb-4">
                <RichView blocks={pickRich(item.content, ctx.locale)} />
              </div>
            </details>
          ))}
        </div>
      );
    }
    case "iconBox": {
      const link = linkProps(p.link);
      const inner = (
        <div className={p.layout === "start" ? "flex items-start gap-4 text-start" : "flex flex-col items-center gap-3"}>
          <IconSvg icon={p.icon} className="size-10 shrink-0 text-brand-orange-strong" />
          <div className="min-w-0">
            <h3 className="text-lg font-bold" {...field(ctx, "title")}>{L("title")}</h3>
            {L("text") ? <p className="mt-1 opacity-80" {...field(ctx, "text")}>{L("text")}</p> : null}
          </div>
        </div>
      );
      return link && !ctx.editor ? <a {...link} className="block">{inner}</a> : inner;
    }
    case "testimonials":
      return (p.items as { quote: LText; name: LText; role: LText; image?: Img; rating: number }[]).map((item, i) => (
        <figure key={i} className="flex flex-col gap-3 rounded-2xl bg-card p-5 shadow-sm">
          {item.rating > 0 ? (
            <div className="flex gap-0.5 text-amber-500" aria-label={`${item.rating}/5`}>
              {Array.from({ length: item.rating }, (_, k) => (
                <IconSvg key={k} icon="star" className="size-4 fill-current" />
              ))}
            </div>
          ) : null}
          <blockquote className="leading-8">{pick(item.quote, ctx.locale)}</blockquote>
          <figcaption className="flex items-center gap-3">
            {item.image ? <img src={item.image.src} alt="" loading="lazy" className="size-10 rounded-full object-cover" /> : null}
            <span>
              <span className="block font-bold">{pick(item.name, ctx.locale)}</span>
              {pick(item.role, ctx.locale) ? <span className="block text-sm opacity-70">{pick(item.role, ctx.locale)}</span> : null}
            </span>
          </figcaption>
        </figure>
      ));
    case "countdown":
      if (!p.until) return <Placeholder ctx={ctx} text={ctx.editor?.emptyLabel ?? ""} />;
      return <CountdownView until={p.until as string} expired={L("expired")} showSeconds={!!p.showSeconds} locale={ctx.locale} />;
    case "contactForm":
      return <ContactFormView pageId={ctx.pageId} nodeId={node.id} fields={{ name: p.name, phone: p.phone, email: p.email, subject: p.subject, message: p.message }} submit={L("submit")} success={L("success")} disabled={!!ctx.editor} />;
    case "searchBar":
      return (
        <form action={`/${ctx.locale}/search`} method="get" role="search" className="flex gap-2">
          <input name="q" type="search" required maxLength={100} placeholder={L("placeholder") || ctx.labels.searchPlaceholder} aria-label={L("placeholder") || ctx.labels.searchPlaceholder} className="min-w-0 flex-1 rounded-lg border border-input bg-background px-3 py-2.5 text-base" />
          <button type="submit" className="pb-btn pb-btn-primary pb-btn-md">{L("button") || ctx.labels.search}</button>
        </form>
      );
    case "native": {
      const key = String(p.key);
      const part = ctx.natives[key];
      if (part === undefined) return <Placeholder ctx={ctx} text={ctx.editor?.nativeLabel(key) ?? ""} />;
      return part;
    }
    default:
      if (elementDef(node.type)?.data) return ctx.store(node);
      return null;
  }
}

/** True when nothing styles or changes the element's own box. */
export function isBare(node: Node): boolean {
  return (
    !node.css?.trim() &&
    !node.action &&
    !node.attrs?.id &&
    !node.attrs?.className &&
    !Object.values(node.hide ?? {}).some(Boolean) &&
    !Object.values(node.style ?? {}).some((s) => s && Object.keys(s).length > 0) &&
    !(node.hover && Object.keys(node.hover).length > 0)
  );
}

const LAYOUT = new Set(["container", "section", "columns", "grid", "flexbox"]);

export function NodeView({ node, ctx }: { node: Node; ctx: RenderCtx }) {
  const Guard = ctx.editor?.Guard;
  return Guard ? (
    <Guard id={node.id}>
      <NodeBody node={node} ctx={ctx} />
    </Guard>
  ) : (
    <NodeBody node={node} ctx={ctx} />
  );
}

function NodeBody({ node, ctx }: { node: Node; ctx: RenderCtx }) {
  const def = elementDef(node.type);
  if (!def) return null;
  const p = node.props as Record<string, unknown>;
  const className = [`pb ${nodeClass(node.id)}`, node.attrs?.className ?? ""].join(" ").trim();
  const common: Record<string, unknown> = {
    className,
    ...(node.attrs?.id ? { id: node.attrs.id } : {}),
    ...(node.action && !ctx.editor ? { "data-pb-action": JSON.stringify(node.action) } : {}),
    ...(ctx.editor ? { "data-pb-id": node.id, "data-pb-type": node.type } : {}),
  };
  if (LAYOUT.has(node.type)) {
    const children = (node.children ?? []).map((c) => <NodeView key={keyOf(c, ctx)} node={c} ctx={ctx} />);
    const holder = ctx.editor ? { "data-pb-children": node.id } : {};
    const link = node.type === "container" && !ctx.editor ? linkProps(p.link as Link | undefined) : null;
    const Tag = (link ? "a" : (p.tag as string) || "div") as "div";
    if (node.type === "section") {
      return (
        <Tag {...common}>
          <div className={`pb-in mx-auto w-full ${p.boxed ? "max-w-[var(--pb-container,72rem)]" : ""}`} {...holder}>
            {children}
          </div>
        </Tag>
      );
    }
    return (
      <Tag {...common} {...(link ?? {})} {...holder}>
        {children}
      </Tag>
    );
  }
  // An unstyled built-in part keeps its place in the page's own layout (no box around it).
  if (node.type === "native" && isBare(node)) {
    return ctx.editor ? (
      <div className="contents" data-pb-id={node.id} data-pb-type="native">
        {content(node, ctx)}
      </div>
    ) : (
      content(node, ctx)
    );
  }
  const Tag = node.type === "image" ? "figure" : "div";
  return <Tag {...(common as object)}>{content(node, ctx)}</Tag>;
}

export function BuilderNodes({ nodes, ctx }: { nodes: readonly Node[]; ctx: RenderCtx }) {
  return nodes.map((n) => <NodeView key={keyOf(n, ctx)} node={n} ctx={ctx} />);
}
