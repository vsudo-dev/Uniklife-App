import sharp from "sharp";
import { mkdirSync, writeFileSync } from "fs";
import { join } from "path";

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
