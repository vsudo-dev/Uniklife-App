/**
 * The signed-in user's id, without a network round trip.
 *
 * WHY THIS EXISTS
 *
 * 36 data functions called `supabase.auth.getUser()` just to learn our own user
 * id. getUser() is a NETWORK request to /auth/v1/user on every call — measured at
 * ~190ms from a desktop connection, and 300-600ms on mobile data. Loading the
 * feed spent two of those round trips (attachReactions + attachPolls) purely to
 * re-discover an id the session provider already had in memory.
 *
 * getSession() reads from local storage instead, and supabase-js keeps it fresh
 * via autoRefreshToken. This memoises that and updates from onAuthStateChange, so
 * after the first call it is a synchronous map lookup — zero latency.
 *
 * SECURITY: this changes nothing about trust. The id is only used to build
 * queries; the server still enforces every RLS policy against the JWT on the
 * request. getUser()'s server validation was never what protected these reads —
 * it was just an expensive way to read a local value.
 */
import { supabase } from "@/lib/supabase";

/** `undefined` = not yet known, `null` = definitively signed out. */
let cachedUid: string | null | undefined;
let cachedEmail: string | null | undefined;
let pending: Promise<string | null> | null = null;

// Fires immediately with INITIAL_SESSION on subscribe, then on every change, so
// the cache is populated at startup and can never go stale across sign-in/out.
supabase?.auth.onAuthStateChange((_event, session) => {
  cachedUid = session?.user?.id ?? null;
  cachedEmail = session?.user?.email ?? null;
});

/** Cached user id. First call may touch local storage; later calls are free. */
export async function currentUserId(): Promise<string | null> {
  if (cachedUid !== undefined) return cachedUid;
  if (!supabase) return null;
  // Collapse concurrent first-callers onto one storage read.
  if (!pending) {
    pending = supabase.auth
      .getSession()
      .then(({ data }) => {
        cachedUid = data.session?.user?.id ?? null;
        return cachedUid;
      })
      .catch(() => null)
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}

/** The session's email, also without a network round trip. */
export async function currentUserEmail(): Promise<string | null> {
  if (cachedEmail !== undefined) return cachedEmail;
  if (!supabase) return null;
  try {
    const { data } = await supabase.auth.getSession();
    cachedEmail = data.session?.user?.email ?? null;
    return cachedEmail;
  } catch {
    return null;
  }
}

/**
 * Synchronous read for render paths that cannot await. Returns null until the
 * first currentUserId()/auth event has resolved.
 */
export function peekUserId(): string | null {
  return cachedUid ?? null;
}

/** Clear on sign-out teardown so a stale id can never leak into the next session. */
export function resetUserIdCache(): void {
  cachedUid = undefined;
  cachedEmail = undefined;
  pending = null;
}
