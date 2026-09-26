/**
 * Generate every icon and logo the platform ships, from the three brand files.
 *
 *   mark.png                 the gold-ring mark on transparency, square
 *   wordmark-ink-black.png   mark + "UNIK LIFE" lettered in BLACK
 *   wordmark-ink-white.png   mark + "UNIK LIFE" lettered in WHITE
 *
 * The sources are named for the colour of their ink. The OUTPUTS are named for
 * the theme they are shown in, which is the opposite pairing and the thing to
 * get right:
 *
 *   uniklife-wordmark-light.png  rendered in LIGHT mode  -> takes the BLACK ink
 *   uniklife-wordmark-dark.png   rendered in DARK mode   -> takes the WHITE ink
 *
 * src/components/layout/logo.tsx shows the first with `dark:hidden` and the
 * second with `dark:block`; mobile/components/x-top-bar.tsx picks on `isDark`.
 * Pair them by ink colour instead of by theme and both come out invisible —
 * white lettering on a white page, black lettering on the navy one.
 *
 * Run: node frontend/scripts/build-brand-assets.mjs <source-dir>
 *
 * WHY THE APP ICONS ARE WRITTEN INTO THE REPO AND NOT UPLOADED
 *
 * A launcher icon is compiled into the binary. Android reads it from
 * `res/mipmap-*` at install time and iOS from the asset catalog; neither can
 * fetch one at runtime, and an app whose icon depended on a network request
 * would have no icon on a phone that is offline at first launch. The same goes
 * for the splash image and the web favicon. Those are build-time files.
 *
 * What DOES belong in R2 is the runtime brand: the logo the header renders and
 * the OG image crawlers fetch, both of which are already served from
 * `system_settings.branding` so they can be changed without a deploy.
 *
 * TWO RULES THAT ARE EASY TO GET WRONG
 *
 *   iOS app icon      must have NO alpha channel. Apple rejects a PNG with one
 *                     at upload. So it is flattened onto the brand navy.
 *
 *   Android adaptive  the foreground is masked to a circle/squircle by the
 *                     launcher, which crops roughly the outer third. Artwork
 *                     that fills the canvas loses its edges, so the mark is
 *                     scaled into the middle 66% and the rest is padding.
 */

import sharp from "sharp";
import { mkdirSync } from "node:fs";
import path from "node:path";

const SRC = process.argv[2] || "C:/tmp/brand";
const ROOT = path.resolve(import.meta.dirname, "..");

/** Brand navy — the existing adaptive-icon background, and the splash colour. */
const NAVY = { r: 10, g: 20, b: 36, alpha: 1 };

const mark = (n) => path.join(SRC, n);
const out = (...p) => path.join(ROOT, ...p);

function ensure(p) {
  mkdirSync(path.dirname(p), { recursive: true });
  return p;
}

/** The mark, trimmed to its ink, scaled to `inner`, centred on `size`. */
async function markOn(size, inner, background) {
  const art = await sharp(mark("mark.png"))
    .trim({ threshold: 1 })
    .resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .toBuffer();
  return sharp({
    create: { width: size, height: size, channels: 4, background },
  })
    .composite([{ input: art, gravity: "center" }])
    .png();
}

const tasks = [];

/* ---------------------------------------------------------------- mobile -- */

// iOS + store icon. Flattened onto navy: no alpha, or Apple rejects it.
tasks.push([
  "mobile/assets/icon.png (1024, no alpha)",
  async () =>
    (await markOn(1024, 820, NAVY)).removeAlpha().toFile(ensure(out("../mobile/assets/icon.png"))),
]);

// Android adaptive foreground: artwork inside the middle 66%, rest transparent.
tasks.push([
  "mobile/assets/adaptive-icon.png (1024, safe zone)",
  async () =>
    // 524, not 620: at 620 the mark's outer glow reached 394px from centre
    // against a 338px safe radius, so a circular launcher mask clipped it.
    (await markOn(1024, 524, { r: 0, g: 0, b: 0, alpha: 0 })).toFile(
      ensure(out("../mobile/assets/adaptive-icon.png")),
    ),
]);

