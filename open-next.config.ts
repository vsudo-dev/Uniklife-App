import { defineCloudflareConfig } from "@opennextjs/cloudflare";
import staticAssetsIncrementalCache from "@opennextjs/cloudflare/overrides/incremental-cache/static-assets-incremental-cache";
import { withRegionalCache } from "@opennextjs/cloudflare/overrides/incremental-cache/regional-cache";

/* OpenNext adapter for Cloudflare Workers.

   Perf: prerendered (SSG/ISR) pages are cached instead of re-run per request.
   - static-assets backend: reads cached pages straight from the assets bundle
     that's already deployed (no KV/R2/D1 binding, zero extra infra).
   - withRegionalCache: fronts it with the Cloudflare Cache API so repeat loads
     in a region are served from the edge without touching the worker at all.
   Result: the shared shell HTML (login, marketplace, explore, etc.) serves
   from the edge in ~tens of ms instead of a ~1s worker render, which is the
   dominant first-paint cost. Per-user data still hydrates client-side. */
const config = defineCloudflareConfig({
  incrementalCache: withRegionalCache(staticAssetsIncrementalCache, {
    mode: "long-lived",
  }),
});

// Next 16 defaults `next build` to Turbopack, but @opennextjs/cloudflare
// doesn't yet support Turbopack's output for the Workers runtime — chunks
// built this way throw `ChunkLoadError` in production
// (opennextjs/opennextjs-cloudflare#569). `defineCloudflareConfig`'s param
// type doesn't expose `buildCommand`, so it's set on the returned config
// instead. `npm run build` (used for local/CI checks) stays on Turbopack;
// only the Cloudflare build path (which shells out via this buildCommand)
// forces webpack.
config.buildCommand = "next build --webpack";

export default config;
