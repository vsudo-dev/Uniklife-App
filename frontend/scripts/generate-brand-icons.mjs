/**
 * Generates every icon the platform serves, from one master.
 *
 *   node frontend/scripts/generate-brand-icons.mjs path/to/mark.png
 *
 * WHY A SCRIPT
 *
 * The mark appears in eighteen places at eleven sizes across three surfaces
 * (web, PWA, Android). Regenerating them by hand is how a set ends up
 * half-updated — which is exactly what happened the first time this ran: three
 * PWA sizes were replaced and the other seven quietly kept the previous logo.
 *
 * TWO FAMILIES
 *
 *   square  — favicons, PWA icons, the iOS app icon. Opaque: iOS rejects an app
 *             icon with an alpha channel.
 *   padded  — the Android adaptive icon, masked by the launcher to a circle, a
 *             squircle or a rounded square. Only the middle ~66% is guaranteed
 *             to survive, so the mark is inset rather than filling the canvas.
 */
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath as __toPath } from "node:url";
// Paths below are relative to frontend/ — pin the cwd so this runs from anywhere.
process.chdir(__toPath(new URL("..", import.meta.url)));


const SRC = process.argv[2] && path.resolve(process.argv[2]);
if (!SRC || !fs.existsSync(SRC)) {
  console.error('usage: node frontend/scripts/generate-brand-icons.mjs <master.png>');
  process.exit(1);
}

/* The ground the mark sits on. #0a1424 is --launch, so the icon, the splash and
   the adaptive-icon background are the same colour and never seam. */
const GROUND = { r: 10, g: 20, b: 36, alpha: 1 };

const outs = [
  // Next.js file conventions.
  ['src/app/icon.png', 512, 'square'],
  ['src/app/apple-icon.png', 180, 'square'],

  // PWA — the whole set, not a subset.
  ['public/icons/icon-72.png', 72, 'square'],
  ['public/icons/icon-96.png', 96, 'square'],
  ['public/icons/icon-128.png', 128, 'square'],
  ['public/icons/icon-144.png', 144, 'square'],
  ['public/icons/icon-152.png', 152, 'square'],
  ['public/icons/icon-180.png', 180, 'square'],
  ['public/icons/icon-192.png', 192, 'square'],
  ['public/icons/icon-384.png', 384, 'square'],
  ['public/icons/icon-512.png', 512, 'square'],
  ['public/icons/maskable-512.png', 512, 'padded'],
  ['public/icons/apple-touch-icon.png', 180, 'square'],
  ['public/favicon-32.png', 32, 'square'],

  // The canonical file the admin default points at.
  ['public/brand/uniklife-mark.png', 1024, 'square'],

  // Mobile.
  ['../mobile/assets/icon.png', 1024, 'square'],
  ['../mobile/assets/adaptive-icon.png', 1024, 'padded'],
  ['../mobile/assets/brand-mark.png', 512, 'square'],
];

for (const [rel, size, mode] of outs) {
  fs.mkdirSync(path.dirname(rel), { recursive: true });

  if (mode === 'square') {
    await sharp(SRC)
      .resize(size, size, { fit: 'cover' })
      .flatten({ background: GROUND })
      .png({ compressionLevel: 9 })
      .toFile(rel);
  } else {
    const inner = Math.round(size * 0.66);
    const pad = Math.round((size - inner) / 2);
    const mark = await sharp(SRC)
      .resize(inner, inner, { fit: 'contain', background: GROUND })
      .toBuffer();
    await sharp({ create: { width: size, height: size, channels: 4, background: GROUND } })
      .composite([{ input: mark, top: pad, left: pad }])
      .png({ compressionLevel: 9 })
      .toFile(rel);
  }

  console.log(`${String(size).padStart(4)}px ${mode.padEnd(6)} ${rel}`);
}

/* The stale SVG. A raster master cannot produce a meaningful vector, and a
   manifest entry that browsers PREFER (svg wins over png) pointing at the old
   logo is worse than no entry — so it is removed from the manifest instead of
   being left to win. */
const mf = 'public/manifest.webmanifest';
const m = JSON.parse(fs.readFileSync(mf, 'utf8'));
const before = m.icons.length;
m.icons = m.icons.filter((i) => i.type !== 'image/svg+xml');
if (m.icons.length !== before) {
  fs.writeFileSync(mf, JSON.stringify(m, null, 2) + '\n');
  console.log(`\nmanifest: dropped ${before - m.icons.length} stale svg entry`);
}
const svg = 'public/icons/icon.svg';
if (fs.existsSync(svg)) {
  fs.rmSync(svg);
  console.log('removed public/icons/icon.svg (was the previous logo)');
}
