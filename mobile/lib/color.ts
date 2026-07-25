/**
 * Color math for theme-derived shades.
 *
 * Anything that needs a *variant* of a palette color (gradient end stop, press
 * state, tinted shadow) must derive it here rather than hardcoding a second hex.
 * The admin brand color (system_settings.mobile_app → branding.primaryColor)
 * overrides `colors.blue` at runtime, so a hardcoded partner hex silently
 * desyncs the moment a brand is published.
 */

type Rgb = { r: number; g: number; b: number };

function parse(color: string): Rgb | null {
  const c = color.trim();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(c);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split("").map((ch) => ch + ch).join("");
    const n = parseInt(h, 16);
    return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
  }
  const rgb = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(c);
  if (rgb) {
    return { r: +rgb[1], g: +rgb[2], b: +rgb[3] };
  }
  return null;
}

const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));

const toHex = ({ r, g, b }: Rgb) =>
  `#${[r, g, b].map((n) => clamp(n).toString(16).padStart(2, "0")).join("")}`;

/**
 * Shift a color toward black (amount < 0) or white (amount > 0).
 * `amount` is a ratio: -0.15 = 15% darker, 0.2 = 20% lighter.
 * Non-parseable colors pass through untouched.
 */
export function shade(color: string, amount: number): string {
  const c = parse(color);
  if (!c) return color;
  const target = amount < 0 ? 0 : 255;
  const t = Math.abs(amount);
  return toHex({
    r: c.r + (target - c.r) * t,
    g: c.g + (target - c.g) * t,
    b: c.b + (target - c.b) * t,
  });
}

/** Same color at a given alpha — for tinted shadows, soft fills, veils. */
export function alpha(color: string, a: number): string {
  const c = parse(color);
  if (!c) return color;
  return `rgba(${clamp(c.r)},${clamp(c.g)},${clamp(c.b)},${a})`;
}

/** Blend two colors; `t` 0 → a, 1 → b. */
export function mix(a: string, b: string, t: number): string {
  const ca = parse(a);
  const cb = parse(b);
  if (!ca || !cb) return a;
  return toHex({
    r: ca.r + (cb.r - ca.r) * t,
    g: ca.g + (cb.g - ca.g) * t,
    b: ca.b + (cb.b - ca.b) * t,
  });
}

/**
 * Relative luminance (WCAG). Used to pick readable ink on an arbitrary fill —
 * a custom brand color may be light enough that white label text fails contrast.
 */
export function luminance(color: string): number {
  const c = parse(color);
  if (!c) return 0;
  const ch = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(c.r) + 0.7152 * ch(c.g) + 0.0722 * ch(c.b);
}

/** WCAG contrast ratio between two colors (1–21). */
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

/**
 * Readable label color for text sitting on `bg`. Prefers white, falls back to
 * near-black when white would drop below the 4.5:1 body-text threshold.
 */
export function onColor(bg: string): string {
  return contrast("#FFFFFF", bg) >= 4.5 ? "#FFFFFF" : "#0A0A0B";
}

/**
 * Two-stop gradient derived from one palette color — the app's standard CTA
 * fill. Slightly lighter at the start, deeper at the end, so it reads as a
 * single lit surface regardless of which brand color is published.
 */
export function gradientFor(color: string): [string, string] {
  return [shade(color, 0.08), shade(color, -0.16)];
}
