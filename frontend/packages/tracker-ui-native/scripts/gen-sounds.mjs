/**
 * Tiny PCM WAVs for tracker cues. Run from repo: node packages/tracker-ui-native/scripts/gen-sounds.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SR = 22050;
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "assets", "sounds");
fs.mkdirSync(dir, { recursive: true });

function env(t, a, b) {
  if (t < a) return t / a;
  if (t > b) return Math.max(0, 1 - (t - b) / (1 - b));
  return 1;
}

function tone(freq, dur, { vol = 0.45, attack = 0.01, release = 0.18, slide = 0 } = {}) {
  const n = Math.floor(SR * dur);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / n;
    const f = freq + slide * t;
    out[i] = Math.sin((2 * Math.PI * f * i) / SR) * vol * env(t, attack, 1 - release);
  }
  return out;
}

function noise(dur, vol = 0.12) {
  const n = Math.floor(SR * dur);
  const out = new Float64Array(n);
  let s = 0;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    s = s * 0.7 + (Math.random() * 2 - 1) * 0.3;
    out[i] = s * vol * env(t, 0.005, 0.55);
  }
  return out;
}

function mix(...parts) {
  const n = Math.max(...parts.map((p) => p.offset + p.samples.length));
  const out = new Float64Array(n);
  for (const p of parts) {
    for (let i = 0; i < p.samples.length; i++) out[p.offset + i] += p.samples[i];
  }
  return out;
}

function writeWav(name, samples) {
  const n = samples.length;
  const buf = Buffer.alloc(44 + n * 2);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + n * 2, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20);
  buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(SR, 24);
  buf.writeUInt32LE(SR * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(s * 32767), 44 + i * 2);
  }
  fs.writeFileSync(path.join(dir, name), buf);
}

const at = (sec, samples) => ({ offset: Math.floor(sec * SR), samples });

writeWav("tick.wav", tone(880, 0.09, { vol: 0.35, attack: 0.005, release: 0.45 }));
writeWav(
  "drop.wav",
  mix(at(0, tone(740, 0.12, { vol: 0.28, attack: 0.002, release: 0.5, slide: -220 })), at(0.04, tone(420, 0.14, { vol: 0.18, release: 0.55 }))),
);
writeWav(
  "page.wav",
  mix(at(0, noise(0.11, 0.16)), at(0, tone(1900, 0.07, { vol: 0.08, attack: 0.001, release: 0.7 }))),
);
writeWav(
  "complete.wav",
  mix(
    at(0, tone(523.25, 0.16, { vol: 0.32, release: 0.4 })),
    at(0.09, tone(659.25, 0.18, { vol: 0.34, release: 0.4 })),
    at(0.18, tone(783.99, 0.28, { vol: 0.38, release: 0.45 })),
  ),
);
writeWav(
  "goal.wav",
  mix(
    at(0, tone(392, 0.18, { vol: 0.28 })),
    at(0.12, tone(523.25, 0.2, { vol: 0.32 })),
    at(0.24, tone(659.25, 0.22, { vol: 0.34 })),
    at(0.36, tone(783.99, 0.38, { vol: 0.4, release: 0.5 })),
  ),
);
writeWav(
  "streak.wav",
  mix(at(0, tone(330, 0.22, { vol: 0.28, slide: 80 })), at(0.1, tone(494, 0.28, { vol: 0.3, slide: 40 })), at(0.22, tone(660, 0.36, { vol: 0.34 }))),
);

console.log("wrote", fs.readdirSync(dir).join(", "));
