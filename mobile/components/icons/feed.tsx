/**
 * Feed filter and post-action icons.
 *
 * The filters sit in a row four abreast, which is the hardest test for an icon set:
 * at 15px, side by side, differing by one concept each. They are drawn to differ by
 * SILHOUETTE first — a spark, a pair, a breaking bar, a torn sheet — so the row is
 * scannable without reading the labels.
 */

import { Circle, Hair, Mass, Path, Shell, makeIcon } from "./factory";

/* ============================== feed filters ============================== */

/**
 * For You — an off-centre spark.
 *
 * Four-point sparkles are the default "AI / magic" mark everywhere right now. This
 * keeps the spark idea (it is genuinely the right metaphor for a ranked feed) but
 * makes it specific: one dominant four-point star pushed off-centre, with a small
 * satellite. Two unequal stars read as "selected for you"; one centred star reads as
 * a decoration.
 */
export const ForYouSpark = makeIcon("ForYouSpark", ({ color, filled, hair }) => (
  <>
    <Path
      d="M10 3.2 c0.9 3.6 1.9 4.6 5.5 5.5 c-3.6 0.9 -4.6 1.9 -5.5 5.5 c-0.9 -3.6 -1.9 -4.6 -5.5 -5.5 c3.6 -0.9 4.6 -1.9 5.5 -5.5 Z"
      fill={color}
      opacity={filled ? 1 : 0.9}
    />
    <Path
      d="M17.4 13.6 c0.5 2 1 2.5 3 3 c-2 0.5 -2.5 1 -3 3 c-0.5 -2 -1 -2.5 -3 -3 c2 -0.5 2.5 -1 3 -3 Z"
      fill={color}
      opacity={filled ? 0.7 : 0.45}
    />
  </>
));

/**
 * Following — two figures at different depths.
 *
 * The stock "two people" glyph draws them the same size, which reads as a group.
 * Here the front figure is solid and the one behind is a hairline at reduced
 * opacity: that is literally what following is — you, and the people you have
 * chosen to keep in view.
 */
export const FollowingPair = makeIcon("FollowingPair", ({ color, filled, hair }) => (
  <>
    {/* Behind — hairline, never solid. */}
    <Circle cx={16.4} cy={8.4} r={2.9} stroke={color} strokeWidth={hair} opacity={0.42} fill="none" />
    <Path
      d="M12.8 18.6 c0.6 -2.6 2 -4 3.9 -4 c2 0 3.5 1.5 4 3.4"
      stroke={color}
      strokeWidth={hair}
      strokeLinecap="round"
      opacity={0.42}
      fill="none"
    />
    {/* Front — the mass. */}
    <Circle cx={9.2} cy={8.6} r={3.6} fill={filled ? color : "none"} stroke={color} strokeWidth={hair * 1.35} />
    {filled ? (
      <Path d="M3 19.6 c0.5 -3.6 3 -5.6 6.2 -5.6 c3.2 0 5.7 2 6.2 5.6 Z" fill={color} />
    ) : (
      <Path
        d="M3.4 19.4 c0.5 -3.3 2.8 -5.2 5.8 -5.2 c3 0 5.3 1.9 5.8 5.2"
        stroke={color}
        strokeWidth={hair * 1.35}
        strokeLinecap="round"
        fill="none"
      />
    )}
  </>
));

/**
 * Trending — a bar that breaks its own frame.
 *
 * The default is an arrow over bars, which says "chart". That is not what trending
 * means to someone selling: it means something is running away from the pack. So the
 * tallest bar overshoots the baseline group and a detached arrowhead sits clear of
 * it, mid-flight. The gap between bar and arrowhead is the whole idea — momentum
 * that has left the container.
 */
export const TrendingBreak = makeIcon("TrendingBreak", ({ color, filled, hair }) => (
  <>
    {/* Baseline group — deliberately short, so the fourth bar reads as escaping. */}
    <Mass x={3} y={14.6} w={3.1} h={6.4} r={1.2} color={color} opacity={filled ? 0.55 : 0.4} />
    <Mass x={7.6} y={11.8} w={3.1} h={9.2} r={1.2} color={color} opacity={filled ? 0.75 : 0.6} />
    <Mass x={12.2} y={8.4} w={3.1} h={12.6} r={1.2} color={color} />
    {/* The breakout: a detached head, clear of the bars. */}
    <Path
      d="M17.6 9.6 L21 6.2"
      stroke={color}
      strokeWidth={hair * 1.6}
      strokeLinecap="round"
    />
    <Path d="M21.4 3.2 L21.4 8 L16.6 8 Z" fill={color} />
  </>
));

/**
 * Latest — a torn sheet, not a clock.
 *
 * A clock face means "time", which is the wrong idea: the filter does not sort by
 * duration, it shows what just landed. A stack with the top sheet offset and a torn
 * top edge is "fresh off the pad" — the gesture of pulling the newest slip off a
 * bill book, which is a motion these users make daily.
 */
