import type { NextConfig } from "next";
import { FRAME_HOSTS } from "./src/lib/video-embed";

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
    /* The project default is kept alongside the custom domain on purpose: it is
     the one hostname Supabase always serves, so it stays a working fallback if
     a custom domain is ever moved again. api.unikbiz.com was removed when the
     custom hostname moved to api.uniklife.dev and stopped resolving. */
    [process.env.NEXT_PUBLIC_SUPABASE_URL, "https://api.uniklife.dev", "https://tbajavepfxxgncnfunvz.supabase.co"]
      .filter((u): u is string => typeof u === "string" && u.startsWith("https://"))
      .map((u) => u.replace(/\/$/, "")),
  ),
);
const SUPABASE_ORIGIN = SUPABASE_HOSTS.join(" ");
const SUPABASE_WS = SUPABASE_HOSTS.map((u) => u.replace("https://", "wss://")).join(" ");

/* ---------------------------------------------------------------------------
   Content-Security-Policy — ENFORCING.

   It shipped Report-Only for a long time, which is the same as not having one:
   a browser reports the violation and then loads the resource anyway, so the
   policy stopped nothing. That is what an audit means by "no CSP found in
   enforcement mode" — the header was present and inert.

   Promoting it meant first making the allowlist match what the site actually
   loads, because under Report-Only a missing host is a console line and under
   enforcement it is a broken feature. Three were missing and would have broken
   on the day of the switch:
     · static.cloudflareinsights.com — the RUM beacon Cloudflare INJECTS into
       every response. It is in the HTML but was in no directive, because it is
       added by the proxy after the app has finished rendering.
     · nominatim.openstreetmap.org — reverse geocoding in the business location
       picker, i.e. every business that sets an address.
     · translate.googleapis.com — the client-side translate path.
   Host patterns are used where the exact subdomain is data rather than code:
   media hosts are admin-configurable (R2 / Bunny / the stream domain), and
   hls.js fetches manifests and segments over XHR, so pinning a literal would
   break playback the first time an admin pointed storage somewhere new.

   'unsafe-inline' in script-src stays, and it is a real weakness rather than an
   oversight. Removing it needs per-request nonces, and nonces force every route
   to render dynamically — most of this site is served from the edge cache, so
   that trade would cost more than the XSS surface it closes.

   NOTE: the homepage is no longer part of that argument. It was a prerender HIT
   when this was written; it renders per request now, because the landing-page
   CMS made a build-time snapshot of the copy the wrong thing to serve (see
   src/app/page.tsx). The nonce trade is still bad for the rest of the app, but
   `/` specifically would now pay nothing for it. Revisit if more routes follow
   it, or if the app stops being cacheable.
--------------------------------------------------------------------------- */
/* React's DEVELOPMENT build calls eval().
 *
 * It uses it to reconstruct call stacks across the server/client boundary, which
 * is how a server-component error arrives in the browser console pointing at the
 * line that actually threw. Under the enforcing policy that call is blocked, and
 * every page load logs
 *
 *   eval() is not supported in this environment … make sure `unsafe-eval` is
 *   included
 *
 * — noise that also costs the debugging feature it is complaining about.
 *
 * PRODUCTION MUST NEVER GET THIS. React never calls eval() in a production
 * build, so allowing it there would widen the XSS surface to buy nothing at all,
 * on a policy whose entire value is that it is enforcing. Gated on NODE_ENV,
 * which `next dev` sets to "development" and `next build` sets to "production" —
 * so the allowance cannot reach a deploy even by accident. */
const isDev = process.env.NODE_ENV !== "production";
const devEval = isDev ? " 'unsafe-eval'" : "";

