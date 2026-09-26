/**
 * The Uniklife journey — five levels, in order.
 *
 * BOSS → UBM → MSGB → SIP → VKM. Since migration 0195 this is THE member level:
 * every member holds one, and it decides who sees a course, an event and a feed
 * post. It replaced the free/pro/max subscription tier, which gated things
 * nobody can buy any more.
 *
 * This module is the only place that ordering, naming and colour live on the
 * Expo side; `frontend/src/lib/uniklife.ts` mirrors it exactly, and
 * `uniklife_journey_rank()` mirrors it in Postgres. Three copies of an ordered
 * list is two too many to keep in anyone's head, so each one points at the
 * others.
 *
 * The palette ascends deliberately from cool to warm, so "further along" reads
 * as "hotter" at a glance, before anyone has read a single label.
 */

export type JourneyKey = "boss" | "ubm" | "msgb" | "sip" | "vkm";

export type JourneyStage = {
  key: JourneyKey;
  /** The code members actually say out loud. Always rendered uppercase. */
  code: string;
  /** Position, 1-based. Matches uniklife_journey_rank() in the database. */
  rank: number;
  color: string;
};

export const JOURNEY_STAGES: JourneyStage[] = [
  { key: "boss", code: "BOSS", rank: 1, color: "#64748B" },
  { key: "ubm", code: "UBM", rank: 2, color: "#14406E" },
  { key: "msgb", code: "MSGB", rank: 3, color: "#14406E" },
  { key: "sip", code: "SIP", rank: 4, color: "#8A6A1F" },
  { key: "vkm", code: "VKM", rank: 5, color: "#14406E" },
];

export const JOURNEY_KEYS = JOURNEY_STAGES.map((s) => s.key);
export const JOURNEY_COUNT = JOURNEY_STAGES.length;

/** Accepts a key, a code, or anything a spreadsheet might hold. Null when unknown. */
export function parseJourney(value: unknown): JourneyKey | null {
  if (typeof value !== "string") return null;
  const v = value.trim().toLowerCase();
  if (!v) return null;
  const hit = JOURNEY_STAGES.find((s) => s.key === v || s.code.toLowerCase() === v);
  return hit ? hit.key : null;
}

export function journeyStage(key: JourneyKey | null | undefined): JourneyStage | null {
  if (!key) return null;
  return JOURNEY_STAGES.find((s) => s.key === key) ?? null;
}

export function journeyRank(key: JourneyKey | null | undefined): number {
  return journeyStage(key)?.rank ?? 0;
}

/** The stage after this one, or null at the summit. */
export function nextStage(key: JourneyKey | null | undefined): JourneyStage | null {
  const rank = journeyRank(key);
  if (!rank || rank >= JOURNEY_COUNT) return null;
  return JOURNEY_STAGES[rank] ?? null;
}

/** Reached this stage or passed it. */
export function hasReached(current: JourneyKey | null | undefined, stage: JourneyKey): boolean {
  return journeyRank(current) >= journeyRank(stage);
}

/**
 * What a member's profile carries.
 *
 * `enrolled` is kept for the surfaces that still ask, but since 0195 made the
 * level mandatory it is true for every real member. Prefer `readMemberLevel`
 * in anything new.
 */
export type JourneyState = {
  enrolled: boolean;
  journey: JourneyKey | null;
};

/** Read the level off any row shape, tolerating snake or camel case. */
export function readJourneyState(row: Record<string, unknown> | null | undefined): JourneyState {
  if (!row) return { enrolled: false, journey: null };
  const journey = parseJourney(row.uniklife_journey ?? row.uniklifeJourney);
  // Every member holds a level; a row without one is a row we could not read,
  // not a member who opted out.
  return { enrolled: journey !== null, journey };
}

/* ==========================================================================
 * MEMBER LEVEL — mandatory since migration 0195
 *
 * Every member holds one of the five levels; there is no "not enrolled" state
 * any more. A row that somehow arrives without one reads as BOSS rather than
 * as nothing, so no caller has to carry a null case through a gate.
 * ======================================================================== */

/** What a member gets when nothing else is known. Matches the column default. */
export const DEFAULT_LEVEL: JourneyKey = "boss";

/** The member level on any profile-shaped row. Never null. */
export function readMemberLevel(row: Record<string, unknown> | null | undefined): JourneyKey {
  if (!row) return DEFAULT_LEVEL;
  return parseJourney(row.uniklife_journey ?? row.uniklifeJourney) ?? DEFAULT_LEVEL;
}

