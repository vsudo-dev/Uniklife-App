/**
 * CSS boxShadow builder — the expo-native-ui skill bans legacy RN shadow*
 * and elevation styles in favour of the `boxShadow` style prop (works on both
 * platforms on the New Architecture, inset supported).
 */

/** "#14406E", 0.28 → "rgba(20, 64, 110,0.28)". Non-hex colors pass through. */
export function shadowColor(color: string, opacity = 1): string {
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!hex) return color;
  let h = hex[1];
  if (h.length === 3) h = h.split("").map((ch) => ch + ch).join("");
  const n = parseInt(h, 16);
  const r = (n >> 16) & 255;
  const g = (n >> 8) & 255;
  const b = n & 255;
  return `rgba(${r},${g},${b},${opacity})`;
}

/** Drop-in for {shadowOffset, shadowRadius, shadowColor, shadowOpacity, elevation}. */
export function shadow(
  offsetX: number,
  offsetY: number,
  radius: number,
  color: string,
  opacity = 1,
): string {
  return `${offsetX}px ${offsetY}px ${radius}px ${shadowColor(color, opacity)}`;
}
