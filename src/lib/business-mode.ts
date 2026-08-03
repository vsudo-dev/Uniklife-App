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
/**
 * Guests may view these paths exactly, and anything beneath them.
 *
 * Shareable public deep links (Google / link previews) live here: every entity
 * the apps can share must be listed, or a recipient without an account is
 * redirected to /login and a crawler previews the login page instead of the
 * content.
 */
export const GUEST_ALLOWED_PATH_PREFIXES = [
  "/explore",
  "/marketplace",
  "/pricing",
  "/post",
  "/product",
  "/rfq",
  "/business",
  "/community",
  "/event",
  "/course",
  "/content",
  "/i",
] as const;

/**
 * Guests may view CHILDREN of these paths, but not the bare path itself.
 *
 * /profile/<handle> is somebody's public page and must be shareable.
 * /profile with no handle is MY OWN profile — an owner-scoped editing surface.
 *
 * These were briefly in the list above, and because matchesPrefix() also accepts
 * pathname === prefix, that opened the bare /profile route to guests. AuthGate
 * treats a guest-allowed path as authed, so a signed-out visitor was served the
 * owner's profile shell complete with Add cover, Edit, Add phone and Save — over
 * an empty "Your name" placeholder. Writes would still have failed at the RLS
 * layer, but offering controls that cannot work is its own bug.
 */
export const GUEST_ALLOWED_CHILD_PREFIXES = ["/profile"] as const;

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

/** Children of a prefix, but never the bare prefix itself. */
function matchesChildOnly(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => pathname.startsWith(`${prefix}/`));
}

/** True when guests may view this route without signing in. */
export function isGuestAllowedPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return (
    matchesPrefix(pathname, GUEST_ALLOWED_PATH_PREFIXES) ||
    matchesChildOnly(pathname, GUEST_ALLOWED_CHILD_PREFIXES)
  );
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
