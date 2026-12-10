import "server-only";
import { z } from "zod";
import { db, transaction } from "@/lib/db";
import { recordAudit } from "@/modules/audit/service/audit";
import type { Actor } from "@/modules/rbac/domain/actor";
import { authorize, AuthzError } from "@/modules/rbac/service/authorize";
import { readStoreSettings, writeStoreSetting } from "../repo/settings-repo";

/**
 * Whether newly published products are posted to the store's Telegram and
 * Bale channels (store settings channels.<channel>.autopost, default off).
 * Read by the channels module when it handles a publish (a system read, no
 * actor); switched in the admin with settings.store, audited.
 */

export type AutopostChannel = "telegram" | "bale";
const keyOf = (channel: AutopostChannel) => `channels.${channel}.autopost`;

export async function channelAutopost(): Promise<Record<AutopostChannel, boolean>> {
  const values = await readStoreSettings(db(), [keyOf("telegram"), keyOf("bale")]);
  const on = (channel: AutopostChannel) => z.boolean().safeParse(values.get(keyOf(channel))).data === true;
  return { telegram: on("telegram"), bale: on("bale") };
}

export async function setChannelAutopost(actor: Actor, channel: AutopostChannel, on: boolean): Promise<void> {
  if (actor.kind !== "admin" || !actor.userId) throw new AuthzError("settings.store", "not_admin");
  await authorize(actor, "settings.store");
  const userId = actor.userId;
  const key = keyOf(channel);
  await transaction(async (tx) => {
    const before = await writeStoreSetting(tx, { key, valueType: "boolean", value: on, userId });
    await recordAudit(tx, actor.meta, {
      actorUserId: userId,
      action: "settings.store.channel_autopost_updated",
      entityType: "store_setting",
      entityId: null,
      before: before === undefined ? undefined : { key, value: before },
      after: { key, value: on },
    });
  });
}
