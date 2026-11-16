/**
 * The address this platform publishes under.
 *
 * Share links, invite links and anything else a member sends to somebody else
 * are built from here rather than from `window.location.origin`, so what gets
 * shared does not depend on which hostname the sharer happens to be browsing.
 * Three hostnames answer for this site today — `app.uniklife.com`,
 * `lms.uniklife.com` and `unikbiz.com`, the last being the origin the other
 * two proxy to — so a member who reaches one of the older ones would otherwise
 * mint links on it and spread it further, indefinitely.
 *
 * `app.uniklife.com` is the one the product publishes under, as of 2026-09-22.
 * The other two keep working and keep opening in the app (see
 * `mobile/app/+native-intent.ts`); they are inbound-only, and nothing new is
 * ever minted on them.
 *
 * WHAT MUST NOT USE THIS
 *
 * Anything the browser or a third party checks against the host the request
 * actually came from:
 *
 *   · The `origin` passed to embedded players (YouTube and friends), which is
 *     validated against the real frame origin.
 *   · Anything doing a CSRF-style `Origin` / `Referer` comparison.
 *
 * Those keep `window.location.origin` and are correct to do so.
 *
 * OAUTH IS NOT ONE OF THEM — this file used to say it was, and that was the
 * bug. Google never sees the URL we pass as `redirectTo`. The only
 * `redirect_uri` Google validates is Supabase's own
 * `https://api.uniklife.dev/auth/v1/callback`; ours travels alongside it as
 * `redirect_to` and is checked against **Supabase's** redirect allow list.
 * So signing in from `lms.uniklife.com` was sending members back to
 * `lms.uniklife.com`, which is exactly the host-spreading this file exists to
 * prevent. Use `authReturnUrl()` below.
 *
 * It is a constant rather than a read of `system_settings.seo.siteUrl` because
 * share links are built synchronously, in event handlers, where an async
 * settings fetch would mean either a blocking await on every share or a link
 * that is briefly wrong. The SEO setting remains the source for metadata and
 * the sitemap; these two are kept in step by hand, which is a two-line change
 * on the rare occasion the address moves.
 */
export const SITE_ORIGIN = "https://app.uniklife.com";

/**
 * Where an OAuth sign-in should land.
 *
 * Always the published host, so a member who started on `lms.uniklife.com`
 * or `unikbiz.com` finishes on `app.uniklife.com` and every link they mint
 * from then on is a published one.
 *
 * Localhost is the deliberate exception: a developer signing in has to come
 * back to their own machine, and sending them to production would make
 * Google sign-in untestable locally. Any other host — preview deployments
 * included — goes to the published origin, because that is the one that has
 * to be on Supabase's redirect allow list.
 */
export function authReturnUrl(path = "/"): string {
  const p = path.startsWith("/") ? path : `/${path}`;
  if (typeof window !== "undefined") {
    const h = window.location.hostname;
    if (h === "localhost" || h === "127.0.0.1" || h === "[::1]") {
      return `${window.location.origin}${p}`;
    }
  }
  return `${SITE_ORIGIN}${p}`;
}

/**
 * An absolute, shareable URL for an in-app path.
 *
 * Accepts a path or an already-absolute URL, so callers that sometimes hold
 * one and sometimes the other do not each need the same guard.
 */
export function shareUrl(pathOrUrl: string): string {
  const v = (pathOrUrl || "").trim();
  if (!v) return SITE_ORIGIN;
  if (/^https?:\/\//i.test(v)) return v;
  return `${SITE_ORIGIN}${v.startsWith("/") ? v : `/${v}`}`;
}
