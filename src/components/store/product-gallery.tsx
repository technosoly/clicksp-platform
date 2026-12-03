"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { cn } from "@/lib/utils/cn";
import { mediaUrl, pickRendition, srcSet, type Rendition } from "@/modules/media/domain/image-rules";

export type GalleryItem = { id: string; kind: "image"; renditions: Rendition[]; alt: string } | { id: string; kind: "video"; src: string; type: string; alt: string };

/**
 * The product's photos and videos: one large square view and a row of
 * thumbnails to switch between them. Only the shown item's full size is
 * loaded; a video loads when it is chosen and plays with the browser's own
 * controls.
 */
export function ProductGallery({ items, title }: { items: GalleryItem[]; title: string }) {
  const t = useTranslations("Shop");
  const [index, setIndex] = useState(0);
  const current = items[Math.min(index, items.length - 1)];
  if (!current) return null;
  const go = (step: number) => setIndex((i) => (i + step + items.length) % items.length);
  const main = current.kind === "image" ? pickRendition(current.renditions, 1200) : null;
  return (
    <div className="space-y-2" data-testid="product-gallery">
      <div className="relative aspect-square overflow-hidden rounded-lg border bg-card">
        {current.kind === "video" ? (
          <video key={current.id} className="size-full bg-black object-contain" controls playsInline preload="metadata" aria-label={current.alt} data-testid="product-video">
            <source src={current.src} type={current.type} />
          </video>
        ) : main ? (
          // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP renditions
          <img
            key={current.id}
            src={mediaUrl(main.key)}
            srcSet={srcSet(current.renditions)}
            sizes="(min-width: 768px) 560px, 100vw"
            width={main.width}
            height={main.height}
            alt={current.alt || title}
            fetchPriority={index === 0 ? "high" : undefined}
            className="size-full object-contain"
            data-testid="product-photo"
          />
        ) : null}
        {items.length > 1 ? (
          <>
            <button type="button" onClick={() => go(-1)} aria-label={t("galleryPrevious")} className="absolute start-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-background/80 text-xl shadow hover:bg-background">
              <span aria-hidden className="rtl:rotate-180">‹</span>
            </button>
            <button type="button" onClick={() => go(1)} aria-label={t("galleryNext")} className="absolute end-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-background/80 text-xl shadow hover:bg-background">
              <span aria-hidden className="rtl:rotate-180">›</span>
            </button>
          </>
        ) : null}
      </div>
      {items.length > 1 ? (
        <ul className="grid grid-cols-5 gap-2 sm:grid-cols-8 md:grid-cols-5 lg:grid-cols-8" aria-label={t("galleryThumbnails")}>
          {items.map((item, i) => {
            const thumb = item.kind === "image" ? pickRendition(item.renditions, 160) : null;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={item.kind === "video" ? t("galleryVideo", { n: i + 1 }) : t("galleryPhoto", { n: i + 1 })}
                  aria-current={i === index}
                  className={cn("relative block aspect-square w-full overflow-hidden rounded-md border-2 bg-card", i === index ? "border-brand-orange" : "border-transparent hover:border-muted-foreground/40")}
                >
                  {thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP renditions
                    <img src={mediaUrl(thumb.key)} alt="" width={thumb.width} height={thumb.height} loading="lazy" decoding="async" className="size-full object-cover" />
                  ) : (
                    <span className="flex size-full items-center justify-center bg-brand-charcoal text-xl text-white" aria-hidden>
                      ▶
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
