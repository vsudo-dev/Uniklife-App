"use client";

/**
 * Sign-in cooling-off period.
 *
 * Five wrong passwords for an email lock sign-in for 5 minutes, then 10, 20 and
 * 30 for repeat offences. The counter lives in Postgres (migration 0103), so a
 * lockout survives clearing site data, a private window, or moving to another
 * device — none of which a localStorage counter would survive.
 *
 * These helpers fail OPEN: if the RPC cannot be reached we let the sign-in
 * attempt proceed. A throttle that fails closed turns any database hiccup into
 * a total sign-in outage, which is a worse failure than briefly losing a
 * supplementary control — Supabase's own auth rate limits still apply.
 */

import { supabase } from "./supabase/client";

export type ThrottleState = {
  locked: boolean;
  /** Seconds until sign-in reopens. Only meaningful while `locked`. */
  retryAfter: number;
  /** Wrong passwords remaining before the lock starts. */
  attemptsLeft: number;
};

/** What every failure path returns: no lock, full budget. */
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
  // The RPCs return a single-row table, which supabase-js surfaces as an array.
  const row = (Array.isArray(data) ? data[0] : data) as ThrottleRow | null | undefined;
  if (!row) return THROTTLE_OPEN;
  return {
    locked: row.locked === true,
    retryAfter: Math.max(0, Number(row.retry_after ?? 0) || 0),
    attemptsLeft: Math.max(0, Number(row.attempts_left ?? 0) || 0),
  };
}

/** Is this email allowed to try a password right now? */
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

/**
 * Record the outcome of an attempt. Success clears the account's history, so a
 * user who remembers their password on the fourth try starts clean next time.
 */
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

/** "5 minutes" / "4:05" style wait text for the lock banner. */
export function formatWait(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  if (s < 60) return `${s} second${s === 1 ? "" : "s"}`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  if (rest === 0) return `${m} minute${m === 1 ? "" : "s"}`;
  return `${m}:${String(rest).padStart(2, "0")} minutes`;
}

/** Message shown in place of "wrong password" once the lock starts. */
export function lockMessage(retryAfter: number): string {
  return `Too many failed attempts. For your security, try again in ${formatWait(retryAfter)}.`;
}

/** Warning shown while attempts are running out, before any lock. */
export function attemptsWarning(attemptsLeft: number): string | null {
  if (attemptsLeft <= 0 || attemptsLeft > 2) return null;
  return `${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} left before sign-in is locked for a few minutes.`;
}
