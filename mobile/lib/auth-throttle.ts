/**
 * Sign-in cooling-off period (mobile).
 *
 * Mirrors frontend/src/lib/auth-throttle.ts and talks to the same Postgres functions
 * (migration 0103), so the lockout is shared: five wrong passwords in the app
 * also pause sign-in on the web, and reinstalling the app does not reset it.
 *
 * Fails OPEN — an unreachable RPC lets the attempt through rather than turning a
 * database hiccup into a total sign-in outage.
 */

import { supabase } from "@/lib/supabase";

export type ThrottleState = {
  locked: boolean;
  /** Seconds until sign-in reopens. Only meaningful while `locked`. */
  retryAfter: number;
  /** Wrong passwords remaining before the lock starts. */
  attemptsLeft: number;
};

export const THROTTLE_OPEN: ThrottleState = {
  locked: false,
  retryAfter: 0,
  attemptsLeft: 5,
};

type ThrottleRow = {
  locked?: boolean | null;
  retry_after?: number | null;
  attempts_left?: number | null;
};

function toState(data: unknown): ThrottleState {
  const row = (Array.isArray(data) ? data[0] : data) as ThrottleRow | null | undefined;
  if (!row) return THROTTLE_OPEN;
  return {
    locked: row.locked === true,
    retryAfter: Math.max(0, Number(row.retry_after ?? 0) || 0),
    attemptsLeft: Math.max(0, Number(row.attempts_left ?? 0) || 0),
  };
}

export async function checkLoginThrottle(email: string): Promise<ThrottleState> {
  if (!supabase || !email.trim()) return THROTTLE_OPEN;
  try {
    const { data, error } = await supabase.rpc("login_throttle_status", {
      p_identifier: email.trim(),
    });
    if (error) return THROTTLE_OPEN;
    return toState(data);
  } catch {
    return THROTTLE_OPEN;
  }
}

export async function recordLoginAttempt(
  email: string,
  success: boolean,
): Promise<ThrottleState> {
  if (!supabase || !email.trim()) return THROTTLE_OPEN;
  try {
    const { data, error } = await supabase.rpc("login_throttle_record", {
      p_identifier: email.trim(),
      p_success: success,
    });
    if (error) return THROTTLE_OPEN;
    return toState(data);
  } catch {
    return THROTTLE_OPEN;
  }
}

export function formatWait(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  if (s < 60) return `${s} second${s === 1 ? "" : "s"}`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  if (rest === 0) return `${m} minute${m === 1 ? "" : "s"}`;
  return `${m}:${String(rest).padStart(2, "0")} minutes`;
}
