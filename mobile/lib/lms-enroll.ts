/* ---------------------------------------------------------------------------
   Course enrolment — pure helpers shared by the enrol call.

   Mirror of frontend/src/lib/lms-enroll.ts. Keep the two in step.

   Why this exists: the enrol call used to return a bare boolean and the
   screens set their "Enrolling…" flag around an `await` with no `finally`, so
   a thrown or hung request left the button stuck, and every refusal from the
   database (level gate, paid gate) read as "check your connection".
--------------------------------------------------------------------------- */

export type EnrollResult =
  | { ok: true; already: boolean }
  /** reason "purchase_required": a paid course — send the member to the Enrol sheet, never toast. */
  | { ok: false; error: string; reason?: "purchase_required" };

type DbError = { code?: string | null; message?: string | null; hint?: string | null } | null | undefined;

/** How long an enrol request may take before the button gives up and says so. */
export const ENROLL_TIMEOUT_MS = 15_000;

/**
 * Turn a PostgREST error from `insert into enrollments` into a result.
 * A duplicate row (23505) means the member is already enrolled: success.
 */
export function enrollResultFromError(error: DbError): EnrollResult {
  if (!error) return { ok: true, already: false };
  if (error.code === "23505") return { ok: true, already: true };
  const hint = String(error.hint ?? "");
  const message = String(error.message ?? "");
  // Special programmes (0280): hint group_required / group_access_expired.
  if (hint === "group_required") {
    return { ok: false, error: "This course is part of a special programme you are not in." };
  }
  if (hint === "group_access_expired") {
    return { ok: false, error: "Your access to this special programme has ended." };
  }
  if (hint === "purchase_required" || /purchased/i.test(message)) {
    return { ok: false, error: "This is a paid course. Tap Enrol to complete your enrolment.", reason: "purchase_required" };
  }
  if (hint === "level_required" || /not open to/i.test(message)) {
    return { ok: false, error: message || "This course is not open to your member level." };
  }
  if (error.code === "42501") {
    return { ok: false, error: "You are not allowed to enrol in this course." };
  }
  if (error.code === "timeout") {
    return { ok: false, error: "The request timed out. Check your connection and try again." };
  }
  return { ok: false, error: message || "Could not enrol. Try again in a moment." };
}

/** Resolve with `fallback` if `p` has not settled within `ms`. */
export function withTimeout<T, F = T>(p: PromiseLike<T>, ms: number, fallback: F): Promise<T | F> {
  return new Promise<T | F>((resolve, reject) => {
    const t = setTimeout(() => resolve(fallback), ms);
    Promise.resolve(p).then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}
