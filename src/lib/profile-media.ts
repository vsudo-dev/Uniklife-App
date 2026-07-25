/* Upload profile/business photos via the storage gateway (Cloudflare R2 only). */

import { supabase } from "@/lib/supabase/client";
import { maybeCompressImage } from "@/lib/image-compress";
import type { ImageSlot } from "./image-presets";

const SERVICE: Record<ImageSlot, string> = {
  profile_avatar: "avatars",
  profile_cover: "covers",
  business_logo: "logos",
  business_cover: "covers",
  community_avatar: "communities",
  community_cover: "communities",
  event_logo: "logos",
  event_cover: "covers",
  event_gallery: "covers",
  product_photo: "products",
};

export async function uploadProfileMedia(
  blob: Blob,
  slot: ImageSlot,
  userId: string | null,
): Promise<{ url: string | null; error: string | null }> {
  const raw = new File([blob], `${slot}.jpg`, { type: blob.type || "image/jpeg" });
  // Compress to WebP (downscaled) — avatars/covers/logos never need full res.
  const file = await maybeCompressImage(raw);

  if (!supabase) {
    // Offline / demo — keep a blob URL for the session.
    return { url: URL.createObjectURL(file), error: null };
  }

  // R2-only: upload through the storage gateway (→ Cloudflare R2). No direct
  // Supabase Storage fallback — surface the error so the caller can retry.
  try {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", "image");
    fd.append("service", SERVICE[slot]);
    const { data, error } = await supabase.functions.invoke("storage", { body: fd });
    if (error) return { url: null, error: error.message || "Upload failed" };
    if (data?.url) return { url: String(data.url), error: null };
    return { url: null, error: (data as { error?: string })?.error || "Upload failed" };
  } catch (e) {
    return { url: null, error: e instanceof Error ? e.message : "Upload failed" };
  }
}