// Splash mark — transparent, drawn on the splash background colour.
tasks.push([
  "mobile/assets/brand-mark.png (1024, transparent)",
  async () =>
    sharp(mark("mark.png"))
      .trim({ threshold: 1 })
      .resize(1024, 1024, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(ensure(out("../mobile/assets/brand-mark.png"))),
]);

tasks.push([
  "mobile/assets/brand-mark-transparent.png",
  async () =>
    sharp(mark("mark.png"))
      .trim({ threshold: 1 })
      .resize(1024, 1024, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(ensure(out("../mobile/assets/brand-mark-transparent.png"))),
]);

// Wordmarks the app renders on light and dark surfaces.
for (const [src, dst] of [
  ["wordmark-ink-black.png", "../mobile/assets/uniklife-wordmark-light.png"],
  ["wordmark-ink-white.png", "../mobile/assets/uniklife-wordmark-dark.png"],
]) {
  tasks.push([
    dst,
    async () =>
      sharp(mark(src))
        .trim({ threshold: 1 })
        .resize({ width: 1200, fit: "inside" })
        .png()
        .toFile(ensure(out(dst))),
  ]);
}

// Android notification icon: silhouette only — Android draws it as a white
// mask, so colour is discarded and only the alpha shape survives.
tasks.push([
  "mobile/assets/notification-icon.png (96, alpha mask)",
  async () =>
    sharp(mark("mark.png"))
      .trim({ threshold: 1 })
      .resize(96, 96, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(ensure(out("../mobile/assets/notification-icon.png"))),
]);

/* ------------------------------------------------------------------- web -- */

tasks.push([
  "public/brand/uniklife-mark-transparent.png",
  async () =>
    sharp(mark("mark.png"))
      .trim({ threshold: 1 })
      .resize(1024, 1024, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
      .png()
      .toFile(ensure(out("public/brand/uniklife-mark-transparent.png"))),
]);

for (const [src, dst] of [
  ["wordmark-ink-white.png", "public/brand/uniklife-wordmark-dark.png"],
  ["wordmark-ink-black.png", "public/brand/uniklife-wordmark-light.png"],
]) {
  tasks.push([
    dst,
    async () =>
      sharp(mark(src))
        .trim({ threshold: 1 })
        .resize({ width: 1200, fit: "inside" })
        .png()
        .toFile(ensure(out(dst))),
  ]);
}

/*
  Every icon the web serves, and there are more places than you would expect.

  `src/app/icon.png` and `src/app/apple-icon.png` are Next's file convention and
  OVERRIDE anything of the same name in `public/` — miss those two and the
  browser tab keeps the old mark however many files you replace elsewhere.
  `public/icons/*` is the PWA set referenced by manifest.webmanifest, and
  `public/favicon-32.png` is the legacy link tag.

  All flattened onto navy: a transparent favicon vanishes against a dark browser
  theme, and a PWA icon with alpha gets an arbitrary background from the OS.
*/
const WEB_ICONS = [
  ["src/app/icon.png", 512],
  ["src/app/apple-icon.png", 180],
  ["public/icon.png", 512],
  ["public/apple-icon.png", 180],
  ["public/favicon-32.png", 32],
  ["public/icon-192.png", 192],
  ["public/icon-512.png", 512],
  ["public/icons/apple-touch-icon.png", 180],
  ["public/icons/icon-72.png", 72],
  ["public/icons/icon-96.png", 96],
  ["public/icons/icon-128.png", 128],
  ["public/icons/icon-144.png", 144],
  ["public/icons/icon-152.png", 152],
  ["public/icons/icon-180.png", 180],
  ["public/icons/icon-192.png", 192],
  ["public/icons/icon-384.png", 384],
  ["public/icons/icon-512.png", 512],
];

for (const [name, size] of WEB_ICONS) {
  tasks.push([
    `${name} (${size})`,
    async () =>
      (await markOn(size, Math.round(size * 0.8), NAVY))
        .removeAlpha()
        .toFile(ensure(out(name))),
  ]);
}

/* ------------------------------------------- social + store (1200x630) ---- */

// Open Graph card. 1200x630 is what every crawler crops to; the wordmark sits
// centred on navy so it reads at thumbnail size in a chat preview.
tasks.push([
  "public/og-default.png (1200x630)",
  async () => {
    const art = await sharp(mark("wordmark-ink-white.png"))
      .trim({ threshold: 1 })
      .resize({ width: 880, fit: "inside" })
      .toBuffer();
    return sharp({ create: { width: 1200, height: 630, channels: 4, background: NAVY } })
      .composite([{ input: art, gravity: "center" }])
      // No alpha: it is opaque navy anyway, and some crawlers composite a
      // transparent OG image onto white, which would invert the contrast.
      .removeAlpha()
      .png()
      .toFile(ensure(out("public/og-default.png")));
  },
]);

// Play Store listing icon.
tasks.push([
  "store/play-icon-512.png",
  async () =>
    (await markOn(512, 410, NAVY)).removeAlpha().toFile(ensure(out("../mobile/store/play-icon-512.png"))),
]);

// Play feature graphic. Wordmark left of centre, generous margins — Play crops
// the edges on some surfaces.
tasks.push([
  "store/play-feature-1024x500.png",
  async () => {
    const art = await sharp(mark("wordmark-ink-white.png"))
      .trim({ threshold: 1 })
      .resize({ width: 760, fit: "inside" })
      .toBuffer();
    return sharp({ create: { width: 1024, height: 500, channels: 4, background: NAVY } })
      .composite([{ input: art, gravity: "center" }])
      .png()
      .toFile(ensure(out("../mobile/store/play-feature-1024x500.png")));
  },
]);

// Apple's 1024 icon — same as the mobile one, kept beside the store assets so
// the upload set is in one place.
tasks.push([
  "store/appstore-icon-1024.png (no alpha)",
  async () =>
    (await markOn(1024, 820, NAVY))
      .removeAlpha()
      .toFile(ensure(out("../mobile/store/appstore-icon-1024.png"))),
]);

/* ------------------------------------------------------------------ run -- */

const results = [];
for (const [label, fn] of tasks) {
  try {
    const info = await fn();
    results.push(`  ok   ${label}  (${info.width}x${info.height}, ${(info.size / 1024).toFixed(0)}KB)`);
  } catch (e) {
    results.push(`  FAIL ${label}  ${e.message}`);
  }
}
console.log(results.join("\n"));

/* ------------------------------------------------ native android res ------ */

/*
  The bare workflow ships `android/app/src/main/res`, so the launcher and splash
  images have to be written there directly. `app.json` only feeds `prebuild`,
  which this project does not run — change only the Expo config and the phone
  keeps the old icon.

  Densities are the standard multipliers of the 48dp launcher / 108dp adaptive
  foreground baseline.
*/
const DENSITIES = [
  ["mdpi", 1],
  ["hdpi", 1.5],
  ["xhdpi", 2],
  ["xxhdpi", 3],
  ["xxxhdpi", 4],
];

const nativeTasks = [];

for (const [dpi, mult] of DENSITIES) {
  const legacy = Math.round(48 * mult); // ic_launcher / ic_launcher_round
  const fg = Math.round(108 * mult); // adaptive foreground canvas
  const splash = Math.round(200 * mult); // splash mark

  nativeTasks.push([
    `res/mipmap-${dpi}/ic_launcher.webp (${legacy})`,
    async () =>
      (await markOn(legacy, Math.round(legacy * 0.8), NAVY))
        .webp({ quality: 95 })
        .toFile(ensure(out(`../mobile/android/app/src/main/res/mipmap-${dpi}/ic_launcher.webp`))),
  ]);
  nativeTasks.push([
    `res/mipmap-${dpi}/ic_launcher_round.webp (${legacy})`,
    async () =>
      (await markOn(legacy, Math.round(legacy * 0.8), NAVY))
        .webp({ quality: 95 })
        .toFile(ensure(out(`../mobile/android/app/src/main/res/mipmap-${dpi}/ic_launcher_round.webp`))),
  ]);
  // Foreground keeps the 66% safe zone: the launcher masks it.
  nativeTasks.push([
    `res/mipmap-${dpi}/ic_launcher_foreground.png (${fg})`,
    async () =>
      (await markOn(fg, Math.round(fg * 0.51), { r: 0, g: 0, b: 0, alpha: 0 })).toFile(
        ensure(out(`../mobile/android/app/src/main/res/mipmap-${dpi}/ic_launcher_foreground.png`)),
      ),
  ]);
  nativeTasks.push([
    `res/drawable-${dpi}/splashscreen_logo.png (${splash})`,
    async () =>
      sharp(mark("mark.png"))
        .trim({ threshold: 1 })
        .resize(splash, splash, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
        .png()
        .toFile(ensure(out(`../mobile/android/app/src/main/res/drawable-${dpi}/splashscreen_logo.png`))),
  ]);
}

const nativeResults = [];
for (const [label, fn] of nativeTasks) {
  try {
    const info = await fn();
    nativeResults.push(`  ok   ${label}  (${info.width}x${info.height})`);
  } catch (e) {
    nativeResults.push(`  FAIL ${label}  ${e.message}`);
  }
}
console.log(nativeResults.join("\n"));
