/**
 * Instagram post covers, re-served from our own origin.
 *
 * Instagram's cover redirect (`/p/<code>/media/?size=l`) still works, but the
 * image it lands on is served by `*.fbcdn.net` with
 *
 *     Cross-Origin-Resource-Policy: same-origin
 *
 * which is a browser-enforced instruction to discard the bytes when the request
 * came from another site. So a plain `<img src="https://www.instagram.com/…">`
 * in the feed downloads the JPEG in full and then fails: the network tab shows
 * 200, `onError` fires, and the card falls back to the brand gradient. That is
 * exactly the "every reel is a gradient" symptom.
 *
 * CORP only binds browsers, so fetching the same URL from the server is fine.
 * This route does that and hands the bytes back from our origin, where CORP no
 * longer applies. A 302 from here would NOT work — the browser would still end
 * up reading a cross-origin CDN response — so the bytes must actually pass
 * through.
 *
 * Native apps do not enforce CORP, which is why `mobile/lib/link-embed.ts`
 * still points straight at Instagram and does not need this route.
 */
import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** Instagram shortcodes are base64url-ish and short; anything else is not one. */
const SHORTCODE = /^[A-Za-z0-9_-]{5,32}$/;

/** Instagram 404s or rate-limits requests that do not look like a browser. */
const BROWSER_HEADERS = {
  "User-Agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
  Accept: "image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8",
  "Accept-Language": "en-US,en;q=0.9",
} as const;

/** A cover is ~30–300 KB; anything far past that is not the image we asked for. */
const MAX_BYTES = 5 * 1024 * 1024;
const TIMEOUT_MS = 8000;

/* Success caches hard: a post's cover never changes, and the CDN copy is what
   keeps a busy feed from making one Instagram request per reader. Failure
   caches briefly instead — a post that is momentarily unreachable (or rate
   limited) must not be remembered as broken for a week. */
const CACHE_OK = "public, max-age=3600, s-maxage=604800, stale-while-revalidate=86400";
const CACHE_FAIL = "public, max-age=60, s-maxage=300";

const fail = (status: number, error: string) =>
  NextResponse.json({ error }, { status, headers: { "Cache-Control": CACHE_FAIL } });

export async function GET(req: Request) {
  const code = new URL(req.url).searchParams.get("code") ?? "";
  if (!SHORTCODE.test(code)) return fail(400, "bad shortcode");

  // Always the /p/ path: Instagram serves this redirect for every media type but
  // 404s on /reel/<code>/media/, so using the post's own variant here would
  // leave exactly the reels without a cover.
  const src = `https://www.instagram.com/p/${code}/media/?size=l`;

  let upstream: Response;
  try {
    upstream = await fetch(src, {
      headers: BROWSER_HEADERS,
      redirect: "follow",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      cache: "no-store",
    });
  } catch {
    return fail(502, "cover unreachable");
  }

  // A private, deleted or geo-blocked post answers with an HTML page rather than
  // a 404, so the content type is the real test of whether we got a cover.
  const type = upstream.headers.get("content-type") ?? "";
  if (!upstream.ok || !type.startsWith("image/")) return fail(404, "no cover");

  const length = Number(upstream.headers.get("content-length") ?? 0);
  if (length > MAX_BYTES) return fail(502, "cover too large");

  const bytes = await upstream.arrayBuffer();
  if (bytes.byteLength > MAX_BYTES) return fail(502, "cover too large");

  return new NextResponse(bytes, {
    headers: {
      "Content-Type": type,
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": CACHE_OK,
      // We are the origin now, so state the policy that was missing: any page
      // may show this image, and nothing may sniff it as another type.
      "Cross-Origin-Resource-Policy": "cross-origin",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
