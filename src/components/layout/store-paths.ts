/** True on a product page (/p/<slug>, without the locale), where phones show no footer. */
export function isProductPath(pathname: string): boolean {
  return pathname.startsWith("/p/");
}
