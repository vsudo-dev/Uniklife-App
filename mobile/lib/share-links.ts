/**
 * Canonical share URLs — one source of truth for every link the app hands out.
 *
 * Why this exists: almost every Share.share() call shipped plain text with NO
 * url ("Join Acme on Uniklife", "Check out Acme on Uniklife"). There was nothing
 * to tap, so no messenger could ever render a preview card — the link sharing
 * was not "broken formatting", there was no link.
 *
 * Every path here must match a real web route that serves Open Graph metadata
 * AND is viewable without signing in (see GUEST_ALLOWED_PATH_PREFIXES in
 * frontend/src/lib/business-mode.ts). A URL that bounces the recipient to /login shows a
 * login page in the preview card, which is the other way this silently fails.
 *
 * Shape of the shared text follows how Instagram/X/Flipkart do it: a short human
 * line, then the bare URL on its own final line. Crawlers scrape the URL and
 * every messenger auto-links a trailing bare URL, so the card renders and the
 * copy still reads naturally where it does not.
 */

/**
 * Web origin. EXPO_PUBLIC_* is baked at build time; the fallback is production.
 *
 * `app.uniklife.com` is the address the platform publishes under. `unikbiz.com`
 * still serves the site — it is the origin the new hostname proxies to — so a
 * link minted on the old host works, but sharing one spreads an address the
 * platform no longer presents itself by. The app claims both hosts for deep
 * linking (see `+native-intent.ts`), so links already out there still open here.
 */
function appOrigin(): string {
  return (
    process.env.EXPO_PUBLIC_APP_URL ||
    process.env.EXPO_PUBLIC_WEB_URL ||
    process.env.EXPO_PUBLIC_SITE_URL ||
    "https://app.uniklife.com"
  ).replace(/\/$/, "");
}

function url(path: string): string {
  return `${appOrigin()}${path.startsWith("/") ? path : `/${path}`}`;
}

const seg = (v: string) => encodeURIComponent(v.trim());

/* ------------------------------- builders ------------------------------- */

export const shareUrls = {
  post: (postId: string) => url(`/post/${seg(postId)}`),
  /** Slug when present, else the uuid — both resolve on the web route. */
  business: (slugOrId: string) => url(`/business/${seg(slugOrId)}`),
  community: (slugOrId: string) => url(`/community/${seg(slugOrId)}`),
  event: (slugOrId: string) => url(`/event/${seg(slugOrId)}`),
  course: (slugOrId: string) => url(`/course/${seg(slugOrId)}`),
  /** Handle reads better in a shared link than a uuid, so prefer it. */
  profile: (handleOrId: string) => url(`/profile/${seg(handleOrId)}`),
  invite: (code: string) => url(`/i/${seg(code)}`),
};

/**
 * The web URL for an arbitrary in-app path.
 *
 * Used by the route-unavailable fallback: the Android intent filter claims every
 * unikbiz.com path, so the app can be opened for a route it doesn't implement,
 * and the honest recovery is to hand that same page back to the browser. Path
 * segments are already encoded here, so this must not re-encode them.
 */
export function webUrlForPath(path: string): string {
  return url(String(path ?? "/"));
}

/* -------------------------------- payload -------------------------------- */

export type SharePayload = {
  /** Passed to Share.share as `message`. */
  message: string;
  /** Passed as `url` — iOS uses it for the rich preview; Android ignores it. */
  url: string;
  title: string;
};

/**
 * Build a share payload.
 *
 * The url is repeated at the end of `message` on purpose. iOS reads the separate
 * `url` field, but Android's share sheet passes only `message` to the target app
 * — so without it in the text, WhatsApp/Telegram receive no link at all. This is
 * exactly why the previous shares produced no cards on Android.
 */
export function sharePayload(opts: {
  title: string;
  /** Short human line(s) above the link. Keep it under ~2 lines. */
  lines: (string | null | undefined | false)[];
  url: string;
}): SharePayload {
  const body = opts.lines.filter((l): l is string => !!l && l.trim().length > 0);
  return {
    title: opts.title,
    url: opts.url,
    message: `${body.join("\n")}\n${opts.url}`,
  };
}