const cspDirectives = [
  "default-src 'self'",
  /* 'unsafe-inline' required for theme-init + GA inline snippets + Next
     hydration. cloudflareinsights is injected by the proxy, not by the app.

     The last four are loaded at RUNTIME by native-media-player.tsx and
     razorpay.ts — `document.createElement("script")`, so they appear nowhere in
     the bundle and nowhere in the served HTML. YouTube and Vimeo are the easy
     ones to get wrong: both origins were already in `frame-src`, which covers
     the player iframe and looks like it covers the player. It does not. The
     YouTube iframe API and Vimeo's player.js execute in OUR page and are needed
     before either iframe is ever created, so under an enforcing policy the
     lesson videos would have failed to load with only frame-src set.
     s.ytimg.com and f.vimeocdn.com serve the second-stage chunks those two
     scripts pull in. */
  `script-src 'self' 'unsafe-inline'${devEval} https://static.cloudflareinsights.com https://www.googletagmanager.com https://*.googletagmanager.com https://cdn.jsdelivr.net https://*.razorpay.com https://sdk.cashfree.com https://www.youtube.com https://s.ytimg.com https://player.vimeo.com https://f.vimeocdn.com https://connect.facebook.net https://*.posthog.com https://apis.google.com`,
  // Tailwind / MapLibre inject inline styles.
  "style-src 'self' 'unsafe-inline'",
  // Avatars/media come from R2, Bunny CDN, map tiles, link-preview favicons.
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  [
    "connect-src 'self' blob: data:",
    SUPABASE_ORIGIN,
    SUPABASE_WS,
    // First-party media + storage. Wildcards because the hostnames are admin
    // settings (see the storage admin panel), not constants in this repo.
    /* `*.uniklife.dev` is listed ahead of the move: the CSP has to permit the
       new media host BEFORE storage_settings points at it, or the first upload
       after the switch is blocked by the browser with a console error and no
       hint that the cause is here. Harmless while unused. */
    "https://*.uniklife.dev https://*.uniklife.com https://*.unikbiz.com https://*.unikbiz.stream https://*.b-cdn.net https://*.files-vault.com",
    // Translation: the MyMemory fallback and the Google endpoint.
    "https://api.mymemory.translated.net https://translate.googleapis.com",
    // Maps: raster tiles, MapLibre glyphs, and reverse geocoding.
    "https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://*.tile.openstreetmap.fr https://server.arcgisonline.com https://services.arcgisonline.com https://*.basemaps.cartocdn.com https://demotiles.maplibre.org https://nominatim.openstreetmap.org",
    // Analytics: GA4 collects on regional google-analytics subdomains, and the
    // Cloudflare beacon posts to its own origin as well as /cdn-cgi/rum.
    "https://static.cloudflareinsights.com https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com",
    // Meta Pixel (fbevents.js beacons to www.facebook.com/tr) and PostHog
    // (us/eu ingest + asset hosts). Hosts are set in Admin → Platform → Analytics;
    // a self-hosted or reverse-proxied PostHog host must be added here too.
    "https://connect.facebook.net https://www.facebook.com https://*.posthog.com",
    // Payments: Razorpay (checkout + api), Cashfree JS SDK v3 (sdk + PG api, both
    // environments) and Instamojo (hosted page; listed in case its JS calls home).
    "https://*.razorpay.com https://sdk.cashfree.com https://api.cashfree.com https://sandbox.cashfree.com https://www.instamojo.com https://test.instamojo.com",
    // The YouTube and Vimeo player scripts fetch their own config and post
    // playback state back; without these the players load and then stall.
    "https://*.youtube.com https://*.ytimg.com https://*.vimeo.com https://*.vimeocdn.com",
    // Admin Google Drive (lesson editor): the browser PUTs video chunks straight to Google's resumable
    // upload session on www.googleapis.com, and Google Picker (picker mode) calls content.googleapis.com.
    "https://www.googleapis.com https://content.googleapis.com https://apis.google.com",
  ].join(" "),
  // Service worker + MapLibre spin up blob: workers.
  "worker-src 'self' blob:",
  "media-src 'self' https: blob:",
  // Razorpay Standard Checkout renders its payment UI in an iframe. PDFs
  // preview in iframes straight off storage; office docs render via the
  // Microsoft Office web viewer.
  // Post bodies embed players for links members paste: Instagram (reels/posts/IGTV)
  // and the video services below.
  //
  // FRAME_HOSTS (src/lib/video-embed.ts) is every host a lesson-video embed can land
  // on — YouTube, Vimeo, Google Drive, Loom, Wistia, Dailymotion, Streamable,
  // Facebook, Bunny, Cloudflare Stream, Vidyard. It is one list on purpose: a host
  // missing here is not a quiet degradation, the browser replaces the video with
  // "This content is blocked" (that is what a Google Drive link did while
  // drive.google.com was absent). A test pins that every embed the resolver can
  // produce is covered.
  `frame-src ${[
    "'self'",
    "https://*.razorpay.com",
    // Cashfree checkout may render in an iframe/modal; Instamojo's hosted page.
    "https://sdk.cashfree.com https://api.cashfree.com https://sandbox.cashfree.com",
    "https://www.instamojo.com https://test.instamojo.com",
    SUPABASE_ORIGIN,
    // A direct (non-Drive) PDF resource previews inline via a plain iframe to its
    // own URL — storage.uniklife.dev (our uploads) needs to be embeddable, same
    // domain family already allowed in connect-src/media-src, just missing here.
    "https://*.uniklife.dev",
    "https://view.officeapps.live.com",
    "https://www.instagram.com",
    "https://www.google.com",
    "https://maps.google.com",
    "https://content.googleapis.com", // Google Picker (admin, picker mode); docs.google.com is in FRAME_HOSTS
    ...FRAME_HOSTS,
  ]
    .filter((h, i, all) => all.indexOf(h) === i)
    .join(" ")}`,
  "frame-ancestors 'self'",
  "base-uri 'self'",
  // Razorpay's non-iframe fallback posts a form to its own origin.
  // Cashfree's redirect checkout posts to its own PG hosts; Instamojo likewise.
  "form-action 'self' https://*.razorpay.com https://api.cashfree.com https://sandbox.cashfree.com https://www.instamojo.com https://test.instamojo.com",
  "object-src 'none'",
  "upgrade-insecure-requests",
];

