/**
 * The Uniklife journey — five programmes, in order.
 *
 * BOSS → UBM → MSGB → SIP → VKM. This module is the only place that ordering,
 * naming and colour live on the web side; `mobile/lib/uniklife.ts` mirrors it
 * exactly, and `uniklife_journey_rank()` mirrors it in Postgres. Three copies of
 * an ordered list is two too many to keep in anyone's head, so each one points
 * at the others.
 *
 * The palette ascends deliberately from cool to warm — slate, blue, teal, amber,
 * violet — so "further along" reads as "hotter" at a glance, before anyone has
 * read a single label. VKM lands on violet to match the mentorship badge the
 * profile header already carries.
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
  { key: "ubm", code: "UBM", rank: 2, color: "#2563EB" },
  { key: "msgb", code: "MSGB", rank: 3, color: "#0D9488" },
  { key: "sip", code: "SIP", rank: 4, color: "#D97706" },
  { key: "vkm", code: "VKM", rank: 5, color: "#7C3AED" },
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

/** What a member's profile carries. */
export type JourneyState = {
  enrolled: boolean;
  journey: JourneyKey | null;
};

/** Read the two profile columns off any row shape, tolerating snake or camel case. */
export function readJourneyState(row: Record<string, unknown> | null | undefined): JourneyState {
  if (!row) return { enrolled: false, journey: null };
  const journey = parseJourney(row.uniklife_journey ?? row.uniklifeJourney);
  const flag = row.uniklife_enrolled ?? row.uniklifeEnrolled;
  // A recorded stage is itself proof of enrolment — the database enforces the
  // same rule, so a row can never claim a stage while denying the programme.
  return { enrolled: journey !== null || flag === true, journey };
}
