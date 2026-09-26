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
  /* The crop already exported WebP at the slot's exact dimensions, so the
     extension and the type both say so — the gateway keys the R2 object on the
     filename, and a WebP called .jpg is served as a .jpg forever.
     maybeCompressImage stays as the floor: it is a no-op on an image already
     inside the size budget, and still catches anything that arrives oversized. */
  const type = blob.type || "image/webp";
  const ext = type === "image/webp" ? "webp" : type === "image/png" ? "png" : "jpg";
  const raw = new File([blob], `${slot}.${ext}`, { type });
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