const contentSecurityPolicy = cspDirectives.join("; ");

/* Trusted Types, still advisory — and staying that way for now.
 *
 * `require-trusted-types-for 'script'` turns innerHTML and friends into
 * hard errors unless every write goes through a registered policy. React's
 * dangerouslySetInnerHTML does not, and the app uses it for the theme bootstrap,
 * the JSON-LD blocks and the GA snippet, so enforcing this today takes the site
 * down at first paint. The usual shortcut — registering a pass-through `default`
 * policy that returns its input unchanged — would satisfy the audit while
 * mitigating exactly nothing, so it is not used here.
 *
 * Report-Only is the real first step: every sink write shows up as a console
 * violation, which is the inventory you need before any of them can be migrated.
 *
 * `upgrade-insecure-requests` is dropped from this copy: it is a no-op in a
 * report-only policy and Chrome logs a warning saying so on every page load —
 * the report-only header would have created the console noise the enforcing
 * header exists to avoid.
 */
const reportOnlyPolicy = [
  ...cspDirectives.filter((d) => d !== "upgrade-insecure-requests"),
  "require-trusted-types-for 'script'",
  "trusted-types 'allow-duplicates'",
].join("; ");

/* Global response headers applied to every route. */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-DNS-Prefetch-Control", value: "on" },
  /* 2 years, incl. subdomains, and now `preload`.
   *
   * `preload` is a commitment, not a header flag: it asks browser vendors to
   * ship the apex domain in a baked-in HTTPS-only list, and getting removed
   * again takes months. It is safe to make here because every subdomain the
   * platform uses — api, storage, private, cdn — is already HTTPS-only, and
   * nothing on the domain is served over plain HTTP.
   *
   * The header alone does nothing until the domain is submitted at
   * https://hstspreload.org. Shipping it first is the prerequisite; the
   * submission is a separate, deliberate step. */
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  /* Cross-origin isolation for the browsing context.
   *
   * `same-origin-allow-popups`, not `same-origin`: Razorpay's checkout opens a
   * payment window for bank and UPI flows and needs the opener reference back to
   * report the result. Plain `same-origin` severs it, and the symptom is a
   * payment that succeeds at the bank and never returns to the app. */
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  // App genuinely uses camera / mic / geolocation → scoped to same-origin (self),
  // not blanket-denied. Deny the Topics tracking API we never use.
  {
    key: "Permissions-Policy",
    value: "camera=(self), microphone=(self), geolocation=(self), browsing-topics=()",
  },
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "Content-Security-Policy-Report-Only", value: reportOnlyPolicy },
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
  /* Webpack's default hash is a WASM xxhash64, and on Node 24 it crashes the
     build worker with "Cannot read properties of undefined (reading 'length')"
     inside WasmHash._updateWithBuffer. It is a toolchain incompatibility, not
     anything in this app: the whole stack sits in webpack's hashing.

     Only the Cloudflare path hits it, because @opennextjs/cloudflare runs
     `next build --webpack`; the default turbopack build is unaffected, which
     is why `npm run build` passes and `npm run cf:deploy` did not.

     Naming xxhash64 explicitly selects a different WASM hash implementation
     from the default, and that one does not trip the bug. It is an empirical
     fix, not a principled one: both are WASM-backed, so the distinction is in
     the implementation rather than in avoiding WASM.

     Remove this when Node, or webpack, stops disagreeing. */
  webpack: (config) => {
    config.output = config.output || {};
    config.output.hashFunction = "xxhash64";
    return config;
  },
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
