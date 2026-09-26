/**
 * Builds public/og-default.png — the 1200x630 card every share preview uses.
 *
 * WHY THIS EXISTS. `defaultSeoSettings().ogImage` has pointed at
 * `/og-default.png` since the SEO settings were introduced, but the file was
 * never created. Every Open Graph and Twitter card the platform emitted named
 * an image that 404'd, so WhatsApp, LinkedIn and X all rendered the link bare —
 * and `organizationJsonLd`'s `image` pointed at the same missing file. Found in
 * the 2026-09-22 production-readiness pass.
 *
 * Drawn from the brand assets already in `public/brand/` rather than a new
 * design, so the card matches the app: the brand navy (--brand, #14406e) the app
 * actually renders in, and the reversed (light-on-dark) wordmark,
 * which already carries the mark. Re-run with `node frontend/scripts/generate-og-image.mjs` after a brand
 * change.
 */
import sharp from "sharp";
import { fileURLToPath as __toPath } from "node:url";
// Paths below are relative to frontend/ — pin the cwd so this runs from anywhere.
process.chdir(__toPath(new URL("..", import.meta.url)));


const W = 1200;
const H = 630;

const background = Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#0e2f52"/>
      <stop offset="55%" stop-color="#14406e"/>
      <stop offset="100%" stop-color="#1f5ea8"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#g)"/>
  <circle cx="${W - 80}" cy="${H - 60}" r="260" fill="#ffffff" opacity="0.06"/>
  <circle cx="90" cy="70" r="180" fill="#ffffff" opacity="0.05"/>
  <text x="96" y="430" font-family="Segoe UI, Helvetica, Arial, sans-serif"
        font-size="44" font-weight="600" fill="#ffffff" opacity="0.92">India&#8217;s Business Operating System</text>
  <text x="96" y="492" font-family="Segoe UI, Helvetica, Arial, sans-serif"
        font-size="29" font-weight="400" fill="#ffffff" opacity="0.72">Network, trade, learn and grow.</text>
</svg>`);

const wordmark = await sharp("public/brand/uniklife-wordmark-dark.png")
  .resize({ height: 150 })
  .toBuffer();

await sharp(background)
  .composite([{ input: wordmark, left: 92, top: 148 }])
  .png({ compressionLevel: 9 })
  .toFile("public/og-default.png");

const { width, height, size } = await sharp("public/og-default.png").metadata();
console.log(`public/og-default.png  ${width}x${height}  ${Math.round(size / 1024)} KB`);
