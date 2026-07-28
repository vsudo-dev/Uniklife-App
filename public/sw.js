/* Unikbiz PWA service worker — app-like shell, careful networking.
   Strategy:
   · Icons / offline shell: cache-first
   · App JS/CSS: network-first (avoid stale UI after deploys / data renames)
   · Navigations: network-first → offline.html fallback
   · Never cache: auth, APIs, Realtime, uploads (and anything cross-origin)
   Version bump CACHE to refresh clients after deploy.
*/
const CACHE = "unikbiz-pwa-v6";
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
  // Only same-origin requests reach here — the fetch handler returns early on any
  // other origin — so the backend and CDN hosts need no rule of their own. What is
  // left are same-origin paths that must never be served stale.
  if (hostname.includes("googleapis") || hostname.includes("gstatic")) return true;
  if (pathname.startsWith("/api/")) return true;
  if (pathname.startsWith("/auth/")) return true;
  if (pathname.includes("/_next/data/")) return true;
  // RSC / flight payloads must never be stale
  if (pathname.includes("?_rsc") || url.search.includes("_rsc")) return true;
  return false;
}

function isImmutableIcon(url) {
  const p = url.pathname;
  return p.startsWith("/icons/") || p.endsWith(".webmanifest") || p === "/offline.html";
}

function isAppAsset(url) {
  const p = url.pathname;
  return p.startsWith("/_next/static/") || p === "/sw.js";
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

  if (url.origin !== self.location.origin) return;
  if (isBypass(url)) return;

  // Icons / offline shell — cache first
  if (isImmutableIcon(url)) {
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

  // App JS/CSS — network first so refresh never sticks to old client bundles
  if (isAppAsset(url)) {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req);
          if (res.ok) {
            const cache = await caches.open(CACHE);
            cache.put(req, res.clone());
          }
          return res;
        } catch {
          const cache = await caches.open(CACHE);
          const hit = await cache.match(req);
          return hit || Response.error();
        }
      })(),
    );
    return;
  }

  // Navigations (HTML) — network first, offline shell fallback
  if (req.mode === "navigate" || req.headers.get("accept")?.includes("text/html")) {
    event.respondWith(
      (async () => {
        try {
          const res = await fetch(req, { cache: "no-store" });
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

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
  if (event.data === "CLEAR_CACHES") {
    event.waitUntil(
      caches.keys().then((keys) => Promise.all(keys.map((k) => caches.delete(k)))),
    );
  }
});
