/* Upload profile/business photos via storage gateway or Supabase Storage. */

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
  const ext = file.type === "image/webp" ? "webp" : "jpg";

  if (!supabase) {
    // Offline / demo — keep a blob URL for the session.
    return { url: URL.createObjectURL(file), error: null };
  }

  // Prefer storage edge function (R2 / Bunny / Supabase per admin routing).
  try {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", "image");
    fd.append("service", SERVICE[slot]);
    const { data, error } = await supabase.functions.invoke("storage", { body: fd });
    if (!error && data?.url) return { url: String(data.url), error: null };
  } catch {
    /* fall through */
  }

  const path = `${SERVICE[slot]}/${userId || "anon"}/${Date.now()}-${slot}.${ext}`;
  const { error } = await supabase.storage.from("post-media").upload(path, file, {
    cacheControl: "3600",
    upsert: true,
    contentType: file.type,
  });
  if (error) return { url: null, error: error.message };
  const { data } = supabase.storage.from("post-media").getPublicUrl(path);
  return { url: data.publicUrl, error: null };
}
