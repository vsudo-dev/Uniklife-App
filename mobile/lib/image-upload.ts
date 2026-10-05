/**
 * Pick → crop → resize → upload for profile / business photos.
 *
 * Output dimensions match the web presets exactly (frontend/src/lib/image-presets.ts),
 * so a DP is 512², a logo 512², a cover 1500×500 on both platforms.
 *
 * Crop: expo-image-picker's native editor (`allowsEditing`) lets the user
 * adjust before upload. iOS only offers a square editor, so we always
 * center-crop the result to the target aspect and resize to the exact preset —
 * no distortion, identical sizes everywhere.
 */
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { uploadFileViaGateway } from "@/lib/storage-upload";

export type ImageSlot =
  | "profile_avatar"
  | "profile_cover"
  | "business_logo"
  | "business_cover"
  | "community_avatar"
  | "community_cover"
  | "event_logo"
  | "event_cover"
  | "product_photo"
  | "catalogue_item";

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
  event_cover: { aspect: [16, 9], outW: 1920, outH: 1080, service: "covers", quality: 0.85 },
  product_photo: { aspect: [1, 1], outW: 1200, outH: 1200, service: "products", quality: 0.9 },
  /* A catalogue photograph — square, like a WhatsApp Business catalogue tile. */
  catalogue_item: { aspect: [1, 1], outW: 1200, outH: 1200, service: "catalogue", quality: 0.9 },
};

export type PickUploadResult = { url?: string; error?: string; canceled?: boolean };

export function slotAspect(slot: ImageSlot): number {
  const p = PRESETS[slot];
  return p.outW / p.outH;
}

/** Recommended upload size, e.g. "1920 × 1080 · 16:9" — shown beside the picker. */
export function slotSizeHint(slot: ImageSlot): string {
  const p = PRESETS[slot];
  return `${p.outW} × ${p.outH} · ${p.aspect[0]}:${p.aspect[1]}`;
}

export async function pickCropUpload(slot: ImageSlot): Promise<PickUploadResult> {
  const preset = PRESETS[slot];

  /* No permission request: launchImageLibraryAsync uses the Android photo
     picker, which grants access to the chosen items only. Asking for
     READ_MEDIA_IMAGES here would be a Play policy violation, and since that
     permission is no longer in the manifest the request would just deny and
     block the picker. */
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

  /* WebP, to match the web.
     
     This encoded JPEG, so the same logo picked on a phone arrived several
     times the size of the one picked in a browser — for a 512×512 mark that is
     the difference between tens of kilobytes and a few hundred. WEBP is in
     expo-image-manipulator's SaveFormat and is fine on Android, which is the
     only platform this app ships as an APK to.
     
     The format is not assumed, though: if the encoder refuses it we retry as
     JPEG rather than uploading the untouched original, which would be the
     full-resolution camera file — the worst of the three outcomes and the one
     the old catch-all quietly produced. The uploaded content type follows
     whatever actually came back, because the gateway keys the R2 object on it
     and mislabelling makes an image that will not render. */
  const actions = [...cropActions, { resize: { width: preset.outW, height: preset.outH } }];
  let outUri = asset.uri;
  let outType = "image/jpeg";
  try {
    const out = await ImageManipulator.manipulateAsync(asset.uri, actions, {
      compress: preset.quality,
      format: ImageManipulator.SaveFormat.WEBP,
    });
    outUri = out.uri;
    outType = "image/webp";
  } catch {
    try {
      const out = await ImageManipulator.manipulateAsync(asset.uri, actions, {
        compress: preset.quality,
        format: ImageManipulator.SaveFormat.JPEG,
      });
      outUri = out.uri;
      outType = "image/jpeg";
    } catch {
      outUri = asset.uri; // last resort: the picked image untouched
    }
  }

  // R2-only via the gateway, using the NATIVE multipart uploader (a JS FormData
  // `{uri,name,type}` part throws "Unsupported FormDataPart implementation").
  const up = await uploadFileViaGateway({
    uri: outUri,
    type: outType,
    kind: "image",
  });
  if (up.url) return { url: up.url };
  return { error: up.error || "Upload failed" };
}
