"use client";

/**
 * Global usernames — one shared namespace for:
 *   • profiles.handle  → /profile/@you
 *   • businesses.slug  → /business/your-name
 *
 * The same string cannot be used for both a person and a business.
 */

import { supabase } from "@/lib/supabase/client";
import { slugify } from "@/lib/entities";

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;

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

/** Normalize raw input → canonical username (or empty). */
export function normalizeUsername(raw: string): string {
  return slugify(String(raw || "").replace(/^@+/, "").trim())
    .replace(/[^a-z0-9_-]/g, "")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, USERNAME_MAX);
}

export type UsernameValidation =
  | { ok: true; value: string }
  | { ok: false; error: string; value: string };

export function validateUsername(raw: string): UsernameValidation {
  const value = normalizeUsername(raw);
  if (!value) return { ok: false, error: "Username is required", value };
  if (value.length < USERNAME_MIN) {
    return { ok: false, error: `At least ${USERNAME_MIN} characters`, value };
  }
  if (value.length > USERNAME_MAX) {
    return { ok: false, error: `At most ${USERNAME_MAX} characters`, value };
  }
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(value)) {
    return {
      ok: false,
      error: "Start with a letter or number; use a–z, 0–9, _ or -",
      value,
    };
  }
  if (value.includes("--")) {
    return { ok: false, error: "Cannot contain consecutive hyphens", value };
  }
  if (RESERVED.has(value)) {
    return { ok: false, error: "This username is reserved", value };
  }
  return { ok: true, value };
}

/** Suggest a default username from a name or email. */
export function suggestUsername(seed: string): string {
  const base = normalizeUsername(seed.split("@")[0] || seed) || "user";
  const v = validateUsername(base);
  return v.ok ? v.value : `user${Date.now().toString(36).slice(-4)}`;
}

export type UsernameKind = "profile" | "business";

export type UsernameCheckOpts = {
  /** When editing an existing profile — ignore this profile row */
  excludeProfileId?: string | null;
  /** When editing an existing business — ignore this business row */
  excludeBusinessId?: string | null;
  kind?: UsernameKind;
};

/**
 * Global availability across profiles.handle + businesses.slug.
 */
export async function checkUsernameAvailable(
  desired: string,
  opts: UsernameCheckOpts = {},
): Promise<{ available: boolean; normalized: string; error?: string }> {
  const v = validateUsername(desired);
  if (!v.ok) return { available: false, normalized: v.value, error: v.error };
  if (!supabase) return { available: true, normalized: v.value };

  const excludeProfileId = opts.excludeProfileId || null;
  const excludeBusinessId = opts.excludeBusinessId || null;

  // Prefer unified RPC (migration 0049)
  try {
    const { data, error } = await supabase.rpc("is_username_available", {
      desired: v.value,
      exclude_profile_id: excludeProfileId,
      exclude_business_id: excludeBusinessId,
    });
    if (!error && typeof data === "boolean") {
      return {
        available: data,
        normalized: v.value,
        error: data
          ? undefined
          : "This username is already taken (used by a profile or business)",
      };
    }
  } catch {
    /* fall through */
  }

  // Back-compat RPCs still work after 0049 (they call global check)
  try {
    if (opts.kind === "business" || excludeBusinessId) {
      const { data, error } = await supabase.rpc("is_business_slug_available", {
        desired: v.value,
        exclude_business_id: excludeBusinessId,
      });
      if (!error && typeof data === "boolean") {
        // Still probe profiles when old RPC only checked businesses
        if (data) {
          let pq = supabase.from("profiles").select("id").eq("handle", v.value).limit(1);
          if (excludeProfileId) pq = pq.neq("id", excludeProfileId);
          const { data: prof } = await pq.maybeSingle();
          if (prof) {
            return {
              available: false,
              normalized: v.value,
              error: "This username is already taken by a member profile",
            };
          }
        }
        return {
          available: data,
          normalized: v.value,
          error: data ? undefined : "This username is already taken",
        };
      }
    }
    if (opts.kind === "profile" || excludeProfileId || !opts.kind) {
      const { data, error } = await supabase.rpc("is_profile_handle_available", {
        desired: v.value,
        exclude_user_id: excludeProfileId,
      });
      if (!error && typeof data === "boolean") {
        if (data) {
          let bq = supabase.from("businesses").select("id").eq("slug", v.value).limit(1);
          if (excludeBusinessId) bq = bq.neq("id", excludeBusinessId);
          const { data: biz } = await bq.maybeSingle();
          if (biz) {
            return {
              available: false,
              normalized: v.value,
              error: "This username is already taken by a business",
            };
          }
        }
        return {
          available: data,
          normalized: v.value,
          error: data ? undefined : "This username is already taken",
        };
      }
    }
  } catch {
    /* fall through */
  }

  // Direct dual-table probe
  let pq = supabase.from("profiles").select("id").eq("handle", v.value).limit(1);
  if (excludeProfileId) pq = pq.neq("id", excludeProfileId);
  const { data: prof } = await pq.maybeSingle();
  if (prof) {
    return {
      available: false,
      normalized: v.value,
      error: "This username is already taken by a member profile",
    };
  }

  let bq = supabase.from("businesses").select("id").eq("slug", v.value).limit(1);
  if (excludeBusinessId) bq = bq.neq("id", excludeBusinessId);
  const { data: biz } = await bq.maybeSingle();
  if (biz) {
    return {
      available: false,
      normalized: v.value,
      error: "This username is already taken by a business",
    };
  }

  return { available: true, normalized: v.value };
}

/** @deprecated Prefer checkUsernameAvailable — kept for call sites */
export async function checkProfileHandleAvailable(
  desired: string,
  excludeUserId?: string | null,
): Promise<{ available: boolean; normalized: string; error?: string }> {
  return checkUsernameAvailable(desired, {
    kind: "profile",
    excludeProfileId: excludeUserId,
  });
}

/** @deprecated Prefer checkUsernameAvailable — kept for call sites */
export async function checkBusinessSlugAvailable(
  desired: string,
  excludeBusinessId?: string | null,
): Promise<{ available: boolean; normalized: string; error?: string }> {
  return checkUsernameAvailable(desired, {
    kind: "business",
    excludeBusinessId: excludeBusinessId,
  });
}

/** Generate a free global username (works for profile or business). */
export async function generateUniqueUsername(seed: string): Promise<string> {
  const base = suggestUsername(seed) || "user";
  if (!supabase) return base;

  try {
    const { data, error } = await supabase.rpc("generate_unique_username", { base });
    if (!error && typeof data === "string" && data) return data;
  } catch {
    /* try legacy */
  }
  try {
    const { data, error } = await supabase.rpc("generate_unique_profile_handle", { base });
    if (!error && typeof data === "string" && data) return data;
  } catch {
    /* fallback */
  }

  for (let i = 0; i < 16; i++) {
    const candidate = i === 0 ? base : `${base.slice(0, 24)}${i}`;
    const chk = await checkUsernameAvailable(candidate);
    if (chk.available) return chk.normalized;
  }
  return `u${Math.random().toString(36).slice(2, 10)}`;
}

export async function generateProfileHandle(seed: string): Promise<string> {
  return generateUniqueUsername(seed);
}

export async function generateBusinessSlug(seed: string): Promise<string> {
  return generateUniqueUsername(seed || "business");
}
