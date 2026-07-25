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
 */
const WEB_HOSTS = /(^|\.)unikbiz\.com$/i;

export function redirectSystemPath({ path }: { path: string; initial: boolean }): string {
  try {
    if (/^https?:\/\//i.test(path)) {
      const url = new URL(path);
      if (WEB_HOSTS.test(url.hostname)) {
        const inApp = `${url.pathname || "/"}${url.search || ""}`;
        return inApp && inApp !== "" ? inApp : "/";
      }
    }
  } catch {
    /* not a parseable absolute URL — fall through and return as-is */
  }
  return path;
}
