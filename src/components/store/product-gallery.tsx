"use client";

import { useLocale, useTranslations } from "next-intl";
import { useRef, useState, type PointerEvent } from "react";
import { formatCount } from "@/lib/i18n/numbers";
import { cn } from "@/lib/utils/cn";
import { mediaUrl, pickRendition, srcSet, type Rendition } from "@/modules/media/domain/image-rules";
import { arrowButton, ChevronEnd, ChevronStart } from "./gallery-controls";
import { ProductLightbox } from "./product-lightbox";

export type GalleryItem =
  | { id: string; kind: "image"; renditions: Rendition[]; alt: string; variantId?: string | null }
  | { id: string; kind: "video"; src: string; type: string; alt: string; variantId?: null };

/** A horizontal swipe longer than this (px) changes the photo. */
const SWIPE = 40;

/**
 * The product's photos and videos: one large square view, previous / next
 * arrows (they follow the reading direction: in Persian "next" is on the
 * left and points left), swipe on touch screens, and a row of thumbnails.
 * A click on the photo opens it full screen with zoom. Only the shown item's
 * full size is loaded; a video loads when it is chosen.
 *
 * `index` and `onIndexChange` let the page move the gallery (choosing a
 * colour shows its photo); without them it keeps its own position.
 */
export function ProductGallery({ items, title, index: controlled, onIndexChange }: { items: GalleryItem[]; title: string; index?: number; onIndexChange?: (index: number) => void }) {
  const t = useTranslations("Shop");
  const locale = useLocale() === "en" ? "en" : "fa";
  const rtl = locale === "fa";
  const [own, setOwn] = useState(0);
  const [zoomOpen, setZoomOpen] = useState(false);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  /** A swipe ends with a click on the photo: that click must not open the zoom view. */
  const swiped = useRef(false);
  const raw = controlled ?? own;
  const index = Math.min(Math.max(raw, 0), Math.max(items.length - 1, 0));
  const current = items[index];
  if (!current) return null;
  const setIndex = (next: number) => {
    setOwn(next);
    onIndexChange?.(next);
  };
  const go = (step: number) => setIndex((index + step + items.length) % items.length);
  const main = current.kind === "image" ? pickRendition(current.renditions, 1200) : null;
  const many = items.length > 1;
  const images = items.filter((i): i is Extract<GalleryItem, { kind: "image" }> => i.kind === "image");

  const onPointerDown = (e: PointerEvent) => {
    swiped.current = false;
    if (e.pointerType === "mouse") return;
    swipe.current = { x: e.clientX, y: e.clientY };
  };
  const onPointerUp = (e: PointerEvent) => {
    const start = swipe.current;
    swipe.current = null;
    if (!start || !many) return;
    const dx = e.clientX - start.x;
    if (Math.abs(dx) < SWIPE || Math.abs(dx) < Math.abs(e.clientY - start.y)) return;
    // Pulling the photo toward the reading end brings the next one in.
    const towardEnd = rtl ? dx > 0 : dx < 0;
    swiped.current = true;
    go(towardEnd ? 1 : -1);
  };

  return (
    <div className="space-y-3" data-testid="product-gallery">
      <div
        className="group/gallery relative aspect-square touch-pan-y overflow-hidden rounded-xl border bg-card shadow-xs"
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => (swipe.current = null)}
      >
        {current.kind === "video" ? (
          <video key={current.id} className="size-full bg-black object-contain" controls playsInline preload="metadata" aria-label={current.alt} data-testid="product-video">
            <source src={current.src} type={current.type} />
          </video>
        ) : main ? (
          <button
            type="button"
            onClick={() => {
              if (swiped.current) {
                swiped.current = false;
                return;
              }
              setZoomOpen(true);
            }}
            aria-label={t("galleryZoom")}
            className="block size-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            data-testid="product-photo-open"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized WebP renditions */}
            <img
              key={current.id}
              src={mediaUrl(main.key)}
              srcSet={srcSet(current.renditions)}
              sizes="(min-width: 768px) 560px, 100vw"
              width={main.width}
              height={main.height}
              alt={current.alt || title}
              fetchPriority={index === 0 ? "high" : undefined}
              className="size-full animate-[gallery-in_0.35s_ease-out] object-contain transition-transform duration-500 ease-out group-hover/gallery:scale-[1.03]"
              data-testid="product-photo"
            />
          </button>
        ) : null}

        {current.kind === "image" ? (
          <span aria-hidden className="pointer-events-none absolute end-3 top-3 flex size-9 items-center justify-center rounded-full bg-background/85 text-foreground opacity-80 shadow backdrop-blur transition-opacity group-hover/gallery:opacity-100">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" className="size-4.5">
              <circle cx="11" cy="11" r="6.5" />
              <path d="m20 20-4.2-4.2M11 8.5v5M8.5 11h5" />
            </svg>
          </span>
        ) : null}

        {many ? (
          <>
            <button
              type="button"
              onClick={() => go(-1)}
              aria-label={t("galleryPrevious")}
              className={cn(arrowButton, "absolute start-3 top-1/2 size-11 -translate-y-1/2 md:opacity-80 md:group-hover/gallery:opacity-100 md:focus-visible:opacity-100")}
              data-testid="gallery-previous"
            >
              <ChevronStart className="size-5" />
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              aria-label={t("galleryNext")}
              className={cn(arrowButton, "absolute end-3 top-1/2 size-11 -translate-y-1/2 md:opacity-80 md:group-hover/gallery:opacity-100 md:focus-visible:opacity-100")}
              data-testid="gallery-next"
            >
              <ChevronEnd className="size-5" />
            </button>
            <span className="pointer-events-none absolute inset-x-0 bottom-3 mx-auto w-fit rounded-full bg-brand-charcoal/75 px-2.5 py-0.5 text-xs font-medium text-white tabular-nums" data-testid="gallery-counter">
              {t("galleryCount", { n: formatCount(index + 1, locale), total: formatCount(items.length, locale) })}
            </span>
          </>
        ) : null}
      </div>

      {many ? (
        <ul className="grid grid-cols-5 gap-2 sm:grid-cols-8 md:grid-cols-5 lg:grid-cols-6" aria-label={t("galleryThumbnails")}>
          {items.map((item, i) => {
            const thumb = item.kind === "image" ? pickRendition(item.renditions, 160) : null;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setIndex(i)}
                  aria-label={item.kind === "video" ? t("galleryVideo", { n: i + 1 }) : t("galleryPhoto", { n: i + 1 })}
                  aria-current={i === index}
                  className={cn(
                    "relative block aspect-square w-full overflow-hidden rounded-lg border-2 bg-card transition-all duration-200 active:scale-95",
                    i === index ? "border-brand-orange-strong shadow-md shadow-brand-orange/20" : "border-transparent opacity-75 hover:-translate-y-0.5 hover:border-brand-orange/50 hover:opacity-100",
                  )}
                  data-testid="gallery-thumb"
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

      {zoomOpen && current.kind === "image" ? (
        <ProductLightbox
          images={images}
          start={Math.max(0, images.findIndex((i) => i.id === current.id))}
          title={title}
          onClose={(shownId) => {
            setZoomOpen(false);
            const at = items.findIndex((i) => i.id === shownId);
            if (at >= 0 && at !== index) setIndex(at);
          }}
        />
      ) : null}
    </div>
  );
}