export const LatestSheet = makeIcon("LatestSheet", ({ color, filled, hair }) => (
  <>
    {/* Sheets underneath, receding. */}
    <Mass x={6.6} y={6.4} w={13} h={15} r={2.2} color={color} opacity={0.22} />
    <Mass x={5.3} y={4.9} w={13} h={15} r={2.2} color={color} opacity={0.32} />
    {/* Top sheet — the mass, offset left. */}
    {filled ? (
      <Mass x={4} y={3.4} w={13} h={15} r={2.2} color={color} />
    ) : (
      <Shell d="M4 5.6 a2.2 2.2 0 0 1 2.2 -2.2 H14.8 A2.2 2.2 0 0 1 17 5.6 V16.2 a2.2 2.2 0 0 1 -2.2 2.2 H6.2 A2.2 2.2 0 0 1 4 16.2 Z" color={color} hair={hair} filled={false} />
    )}
    {/* Ruled lines, uneven. */}
    <Hair
      d="M6.8 8 H14.2 M6.8 11.2 H12.4 M6.8 14.4 H10.2"
      color={color}
      hair={hair}
      opacity={filled ? 0.55 : 0.42}
    />
  </>
));

/* ============================== post actions ============================== */

/**
 * Share — a folded plane, cut from one mass.
 *
 * The two defaults are the iOS box-and-up-arrow (which means "system share sheet",
 * not "send this to someone") and the three-dots-connected node graph (which means
 * "network topology"). A paper plane with a visible centre crease is unambiguous at
 * 18px, and the crease gives it the fold that stops it reading as a flat triangle.
 * Nose points north-east; the tail fin is the asymmetry.
 */
export const SharePlane = makeIcon("SharePlane", ({ color, filled, hair }) => (
  <>
    {/* Upper wing — the mass. */}
    <Path d="M21 3 L2.6 10.4 L9.8 13.2 Z" fill={color} opacity={filled ? 1 : 0.92} />
    {/* Lower wing, folded back — lighter, so the crease reads. */}
    <Path d="M21 3 L9.8 13.2 L12.6 20.6 Z" fill={color} opacity={filled ? 0.62 : 0.45} />
    {/* The crease itself. */}
    <Hair d="M21 3 L9.8 13.2" color={color} hair={hair} opacity={filled ? 0.9 : 0.7} />
  </>
));

/**
 * Comment — a reply slip with a return crease.
 *
 * Distinguished from Messages (also a slip) by the fold in the corner and the return
 * arrow: Messages is a place, Comment is an act. Tail sits right, opposite to
 * Messages, so the two never read as the same icon at a glance.
 */
export const CommentReply = makeIcon("CommentReply", ({ color, filled, hair }) => (
  <>
    {filled ? (
      <Path
        d="M3.6 6 a2.4 2.4 0 0 1 2.4 -2.4 H18 A2.4 2.4 0 0 1 20.4 6 V15 a2.4 2.4 0 0 1 -2.4 2.4 H14.4 L18.8 21 V17.4 H18"
        fill={color}
      />
    ) : null}
    <Shell
      d="M3.6 6 a2.4 2.4 0 0 1 2.4 -2.4 H18 A2.4 2.4 0 0 1 20.4 6 V15 a2.4 2.4 0 0 1 -2.4 2.4 H14.6 L18.6 21.2 V17.4"
      color={color}
      hair={hair}
      filled={false}
    />
    {/* Return arrow — the "act" half of the metaphor. */}
    <Hair d="M9.4 10.6 H14.6 M11.4 8.6 L9.4 10.6 L11.4 12.6" color={color} hair={hair} opacity={filled ? 0.8 : 0.5} />
  </>
));

/**
 * Bookmark — a ledger tab, notched left.
 *
 * A plain ribbon bookmark is symmetric; a ledger index tab is not. The left notch is
 * where a thumb goes, which is exactly the gesture the control performs.
 */
export const BookmarkTab = makeIcon("BookmarkTab", ({ color, filled, hair }) => (
  <>
    <Shell
      d="M5.6 3.6 H18.4 V20.4 L12 15.8 L5.6 20.4 Z"
      color={color}
      hair={hair}
      filled={filled}
    />
    <Hair d="M5.6 8.4 H9" color={color} hair={hair} opacity={filled ? 0.7 : 0.42} />
  </>
));

/**
 * Repost — a closed loop with unequal arms.
 *
 * The stock two-arrow recycle mark is rotationally symmetric, so it reads as "sync"
 * or "refresh" and users hesitate. Making the arms unequal — one long carry, one
 * short return — reads as passing something on rather than cycling it back.
 */
export const RepostLoop = makeIcon("RepostLoop", ({ color, filled, hair }) => (
  <>
    <Path
      d="M6.4 8.6 V15 a3 3 0 0 0 3 3 H17"
      stroke={color}
      strokeWidth={hair * 1.5}
      strokeLinecap="round"
      fill="none"
    />
    <Path d="M20.4 18 L15.6 20.8 L15.6 15.2 Z" fill={color} />
    <Path
      d="M17.6 15.4 V9 a3 3 0 0 0 -3 -3 H7"
      stroke={color}
      strokeWidth={hair * 1.5}
      strokeLinecap="round"
      fill="none"
      opacity={0.5}
    />
    <Path d="M3.6 6 L8.4 3.2 L8.4 8.8 Z" fill={color} opacity={0.5} />
  </>
));
