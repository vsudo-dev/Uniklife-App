/**
 * Cost-saving media cleanup — remove orphaned objects from
 * Supabase Storage / Cloudflare R2 / Bunny when users remove
 * DP, cover, or post media.
 */

import { supabase } from "@/lib/supabase/client";

const BLOB_RE = /^(blob:|data:)/i;

/** True if URL looks like something we may have uploaded (not external CDN we don't own). */
export function isManagedMediaUrl(url: string | null | undefined): boolean {
  if (!url || typeof url !== "string") return false;
  const u = url.trim();
  if (!u || BLOB_RE.test(u)) return false;
  try {
    const parsed = new URL(u);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    // Our common hosts — still attempt gateway for any https (gateway validates config)
    return true;
  } catch {
    return false;
  }
}

/**
 * Delete one or more media URLs from cloud storage (best-effort).
 * Safe to call fire-and-forget; never throws to callers.
 */
export async function purgeMediaUrls(
  urls: Array<string | null | undefined>,
): Promise<{ deleted: number; errors: string[] }> {
  const unique = [
    ...new Set(
      urls
        .map((u) => (typeof u === "string" ? u.trim() : ""))
        .filter((u) => isManagedMediaUrl(u)),
    ),
  ];
  if (unique.length === 0) return { deleted: 0, errors: [] };

  const errors: string[] = [];
  let deleted = 0;
  const sb = supabase;

  // 1) Prefer storage edge function (R2 / Bunny / Supabase routing)
  if (sb) {
    try {
      const { data, error } = await sb.functions.invoke("storage", {
        body: { action: "delete", urls: unique },
      });
      if (!error && data && typeof data === "object") {
        const d = data as { deleted?: number; errors?: string[]; results?: { ok?: boolean }[] };
        if (typeof d.deleted === "number") deleted = d.deleted;
        if (Array.isArray(d.errors)) errors.push(...d.errors.map(String));
        // If gateway handled it, still try direct supabase remove for any leftovers
      } else if (error) {
        errors.push(error.message || "storage gateway error");
      }
    } catch (e) {
      errors.push(e instanceof Error ? e.message : "storage gateway unreachable");
    }
  }

  // 2) Direct Supabase Storage fallback (public bucket path parse)
  if (sb) {
    for (const url of unique) {
      const paths = parseSupabaseStoragePaths(url);
      for (const { bucket, path } of paths) {
        try {
          const { error } = await sb.storage.from(bucket).remove([path]);
          if (!error) deleted += 1;
        } catch {
          /* ignore */
        }
      }
    }
  }

  return { deleted, errors };
}

/** Parse Supabase public object URLs into bucket + object path. */
export function parseSupabaseStoragePaths(
  url: string,
): Array<{ bucket: string; path: string }> {
  try {
    const u = new URL(url);
    // /storage/v1/object/public/<bucket>/<path>
    const m = u.pathname.match(/\/storage\/v1\/object\/(?:public|sign)\/([^/]+)\/(.+)/);
    if (m) {
      return [{ bucket: decodeURIComponent(m[1]), path: decodeURIComponent(m[2]) }];
    }
    // Sometimes path-only style after custom domain — try common buckets as prefix
  } catch {
    /* ignore */
  }
  return [];
}

/**
 * When replacing or clearing a field, purge the previous URL if it changed.
 */
export async function purgeReplacedMedia(
  previous: string | null | undefined,
  next: string | null | undefined,
): Promise<void> {
  const prev = (previous || "").trim();
  const nxt = (next || "").trim();
  if (!prev || prev === nxt) return;
  if (BLOB_RE.test(prev)) return;
  await purgeMediaUrls([prev]);
}

/** Collect media URLs from a feed post attachment for purge. */
export function mediaUrlsFromPost(post: {
  attachment?: {
    type?: string;
    items?: Array<{ url?: string }>;
  } | null;
}): string[] {
  const att = post.attachment;
  if (!att || att.type !== "media" || !Array.isArray(att.items)) return [];
  return att.items.map((i) => i.url).filter((u): u is string => !!u && typeof u === "string");
}
