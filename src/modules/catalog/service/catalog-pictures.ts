import "server-only";
import { db, transaction } from "@/lib/db";
import { recordAudit } from "@/modules/audit/service/audit";
import { releaseImage, storeImage, type UploadedFile } from "@/modules/media/service/images";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize } from "@/modules/rbac/service/authorize";
import { getCategory, setCategoryImageRow } from "../repo/catalog-repo";
import { adminId, IS_UUID } from "./catalog-access";

/**
 * Category pictures (category.manage on that
 * category); uploading also needs media.upload. Replacing or removing a
 * picture deletes the old file once nothing uses it.
 */

export type PictureResult = { status: "ok" } | { status: "not_found" } | { status: "invalid"; field: string };

async function swap(
  actor: Actor,
  target: { kind: "category"; id: string },
  file: UploadedFile | null,
  categoryIds: string[] | undefined,
): Promise<PictureResult> {
  const userId = adminId(actor, "category.manage");
  let mediaId: string | null = null;
  if (file) {
    const stored = await storeImage(actor, file, { categoryIds: categoryIds ?? [] });
    if (stored.status !== "ok") return stored;
    mediaId = stored.mediaId;
  }
  let previous: string | null;
  try {
    previous = await transaction(async (tx) => {
      const before = await setCategoryImageRow(tx, target.id, mediaId);
      await recordAudit(tx, actor.meta, {
        actorUserId: userId,
        action: "category.image_changed",
        entityType: target.kind,
        entityId: target.id,
        before: { mediaId: before },
        after: { mediaId },
      });
      return before;
    });
  } catch (error) {
    if (mediaId) await releaseImage(mediaId);
    throw error;
  }
  if (previous && previous !== mediaId) await releaseImage(previous);
  return { status: "ok" };
}

export async function setCategoryImage(actor: Actor, categoryId: string, file: UploadedFile | null): Promise<PictureResult> {
  if (!IS_UUID.test(categoryId)) return { status: "not_found" };
  await authorize(actor, "category.manage", { type: "category", id: categoryId, categoryIds: [categoryId] });
  if (!file) await authorize(actor, "media.upload", { type: "category", id: categoryId, categoryIds: [categoryId] });
  if (!(await getCategory(db(), categoryId))) return { status: "not_found" };
  return swap(actor, { kind: "category", id: categoryId }, file, [categoryId]);
}
