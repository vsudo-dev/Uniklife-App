import { defineCloudflareConfig } from "@opennextjs/cloudflare";

/* OpenNext adapter for Cloudflare Workers (static assets + SSR).
   Defaults are fine here: no ISR cache backend is configured, so pages fall
   back to on-demand rendering — add an R2/KV incremental cache later if the
   SSG routes need long-lived caching at the edge. */
export default defineCloudflareConfig();
