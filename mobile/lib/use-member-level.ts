/**
 * The signed-in member's level, for every Expo surface that gates on it.
 *
 * One hook rather than reaching into the session row at each call site, because
 * the session carries the raw profile and every reader was otherwise casting it
 * by hand. `null` means "not known yet" — a member whose session has not
 * resolved is not a member of no level, and treating them as one would flash
 * gated content shut and then open again.
 *
 * Mirrors `src/lib/use-member-level.ts`.
 */

import { useSession } from "@/providers/session-provider";
import { DEFAULT_LEVEL, parseJourney, type JourneyKey } from "@/lib/uniklife";

/** The current member's level, or null while the session is still loading. */
export function useMemberLevel(): JourneyKey | null {
  const { me } = useSession();
  const raw = (me as unknown as { uniklife_journey?: string } | null)?.uniklife_journey;
  return parseJourney(raw) ?? null;
}

/**
 * The current member's level, falling back to BOSS.
 *
 * Use where a decision cannot wait — the database applies the same default, so
 * this never shows something the server would then refuse.
 */
export function useMemberLevelOrDefault(): JourneyKey {
  return useMemberLevel() ?? DEFAULT_LEVEL;
}
