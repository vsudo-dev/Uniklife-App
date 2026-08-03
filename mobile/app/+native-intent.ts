/**
 * Deep-link URL rewriting for Android App Links / iOS Universal Links.
 *
 * When a user taps a https://unikbiz.com/… link, Android/iOS hand the FULL url
 * to the app. expo-router only knows the custom `unikbiz://` scheme, so it can't
 * strip the web origin by itself — we do it here, turning
 * `https://unikbiz.com/event/abc?x=1` into the in-app route `/event/abc?x=1`.
 *
 * Anything that isn't a unikbiz.com host is returned untouched (so the
 * `unikbiz://` scheme and internal navigation keep working normally).
 *
 * The Android intent filter declares no pathPrefix, so it claims EVERY path on
 * the domain — including web pages the app doesn't implement. Those used to land
 * on the dynamic catch-all and render a placeholder. Where the app has the same
 * content under a different path, PATH_MAP sends it there; the rest fall through
 * to their matching Expo Router path. That direct pass-through now includes
 * shared `/rfq/[id]` requirement links.
 */
const WEB_HOSTS = /(^|\.)unikbiz\.com$/i;

/**
 * Web path → in-app route, for pages that exist in both places under different
 * paths. Exact, lowercased, no trailing slash.
 */
const PATH_MAP: Record<string, string> = {
  // Legal / policy pages are top-level on the web, grouped under /legal here.
  "/privacy": "/legal/privacy",
  "/terms": "/legal/terms",
  "/refund": "/legal/refund",
  "/faq": "/legal/faq",
  // Plans live inside settings on mobile rather than on a marketing page.
  "/pricing": "/settings?tab=billing",
  "/delete-account": "/settings?tab=security",
  // The web onboarding page is the mobile signup wizard's personalization steps.
  "/onboarding": "/(auth)/signup",
  "/otp": "/(auth)/login",
  // Web's workspace hub is the business list, from which each workspace opens.
  "/workspace": "/businesses",
};

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    if (/^https?:\/\//i.test(path)) {
      const url = new URL(path);
      if (WEB_HOSTS.test(url.hostname)) {
        const pathname = url.pathname || "/";
        // Trailing slash is meaningless for route matching but would miss the map.
        const key = pathname.replace(/\/+$/, "").toLowerCase() || "/";
        const mapped = PATH_MAP[key];
        // A mapped target carries its own query (e.g. ?tab=billing); appending the
        // incoming search would produce two `?`.
        if (mapped) return mapped;
        const inApp = `${pathname}${url.search || ""}`;
        return inApp && inApp !== "" ? inApp : "/";
      }
    }
  } catch {
    /* not a parseable absolute URL — fall through and return as-is */
  }
  return path;
}
