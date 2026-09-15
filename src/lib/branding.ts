"use client";

/**
 * The brand mark, and where it comes from.
 *
 * The logo ships with the app, and the admin can replace it at any time from
 * Admin → Branding without a deploy. That is the whole point of this module:
 * one setting row, read once per session, cached in memory.
 *
 * DESIGN NOTES
 *
 * The bundled file is returned FIRST and synchronously. A remote value replaces
 * it if and when one arrives. The alternative — waiting for the fetch before
 * rendering anything — trades a logo that is occasionally one session out of
 * date for a header that is empty on every cold load, which is a bad trade.
 *
 * The row is read through the same `system_settings` table the rest of the
 * platform's remote config uses, so it is public-readable and needs no auth.
 */
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";

export const DEFAULT_LOGO_URL = "/brand/uniklife-mark-transparent.png";

export type Branding = {
  /** Square mark. Used for the header, the login card and anywhere else. */
  logoUrl: string;
  /** Optional wide lockup, when a square mark is the wrong shape. */
  wordmarkUrl: string | null;
};

const FALLBACK: Branding = { logoUrl: DEFAULT_LOGO_URL, wordmarkUrl: null };

/* Session cache. Every Logo on a page would otherwise be its own request. */
let cached: Branding | null = null;
let inflight: Promise<Branding> | null = null;

export async function fetchBranding(): Promise<Branding> {
  if (cached) return cached;
  if (inflight) return inflight;
  if (!supabase) return FALLBACK;

  inflight = (async () => {
    try {
      const { data, error } = await supabase
        .from("system_settings")
        .select("value")
        .eq("key", "branding")
        .maybeSingle();
      if (error || !data?.value) return FALLBACK;
      const v = data.value as Record<string, unknown>;
      const logoUrl = typeof v.logoUrl === "string" && v.logoUrl.trim() ? v.logoUrl : DEFAULT_LOGO_URL;
      const wordmarkUrl =
        typeof v.wordmarkUrl === "string" && v.wordmarkUrl.trim() ? v.wordmarkUrl : null;
      cached = { logoUrl, wordmarkUrl };
      return cached;
    } catch {
      return FALLBACK;
    } finally {
      inflight = null;
    }
  })();

  return inflight;
}

/** Drop the cache so a save in the admin console shows without a reload. */
export function clearBrandingCache(): void {
  cached = null;
}

/**
 * The logo URL to render right now.
 *
 * Starts at the bundled mark so there is never an empty frame, then swaps if the
 * admin has set something else.
 */
export function useBrandLogo(): string {
  const [src, setSrc] = useState<string>(cached?.logoUrl ?? DEFAULT_LOGO_URL);

  useEffect(() => {
    let alive = true;
    void fetchBranding().then((b) => {
      if (alive && b.logoUrl !== src) setSrc(b.logoUrl);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return src;
}

/* ── Admin ────────────────────────────────────────────────────────────────── */

export async function saveBranding(
  next: Partial<Branding>,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const current = await fetchBranding();
  const value = {
    logoUrl: next.logoUrl ?? current.logoUrl,
    wordmarkUrl: next.wordmarkUrl === undefined ? current.wordmarkUrl : next.wordmarkUrl,
  };
  const { error } = await supabase
    .from("system_settings")
    .upsert({ key: "branding", value }, { onConflict: "key" });
  if (error) return { error: error.message };
  clearBrandingCache();
  return {};
}
