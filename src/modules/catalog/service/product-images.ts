import "server-only";
import { z } from "zod";
import { db, transaction } from "@/lib/db";
import { recordAudit } from "@/modules/audit/service/audit";
import { imageRenditions, releaseImage, storeImage, type UploadedFile } from "@/modules/media/service/images";
import { detectVideoFormat } from "@/modules/media/domain/video-rules";
import { storeVideo } from "@/modules/media/service/videos";
import { publicMediaKey } from "@/modules/media/service/media-info";
import type { Rendition } from "@/modules/media/domain/image-rules";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize } from "@/modules/rbac/service/authorize";
import {
  deleteProductImage,
  getProductImage,
  getProductDetail,
  getVariant,
  insertProductImage,
  listProductImages,
  moveProductImage,
  productCategoryIds,
  setPrimaryProductImage,
  setVariantImageRow,
  updateProductImageAlt,
  type ImageAlt,
} from "../repo/catalog-repo";
import { adminId, IS_UUID } from "./catalog-access";

/** At most this many photos and videos per product (the admin form shows this many square slots). */
export const PRODUCT_MEDIA_LIMIT = 8;

/**
 * Product photos and videos: upload (checked and re-encoded by the media module), alt
 * text in both languages, order, the main photo, and removal. Needs
 * product.update on all the product's categories, and media.upload to add.
 */

export type ImageResult = { status: "ok"; id: string } | { status: "not_found" } | { status: "invalid"; field: string };

export interface ProductImageView {
  id: string;
  alt: ImageAlt;
  isPrimary: boolean;
  kind: "image" | "video";
  renditions: Rendition[];
  /** Storage key of a video (served at /media/<key>). */
  videoKey: string | null;
  /** The version (colour, model) this photo shows, if any. */
  variantId: string | null;
}

const altSchema = z.object({
  fa: z.string().transform((v) => v.replace(/\s+/g, " ").trim()).pipe(z.string().min(1, "alt_fa_required").max(250, "invalid_alt")),
  en: z.string().transform((v) => v.replace(/\s+/g, " ").trim()).pipe(z.string().max(250, "invalid_alt")),
});

function toAlt(parsed: { fa: string; en: string }): ImageAlt {
  return parsed.en ? { fa: parsed.fa, en: parsed.en } : { fa: parsed.fa };
}

async function scopeFor(actor: Actor, productId: string, permission: string, stepUp = true): Promise<string[] | null> {
  if (!IS_UUID.test(productId)) return null;
  const categoryIds = await productCategoryIds(db(), productId);
  if (!categoryIds) return null;
  await authorize(actor, permission, { type: "product", id: productId, categoryIds }, { stepUp });
  return categoryIds;
}

export async function listProductImagesForAdmin(actor: Actor, productId: string): Promise<ProductImageView[]> {
  if (!(await scopeFor(actor, productId, "product.view", false))) return [];
  const rows = await listProductImages(db(), productId);
  return Promise.all(rows.map((r) => mediaView(r)));
}

async function mediaView(r: { id: string; mediaId: string; alt: ImageAlt; isPrimary: boolean; kind: string; variantId: string | null }): Promise<ProductImageView> {
  if (r.kind === "video") return { id: r.id, alt: r.alt, isPrimary: false, kind: "video", renditions: [], videoKey: await publicMediaKey(r.mediaId), variantId: null };
  return { id: r.id, alt: r.alt, isPrimary: r.isPrimary, kind: "image", renditions: await imageRenditions(r.mediaId), videoKey: null, variantId: r.variantId };
}

export async function addProductImage(actor: Actor, productId: string, file: UploadedFile, altInput: { fa: string; en: string }): Promise<ImageResult> {
  const userId = adminId(actor, "product.update");
  const categoryIds = await scopeFor(actor, productId, "product.update");
  if (!categoryIds) return { status: "not_found" };
  const product = await getProductDetail(db(), productId);
  if (!product) return { status: "not_found" };
  // Alt text defaults to the product's name.
  const title = (locale: string) => product.translations.find((t) => t.locale === locale)?.title ?? "";
  const alt = altSchema.safeParse({ fa: altInput.fa || title("fa"), en: altInput.en || title("en") });
  if (!alt.success) return { status: "invalid", field: alt.error.issues[0]?.message ?? "invalid_alt" };

  if ((await listProductImages(db(), productId)).length >= PRODUCT_MEDIA_LIMIT) return { status: "invalid", field: "media_full" };
  const isVideo = detectVideoFormat(file.bytes) !== null;
  const stored = isVideo ? await storeVideo(actor, file, { categoryIds }) : await storeImage(actor, file, { categoryIds }, new Date(), { square: true });
  if (stored.status !== "ok") return stored;
  try {
    const id = await transaction(async (tx) => {
      const id = await insertProductImage(tx, productId, stored.mediaId, toAlt(alt.data), PRODUCT_MEDIA_LIMIT, isVideo);
      if (!id) return null;
      await recordAudit(tx, actor.meta, {
        actorUserId: userId,
        action: "product.image_added",
        entityType: "product",
        entityId: productId,
        after: { imageId: id, mediaId: stored.mediaId, kind: isVideo ? "video" : "image" },
      });
      return id;
    });
    if (!id) {
      await releaseImage(stored.mediaId);
      return { status: "invalid", field: "media_full" };
    }
    return { status: "ok", id };
  } catch (error) {
    await releaseImage(stored.mediaId);
    throw error;
  }
}

