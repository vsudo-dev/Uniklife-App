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
 * Guest-allowed app routes (no login required).
 * Browse: Explore + Marketplace (+ Pricing funnel).
 * Deep links: shareable SEO pages only (not full product).
 *
 * Everything else under (app) requires a signed-in session
 * — home, messages, settings, communities, events, directory, profile, etc.
 */
export const GUEST_ALLOWED_PATH_PREFIXES = [
  "/explore",
  "/marketplace",
  "/pricing",
  /*
    Shareable public deep links (Google / link previews).

    Every entity the apps can share must be listed here. Community, event,
    course and profile links were shareable but NOT guest-allowed, so a
    recipient without an account was redirected to /login — and a crawler
    fetching the link previewed the login page instead of the content.
  */
  "/post",
  "/product",
  "/business",
  "/community",
  "/event",
  "/course",
  "/profile",
  "/content",
  "/i",
] as const;

/**
 * SEO indexable path prefixes (sitemap / robots helpers).
 * Same surface as guest browse + entity deep links.
 */
export const SEO_PUBLIC_PATH_PREFIXES = GUEST_ALLOWED_PATH_PREFIXES;

function matchesPrefix(
  pathname: string,
  prefixes: readonly string[],
): boolean {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

/** True when guests may view this route without signing in. */
export function isGuestAllowedPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return matchesPrefix(pathname, GUEST_ALLOWED_PATH_PREFIXES);
}

/** @deprecated Prefer isGuestAllowedPath — alias for SEO helpers. */
export function isSeoPublicPath(pathname: string | null | undefined): boolean {
  return isGuestAllowedPath(pathname);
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

/** Where to send the user after logout from this path. */
export function pathAfterLogout(pathname: string | null | undefined): string {
  if (isGuestAllowedPath(pathname)) {
    const p = pathname || "/explore";
    return p.startsWith("/") && !p.startsWith("//") ? p : "/explore";
  }
  return "/login";
}

/** Safe `next` param for login/signup return URLs. */
export function safeNextPath(pathname: string | null | undefined, fallback = "/home"): string {
  if (!pathname) return fallback;
  const p = pathname.trim();
  if (!p.startsWith("/") || p.startsWith("//")) return fallback;
  // Never bounce guests back into auth loops
  if (p.startsWith("/login") || p.startsWith("/signup") || p.startsWith("/otp")) return fallback;
  return p;
}
