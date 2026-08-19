// @ts-check
const fs = require("fs");
const path = require("path");

/**
 * Synthesizes a clean, high-fidelity 44.1kHz 16-bit stereo launch chime WAV.
 * Chord: Rich ethereal open chord (Eb major 9 / Ab maj 9 with bell harmonics).
 */
function createLaunchChimeWav() {
  const sampleRate = 44100;
  const duration = 1.35; // seconds
  const numSamples = Math.floor(sampleRate * duration);
  const numChannels = 2;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const byteRate = sampleRate * blockAlign;
  const dataSize = numSamples * blockAlign;
  const buffer = Buffer.alloc(44 + dataSize);

  // RIFF Chunk Descriptor
  buffer.write("RIFF", 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write("WAVE", 8);

  // "fmt " Subchunk
  buffer.write("fmt ", 12);
  buffer.writeUInt32LE(16, 16); // Subchunk1Size for PCM
  buffer.writeUInt16LE(1, 20); // AudioFormat: 1 = PCM
  buffer.writeUInt16LE(numChannels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(byteRate, 28);
  buffer.writeUInt16LE(blockAlign, 32);
  buffer.writeUInt16LE(16, 34); // BitsPerSample

  // "data" Subchunk
  buffer.write("data", 36);
  buffer.writeUInt32LE(dataSize, 40);

  // Harmonic chord layers (Frequencies in Hz)
  // E-flat major 9th + celestial overtone shimmer
  const notes = [
    { freq: 311.13, gain: 0.22, decay: 1.2, pan: 0.0 }, // Eb4 (root)
    { freq: 466.16, gain: 0.18, decay: 1.1, pan: -0.2 }, // Bb4 (5th)
    { freq: 587.33, gain: 0.16, decay: 1.0, pan: 0.2 }, // D5 (major 7th)
    { freq: 622.25, gain: 0.15, decay: 0.95, pan: -0.3 }, // Eb5 (octave)
    { freq: 698.46, gain: 0.13, decay: 0.9, pan: 0.3 }, // F5 (9th)
    { freq: 932.33, gain: 0.08, decay: 0.75, pan: -0.4 }, // Bb5 (sparkle)
    { freq: 1244.5, gain: 0.05, decay: 0.6, pan: 0.4 }, // Eb6 (crystal overtone)
    { freq: 1760.0, gain: 0.03, decay: 0.45, pan: 0.0 }, // A6 (air sparkle)
  ];

  let offset = 44;
  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;

    // Fast soft attack (15ms) to eliminate any click/pop
    const attack = Math.min(1.0, t / 0.015);

    let left = 0;
    let right = 0;

    for (const note of notes) {
      // Exponential decay envelope
      const env = Math.exp(-t / (note.decay * 0.38)) * attack;
      
      // Subtle harmonic richness with 2nd partial
      const fundamental = Math.sin(2 * Math.PI * note.freq * t);
      const partial2 = Math.sin(2 * Math.PI * (note.freq * 2.002) * t) * 0.15;
      const sample = (fundamental + partial2) * note.gain * env;

      // Stereo panning
      const panL = (1 - note.pan) * 0.5;
      const panR = (1 + note.pan) * 0.5;

      left += sample * panL;
      right += sample * panR;
    }

    // Soft master limiter to prevent clipping and add warm tape-like saturation
    left = Math.tanh(left * 1.1) * 0.78;
    right = Math.tanh(right * 1.1) * 0.78;

    const intL = Math.max(-32768, Math.min(32767, Math.round(left * 32767)));
    const intR = Math.max(-32768, Math.min(32767, Math.round(right * 32767)));

    buffer.writeInt16LE(intL, offset);
    buffer.writeInt16LE(intR, offset + 2);
    offset += 4;
  }

  const outDir = path.join(__dirname, "..", "assets", "sounds");
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  const outPath = path.join(outDir, "launch-chime.wav");
  fs.writeFileSync(outPath, buffer);
  console.log("Successfully generated launch chime:", outPath, `(${buffer.length} bytes)`);
}

createLaunchChimeWav();
