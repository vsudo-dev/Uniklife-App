/**
 * Onboarding catalogs + persistence for the mobile signup wizard.
 * Mirrors the web frontend/src/lib/onboarding.ts model (business-community focus).
 * Writes to `profiles` (via updateMyProfile) and `user_onboarding`.
 */
import { supabase } from "@/lib/supabase";
import { updateMyProfile } from "@/lib/profiles";

/* ------------------------------- catalogs -------------------------------- */

/* The catalogues that used to live here — roles, goals, interests,
   industries, company sizes, expectations, topics, the country/state lists
   and the AI loading captions — went with the nine personalisation steps
   they were written for. */

export type OnboardingDraft = {
  role: string;
  lookingFor: string[];
  interests: string[];
  industry: string;
  country: string; // country code
  state: string;
  city: string;
  experience: string;
  company: string;
  businessCategory: string;
  products: string;
  services: string;
  companySize: string;
  website: string;
  expectations: string[];
  followedTopics: string[];
};

export function emptyDraft(): OnboardingDraft {
  return {
    role: "",
    lookingFor: [],
    interests: [],
    industry: "",
    country: "IN",
    state: "",
    city: "",
    experience: "",
    company: "",
    businessCategory: "",
    products: "",
    services: "",
    companySize: "",
    website: "",
    expectations: [],
    followedTopics: [],
  };
}

/* ------------------------------- username -------------------------------- */

/* Reserved handles — ONE list, identical in frontend/src/lib/usernames.ts and
   mobile/lib/onboarding.ts. They had drifted: mobile lacked staff, official,
   moderator, root… so an app signup could impersonate staff, and web lacked
   the app's own route names. Keep both copies in step. */
const RESERVED = new Set([
  "about", "admin", "administrator", "api", "app", "auth", "business",
  "businesses", "channels", "chat", "clubs", "communities", "community", "course",
  "courses", "directory", "event", "events", "explore", "help", "home",
  "leaderboard", "learning", "legal", "login", "logout", "marketplace", "me",
  "messages", "mod", "moderator", "notifications", "null", "official", "owner",
  "post", "posts", "pricing", "privacy", "product", "products", "profile",
  "profiles", "refer", "root", "search", "settings", "signup", "staff", "support",
  "system", "terms", "tickets", "tracker", "unikbiz", "uniklife", "user", "users",
  "workspace", "www", "you",
]);

export function slugifyHandle(v: string): string {
  return v
    .toLowerCase()
    .replace(/^@+/, "")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30);
}

/** Local shape validation (mirrors web usernames.ts rules). */
export function validateUsername(raw: string): { ok: boolean; reason?: string; value: string } {
  const value = slugifyHandle(raw);
  if (!value) return { ok: false, reason: "Username required", value };
  if (value.length < 3) return { ok: false, reason: "At least 3 characters", value };
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(value)) return { ok: false, reason: "Letters, numbers, - and _ only", value };
  if (value.includes("--")) return { ok: false, reason: "No double hyphens", value };
  if (RESERVED.has(value)) return { ok: false, reason: "That username is reserved", value };
  return { ok: true, value };
}

/** Live availability against the unified RPC (profiles.handle + businesses.slug). */
export async function isUsernameAvailable(desired: string): Promise<{ available: boolean; error?: string }> {
  if (!supabase) return { available: true }; // offline — don't block; DB constraint is the backstop
  try {
    const { data, error } = await supabase.rpc("is_username_available", {
      desired,
      exclude_profile_id: null,
      exclude_business_id: null,
    });
    if (error) return { available: true, error: error.message }; // soft-pass on RPC error
    return { available: data === true };
  } catch {
    return { available: true };
  }
}

/* ------------------------------- persist --------------------------------- */

/** Persist collected onboarding data to profiles + user_onboarding. Every write
 *  is best-effort (wrapped) so finishing the wizard never hard-fails. */
export async function persistOnboarding(
  userId: string,
  identity: { name: string; handle: string; phone?: string },
): Promise<void> {
  if (!supabase) return;

  /* profiles — the helper maps camelCase to the column names. */
  try {
    await updateMyProfile(userId, {
      name: identity.name,
      handle: identity.handle,
      phone: identity.phone || undefined,
    });
  } catch {
    /* non-fatal */
  }

  /* The completion stamp still matters: other surfaces read it to tell a
     finished account from a half-made one. */
  try {
    await supabase
      .from("profiles")
      .update({ onboarding_completed_at: new Date().toISOString() })
      .eq("id", userId);
  } catch {
    /* non-fatal */
  }
}
