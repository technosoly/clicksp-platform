"use server";

import { currentRequestMeta } from "@/lib/http/server";
import { logger } from "@/lib/logger";
import { FORM_FIELDS, submitContactForm, type SubmitResult } from "../service/forms";

/** Sends a builder contact form (public; the service checks the form, its fields and the sending limit). */
export async function sendContactFormAction(pageId: string, nodeId: string, _prev: SubmitResult | null, form: FormData): Promise<SubmitResult> {
  const fields: Record<string, string> = {};
  for (const f of FORM_FIELDS) {
    const v = form.get(f);
    if (typeof v === "string") fields[f] = v.slice(0, 5000);
  }
  try {
    return await submitContactForm({ pageId, nodeId, fields }, await currentRequestMeta());
  } catch (error) {
    logger.error("builder form not sent", { error: String(error) });
    return { status: "invalid", field: null };
  }
}
