/** Path helpers for business workspace chrome (hides app rail / swaps sidebar). */

export function isBusinessWorkspacePath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return /\/businesses\/[^/]+\/workspace/.test(pathname);
}

export function isBusinessProfilesPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname === "/businesses" || pathname.startsWith("/businesses/");
}

/**
 * Public / SEO / shareable paths (no login required).
 * Kept here (not in seo.ts) so client chrome can check without pulling SEO DB helpers.
 */
export const SEO_PUBLIC_PATH_PREFIXES = [
  "/directory",
  "/business",
  "/product",
  "/post",
  "/i",
  "/marketplace",
  "/community",
  "/communities",
  "/event",
  "/events",
  "/course",
  "/learning",
  "/explore",
  "/pricing",
  "/content",
  "/leaderboard",
] as const;

export function isSeoPublicPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  const p = pathname;
  return SEO_PUBLIC_PATH_PREFIXES.some((prefix) => p === prefix || p.startsWith(`${prefix}/`));
}

/**
 * Minimal public chrome (no app sidebar / admin):
 * shared posts + invite end pages.
 */
export function isPublicSharePath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return (
    pathname === "/post" ||
    pathname.startsWith("/post/") ||
    pathname === "/i" ||
    pathname.startsWith("/i/")
  );
}
