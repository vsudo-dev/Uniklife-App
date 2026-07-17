/* ---------------------------------------------------------------------------
   Soft toast chime — Web Audio only (no asset files).
   Quiet, short, premium — inspired by tasteful system / LinkedIn cues.
--------------------------------------------------------------------------- */

let ctx: AudioContext | null = null;
let lastPlay = 0;

function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  try {
    const AC =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    if (!ctx) ctx = new AC();
    return ctx;
  } catch {
    return null;
  }
}

/** Soft two-tone “pop” — volume stays low so it never feels spammy. */
export function playToastSound(tone: "success" | "info" | "ai" | "danger" = "info") {
  if (typeof window === "undefined") return;
  // Prefer-reduced-motion / explicit mute via localStorage
  try {
    if (window.localStorage.getItem("ub-toast-sound") === "off") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  } catch {
    /* ignore */
  }

  const now = performance.now();
  // Debounce rapid toast storms
  if (now - lastPlay < 120) return;
  lastPlay = now;

  const audio = getCtx();
  if (!audio) return;

  void audio.resume().then(() => {
    const t0 = audio.currentTime + 0.01;
    const master = audio.createGain();
    master.gain.setValueAtTime(0.0001, t0);
    // Peak ~0.07 — soft, not arcade
    const peak =
      tone === "danger" ? 0.055 : tone === "success" ? 0.065 : tone === "ai" ? 0.06 : 0.05;
    master.gain.exponentialRampToValueAtTime(peak, t0 + 0.018);
    master.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.28);
    master.connect(audio.destination);

    // Frequency pairs by tone (pleasant, not harsh)
    const pairs: Record<string, [number, number]> = {
      success: [523.25, 659.25], // C5 → E5
      info: [440, 554.37], // A4 → C#5
      ai: [493.88, 739.99], // B4 → F#5
      danger: [392, 311.13], // G4 → Eb4 (soft warning)
    };
    const [f1, f2] = pairs[tone] ?? pairs.info;

    const o1 = audio.createOscillator();
    o1.type = "sine";
    o1.frequency.setValueAtTime(f1, t0);
    o1.frequency.exponentialRampToValueAtTime(f2, t0 + 0.08);
    const g1 = audio.createGain();
    g1.gain.setValueAtTime(1, t0);
    g1.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
    o1.connect(g1);
    g1.connect(master);
    o1.start(t0);
    o1.stop(t0 + 0.25);

    // Quiet harmonic for polish
    const o2 = audio.createOscillator();
    o2.type = "triangle";
    o2.frequency.setValueAtTime(f2 * 1.5, t0 + 0.02);
    const g2 = audio.createGain();
    g2.gain.setValueAtTime(0.18, t0 + 0.02);
    g2.gain.exponentialRampToValueAtTime(0.001, t0 + 0.18);
    o2.connect(g2);
    g2.connect(master);
    o2.start(t0 + 0.02);
    o2.stop(t0 + 0.2);
  }).catch(() => {
    /* autoplay policy — silent until a user gesture unlocks AudioContext */
  });
}

export function setToastSoundEnabled(on: boolean) {
  try {
    window.localStorage.setItem("ub-toast-sound", on ? "on" : "off");
  } catch {
    /* ignore */
  }
}

export function isToastSoundEnabled(): boolean {
  try {
    return window.localStorage.getItem("ub-toast-sound") !== "off";
  } catch {
    return true;
  }
}

/** Call once after first user gesture so subsequent toasts can chime. */
export function unlockToastAudio() {
  const audio = getCtx();
  if (!audio) return;
  void audio.resume().catch(() => {});
}

let unlockBound = false;
export function bindToastAudioUnlock() {
  if (typeof window === "undefined" || unlockBound) return;
  unlockBound = true;
  const once = () => {
    unlockToastAudio();
    window.removeEventListener("pointerdown", once);
    window.removeEventListener("keydown", once);
  };
  window.addEventListener("pointerdown", once, { passive: true });
  window.addEventListener("keydown", once);
}
