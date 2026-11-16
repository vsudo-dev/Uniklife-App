/* unikbiz-media — the only way to read lesson video.
 *
 * Both R2 buckets are private. A request is served only if its path is one of
 * the known HLS shapes AND it carries a valid short-lived token (issued by the
 * lesson-stream edge function after lesson_access_state() said the member may
 * watch). The token is read from ?token= (hls.js rewrites each request's URL,
 * which avoids a CORS preflight per segment) or an Authorization header.
 *
 *   playlist (.m3u8)  token typ "playlist"  ≤ 1 h
 *   segment  (.ts)    token typ "segment"   ≤ 5 min
 *   key      (/keys/<lesson>.key)  segment token — never cached at the edge
 *
 *  401 no / bad token      403 expired (code token_expired), wrong lesson, wrong IP
 *
 * Mobile (?embed=1 on a playlist request, playlist token): the native players in
 * the app cannot add a token to each request, so the Worker returns the playlist
 * with tokens already written into it — variant URIs carry the playlist token,
 * segment and key URIs carry a token of typ "embed" minted here, living
 * EMBED_TTL_SECONDS (default 30 min). The app asks for a fresh URL before then.
 */

import { authorize, CONTENT_TYPE, rewritePlaylist, routeFor, signEmbedToken, type AuthEnv, type Route } from "./auth.ts";

export interface Env extends AuthEnv {
  MEDIA_BUCKET: R2Bucket;
  KEY_BUCKET: R2Bucket;
  ALLOWED_ORIGINS?: string;
  MEDIA_HOST?: string;
}

