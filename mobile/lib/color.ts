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
 * The same colour, lightened until it can actually be read on `bg`.
 *
 * Exists because the admin-published brand colour is applied over the palette in
 * both themes. The published value is chosen against a white page — #14406E, say
 * — and on the dark ground that measures 1.51:1, so every brand-coloured chip,
 * handle and badge in dark mode became almost invisible. The palette could not
 * defend itself: the override happens after it.
 *
 * The admin's hue is kept; only lightness moves, and only as far as it must. A
 * colour that already passes is returned untouched, so light mode is unaffected.
 */
export function readableOn(color: string, bg: string, min = 4.5): string {
  if (contrast(color, bg) >= min) return color;

  const rgb = parse(color);
  if (!rgb) return onColor(bg);

  const [h, s0, l0] = toHsl(rgb);

  /* Climb lightness, not whiteness.
     Mixing toward white would reach the same contrast but arrive grey — the
     published navy came out #6F8AA7 that way. Holding the hue and lifting only
     L keeps it a blue. S is nudged up as L climbs because a colour lightened at
     constant saturation reads flatter than it started. */
  for (let l = l0; l <= 0.94; l += 0.02) {
    // A greyscale brand colour has no hue to preserve; boosting saturation
    // there would invent one (black came out dusty red at hue 0).
    const boost = s0 === 0 ? 0 : Math.min(1, s0 + (l - l0) * 0.35);
    const candidate = fromHsl(h, boost, l);
    if (contrast(candidate, bg) >= min) return candidate;
  }

  // Nothing readable even at near-white: fall back to the ink the surface
  // already guarantees rather than returning something that fails.
  return onColor(bg);
}

/** sRGB → HSL, h in turns [0,1). */
function toHsl({ r, g, b }: Rgb): [number, number, number] {
  const R = r / 255, G = g / 255, B = b / 255;
  const max = Math.max(R, G, B), min = Math.min(R, G, B);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === R) h = ((G - B) / d) % 6;
  else if (max === G) h = (B - R) / d + 2;
  else h = (R - G) / d + 4;
  return [(((h * 60) + 360) % 360) / 360, s, l];
}

/** HSL → hex. */
function fromHsl(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h * 6;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  const [r1, g1, b1] =
    hp < 1 ? [c, x, 0] :
    hp < 2 ? [x, c, 0] :
    hp < 3 ? [0, c, x] :
    hp < 4 ? [0, x, c] :
    hp < 5 ? [x, 0, c] : [c, 0, x];
  const m = l - c / 2;
  return toHex({ r: (r1 + m) * 255, g: (g1 + m) * 255, b: (b1 + m) * 255 });
}

/**
 * Two-stop gradient derived from one palette color — THE app's brand fill
 * (primary buttons, active chips, hero cards; premium.tsx BrandFill and
 * useVivid("blue") return the same pair). Low contrast between stops: reads
 * as a solid brand colour with a light top-left sheen, never a heavy
 * dark-navy ramp. Do not hand-roll navy gradients — call this.
 */
export function gradientFor(color: string): [string, string] {
  return [shade(color, 0.1), shade(color, -0.04)];
}
