import type { NextConfig } from "next";

/* Supabase origins — used for connect-src (REST + Realtime websocket).
 *
 * Both the branded host and the project host are allowed, because they are the same
 * backend reached two ways and either can be in play: NEXT_PUBLIC_SUPABASE_URL selects
 * which one the client calls, and rolling back to the other must not require a CSP edit
 * to avoid breaking every request. Pinning this to a literal is how it silently drifts
 * out of step with the env — the CSP is report-only today, so the drift would show up as
 * console noise now and as a dead site the day it is promoted to enforcing. */
const SUPABASE_HOSTS = Array.from(
  new Set(
    [process.env.NEXT_PUBLIC_SUPABASE_URL, "https://api.unikbiz.com", "https://tbajavepfxxgncnfunvz.supabase.co"]
      .filter((u): u is string => typeof u === "string" && u.startsWith("https://"))
      .map((u) => u.replace(/\/$/, "")),
  ),
);
const SUPABASE_ORIGIN = SUPABASE_HOSTS.join(" ");
const SUPABASE_WS = SUPABASE_HOSTS.map((u) => u.replace("https://", "wss://")).join(" ");

/* ---------------------------------------------------------------------------
   Content-Security-Policy — shipped as *Report-Only* on purpose.

   Why report-only (not enforcing):
   - The app injects INLINE scripts we cannot nonce cleanly under the OpenNext/
     Cloudflare build: the theme-init bootstrap and the GA4 gtag snippet in
     src/app/layout.tsx, JSON-LD blocks, plus Next.js hydration inline scripts.
     A strict script-src would need per-request nonces threaded through every
     inline <script>; that's brittle with the current static-ish export, so we
     document the tradeoff and allow 'unsafe-inline' here instead.
   - Third-party surfaces that MUST stay reachable or the live site breaks:
     Supabase REST + Realtime (wss), map raster tiles (OpenStreetMap / CARTO)
     and MapLibre glyphs, the MyMemory client-side translate fallback, GA4
     (googletagmanager / google-analytics), and hls.js from jsDelivr.
   Report-Only means browsers REPORT violations (console) but never block, so a
   missed host cannot take the site down. Promote to enforcing (rename the
   header to `Content-Security-Policy`) only after observing zero violations and
   moving inline scripts onto nonces. */
const contentSecurityPolicy = [
  "default-src 'self'",
  // 'unsafe-inline' required for theme-init + GA inline snippets + Next hydration.
  `script-src 'self' 'unsafe-inline' https://www.googletagmanager.com https://cdn.jsdelivr.net https://checkout.razorpay.com`,
  // Tailwind / MapLibre inject inline styles.
  "style-src 'self' 'unsafe-inline'",
  // Avatars/media come from Supabase storage, Bunny CDN, map tiles, data/blob.
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  `connect-src 'self' ${SUPABASE_ORIGIN} ${SUPABASE_WS} https://api.mymemory.translated.net https://tile.openstreetmap.org https://*.basemaps.cartocdn.com https://demotiles.maplibre.org https://www.googletagmanager.com https://www.google-analytics.com https://api.razorpay.com https://lumberjack.razorpay.com`,
  // Service worker + MapLibre spin up blob: workers.
  "worker-src 'self' blob:",
  "media-src 'self' https: blob:",
  // Razorpay Standard Checkout renders its payment UI in an iframe. PDFs
  // preview in iframes straight off Supabase storage; office docs render via
  // the Microsoft Office web viewer.
  // Post bodies embed players for links members paste: YouTube, Instagram
  // (reels/posts/IGTV) and Vimeo. Without these the embeds would be reported as
  // violations today and blocked outright the day this becomes enforcing.
  `frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com ${SUPABASE_ORIGIN} https://view.officeapps.live.com https://www.youtube.com https://www.youtube-nocookie.com https://www.instagram.com https://player.vimeo.com`,
  "frame-ancestors 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

/* Global response headers applied to every route. All conservative /
   non-breaking; the only advisory-only piece is the report-only CSP above. */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  // 2 years, incl. subdomains. `preload` intentionally omitted (that's a
  // registry-level commitment for the whole apex domain).
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
  // App genuinely uses camera / mic / geolocation → scoped to same-origin (self),
  // not blanket-denied. Deny the Topics tracking API we never use.
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(self), geolocation=(self), browsing-topics=()",
  },
  { key: "Content-Security-Policy-Report-Only", value: contentSecurityPolicy },
];

const nextConfig: NextConfig = {
  /* Lets CI / a local verification build use an isolated cache when a dev
     server has .next open. Production defaults remain the normal .next. */
  distDir: process.env.NEXT_DIST_DIR || ".next",
  reactStrictMode: true,
  /* NOTE: do not set `output: "standalone"` — the Cloudflare adapter
     (@opennextjs/cloudflare) drives its own build. Re-add it only if you go
     back to a plain Node host (cPanel/Passenger, VPS, Docker). */
  /* Hide the floating dev-mode indicator badge. */
  devIndicators: false,
  /* Tree-shake heavy icon / font barrels — smaller route chunks = faster clicks. */
  experimental: {
    optimizePackageImports: ["lucide-react", "geist"],
  },
  /* IndexNow verification at the conventional location.

     The protocol lets you point at any key file via `keyLocation`, and we do —
     /indexnow-key.txt, served from the DB so the key can rotate without a
     redeploy. Submitting that way still returned
     `UserForbiddedToAccessSite`: the verifier looks for the key at
     https://<host>/<key>.txt first, and that path was a 404.

     So the same route answers there too. The pattern is pinned to 32 hex
     characters rather than a bare `:key.txt`, because a loose match would
     shadow every other .txt at the root — robots.txt and llms.txt among them,
     both of which matter more than this does. */
  async rewrites() {
    return [
      { source: "/:key([0-9a-fA-F]{32}).txt", destination: "/indexnow-key.txt" },
    ];
  },
  /* PWA: SW must not be long-cached; icons/manifest can stay sticky */
  async headers() {
    return [
      {
        // Security headers on every route (pages, assets, and /api/*).
        source: "/(.*)",
        headers: securityHeaders,
      },
      {
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
          { key: "Service-Worker-Allowed", value: "/" },
        ],
      },
      {
        source: "/manifest.webmanifest",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400" },
          { key: "Content-Type", value: "application/manifest+json" },
        ],
      },
      {
        source: "/icons/(.*)",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
      {
        source: "/offline.html",
        headers: [{ key: "Cache-Control", value: "public, max-age=86400" }],
      },
    ];
  },
};

export default nextConfig;
