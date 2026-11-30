import type { ReactNode } from "react";
import { Link } from "@/lib/i18n/navigation";
import type { ShopLink } from "@/modules/content/service/menus";

/** A link from an admin-edited menu: inside the store in the visitor's language, or an https address in a new tab. */
export function MenuLink({ link, className, children, testId }: { link: ShopLink; className?: string; children?: ReactNode; testId?: string }) {
  const body = children ?? link.label;
  if (link.href.kind === "external") {
    return (
      <a href={link.href.url} rel="noopener noreferrer" target="_blank" lang={link.lang} className={className} data-testid={testId}>
        {body}
      </a>
    );
  }
  return (
    <Link href={link.href.path} lang={link.lang} className={className} data-testid={testId}>
      {body}
    </Link>
  );
}

const FIXED_PAGES = new Set(["/shop", "/about", "/contact"]);

/**
 * False for an owner link to Shop, About or Contact: the header already has
 * those three, so the menus leave such links out instead of repeating them.
 */
export function notFixedPage(link: ShopLink): boolean {
  if (link.href.kind !== "internal") return true;
  const path = link.href.path.split(/[?#]/)[0]!.replace(/^\/(fa|en)(?=\/|$)/, "").replace(/\/+$/, "");
  return !FIXED_PAGES.has(path);
}
