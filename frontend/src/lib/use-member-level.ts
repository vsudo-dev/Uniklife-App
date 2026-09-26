"use client";

/**
 * The signed-in member's level, for every surface that gates on it.
 *
 * One hook rather than `profile?.uniklifeJourney` scattered through the tree,
 * because the fallback matters: a member whose profile has not loaded yet is
 * not a member of no level, and treating them as one would flash gated content
 * shut and then open again on hydrate. `null` means "not known yet"; callers
 * that must decide use `memberLevelOrDefault`.
 *
 * Mirrors `mobile/lib/use-member-level.ts`.
 */

import { useStore } from "@/lib/store";
import { DEFAULT_LEVEL, type JourneyKey } from "@/lib/uniklife";

/** The current member's level, or null while the profile is still loading. */
export function useMemberLevel(): JourneyKey | null {
  return useStore((s) => s.userProfile?.uniklifeJourney ?? null);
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
