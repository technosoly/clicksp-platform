import "server-only";
import { db } from "@/lib/db";
import { publicMediaInfo } from "../repo/media-repo";

/** Storage key of a public, ready media file (a video's file), or null. No authorization: public media only. */
export async function publicMediaKey(mediaId: string): Promise<string | null> {
  const [row] = await publicMediaInfo(db(), [mediaId]);
  return row ? row.storageKey : null;
}