async function loadImage(actor: Actor, productId: string, imageId: string) {
  if (!IS_UUID.test(imageId)) return null;
  if (!(await scopeFor(actor, productId, "product.update"))) return null;
  return getProductImage(db(), productId, imageId);
}

export async function updateProductImage(actor: Actor, productId: string, imageId: string, altInput: { fa: string; en: string }): Promise<ImageResult> {
  const userId = adminId(actor, "product.update");
  const image = await loadImage(actor, productId, imageId);
  if (!image) return { status: "not_found" };
  const alt = altSchema.safeParse(altInput);
  if (!alt.success) return { status: "invalid", field: alt.error.issues[0]?.message ?? "invalid_alt" };
  await transaction(async (tx) => {
    await updateProductImageAlt(tx, imageId, toAlt(alt.data));
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "product.image_updated",
      entityType: "product",
      entityId: productId,
      before: { imageId, alt: image.alt },
      after: { imageId, alt: toAlt(alt.data) },
    });
  });
  return { status: "ok", id: imageId };
}

export async function makePrimaryProductImage(actor: Actor, productId: string, imageId: string): Promise<ImageResult> {
  const userId = adminId(actor, "product.update");
  const image = await loadImage(actor, productId, imageId);
  if (!image) return { status: "not_found" };
  // A video has no still frame to show on cards, so it is never the main image.
  if (image.kind === "video") return { status: "invalid", field: "invalid" };
  await transaction(async (tx) => {
    await setPrimaryProductImage(tx, productId, imageId);
    await recordAudit(tx, actor.meta, { actorUserId: userId, action: "product.image_primary", entityType: "product", entityId: productId, after: { imageId } });
  });
  return { status: "ok", id: imageId };
}

export async function reorderProductImage(actor: Actor, productId: string, imageId: string, direction: string): Promise<ImageResult> {
  const userId = adminId(actor, "product.update");
  if (direction !== "up" && direction !== "down") return { status: "invalid", field: "invalid" };
  const image = await loadImage(actor, productId, imageId);
  if (!image) return { status: "not_found" };
  await transaction(async (tx) => {
    if (await moveProductImage(tx, productId, imageId, direction)) {
      await recordAudit(tx, actor.meta, { actorUserId: userId, action: "product.image_moved", entityType: "product", entityId: productId, after: { imageId, direction } });
    }
  });
  return { status: "ok", id: imageId };
}

export async function removeProductImage(actor: Actor, productId: string, imageId: string): Promise<ImageResult> {
  const userId = adminId(actor, "product.update");
  const image = await loadImage(actor, productId, imageId);
  if (!image) return { status: "not_found" };
  const mediaId = await transaction(async (tx) => {
    const mediaId = await deleteProductImage(tx, productId, imageId);
    if (mediaId) {
      await recordAudit(tx, actor.meta, { actorUserId: userId, action: "product.image_removed", entityType: "product", entityId: productId, before: { imageId, mediaId } });
    }
    return mediaId;
  });
  if (!mediaId) return { status: "not_found" };
  await releaseImage(mediaId);
  return { status: "ok", id: imageId };
}

/**
 * Chooses the photo the product page shows when a customer picks this
 * version (colour, model); an empty imageId clears it. The photo must be one
 * of this product's photos (not a video). Needs product.update.
 */
export async function setVariantImage(actor: Actor, productId: string, variantId: string, imageId: string): Promise<ImageResult> {
  const userId = adminId(actor, "product.update");
  if (!IS_UUID.test(variantId)) return { status: "not_found" };
  if (!(await scopeFor(actor, productId, "product.update"))) return { status: "not_found" };
  const variant = await getVariant(db(), variantId);
  if (!variant || variant.productId !== productId) return { status: "not_found" };
  let image: string | null = null;
  if (imageId) {
    if (!IS_UUID.test(imageId)) return { status: "invalid", field: "invalid" };
    const row = await getProductImage(db(), productId, imageId);
    if (!row) return { status: "not_found" };
    if (row.kind !== "image") return { status: "invalid", field: "invalid" };
    image = row.id;
  }
  await transaction(async (tx) => {
    const before = await setVariantImageRow(tx, productId, variantId, image);
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "product.variant_image",
      entityType: "product",
      entityId: productId,
      before: { variantId, imageIds: before },
      after: { variantId, imageId: image },
    });
  });
  return { status: "ok", id: variantId };
}
