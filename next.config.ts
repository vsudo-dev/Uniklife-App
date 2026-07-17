import type { NextConfig } from "next";

const nextConfig: NextConfig = {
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
  /* PWA: SW must not be long-cached; icons/manifest can stay sticky */
  async headers() {
    return [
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
