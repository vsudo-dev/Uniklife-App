/**
 * The coloured face of a community — one implementation, two callers.
 *
 * No community has an image, and a grid of grey placeholders is exactly the
 * "plain and old" look. Each community takes a hue from a stable hash of its
 * name — Hyderabad is always the same teal, Tirupati the same violet — with
 * a two-letter monogram. It reads as designed, it survives a real cover
 * being uploaded later (the image simply replaces the gradient), and it costs
 * nothing. The hub tiles and the club header both read from here so a club is
 * the same colour on the list and on its own page.
 */

/** A stable hue for a name, so the same community is always the same colour. */
export function hueOf(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  return h % 360;
}

export function tileColors(name: string, isDark: boolean): [string, string] {
  const h = hueOf(name);
  return isDark
    ? [`hsl(${h}, 42%, 34%)`, `hsl(${(h + 28) % 360}, 48%, 22%)`]
    : [`hsl(${h}, 58%, 52%)`, `hsl(${(h + 28) % 360}, 62%, 38%)`];
}

export function monogram(name: string): string {
  const words = name.replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "•";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
