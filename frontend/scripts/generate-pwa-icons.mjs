import sharp from "sharp";
import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";
import { fileURLToPath as __toPath } from "node:url";
// Paths below are relative to frontend/ — pin the cwd so this runs from anywhere.
process.chdir(__toPath(new URL("..", import.meta.url)));


const dir = "public/icons";
mkdirSync(dir, { recursive: true });

function brandSvg(size, { round = true, pad = false } = {}) {
  const r = round ? Math.round(size * 0.22) : 0;
  const stroke = Math.round(size * 0.094);
  const inset = pad ? size * 0.18 : size * 0.125;
  const w = size - inset * 2;
  const pathX = inset + w * 0.18;
  const pathY = inset + w * 0.08;
  const pathH = w * 0.72;
  const pathW = w * 0.64;
  // U path
  const d = `M ${pathX} ${pathY} v ${pathH * 0.55} a ${pathW / 2} ${pathW / 2} 0 0 0 ${pathW} 0 V ${pathY}`;

  return Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#1d4ed8"/>
      <stop offset="55%" stop-color="#2563eb"/>
      <stop offset="100%" stop-color="#7c3aed"/>
    </linearGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${r}" fill="url(#g)"/>
  <path d="${d}" fill="none" stroke="#ffffff" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`);
}

const sizes = [72, 96, 128, 144, 152, 180, 192, 384, 512];
for (const s of sizes) {
  await sharp(brandSvg(s)).png().toFile(join(dir, `icon-${s}.png`));
}
await sharp(brandSvg(180)).png().toFile(join(dir, "apple-touch-icon.png"));
await sharp(brandSvg(512, { round: false, pad: true })).png().toFile(join(dir, "maskable-512.png"));
writeFileSync(join(dir, "icon.svg"), brandSvg(512).toString("utf8"));
console.log("PWA icons written to public/icons/");

/* ---------------------------------------------------------------------------
   public/favicon.ico

   The page already declares PNG icons via <link rel="icon">, and Google does
   read those — but it also probes /favicon.ico directly, and that URL was
   returning 404. Browsers request it unprompted too, so the 404 was in every
   access log for no reason.

   An ICO is a small container: a 6-byte ICONDIR, one 16-byte ICONDIRENTRY per
   image, then the payloads. Since Vista a payload may be a PNG rather than a
   BMP, which every current browser reads and which keeps the file to a few KB
   instead of tens.

   48px is present because Google's favicon guidance asks for a square that is a
   multiple of 48. 32 and 16 are for browser tabs and bookmarks. */
const ICO_SIZES = [16, 32, 48];
const icoPngs = [];
for (const s of ICO_SIZES) {
  icoPngs.push(await sharp(brandSvg(s)).png({ compressionLevel: 9 }).toBuffer());
}

const icoHeader = Buffer.alloc(6);
icoHeader.writeUInt16LE(0, 0); // reserved
icoHeader.writeUInt16LE(1, 2); // 1 = icon
icoHeader.writeUInt16LE(icoPngs.length, 4);

let icoOffset = 6 + icoPngs.length * 16;
const icoEntries = icoPngs.map((buf, i) => {
  const size = ICO_SIZES[i];
  const e = Buffer.alloc(16);
  e.writeUInt8(size, 0); // width  — 0 would mean 256
  e.writeUInt8(size, 1); // height
  e.writeUInt8(0, 2); // palette entries (0 = no palette)
  e.writeUInt8(0, 3); // reserved
  e.writeUInt16LE(1, 4); // colour planes
  e.writeUInt16LE(32, 6); // bits per pixel
  e.writeUInt32LE(buf.length, 8);
  e.writeUInt32LE(icoOffset, 12);
  icoOffset += buf.length;
  return e;
});

writeFileSync("public/favicon.ico", Buffer.concat([icoHeader, ...icoEntries, ...icoPngs]));
console.log(`favicon.ico written to public/ (${ICO_SIZES.join(", ")}px)`);
