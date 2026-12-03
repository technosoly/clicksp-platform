import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { db, transaction } from "@/lib/db";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize, AuthzError } from "@/modules/rbac/service/authorize";
import { detectVideoFormat, precheckVideo, VIDEO_KEY_PATTERN, VIDEO_MIME, videoKey, type VideoProblem } from "../domain/video-rules";
import { insertVideoRow, servableVideo } from "../repo/media-repo";
import { objectStorage } from "../storage/object-storage";

/**
 * Uploaded product videos (MP4 / MOV or WebM, up to 10 MB). Checked by their
 * bytes and stored as they are; the public route serves them with their own
 * type, byte ranges for seeking, nosniff and a sandbox CSP. As with images,
 * the caller passes the categories the video belongs to, so a scoped Store
 * Staff member can upload only inside their categories.
 */

export type StoreVideoResult = { status: "ok"; mediaId: string } | { status: "invalid"; field: VideoProblem };

export async function storeVideo(actor: Actor, file: { name: string; bytes: Uint8Array }, scope: { categoryIds: string[] }, now = new Date()): Promise<StoreVideoResult> {
  if (actor.kind !== "admin" || !actor.userId) throw new AuthzError("media.upload", "not_admin");
  await authorize(actor, "media.upload", { type: "media", categoryIds: scope.categoryIds });
  const problem = precheckVideo(file.bytes);
  if (problem) return { status: "invalid", field: problem };
  const format = detectVideoFormat(file.bytes)!;
  const mediaId = randomUUID();
  const key = videoKey(mediaId, format, now);
  const storage = objectStorage();
  await storage.put(key, file.bytes, VIDEO_MIME[format]);
  try {
    await transaction((tx) =>
      insertVideoRow(tx, {
        id: mediaId,
        storageKey: key,
        bucket: storage.name,
        originalFilename: file.name.replace(/[^\p{L}\p{N}._ -]/gu, "").slice(0, 200) || "video",
        mimeType: VIDEO_MIME[format],
        sizeBytes: file.bytes.length,
        sha256: createHash("sha256").update(file.bytes).digest("hex"),
        uploadedById: actor.userId!,
      }),
    );
  } catch (error) {
    await storage.delete(key).catch(() => undefined);
    throw error;
  }
  return { status: "ok", mediaId };
}

/** For the public media route: a ready, public video by its key, or null. */
export async function openPublicVideo(key: string, range?: { start: number; end: number }) {
  if (!VIDEO_KEY_PATTERN.test(key)) return null;
  const row = await servableVideo(db(), key);
  if (!row) return null;
  const file = await objectStorage().get(key, range);
  return file ? { ...file, mimeType: row.mimeType } : null;
}

/** Size of a public video (for range requests), or null. */
export async function publicVideoSize(key: string): Promise<number | null> {
  if (!VIDEO_KEY_PATTERN.test(key)) return null;
  const row = await servableVideo(db(), key);
  return row ? Number(row.sizeBytes) : null;
}
