/**
 * The Android launcher icon and native splash, generated from the brand masters.
 *
 * WHY THIS EXISTS
 *
 * This is a bare-workflow project: `mobile/android/` is committed, so `app.json`'s
 * `icon`, `adaptiveIcon` and `splash` keys are inert. Only the files under
 * `android/app/src/main/res/` ship. `expo prebuild` would regenerate them, but it
 * would also overwrite the native edits this app carries, so the resources are
 * generated here instead.
 *
 * The consequence of nobody doing that: every icon and splash file in `res/` was
 * still dated 1 August, months after the brand mark changed. The JS side updated,
 * the launcher icon did not, and neither did the first second of the app.
 *
 * `scripts/generate-brand-icons.mjs` covers web and PWA only — despite a comment
 * claiming it covers Android too. This is the missing half.
 *
 * WHAT WAS WRONG BEYOND STALENESS
 *
 *   - `Theme.App.SplashScreen` pointed `android:windowBackground` at
 *     `@drawable/splashscreen_logo`, a raw bitmap, which Android stretches to
 *     fill the window rather than centring.
 *   - The layer-list that SHOULD have been the window background — background
 *     colour plus centred logo — existed but was named
 *     `drawable/ic_launcher_background.xml`, so nothing referenced it and the
 *     name was already taken by the adaptive-icon convention.
 *   - `@color/splashscreen_background` was `#FFFFFF`. On a product whose launch
 *     screen is near-black, that is a white flash before the first frame.
 *   - There was no adaptive icon at all (`mipmap-anydpi-v26/` did not exist), so
 *     Android 8+ fell back to the legacy bitmap and applied its own mask.
 *
 * Run: node frontend/scripts/generate-android-native-icons.mjs
 */
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath as __toPath } from "node:url";
// Paths below are relative to frontend/ — pin the cwd so this runs from anywhere.
process.chdir(__toPath(new URL("..", import.meta.url)));


const RES = '../mobile/android/app/src/main/res';
const A = (p) => path.join('../mobile/assets', p);

/** Launcher ground, and the two launch colours, from app.json + lib/theme.ts. */
const ICON_BG = '#0A1424';      // app.json android.adaptiveIcon.backgroundColor
const SPLASH_BG_LIGHT = '#050E21'; // light.launch
const SPLASH_BG_DARK = '#000000';  // dark.launch — must track lib/theme.ts

/* mdpi is the 1× baseline; the rest are the standard Android multipliers. */
const DENSITIES = [
  ['mdpi', 1],
  ['hdpi', 1.5],
  ['xhdpi', 2],
  ['xxhdpi', 3],
  ['xxxhdpi', 4],
];

const write = (p) => {
  fs.mkdirSync(path.dirname(p), { recursive: true });
  return p;
};

let count = 0;
const made = (p) => { count++; console.log(`  ${p.replace(RES + '/', '')}`); };

/* ── 1. legacy launcher icons ─────────────────────────────────────────────
   Still used by Android 7 and below, and as the source some launchers fall
   back to. 48dp at 1×. The round variant is masked to a circle here rather
   than left square, because that is what `android:roundIcon` promises. */
for (const [d, scale] of DENSITIES) {
  const px = Math.round(48 * scale);

  const square = await sharp(A('icon.png')).resize(px, px, { fit: 'cover' }).webp({ quality: 92 }).toBuffer();
  fs.writeFileSync(write(`${RES}/mipmap-${d}/ic_launcher.webp`), square);
  made(`${RES}/mipmap-${d}/ic_launcher.webp`);

  const circle = Buffer.from(
    `<svg width="${px}" height="${px}"><circle cx="${px / 2}" cy="${px / 2}" r="${px / 2}" fill="#fff"/></svg>`,
  );
  const round = await sharp(A('icon.png'))
    .resize(px, px, { fit: 'cover' })
    .composite([{ input: circle, blend: 'dest-in' }])
    .webp({ quality: 92, alphaQuality: 100 })
    .toBuffer();
  fs.writeFileSync(write(`${RES}/mipmap-${d}/ic_launcher_round.webp`), round);
  made(`${RES}/mipmap-${d}/ic_launcher_round.webp`);
}

/* ── 2. adaptive icon foreground ──────────────────────────────────────────
   108dp canvas at 1×. The launcher masks this to whatever shape the device
   uses and only the middle ~66% is guaranteed to survive, which is the
   convention `adaptive-icon.png` is already drawn for — so it is scaled to the
   full canvas rather than inset a second time. */
