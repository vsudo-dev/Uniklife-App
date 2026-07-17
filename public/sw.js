/* Unikbiz PWA service worker — app-like shell, careful networking.
   Strategy:
   · App shell / static: cache-first (icons, fonts, offline page)
   · Navigations: network-first → offline.html fallback
   · Never cache: Supabase, auth, APIs, Realtime, uploads
   Version bump CACHE to refresh clients after deploy.
*/
const CACHE = "unikbiz-pwa-v2";
const PRECACHE = [
  "/offline.html",
  "/manifest.webmanifest",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/apple-touch-icon.png",
  "/icons/maskable-512.png",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting())
      .catch(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

function isBypass(url) {
  const { pathname, hostname } = url;
  // Never intercept third-party / API / realtime
  if (hostname.includes("supabase")) return true;
  if (hostname.includes("googleapis") || hostname.includes("gstatic")) return true;
  if (pathname.startsWith("/api/")) return true;
  if (pathname.startsWith("/auth/")) return true;
  // Next data / RSC flight can be fragile if served stale — network only
  if (pathname.includes("/_next/data/")) return true;
  return false;
}

function isStaticAsset(url) {
  const p = url.pathname;
  if (p.startsWith("/icons/")) return true;
  if (p.startsWith("/_next/static/")) return true;
  if (p.endsWith(".webmanifest")) return true;
  if (/\.(png|jpg|jpeg|gif|webp|svg|ico|woff2?|ttf|css|js|map)$/i.test(p)) {
    // Only same-origin static; avoid caching app router JS forever incorrectly
    return p.startsWith("/_next/static/") || p.startsWith("/icons/") || p === "/sw.js";
  }
  return false;
}

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  // Only handle same-origin
  if (url.origin !== self.location.origin) return;
  if (isBypass(url)) return;

  // Static assets — cache first
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const hit = await cache.match(req);
        if (hit) return hit;
        try {
          const res = await fetch(req);
          if (res.ok) cache.put(req, res.clone());
          return res;
        } catch {
          return hit || Response.error();
        }
      }),
    );
    return;
  }

  // Navigations (HTML) — network first, offline shell fallback
  if (req.mode === "navigate" || req.headers.get("accept")?.includes("text/html")) {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          return res;
        } catch {
          const cache = await caches.open(CACHE);
          const offline = await cache.match("/offline.html");
          return offline || new Response("Offline", { status: 503, statusText: "Offline" });
        }
      })(),
    );
  }
});

// Allow page to ask SW to take control immediately after update
self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});
