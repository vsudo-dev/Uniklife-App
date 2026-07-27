/**
 * Unikbiz icon system — the factory.
 *
 * WHY THIS EXISTS
 *
 * The app drew its chrome from two general-purpose sets (Ionicons and reicon).
 * Both are good system sets and both are the problem: every glyph in them carries
 * the same visual density, so "Trending" weighs exactly as much as "Clock", and a
 * screen full of them reads as a wireframe rather than a product. That is what
 * "static" means here — not that the icons are badly drawn, but that none of them
 * is drawn FOR this app.
 *
 * THE DESIGN LANGUAGE
 *
 * Three rules, applied to every icon in this directory:
 *
 * 1. Weighted duotone. Each glyph is a solid MASS plus HAIRLINE detail. The mass
 *    carries the silhouette, which is the only thing that survives at 20px in a tab
 *    bar; the hairline carries the craft you notice at 40px in a header. A single
 *    uniform stroke can do one or the other, never both.
 *
 * 2. No left-right symmetry. Every glyph puts its weight on one side. Symmetry is
 *    what makes system sets feel inert — a centred, balanced mark has no implied
 *    direction, so a wall of them sits dead on the screen. An axis reads as motion
 *    even when nothing is animating.
 *
 * 3. Business vernacular over abstraction. The metaphors come from the world these
 *    users actually work in — ledgers, stamps, crates, tags, quotation pads — not
 *    from the generic social-app vocabulary of hearts and bells.
 *
 * DROP-IN BY DESIGN
 *
 * Props are identical to ReiconProps, which the tab bar, the feed filters and the
 * glass header already consume. Swapping a set is therefore an import change, not a
 * refactor of 486 call sites — and a screen can be migrated on its own without the
 * rest of the app going inconsistent mid-way.
 */

import type { ComponentType } from "react";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";
import type { ReiconProps } from "@/components/ui/tint-icon";

/** Opacity for the hairline layer. Detail should never compete with the mass. */
export const HAIR = 0.42;

/** Everything is drawn on this grid. A mixed grid is why icon sets drift. */
export const GRID = 24;

export type IconRender = (p: {
  color: string;
  filled: boolean;
  /** Hairline stroke width, already scaled to the requested size. */
  hair: number;
}) => React.ReactNode;

/**
 * Wrap drawing instructions into a ReiconProps-compatible component.
 *
 * Stroke width is derived from size rather than fixed: a 1.5px hairline that looks
 * right at 24px turns into mush at 16px and looks anaemic at 40px. Scaling keeps the
 * optical weight constant, which is the thing that actually makes a set look
 * professionally drawn across contexts.
 */
export function makeIcon(name: string, render: IconRender): ComponentType<ReiconProps> {
  function Icon({ size = 24, color = "#000", weight = "Outline", strokeWidth }: ReiconProps) {
    const hair = strokeWidth ?? Math.max(1.1, (size / GRID) * 1.6);
    return (
      <Svg width={size} height={size} viewBox={`0 0 ${GRID} ${GRID}`} fill="none">
        {render({ color, filled: weight === "Filled", hair })}
      </Svg>
    );
  }
  Icon.displayName = `UbIcon(${name})`;
  return Icon;
}

/* ------------------------------- primitives -------------------------------
 * Geometry is composed from these rather than hand-authored bezier path strings.
 * A path string is unreviewable — nobody can tell a correct curve from a typo by
 * reading it — whereas a rounded rect with named coordinates can be checked, and
 * nudged later without re-solving the whole outline.
 * ------------------------------------------------------------------------- */

/** Solid mass. The part that carries the silhouette. */
export function Mass({
  x,
  y,
  w,
  h,
  r = 2,
  color,
  opacity = 1,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  r?: number;
  color: string;
  opacity?: number;
}) {
  return <Rect x={x} y={y} width={w} height={h} rx={r} fill={color} opacity={opacity} />;
}

/** Hairline detail. Never full opacity — see rule 1. */
export function Hair({
  d,
  color,
  hair,
  opacity = HAIR,
}: {
  d: string;
  color: string;
  hair: number;
  opacity?: number;
}) {
  return (
    <Path
      d={d}
      stroke={color}
      strokeWidth={hair}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={opacity}
      fill="none"
    />
  );
}

/** Outlined shell, used when an icon reads better hollow than solid. */
export function Shell({
  d,
  color,
  hair,
  filled,
}: {
  d: string;
  color: string;
  hair: number;
  filled: boolean;
}) {
  return (
    <Path
      d={d}
      stroke={color}
      strokeWidth={hair * 1.35}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill={filled ? color : "none"}
      fillOpacity={filled ? 1 : 0}
    />
  );
}

export { Circle, G, Path, Rect };
