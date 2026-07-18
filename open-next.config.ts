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
export default defineCloudflareConfig({
  incrementalCache: withRegionalCache(staticAssetsIncrementalCache, {
    mode: "long-lived",
  }),
});