/* ==========================================================================
 * AUDIENCE — who a course, event or post is for
 *
 * `all` and `levels` are two columns rather than one array because "open to
 * everyone" and "restricted, but nobody has ticked a level yet" are different
 * facts. An empty array cannot tell them apart, and guessing either way is a
 * bug: guess open and a half-built course leaks; guess closed and a course
 * meant for everyone reaches nobody.
 *
 * Membership is EXACT, not a minimum. `{sip}` means SIP and only SIP — VKM
 * does not inherit it. This is the whole point of replacing the old plan
 * ladder: a stage is who someone is, not how much they paid, and a mentor
 * writing for SIP does not necessarily want VKM in the room.
 * ======================================================================== */

export type Audience = {
  all: boolean;
  levels: JourneyKey[];
};

export const OPEN_AUDIENCE: Audience = { all: true, levels: [] };

/** Read the pair off any row shape, tolerating snake or camel case. */
export function readAudience(row: Record<string, unknown> | null | undefined): Audience {
  if (!row) return OPEN_AUDIENCE;
  const rawAll = row.audience_all ?? row.audienceAll;
  const rawLevels = row.audience_levels ?? row.audienceLevels;
  const levels = Array.isArray(rawLevels)
    ? (rawLevels.map(parseJourney).filter(Boolean) as JourneyKey[])
    : [];
  // Absent reads as open — the column default, and the safe reading for every
  // row that existed before audiences did.
  return { all: rawAll !== false, levels };
}

/** Serialise back to the two columns. */
export function writeAudience(audience: Audience): {
  audience_all: boolean;
  audience_levels: JourneyKey[];
} {
  return {
    audience_all: audience.all !== false,
    audience_levels: audience.all !== false ? [] : dedupeLevels(audience.levels),
  };
}

/** In stage order, without repeats — so the stored array always reads the same. */
export function dedupeLevels(levels: JourneyKey[] | null | undefined): JourneyKey[] {
  if (!levels?.length) return [];
  const set = new Set(levels);
  return JOURNEY_STAGES.filter((s) => set.has(s.key)).map((s) => s.key);
}

/**
 * Does a member of this level pass this audience?
 *
 * Mirrors `audience_allows()` in Postgres exactly. Keep the two in step: the
 * database is the enforcement and this is the visibility, and if they disagree
 * a member sees a course they cannot enrol in.
 */
export function audienceAllows(
  audience: Audience | null | undefined,
  level: JourneyKey | null | undefined,
): boolean {
  const a = audience ?? OPEN_AUDIENCE;
  if (a.all !== false) return true;
  if (!level) return false;
  if (!a.levels.length) return false;
  return a.levels.includes(level);
}

/** Convenience for the common case: read both off their rows and compare. */
export function rowAllowsMember(
  row: Record<string, unknown> | null | undefined,
  level: JourneyKey | null | undefined,
): boolean {
  return audienceAllows(readAudience(row), level);
}

/**
 * Every level from this one up to VKM.
 *
 * The stored shape stays an exact set — this is an editing convenience, not a
 * second kind of audience. "UBM and above" is far and away the most common
 * intent ("open it to everyone from UBM up"), and ticking four boxes by hand
 * invites the mistake of missing one: a course meant for UBM upwards that
 * silently skips SIP is not a visible bug until a member complains.
 */
export function levelsFromBase(base: JourneyKey): JourneyKey[] {
  const rank = journeyRank(base);
  return JOURNEY_STAGES.filter((s) => s.rank >= rank).map((s) => s.key);
}

/**
 * If this set is exactly "some level and everything above it", which level.
 *
 * Null when the set has a gap (BOSS + SIP), is empty, or is a single level —
 * a single level reads as "SIP only", and calling that "SIP and above" would
 * put words in an admin's mouth.
 */
export function cumulativeBase(levels: JourneyKey[] | null | undefined): JourneyKey | null {
  const set = dedupeLevels(levels);
  if (set.length < 2) return null;
  const base = set[0];
  const expected = levelsFromBase(base);
  return expected.length === set.length && expected.every((k, i) => k === set[i]) ? base : null;
}

/** Admin-facing summary: "Everyone", "SIP only", "UBM and above", "No one". */
export function describeAudience(audience: Audience | null | undefined): string {
  const a = audience ?? OPEN_AUDIENCE;
  if (a.all !== false) return "Everyone";
  const codes = dedupeLevels(a.levels).map((k) => journeyStage(k)?.code ?? k.toUpperCase());
  if (!codes.length) return "No one";
  if (codes.length === 1) return `${codes[0]} only`;
  if (codes.length === JOURNEY_COUNT) return "Everyone";
  // A contiguous run to the top is how most audiences are actually chosen, and
  // "UBM and above" is the sentence an admin would say out loud. Spelling all
  // four out instead makes the reader do the comparison themselves.
  const base = cumulativeBase(a.levels);
  if (base) return `${journeyStage(base)?.code ?? base.toUpperCase()} and above`;
  return codes.join(", ");
}
