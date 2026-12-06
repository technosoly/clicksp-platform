"use server";

import type { ReactNode } from "react";
import { z } from "zod";
import { requireAdmin } from "@/modules/identity/api/admin-guard";
import { NodeSchema } from "@/modules/pagebuilder/domain/document";
import { elementDef } from "@/modules/pagebuilder/domain/elements";
import { assertBuilderAccess } from "@/modules/pagebuilder/service/builder";
import { storeKey } from "./protocol";
import { StoreElement } from "../render/store";

const Input = z.object({ locale: z.enum(["fa", "en"]), productSlug: z.string().max(260).nullable(), items: z.array(z.object({ node: NodeSchema })).max(40) });

/**
 * Draws store elements (product grids, one product's parts, categories) for
 * the page builder's preview when their settings change (appearance.edit).
 */
export async function renderStoreElements(input: unknown): Promise<Record<string, ReactNode>> {
  const parsed = Input.safeParse(input);
  if (!parsed.success) return {};
  const { actor } = await requireAdmin(parsed.data.locale);
  await assertBuilderAccess(actor);
  const out: Record<string, ReactNode> = {};
  for (const { node } of parsed.data.items) {
    const def = elementDef(node.type);
    if (!def?.data || !def.props.safeParse(node.props).success) continue;
    out[storeKey(node)] = <StoreElement node={node} locale={parsed.data.locale} productSlug={parsed.data.productSlug} />;
  }
  return out;
}
