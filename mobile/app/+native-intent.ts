/**
 * Deep-link URL rewriting for Android App Links / iOS Universal Links.
 *
 * When a user taps a https://app.uniklife.com/… link (or an older
 * https://lms.uniklife.com/… or https://unikbiz.com/… one), Android/iOS hand
 * the FULL url to the app. expo-router only knows the custom `uniklife://`
 * scheme, so it cannot strip the web origin by itself — we do it here, turning
 * `https://app.uniklife.com/event/abc?x=1` into the in-app route
 * `/event/abc?x=1`.
 *
 * Anything on neither host is returned untouched (so the `uniklife://` scheme
 * and internal navigation keep working normally).
 *
 * The Android intent filter declares no pathPrefix, so it claims EVERY path on
 * the domain — including web pages the app doesn't implement. Those used to land
 * on the dynamic catch-all and render a placeholder. Where the app has the same
 * content under a different path, PATH_MAP sends it there; the rest fall through
 * to their matching Expo Router path.
 */
/**
 * Hosts whose links belong to this app.
 *
 * `app.uniklife.com` is the platform's published address as of 2026-09-22.
 * `lms.uniklife.com` and `unikbiz.com` stay here deliberately and permanently:
 * `unikbiz.com` is still the origin the others proxy to, and every link shared
 * before each change — in chats, in emails, in notification payloads already
 * delivered — carries whichever host was current at the time. Dropping one
 * would send those to the browser instead of the app, silently, with nothing
 * to point at as the cause.
 *
 * The pattern matches any subdomain of either domain, so `app.uniklife.com`
 * needed no change here — but the Android intent filter and the iOS
 * `associatedDomains` in `app.json` name hosts one by one, and those did.
 */
const WEB_HOSTS = /(^|\.)(unikbiz\.com|uniklife\.com)$/i;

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
  // `/pricing` is gone: it mapped to a billing tab, and subscriptions were
  // removed on 2026-09-11 along with the web page that would have sent anyone
  // here. Settings is also a single screen now rather than General/Security
  // tabs, so the deletion link points at the screen itself.
  "/delete-account": "/settings",
  // The web onboarding page is the mobile signup wizard's personalization steps.
  "/onboarding": "/(auth)/signup",
  "/otp": "/(auth)/login",
  // Web's workspace hub is gone; the business list is where editing starts.
  "/workspace": "/businesses",
  // The web habit tracker is the Tracker screen here.
  "/habits": "/tracker",
  // Web settings has sub-pages; the app has one settings screen.
  "/settings/language": "/settings",
  "/settings/sync": "/settings",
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
        // A mapped target is returned as written, without the incoming query: a
        // target may carry its own, and appending would produce two `?`. No
        // entry does today, but the map is where that would be decided.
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