for (const [d, scale] of DENSITIES) {
  const px = Math.round(108 * scale);
  const fg = await sharp(A('adaptive-icon.png')).resize(px, px, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  fs.writeFileSync(write(`${RES}/mipmap-${d}/ic_launcher_foreground.png`), fg);
  made(`${RES}/mipmap-${d}/ic_launcher_foreground.png`);
}

/* ── 3. splash logo ───────────────────────────────────────────────────────
   THE BRAND MARK, not the learning mark.
   This was generated from launch-learning-mark.png because the expo-splash-screen
   block in app.json names it — but that asset is the book/graduation glyph, so the
   first second of the app showed a book rather than the logo. app.json's own
   top-level `splash.image` says brand-mark.png, and that is the mark the app
   itself draws beside the wordmark. It wins.

   brand-mark.png carries an opaque #0A1424 plate rather than transparency, which
   would normally show as a square. It does not here: measured against both splash
   grounds the plate sits at 1.04:1 — far under the ~1.10:1 where an edge becomes
   visible — and it is uniform on all four sides, so it disappears into the
   background and only the emblem reads.

   180dp wide at 1×, the width app.json already declares. */
for (const [d, scale] of DENSITIES) {
  const px = Math.round(180 * scale);
  const logo = await sharp(A('brand-mark.png'))
    .resize(px, px, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .png()
    .toBuffer();
  fs.writeFileSync(write(`${RES}/drawable-${d}/splashscreen_logo.png`), logo);
  made(`${RES}/drawable-${d}/splashscreen_logo.png`);
}

/* ── 4. the XML that wires it together ───────────────────────────────────── */

const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
  <background android:drawable="@color/ic_launcher_background"/>
  <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
  <monochrome android:drawable="@mipmap/ic_launcher_foreground"/>
</adaptive-icon>
`;
for (const name of ['ic_launcher', 'ic_launcher_round']) {
  fs.writeFileSync(write(`${RES}/mipmap-anydpi-v26/${name}.xml`), adaptive);
  made(`${RES}/mipmap-anydpi-v26/${name}.xml`);
}

/* The window background: a colour with the logo centred on it. This is what
   `windowBackground` should have pointed at all along. */
fs.writeFileSync(
  write(`${RES}/drawable/splashscreen.xml`),
  `<?xml version="1.0" encoding="utf-8"?>
<layer-list xmlns:android="http://schemas.android.com/apk/res/android">
  <item android:drawable="@color/splashscreen_background"/>
  <item>
    <bitmap android:gravity="center" android:src="@drawable/splashscreen_logo"/>
  </item>
</layer-list>
`,
);
made(`${RES}/drawable/splashscreen.xml`);

/* The misnamed copy: it was this layer-list under the adaptive-icon's name, and
   nothing referenced it. Removing it also frees the name for @color. */
const stale = `${RES}/drawable/ic_launcher_background.xml`;
if (fs.existsSync(stale)) {
  fs.rmSync(stale);
  console.log(`  removed ${stale.replace(RES + '/', '')} (was the splash layer-list under the wrong name)`);
}

fs.writeFileSync(
  write(`${RES}/values/colors.xml`),
  `<resources>
  <!-- The launch ground. Was #FFFFFF, which flashed white before the first
       frame of a near-black launch screen. Mirrors light.launch. -->
  <color name="splashscreen_background">${SPLASH_BG_LIGHT}</color>
  <color name="ic_launcher_background">${ICON_BG}</color>
  <color name="colorPrimary">#14406E</color>
</resources>
`,
);
made(`${RES}/values/colors.xml`);

fs.writeFileSync(
  write(`${RES}/values-night/colors.xml`),
  `<resources>
  <!-- Mirrors dark.launch, so the native splash hands off to the app's own
       launch screen without a step in dark mode. -->
  <color name="splashscreen_background">${SPLASH_BG_DARK}</color>
</resources>
`,
);
made(`${RES}/values-night/colors.xml`);

/* Point the theme at the layer-list instead of the bare bitmap. */
const stylesPath = `${RES}/values/styles.xml`;
let styles = fs.readFileSync(stylesPath, 'utf8');
const from = '<item name="android:windowBackground">@drawable/splashscreen_logo</item>';
const to = '<item name="android:windowBackground">@drawable/splashscreen</item>';
if (styles.includes(from)) {
  fs.writeFileSync(stylesPath, styles.replace(from, to));
  made(stylesPath);
} else if (styles.includes(to)) {
  console.log('  styles.xml already points at @drawable/splashscreen');
} else {
  throw new Error('styles.xml: windowBackground not in either expected form');
}

console.log(`\n${count} native resources written.`);