const allowedOrigin = (req: Request, env: Env): string | null => {
  const origin = req.headers.get("Origin");
  if (!origin) return null;
  const list = (env.ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return list.includes(origin) ? origin : null;
};

function baseHeaders(req: Request, env: Env): Headers {
  const h = new Headers();
  const origin = allowedOrigin(req, env);
  if (origin) {
    h.set("Access-Control-Allow-Origin", origin);
    h.set("Access-Control-Expose-Headers", "Content-Length, Content-Range, Accept-Ranges");
  }
  // Responses differ by Origin and carry no shared-cache semantics for keys.
  h.append("Vary", "Origin");
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Referrer-Policy", "no-referrer");
  return h;
}

function fail(req: Request, env: Env, status: number, error: string): Response {
  const h = baseHeaders(req, env);
  h.set("Content-Type", "application/json");
  h.set("Cache-Control", "no-store");
  return new Response(JSON.stringify({ error }), { status, headers: h });
}

/** What the browser is told to cache, per kind. */
function clientCache(kind: Route["kind"]): string {
  if (kind === "key") return "private, no-store";
  if (kind === "playlist") return "private, no-cache";
  return "private, max-age=3600"; // segments are immutable
}

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(req.url);

    if (req.method === "OPTIONS") {
      const h = baseHeaders(req, env);
      if (allowedOrigin(req, env)) {
        h.set("Access-Control-Allow-Methods", "GET, HEAD, OPTIONS");
        h.set("Access-Control-Allow-Headers", "Authorization, Range");
        h.set("Access-Control-Max-Age", "86400");
      }
      return new Response(null, { status: 204, headers: h });
    }
    if (req.method !== "GET" && req.method !== "HEAD") return fail(req, env, 405, "method_not_allowed");
    if (env.MEDIA_HOST && url.hostname !== env.MEDIA_HOST) return fail(req, env, 404, "not_found");

    // Unknown shapes are 404 before any token work, and say nothing about what exists.
    const route = routeFor(url.pathname);
    if (!route) return fail(req, env, 404, "not_found");

    const bearer = /^Bearer\s+(.+)$/i.exec(req.headers.get("Authorization") ?? "")?.[1] ?? null;
    const token = url.searchParams.get("token") || bearer;
    const auth = await authorize(token, route, req.headers.get("CF-Connecting-IP"), env);
    if (!auth.ok) return fail(req, env, auth.status, auth.error);

    const cacheKey = new Request(`https://${url.hostname}${url.pathname}`);
    const edgeCache = (globalThis as { caches?: { default?: Cache } }).caches?.default;

    /* Mobile: hand back the playlist with tokens baked in. The raw playlist is
       edge-cached like any other; only the rewrite is per request. */
    if (route.kind === "playlist" && url.searchParams.get("embed") === "1") {
      let text: string | null = null;
      const hit = edgeCache ? await edgeCache.match(cacheKey) : undefined;
      if (hit) text = await hit.text();
      else {
        const obj = await env.MEDIA_BUCKET.get(route.objectKey);
        if (!obj) return fail(req, env, 404, "not_found");
        text = await (obj as R2ObjectBody).text();
        if (edgeCache) {
          ctx.waitUntil(
            edgeCache.put(
              cacheKey,
              new Response(text, {
                headers: { "Content-Type": CONTENT_TYPE.playlist, "Cache-Control": "public, max-age=60" },
              }),
            ),
          );
        }
      }
      const isVariant = !text.includes("#EXT-X-STREAM-INF");
      const embedToken = isVariant
        ? await signEmbedToken(env, { sub: auth.sub, vid: auth.vid, iph: auth.iph })
        : undefined;
      const out = rewritePlaylist(text, { playlistToken: token as string, embedToken });
      const h = baseHeaders(req, env);
      h.set("Content-Type", CONTENT_TYPE.playlist);
      h.set("Cache-Control", "private, no-store"); // carries tokens — never reuse
      return new Response(req.method === "HEAD" ? null : out, { status: 200, headers: h });
    }

    // Edge cache for segments and playlists, keyed WITHOUT the token (every
    // member's token differs, so keying on the full URL would never hit).
    // Authorization has already happened above, so a cache hit is safe to
    // serve. Keys are never cached.
    const cacheable = route.kind !== "key" && !req.headers.has("Range") && req.method === "GET";
    const cache = cacheable ? edgeCache : undefined;
    if (cache) {
      const hit = await cache.match(cacheKey);
      if (hit) {
        const h = baseHeaders(req, env);
        h.set("Content-Type", CONTENT_TYPE[route.kind]);
        h.set("Cache-Control", clientCache(route.kind));
        const etag = hit.headers.get("ETag");
        if (etag) h.set("ETag", etag);
        h.set("X-Cache", "HIT");
        return new Response(hit.body, { status: 200, headers: h });
      }
    }

    const bucket = route.bucket === "keys" ? env.KEY_BUCKET : env.MEDIA_BUCKET;
    const wantsRange = req.headers.has("Range");
    const obj = await bucket.get(route.objectKey, wantsRange ? { range: req.headers } : undefined);
    if (!obj) return fail(req, env, 404, "not_found");

    const h = baseHeaders(req, env);
    h.set("Content-Type", CONTENT_TYPE[route.kind]);
    h.set("Cache-Control", clientCache(route.kind));
    h.set("Accept-Ranges", "bytes");
    h.set("ETag", obj.httpEtag);

    let status = 200;
    if (wantsRange && obj.range && "offset" in obj.range) {
      const { offset = 0, length = obj.size - offset } = obj.range as { offset?: number; length?: number };
      h.set("Content-Range", `bytes ${offset}-${offset + length - 1}/${obj.size}`);
      h.set("Content-Length", String(length));
      status = 206;
    } else {
      h.set("Content-Length", String(obj.size));
    }

    if (req.method === "HEAD") return new Response(null, { status, headers: h });

    const body = (obj as R2ObjectBody).body;
    if (cache && status === 200) {
      const [forClient, forCache] = body.tee();
      const edge = new Headers({
        "Content-Type": CONTENT_TYPE[route.kind],
        // Edge TTL differs from what the browser is told: segments are immutable,
        // playlists change only when a lesson is re-transcoded.
        "Cache-Control": route.kind === "segment" ? "public, max-age=86400" : "public, max-age=60",
        ETag: obj.httpEtag,
      });
      ctx.waitUntil(cache.put(cacheKey, new Response(forCache, { status: 200, headers: edge })));
      h.set("X-Cache", "MISS");
      return new Response(forClient, { status, headers: h });
    }
    return new Response(body, { status, headers: h });
  },
} satisfies ExportedHandler<Env>;
