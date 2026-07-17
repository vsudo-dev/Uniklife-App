/* Platform staff permission checks for Edge Functions.
   Prefers has_platform_permission RPC; falls back to bootstrap owner env. */

import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

const BOOTSTRAP = (Deno.env.get("PLATFORM_ADMINS") ?? Deno.env.get("PLATFORM_OWNER_EMAIL") ?? "unikbizpro@gmail.com")
  .split(",")
  .map((s) => s.trim().toLowerCase())
  .filter(Boolean);

export function serviceClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });
}

export async function callerUser(req: Request) {
  const jwt = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const anon = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
    auth: { persistSession: false },
  });
  const { data } = await anon.auth.getUser();
  return data.user ?? null;
}

/** True if user has platform permission (or is bootstrap owner when RBAC empty). */
export async function hasStaffPermission(
  user: { id: string; email?: string | null } | null,
  perm: string,
): Promise<boolean> {
  if (!user?.id) return false;
  const sb = serviceClient();
  try {
    const { data, error } = await sb.rpc("has_platform_permission", {
      perm,
      uid: user.id,
    });
    if (!error && data === true) return true;
    // If function missing or false, allow bootstrap owner emails (first deploy / rescue)
    if (user.email && BOOTSTRAP.includes(user.email.toLowerCase())) {
      const { count } = await sb
        .from("platform_staff")
        .select("id", { count: "exact", head: true })
        .eq("status", "active");
      // If staff table empty or unreadable, bootstrap owners keep access
      if (error || count === 0 || count == null) return true;
      // Table exists with staff — bootstrap only if they are staff
      const { data: staff } = await sb
        .from("platform_staff")
        .select("id")
        .eq("user_id", user.id)
        .eq("status", "active")
        .maybeSingle();
      return !!staff;
    }
    return false;
  } catch {
    return !!(user.email && BOOTSTRAP.includes(user.email.toLowerCase()));
  }
}

/** @deprecated Prefer hasStaffPermission with a specific perm key. */
export async function isPlatformStaff(user: { id: string; email?: string | null } | null): Promise<boolean> {
  return hasStaffPermission(user, "admin.access");
}
