/**
 * The one verified mark.
 *
 * WHAT WAS WRONG
 *
 * There were four different treatments of "this identity is verified", depending on
 * which screen you were looking at:
 *
 *   directory cards      the literal TEXT character " ✓" appended to the name string,
 *                        so it inherited the name's colour and weight and rendered as
 *                        a plain black tick — the flattest of the four
 *   profile / business   Ionicons "checkmark-circle" in brand blue
 *   messages            reicon CheckCircle, Filled
 *   video reels          Ionicons "checkmark-circle" in a hardcoded #5BB8FF
 *
 * Four marks for one fact is why it reads as an afterthought. A verified badge is a
 * trust signal on a platform where trust is the product, so it has to be identical
 * everywhere or it means nothing.
 *
 * WHY THIS GLYPH
 *
 * reicon's purpose-built `Verified` — a scalloped seal, 54 curve segments — rather
 * than a circle with a tick in it. A circle-check is the same shape this app uses for
 * "done", "saved", "selected" and "lesson complete"; reusing it for identity makes a
 * claim about a business look like a success toast. The seal is a distinct shape that
 * only ever means one thing.
 *
 * Green is deliberately NOT used here. Green circle-checks elsewhere in the app mean
 * an action succeeded; blue means an identity was checked. Keeping those apart matters
 * more than any single icon choice.
 */

import Verified from "reicon-react-native/icons/Verified";
import { useTheme } from "@/providers/theme-provider";

export function VerifiedBadge({
  size = 15,
  /** Override only where the surface forces it — e.g. white-on-video. */
  color,
}: {
  size?: number;
  color?: string;
}) {
  const { colors } = useTheme();
  return <Verified size={size} color={color ?? (colors.blue as string)} weight="Filled" />;
}
