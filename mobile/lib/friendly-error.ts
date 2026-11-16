/**
 * Turn a raw backend/JS error into something a person can act on.
 *
 * Supabase/PostgREST/Postgres and fetch errors reach the UI as text like
 * "duplicate key value violates unique constraint", "JWT expired" or
 * "Failed to fetch". Those must never be shown verbatim. Known shapes map to
 * plain words; anything that still looks technical falls back to `fallback`.
 * Short, human-looking messages (e.g. ones our own RPCs raise) pass through.
 */
type ErrLike = { message?: unknown; code?: unknown } | string | null | undefined;

const RULES: [RegExp, string][] = [
  [/jwt expired|invalid jwt|refresh token|session (has )?expired|not authenticated|auth session missing/i,
    "Your session has expired. Please sign in again."],
  [/failed to fetch|network ?error|network request failed|load failed|timed? ?out|aborted/i,
    "Network problem — check your connection and try again."],
  [/duplicate key|already exists|unique constraint|23505/i, "That already exists."],
  [/row-level security|permission denied|42501|not allowed|forbidden|403/i,
    "You don't have permission to do that."],
  [/violates foreign key|23503/i, "That item is linked to something that no longer exists."],
  [/violates check constraint|23514|invalid input syntax|22P02|value too long|22001/i,
    "Some of the details aren't valid. Please check and try again."],
  [/rate limit|too many requests|429/i, "Too many attempts. Please wait a moment and try again."],
];

const TECHNICAL = /\b(constraint|relation|column|syntax|postgres|pgrst|sqlstate|null value|undefined|TypeError|ReferenceError|Cannot read|stack|at \w+ \(|\.tsx?:\d+|function .* does not exist)\b/i;

export function friendlyError(err: unknown, fallback = "Something went wrong. Please try again."): string {
  const e = err as ErrLike;
  const raw = typeof e === "string" ? e : typeof e?.message === "string" ? e.message : "";
  const code = typeof e === "object" && e && typeof e.code === "string" ? e.code : "";
  const text = `${raw} ${code}`.trim();
  if (!text) return fallback;
  for (const [re, msg] of RULES) if (re.test(text)) return msg;
  if (TECHNICAL.test(raw) || raw.length > 160) return fallback;
  return raw;
}
