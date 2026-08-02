/**
 * GENERATED — do not edit by hand.
 *
 * Written by scripts/publish-marketing-images.mjs. Regenerate with:
 *   node --env-file=.env.local scripts/publish-marketing-images.mjs
 *
 * URLs are content-addressed: the hash is of the encoded WebP, so replacing a
 * photograph produces new URLs and the year-long immutable cache on the old
 * ones can never serve stale bytes. Hand-editing this file would break that
 * guarantee — and point a srcset entry at an object nobody uploaded.
 */

export type MarketingPhoto = {
  width: number;
  height: number;
  src: string;
  srcSet: string;
};

export const MARKETING_PHOTOS = {
  "msme-networking-hero": {
    width: 1672,
    height: 941,
    src: "https://storage.unikbiz.com/marketing/msme-networking-hero-1672.c2631346.webp",
    srcSet:
      "https://storage.unikbiz.com/marketing/msme-networking-hero-640.99b87415.webp 640w, https://storage.unikbiz.com/marketing/msme-networking-hero-960.c6476b11.webp 960w, https://storage.unikbiz.com/marketing/msme-networking-hero-1280.b859bc32.webp 1280w, https://storage.unikbiz.com/marketing/msme-networking-hero-1672.c2631346.webp 1672w",
  },
  "msme-community-network": {
    width: 1448,
    height: 1086,
    src: "https://storage.unikbiz.com/marketing/msme-community-network-1448.d491efa1.webp",
    srcSet:
      "https://storage.unikbiz.com/marketing/msme-community-network-640.01557275.webp 640w, https://storage.unikbiz.com/marketing/msme-community-network-960.84637abd.webp 960w, https://storage.unikbiz.com/marketing/msme-community-network-1448.d491efa1.webp 1448w",
  },
} satisfies Record<string, MarketingPhoto>;
