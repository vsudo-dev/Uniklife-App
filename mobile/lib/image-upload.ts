/**
 * Pick → crop → resize → upload for profile / business photos.
 *
 * Output dimensions match the web presets exactly (src/lib/image-presets.ts),
 * so a DP is 512², a logo 512², a cover 1500×500 on both platforms.
 *
 * Crop: expo-image-picker's native editor (`allowsEditing`) lets the user
 * adjust before upload. iOS only offers a square editor, so we always
 * center-crop the result to the target aspect and resize to the exact preset —
 * no distortion, identical sizes everywhere.
 */
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { uploadViaGateway } from "@/lib/storage-upload";
import { supabase } from "@/lib/supabase";

export type ImageSlot =
  | "profile_avatar"
  | "profile_cover"
  | "business_logo"
  | "business_cover"
  | "community_avatar"
  | "community_cover"
  | "event_logo"
  | "event_cover"
  | "product_photo";

type Preset = {
  aspect: [number, number];
  outW: number;
  outH: number;
  service: string;
  quality: number;
};

/** Mirrors web IMAGE_SLOTS (outW × outH, aspect, storage service). */
const PRESETS: Record<ImageSlot, Preset> = {
  profile_avatar: { aspect: [1, 1], outW: 512, outH: 512, service: "avatars", quality: 0.9 },
  profile_cover: { aspect: [3, 1], outW: 1500, outH: 500, service: "covers", quality: 0.88 },
  business_logo: { aspect: [1, 1], outW: 512, outH: 512, service: "logos", quality: 0.9 },
  business_cover: { aspect: [3, 1], outW: 1500, outH: 500, service: "covers", quality: 0.88 },
  community_avatar: { aspect: [1, 1], outW: 512, outH: 512, service: "communities", quality: 0.9 },
  community_cover: { aspect: [3, 1], outW: 1500, outH: 500, service: "communities", quality: 0.88 },
  event_logo: { aspect: [1, 1], outW: 512, outH: 512, service: "logos", quality: 0.9 },
  event_cover: { aspect: [3, 1], outW: 1500, outH: 500, service: "covers", quality: 0.88 },
  product_photo: { aspect: [1, 1], outW: 1200, outH: 1200, service: "products", quality: 0.9 },
};

export type PickUploadResult = { url?: string; error?: string; canceled?: boolean };

export function slotAspect(slot: ImageSlot): number {
  const p = PRESETS[slot];
  return p.outW / p.outH;
}

export async function pickCropUpload(slot: ImageSlot): Promise<PickUploadResult> {
  const preset = PRESETS[slot];

  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) {
    return { error: "Allow photo access in Settings to upload an image." };
  }

  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: preset.aspect,
    quality: 1,
  });
  if (picked.canceled || !picked.assets?.length) return { canceled: true };

  const asset = picked.assets[0];
  const targetAspect = preset.outW / preset.outH;
  const w = asset.width ?? 0;
  const h = asset.height ?? 0;

  // Center-crop to the exact target aspect (fixes iOS square-only editor), then
  // resize to the exact preset size so web + mobile match pixel-for-pixel.
  const cropActions: { crop: { originX: number; originY: number; width: number; height: number } }[] = [];
  if (w > 0 && h > 0 && Math.abs(w / h - targetAspect) > 0.01) {
    if (w / h > targetAspect) {
      const cw = Math.round(h * targetAspect);
      cropActions.push({ crop: { originX: Math.round((w - cw) / 2), originY: 0, width: cw, height: h } });
    } else {
      const ch = Math.round(w / targetAspect);
      cropActions.push({ crop: { originX: 0, originY: Math.round((h - ch) / 2), width: w, height: ch } });
    }
  }

  let outUri = asset.uri;
  try {
    const out = await ImageManipulator.manipulateAsync(
      asset.uri,
      [...cropActions, { resize: { width: preset.outW, height: preset.outH } }],
      { compress: preset.quality, format: ImageManipulator.SaveFormat.JPEG },
    );
    outUri = out.uri;
  } catch {
    outUri = asset.uri; // fall back to the picked image untouched
  }

  const fd = new FormData();
  fd.append("file", {
    uri: outUri,
    name: `${slot}-${Date.now()}.jpg`,
    type: "image/jpeg",
  } as unknown as Blob);
  fd.append("kind", "image");
  fd.append("service", preset.service);

  const up = await uploadViaGateway(fd);
  if (up.url) return { url: up.url };

  // Fallback: direct to the public post-media bucket (mirrors web + chat audio).
  if (supabase) {
    try {
      const res = await fetch(outUri);
      const blob = await res.blob();
      const path = `${preset.service}/${Date.now()}-${slot}.jpg`;
      const { error } = await supabase.storage
        .from("post-media")
        .upload(path, blob, { contentType: "image/jpeg", upsert: true, cacheControl: "3600" });
      if (!error) {
        const { data } = supabase.storage.from("post-media").getPublicUrl(path);
        if (data?.publicUrl) return { url: data.publicUrl };
      }
    } catch {
      /* fall through to the gateway error */
    }
  }

  return { error: up.error || "Upload failed" };
}
