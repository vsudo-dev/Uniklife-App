"use client";

/**
 * Personal handles (profiles.handle) and business public usernames (businesses.slug).
 * Format mirrors a Slack-style username: lowercase, unique, user-editable after default.
 */

import { supabase } from "@/lib/supabase/client";
import { slugify } from "@/lib/entities";

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 30;

const RESERVED = new Set([
  "admin",
  "administrator",
  "api",
  "app",
  "auth",
  "business",
  "businesses",
  "community",
  "communities",
  "course",
  "courses",
  "directory",
  "event",
  "events",
  "help",
  "home",
  "login",
  "logout",
  "marketplace",
  "me",
  "messages",
  "mod",
  "moderator",
  "null",
  "official",
  "owner",
  "post",
  "posts",
  "pricing",
  "privacy",
  "product",
  "products",
  "profile",
  "profiles",
  "root",
  "search",
  "settings",
  "signup",
  "staff",
  "support",
  "system",
  "terms",
  "unikbiz",
  "user",
  "users",
  "workspace",
  "www",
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

export async function checkProfileHandleAvailable(
  desired: string,
  excludeUserId?: string | null,
): Promise<{ available: boolean; normalized: string; error?: string }> {
  const v = validateUsername(desired);
  if (!v.ok) return { available: false, normalized: v.value, error: v.error };
  if (!supabase) return { available: true, normalized: v.value };

  try {
    const { data, error } = await supabase.rpc("is_profile_handle_available", {
      desired: v.value,
      exclude_user_id: excludeUserId || null,
    });
    if (!error && typeof data === "boolean") {
      return {
        available: data,
        normalized: v.value,
        error: data ? undefined : "Username is already taken",
      };
    }
  } catch {
    /* fall through */
  }

  // Fallback: direct probe
  let q = supabase.from("profiles").select("id").eq("handle", v.value).limit(1);
  if (excludeUserId) q = q.neq("id", excludeUserId);
  const { data } = await q.maybeSingle();
  const available = !data;
  return {
    available,
    normalized: v.value,
    error: available ? undefined : "Username is already taken",
  };
}

export async function checkBusinessSlugAvailable(
  desired: string,
  excludeBusinessId?: string | null,
): Promise<{ available: boolean; normalized: string; error?: string }> {
  const v = validateUsername(desired);
  if (!v.ok) return { available: false, normalized: v.value, error: v.error };
  if (!supabase) return { available: true, normalized: v.value };

  try {
    const { data, error } = await supabase.rpc("is_business_slug_available", {
      desired: v.value,
      exclude_business_id: excludeBusinessId || null,
    });
    if (!error && typeof data === "boolean") {
      return {
        available: data,
        normalized: v.value,
        error: data ? undefined : "This business username is already taken",
      };
    }
  } catch {
    /* fall through */
  }

  let q = supabase.from("businesses").select("id").eq("slug", v.value).limit(1);
  if (excludeBusinessId) q = q.neq("id", excludeBusinessId);
  const { data } = await q.maybeSingle();
  const available = !data;
  return {
    available,
    normalized: v.value,
    error: available ? undefined : "This business username is already taken",
  };
}

/** Generate a free handle/slug via server helper, with client fallback. */
export async function generateProfileHandle(seed: string): Promise<string> {
  const base = suggestUsername(seed);
  if (!supabase) return base;
  try {
    const { data, error } = await supabase.rpc("generate_unique_profile_handle", {
      base,
    });
    if (!error && typeof data === "string" && data) return data;
  } catch {
    /* fallback */
  }
  // Client uniqueness loop
  for (let i = 0; i < 12; i++) {
    const candidate = i === 0 ? base : `${base.slice(0, 24)}${i}`;
    const chk = await checkProfileHandleAvailable(candidate);
    if (chk.available) return chk.normalized;
  }
  return `user-${Math.random().toString(36).slice(2, 8)}`;
}

export async function generateBusinessSlug(seed: string): Promise<string> {
  const base = suggestUsername(seed) || "business";
  if (!supabase) return base;
  try {
    const { data, error } = await supabase.rpc("generate_unique_business_slug", {
      base,
    });
    if (!error && typeof data === "string" && data) return data;
  } catch {
    /* fallback */
  }
  for (let i = 0; i < 12; i++) {
    const candidate = i === 0 ? base : `${base.slice(0, 24)}${i}`;
    const chk = await checkBusinessSlugAvailable(candidate);
    if (chk.available) return chk.normalized;
  }
  return `biz-${Math.random().toString(36).slice(2, 8)}`;
}
