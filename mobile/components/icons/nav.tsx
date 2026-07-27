/**
 * Tab bar icons.
 *
 * These five are seen more than anything else in the app, so they carry the set's
 * character. Each one is drawn so its SILHOUETTE is unmistakable at 20px — the size
 * it actually renders at — rather than relying on interior detail that disappears.
 *
 * Every glyph here breaks symmetry deliberately (see factory.tsx, rule 2). Read them
 * side by side and each leans: the shopfront's awning is heavier left, Explore's
 * needle points north-east, Create's cross sits inside an off-centre aperture,
 * Messages' tail hangs left, Profile's shoulders rise to the right.
 */

import { Circle, Hair, Mass, Path, Shell, makeIcon } from "./factory";

/**
 * Home — a shopfront, not a house.
 *
 * The generic house roof says "residence", which is wrong for a network of traders:
 * the first thing these users think of as "my place" is their shop. A stepped awning
 * over a counter reads as commerce at a glance and, usefully, is asymmetric by
 * nature — the awning overhangs to the left, so the glyph has a direction.
 */
export const HomeShop = makeIcon("HomeShop", ({ color, filled, hair }) => (
  <>
    {/* Awning — the mass. Overhangs left, which is what breaks the symmetry. */}
    <Path
      d="M2.6 7.4 L5.2 3.8 H19.4 L21.4 7.4 Z"
      fill={color}
      opacity={filled ? 1 : 0.92}
    />
    {/* Shopfront body */}
    {filled ? (
      <Mass x={4} y={7.4} w={16} h={12.8} r={2.2} color={color} opacity={0.9} />
    ) : (
      <Shell d="M4.4 7.4 V17.8 a2.4 2.4 0 0 0 2.4 2.4 H17.2 a2.4 2.4 0 0 0 2.4 -2.4 V7.4" color={color} hair={hair} filled={false} />
    )}
    {/* Shutter slats — hairline craft, and the counter line. */}
    <Hair d="M8 11.2 V16.4 M12 11.2 V16.4 M16 11.2 V16.4" color={color} hair={hair} />
    <Hair d="M4.4 11.2 H19.6" color={color} hair={hair} opacity={0.6} />
  </>
));

/**
 * Explore — a compass needle, weighted north-east.
 *
 * Kept as a needle rather than a magnifying glass so it cannot be confused with
 * Search, which lives in the header two centimetres away. The needle is a single
 * solid kite so it still reads when the ring is dropped at small sizes.
 */
export const ExploreNeedle = makeIcon("ExploreNeedle", ({ color, filled, hair }) => (
  <>
    <Circle
      cx={12}
      cy={12}
      r={9.2}
      stroke={color}
      strokeWidth={hair * 1.35}
      fill={filled ? color : "none"}
      fillOpacity={filled ? 0.14 : 0}
    />
    {/* Needle: long arm north-east, short tail south-west. Never balanced. */}
    <Path d="M16.6 7.4 L10.9 10.6 L13.4 13.1 Z" fill={color} />
    <Path d="M7.4 16.6 L13.4 13.1 L10.9 10.6 Z" fill={color} opacity={0.45} />
  </>
));

/**
 * Create — an aperture, not a plus in a circle.
 *
 * This is the primary action, so it is the one glyph allowed extra weight: a thick
 * ring with a gap at the top-right, which both breaks symmetry and reads as "open".
 * The cross inside is short-armed so the mark stays dense at 20px.
 */
export const CreateAperture = makeIcon("CreateAperture", ({ color, filled, hair }) => (
  <>
    <Path
      d="M12 2.9 a9.1 9.1 0 1 0 8.1 5"
      stroke={color}
      strokeWidth={hair * 1.9}
      strokeLinecap="round"
      fill={filled ? color : "none"}
      fillOpacity={filled ? 0.16 : 0}
    />
    <Path
      d="M12 8.2 V15.8 M8.2 12 H15.8"
      stroke={color}
      strokeWidth={hair * 1.9}
      strokeLinecap="round"
    />
  </>
));

/**
 * Messages — a quotation slip, not a speech bubble.
 *
 * On this platform a conversation almost always carries a number: a price, a
 * quantity, a lead time. The slip with a torn edge and two ruled lines says
 * "business correspondence" where a rounded bubble says "chat app". Tail hangs left.
 */
export const MessagesSlip = makeIcon("MessagesSlip", ({ color, filled, hair }) => (
  <>
    {filled ? (
      <Path
        d="M4 5.6 a2.4 2.4 0 0 1 2.4 -2.4 H17.6 A2.4 2.4 0 0 1 20 5.6 V14.6 a2.4 2.4 0 0 1 -2.4 2.4 H9.6 L5.2 20.6 V17 A2.4 2.4 0 0 1 4 14.6 Z"
        fill={color}
      />
    ) : (
      <Shell
        d="M4 5.6 a2.4 2.4 0 0 1 2.4 -2.4 H17.6 A2.4 2.4 0 0 1 20 5.6 V14.6 a2.4 2.4 0 0 1 -2.4 2.4 H9.6 L5.2 20.6 V17 A2.4 2.4 0 0 1 4 14.6 Z"
        color={color}
        hair={hair}
        filled={false}
      />
    )}
    {/* Ruled lines — one short, one long. Asymmetric on purpose. */}
    <Hair
      d="M7.6 8.4 H16.4 M7.6 12 H12.8"
      color={color}
      hair={hair}
      opacity={filled ? 0.55 : 0.42}
    />
  </>
));

/**
 * Profile — shoulders that rise to the right.
 *
 * A centred head-and-shoulders is the single most generic mark in any icon set. The
 * fix is small and does the whole job: the shoulder line is a rising asymmetric arc,
 * so the figure reads as leaning forward rather than posing for a passport photo.
 */
export const ProfileFigure = makeIcon("ProfileFigure", ({ color, filled, hair }) => (
  <>
    <Circle cx={11.4} cy={8} r={3.9} fill={filled ? color : "none"} stroke={color} strokeWidth={hair * 1.35} />
    {filled ? (
      <Path d="M4.2 20.4 c0.6 -4.3 3.7 -6.6 7.4 -6.6 c3.9 0 6.9 2.2 8.2 5.3 a1.4 1.4 0 0 1 -1.3 1.9 Z" fill={color} />
    ) : (
      <Path
        d="M4.6 20 c0.5 -4 3.5 -6.2 7 -6.2 c3.7 0 6.6 2.1 7.8 5"
        stroke={color}
        strokeWidth={hair * 1.35}
        strokeLinecap="round"
        fill="none"
      />
    )}
  </>
));

/**
 * Create, for the raised FAB.
 *
 * CreateAperture's ring is correct in the tab strip and wrong inside the FAB,
 * where it would be a ring drawn inside another ring. A plain plus is the right
 * shape here but the wrong finish — it is the most system-default mark there is —
 * so the arms are unequal: the vertical runs longer and heavier than the
 * horizontal, which gives even this the set's asymmetry.
 */
export const CreateNib = makeIcon("CreateNib", ({ color, hair }) => (
  <>
    <Path
      d="M12 4.6 V19.4"
      stroke={color}
      strokeWidth={hair * 2.1}
      strokeLinecap="round"
    />
    <Path
      d="M5.4 12 H18.6"
      stroke={color}
      strokeWidth={hair * 1.75}
      strokeLinecap="round"
    />
  </>
));
