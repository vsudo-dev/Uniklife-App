/* ---------------------------------------------------------------------------
   Exact output sizes for profile & business photos.
   Crop UI locks aspect; export always resizes to outW × outH.
--------------------------------------------------------------------------- */

export type ImageSlot =
  | "profile_avatar"
  | "profile_cover"
  | "business_logo"
  | "business_cover"
  | "community_avatar"
  | "community_cover"
  | "event_logo"
  | "event_cover"
  | "event_gallery"
  | "product_photo";

export type ImageSlotPreset = {
  id: ImageSlot;
  label: string;
  short: string;
  hint: string;
  /** width / height of the crop frame */
  aspect: number;
  outW: number;
  outH: number;
  /** Preview mask in the editor */
  shape: "circle" | "rounded" | "wide";
  mime: "image/webp" | "image/webp";
  quality: number;
  /** Max source file size before crop (MB) */
  maxSourceMb: number;
};

export const IMAGE_SLOTS: Record<ImageSlot, ImageSlotPreset> = {
  profile_avatar: {
    id: "profile_avatar",
    label: "Profile photo",
    short: "DP",
    hint: "Square crop · shown as a circle on your profile",
    aspect: 1,
    outW: 512,
    outH: 512,
    shape: "circle",
    mime: "image/webp",
    quality: 0.9,
    maxSourceMb: 12,
  },
  profile_cover: {
    id: "profile_cover",
    label: "Profile cover",
    short: "Cover",
    hint: "Wide banner · 3∶1 · full width on your profile",
    aspect: 3,
    outW: 1500,
    outH: 500,
    shape: "wide",
    mime: "image/webp",
    quality: 0.88,
    maxSourceMb: 15,
  },
  business_logo: {
    id: "business_logo",
    label: "Business logo",
    short: "Logo",
    hint: "Square crop · squircle on your business page",
    aspect: 1,
    outW: 512,
    outH: 512,
    shape: "rounded",
    mime: "image/webp",
    quality: 0.9,
    maxSourceMb: 12,
  },
  business_cover: {
    id: "business_cover",
    label: "Business cover",
    short: "Biz cover",
    hint: "Wide banner · 3∶1 · business page header",
    aspect: 3,
    outW: 1500,
    outH: 500,
    shape: "wide",
    mime: "image/webp",
    quality: 0.88,
    maxSourceMb: 15,
  },
  community_avatar: {
    id: "community_avatar",
    label: "Community photo",
    short: "DP",
    hint: "Square crop · squircle on the community page",
    aspect: 1,
    outW: 512,
    outH: 512,
    shape: "rounded",
    mime: "image/webp",
    quality: 0.9,
    maxSourceMb: 12,
  },
  community_cover: {
    id: "community_cover",
    label: "Community cover",
    short: "Cover",
    hint: "Wide banner · 3∶1 · community header",
    aspect: 3,
    outW: 1500,
    outH: 500,
    shape: "wide",
    mime: "image/webp",
    quality: 0.88,
    maxSourceMb: 15,
  },
  event_logo: {
    id: "event_logo",
    label: "Event logo",
    short: "Logo",
    hint: "Square mark · shown on the event page",
    aspect: 1,
    outW: 512,
    outH: 512,
    shape: "rounded",
    mime: "image/webp",
    quality: 0.9,
    maxSourceMb: 12,
  },
  event_cover: {
    id: "event_cover",
    label: "Event cover",
    short: "Cover",
    hint: "Banner · 1920×1080 (16∶9) · same crop on web and app",
    aspect: 16 / 9,
    outW: 1920,
    outH: 1080,
    shape: "wide",
    mime: "image/webp",
    quality: 0.85,
    maxSourceMb: 15,
  },
  event_gallery: {
    id: "event_gallery",
    label: "Event photo",
    short: "Photo",
    hint: "Gallery image · what the event includes",
    aspect: 4 / 3,
    outW: 1200,
    outH: 900,
    shape: "rounded",
    mime: "image/webp",
    quality: 0.88,
    maxSourceMb: 12,
  },
  product_photo: {
    id: "product_photo",
    label: "Product photo",
    short: "Photo",
    hint: "Square crop · catalogue cover",
    aspect: 1,
    outW: 1200,
    outH: 1200,
    shape: "rounded",
    mime: "image/webp",
    quality: 0.9,
    maxSourceMb: 12,
  },
};

export function slotPreset(slot: ImageSlot): ImageSlotPreset {
  return IMAGE_SLOTS[slot];
}
