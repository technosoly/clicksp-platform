"use client";

import { useState, type ReactNode } from "react";
import { ProductGallery, type GalleryItem } from "./product-gallery";
import { firstVariant, ProductOptions, type OptionVariant } from "./product-options";

/**
 * The top of the product page: gallery beside the information box. Choosing
 * a colour or model moves the gallery to that version's photo (set per
 * version in the admin panel).
 */
export function ProductShowcase({
  gallery,
  placeholder,
  title,
  heading,
  description,
  variants,
  outOfStock,
  details,
  locale,
}: {
  gallery: GalleryItem[];
  /** Shown instead of the gallery when the product has no photo. */
  placeholder: ReactNode;
  title: string;
  heading: ReactNode;
  description: ReactNode;
  variants: OptionVariant[];
  /** Shown instead of the box when nothing can be bought. */
  outOfStock: ReactNode;
  details: ReactNode;
  locale: "fa" | "en";
}) {
  const indexOf = (imageId: string | null | undefined) => (imageId ? gallery.findIndex((g) => g.id === imageId) : -1);
  const [index, setIndex] = useState(() => Math.max(0, indexOf(firstVariant(variants)?.imageId)));

  return (
    <div className="grid gap-6 md:grid-cols-2 lg:gap-10">
      <div className="md:sticky md:top-24 md:self-start">{gallery.length > 0 ? <ProductGallery items={gallery} title={title} index={index} onIndexChange={setIndex} /> : placeholder}</div>

      <div className="space-y-5">
        {heading}
        {variants.length > 0 ? (
          <ProductOptions
            variants={variants}
            locale={locale}
            description={description}
            onVariantChange={(v) => {
              // Its own photo, else the main one (the first item).
              const at = indexOf(v.imageId);
              setIndex(at >= 0 ? at : Math.max(0, gallery.findIndex((g) => g.kind === "image")));
            }}
          />
        ) : (
          <>
            {description ? <div className="max-h-48 overflow-y-auto rounded-xl border bg-card p-4 text-sm leading-7 whitespace-pre-line">{description}</div> : null}
            {outOfStock}
          </>
        )}
        {details}
      </div>
    </div>
  );
}
