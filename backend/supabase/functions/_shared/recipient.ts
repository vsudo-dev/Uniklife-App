/* Who an event email goes to, and whether it may be sent at all.
 *
 * Pure decision logic, deliberately separated from the queries that feed it:
 * every defect this file exists to prevent was a wrong branch, not a wrong
 * query, and a branch buried behind two awaits cannot be exhaustively tested.
 */

export type IdentityInput = {
  /** Member id the caller asserted, or "". */
  userId: string;
  /** Address the caller asked for, or "". */
  requestedTo: string;
  /** Email on the resolved profile, or "" when none was resolved. */
  profileEmail: string;
  profileFound: boolean;
  /** A profile lookup errored — absence is unproven. */
  lookupFailed: boolean;
};

export type IdentityResult = {
  /** The address to deliver to. Empty when there is no safe one. */
  to: string;
  /** `requestedTo` named someone other than the resolved member. */
  identityMismatch: boolean;
  /** `userId` was asserted but matches no member. */
  unknownMember: boolean;
  /** A member was resolved but has no address on file, so nothing about them
      may be sent anywhere. */
  memberHasNoEmail: boolean;
};

/**
 * Pin consent and delivery to a single identity.
 *
 * A resolved member is the ONLY identity that matters: delivery goes to their
 * own address or nowhere. Letting `to` override while the profile still came
 * from `user_id` meant one member's consent authorised a send to a different
 * address — and rendered that member's name and email into a message a stranger
 * received.
 *
 * The branch that guards this is `profileFound`, not "the member has an email".
 * An earlier version keyed both the fallback and the mismatch test on a
 * non-empty `profileEmail`, so a member with a blank one — `profiles.email` is
 * nullable, phone-first signups have no address — short-circuited the mismatch
 * check to false, kept `unknownMember` false because the profile really was
 * found, and let `to` fall through to whatever the caller asked for. Same leak
 * as before through the one input that skipped every guard.
 */
export function resolveIdentity(i: IdentityInput): IdentityResult {
  const profileEmail = i.profileEmail.trim();
  const requested = i.requestedTo.trim();

  return {
    // No `|| requested` fallback: once a member is resolved, a caller-supplied
    // address can only ever be a different person.
    to: i.profileFound ? profileEmail : requested,
    identityMismatch:
      i.profileFound && !!requested && profileEmail.toLowerCase() !== requested.toLowerCase(),
    unknownMember: !!i.userId && !i.profileFound && !i.lookupFailed,
    memberHasNoEmail: i.profileFound && !profileEmail,
  };
}

/* -------------------------- notification fan-out -------------------------- */

export type NotifyChannel = "push" | "email" | "sms" | "whatsapp";
export const NOTIFY_CHANNELS: readonly NotifyChannel[] = ["push", "email", "sms", "whatsapp"];

/** Minutes since midnight, or null when the value is not a usable `time`. */
export function timeToMinutes(t: string | null | undefined): number | null {
  if (!t) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(t.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h > 23 || min > 59) return null;
  return h * 60 + min;
}

/**
 * Is `nowMinutes` inside the member's quiet window?
 *
 * Windows wrap midnight far more often than not — 22:00→07:00 is the normal
 * shape — so a naive `start <= now && now < end` is wrong for the common case
 * rather than an edge case.
 */
export function inQuietHours(
  nowMinutes: number,
  start: string | null,
  end: string | null,
): boolean {
  const s = timeToMinutes(start);
  const e = timeToMinutes(end);
  if (s === null || e === null || s === e) return false; // not configured
  return s < e
    ? nowMinutes >= s && nowMinutes < e
    : nowMinutes >= s || nowMinutes < e; // wraps midnight
}

export type ChannelPrefs = {
  push: boolean;
  email: boolean;
  sms: boolean;
  whatsapp: boolean;
};

export type ChannelPlanInput = {
  prefs: ChannelPrefs | null;
  /** The preference row was genuinely read. */
  prefsKnown: boolean;
  lookupFailed: boolean;
  /** Inside the member's quiet window. */
  quiet: boolean;
  /** Security alerts and critical priority ignore quiet hours. */
  critical: boolean;
  /** Caller restricted the fan-out to a subset. */
  requested?: readonly string[] | null;
  hasEmail: boolean;
  hasPhone: boolean;
};

export type ChannelPlan = {
  attempt: NotifyChannel[];
  /** channel → why it was not attempted, for the caller and the log. */
  suppressed: Record<string, string>;
};

/**
 * Which channels a notification may actually use.
 *
 * Fails CLOSED on the external channels: if the preference row could not be
 * read, nothing is mirrored outside the app. The in-app row is written
 * regardless — it is the notification itself, not a delivery of it.
 *
 * Quiet hours silence push, SMS and WhatsApp, which interrupt. Email is left
 * alone because it does not buzz a phone at 3am, and holding it would mean
 * either dropping it or building a scheduler.
 */
export function planChannels(i: ChannelPlanInput): ChannelPlan {
  const attempt: NotifyChannel[] = [];
  const suppressed: Record<string, string> = {};
  const requested = i.requested && i.requested.length ? new Set(i.requested) : null;

  for (const ch of NOTIFY_CHANNELS) {
    if (requested && !requested.has(ch)) {
      suppressed[ch] = "not_requested";
      continue;
    }
    if (i.lookupFailed) {
      suppressed[ch] = "preference_lookup_failed";
      continue;
    }
    if (!i.prefsKnown || !i.prefs) {
      suppressed[ch] = "no_preference_record";
      continue;
    }
    if (!i.prefs[ch]) {
      suppressed[ch] = "channel_off";
      continue;
    }
    if (ch === "email" && !i.hasEmail) {
      suppressed[ch] = "no_email_address";
      continue;
    }
    if ((ch === "sms" || ch === "whatsapp") && !i.hasPhone) {
      suppressed[ch] = "no_phone_number";
      continue;
    }
    if (i.quiet && !i.critical && ch !== "email") {
      suppressed[ch] = "quiet_hours";
      continue;
    }
    attempt.push(ch);
  }

  return { attempt, suppressed };
}

export type ConsentInput = {
  /** Security, billing and legal mail, which no member may refuse. */
  transactional: boolean;
  lookupFailed: boolean;
  /** The preference row was genuinely read. */
  prefsKnown: boolean;
  optOut: boolean;
};

export type ConsentReason =
  | ""
  | "preference_lookup_failed"
  | "no_consent_record"
  | "email_opt_out";

/**
 * Empty string means "send". Anything else is the reason it was suppressed.
 *
 * Fails CLOSED: a non-transactional send proceeds only when the preference was
 * actually read and is not `false`. An errored lookup or an address belonging
 * to no member both suppress, because neither establishes consent — reading a
 * null row as "not opted out" turned a database blip into permission to mail.
 */
export function consentDecision(i: ConsentInput): ConsentReason {
  if (i.transactional) return "";
  if (i.lookupFailed) return "preference_lookup_failed";
  if (!i.prefsKnown) return "no_consent_record";
  if (i.optOut) return "email_opt_out";
  return "";
}
