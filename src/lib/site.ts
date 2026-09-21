/**
 * The address this platform publishes under.
 *
 * Share links, invite links and anything else a member sends to somebody else
 * are built from here rather than from `window.location.origin`, so what gets
 * shared does not depend on which hostname the sharer happens to be browsing.
 * `unikbiz.com` still serves the site — it is the origin `lms.uniklife.com`
 * proxies to — so a member who reaches the old address would otherwise mint
 * links on it and spread it further, indefinitely.
 *
 * WHAT MUST NOT USE THIS
 *
 * Anything the browser or a third party checks against the host the request
 * actually came from:
 *
 *   · OAuth redirect URLs. Google compares the redirect to the origin that
 *     started the flow; hardcoding a different host breaks sign-in outright.
 *   · The `origin` passed to embedded players (YouTube and friends), which is
 *     validated against the real frame origin.
 *   · Anything doing a CSRF-style `Origin` / `Referer` comparison.
 *
 * Those keep `window.location.origin` and are correct to do so.
 *
 * It is a constant rather than a read of `system_settings.seo.siteUrl` because
 * share links are built synchronously, in event handlers, where an async
 * settings fetch would mean either a blocking await on every share or a link
 * that is briefly wrong. The SEO setting remains the source for metadata and
 * the sitemap; these two are kept in step by hand, which is a two-line change
 * on the rare occasion the address moves.
 */
export const SITE_ORIGIN = "https://lms.uniklife.com";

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
