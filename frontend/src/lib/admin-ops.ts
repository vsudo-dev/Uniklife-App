"use client";

/* One way to call the admin-ops edge function and get a readable error back.
   Supabase wraps a non-2xx reply in a generic "Edge Function returned a non-2xx
   status code"; the useful message is in the response body. */

import { supabase } from "@/lib/supabase/client";

export async function invokeAdminOps<T = Record<string, unknown>>(
  body: Record<string, unknown>,
): Promise<{ data?: T; error?: string }> {
  if (!supabase) return { error: "Service unavailable" };
  const { data, error } = await supabase.functions.invoke("admin-ops", { body });
  const json = (data ?? null) as { error?: string } | null;
  if (json?.error) return { error: json.error };
  if (error) {
    let msg = error.message || "Request failed";
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx && typeof ctx.json === "function") {
        const b = await ctx.json();
        if (b && typeof b.error === "string") msg = b.error;
      }
    } catch {
      /* keep the generic message */
    }
    return { error: msg };
  }
  return { data: (data ?? {}) as T };
}
