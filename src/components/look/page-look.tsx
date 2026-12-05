import { headers } from "next/headers";
import { documentCss } from "@/modules/appearance/domain/document";
import type { PageKey } from "@/modules/appearance/domain/registry";
import { shopLook } from "@/modules/appearance/service/appearance";

/** The nonce of this request's strict Content-Security-Policy (admin, sign-in, cart...), for the <style> element. */
async function styleNonce(): Promise<string | undefined> {
  const csp = (await headers()).get("content-security-policy") ?? "";
  return /'nonce-([A-Za-z0-9+/=]+)'/.exec(csp)?.[1];
}

/**
 * The published look of the given parts of the site as one <style> element
 * (nothing when there is none). The CSS is built from validated values and
 * code-defined selectors plus checked custom CSS (no "<", so it can't close
 * the element). In the editor's preview, the preview script turns these off
 * and shows the draft instead (data-look-css marks them).
 */
export async function PageLook({ page, pages }: { page?: PageKey; pages?: readonly PageKey[] }) {
  const keys = pages ?? (page ? [page] : []);
  const css = documentCss(await shopLook(), keys);
  if (!css) return null;
  return <style nonce={await styleNonce()} data-look-css={keys.join(" ")} dangerouslySetInnerHTML={{ __html: css }} />;
}
