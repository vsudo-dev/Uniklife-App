"use client";

/**
 * Create / edit a PRODUCT listing.
 *
 * Gallery uses the same pick → crop → upload flow as DP / cover (PhotoSlot),
 * not raw file attach. Replacing or removing a photo purges the old object
 * from storage. Max 4 images; first is marketplace cover.
 */

import { useEffect, useRef, useState } from "react";
import { Camera, ImagePlus, Loader2, Package, Trash2 } from "lucide-react";
import { ImageCropEditor } from "@/components/media/image-crop-editor";
import { Modal, Field } from "@/components/ui/modal";
import { btn } from "@/components/ui/button";
import {
  MAX_FEATURED_PRODUCTS,
  PRODUCT_IMAGE_MAX,
  countFeaturedProducts,
  saveProduct,
  type Listing,
} from "@/lib/catalogue";
import { slotPreset } from "@/lib/image-presets";
import { uploadProfileMedia } from "@/lib/profile-media";
import { purgeReplacedMedia } from "@/lib/storage-cleanup";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type GalleryItem = {
  /** product_media.id when already saved */
  id?: string;
  url: string;
  /** Local key for React */
  key: string;
};

type Props = {
  open: boolean;
  onClose: () => void;
  businessId: string;
  /** Existing product to edit; omit to create. */
  product?: Listing | null;
  onSaved?: () => void;
};

export function ProductModal({ open, onClose, businessId, product, onSaved }: Props) {
  const authUser = useStore((s) => s.authUser);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [unit, setUnit] = useState("");
  const [moq, setMoq] = useState("");
  const [city, setCity] = useState("");
  const [active, setActive] = useState(true);
  const [featured, setFeatured] = useState(false);
  const [featuredSlotsLeft, setFeaturedSlotsLeft] = useState(MAX_FEATURED_PRODUCTS);
  const [gallery, setGallery] = useState<GalleryItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);

  // Crop editor state
  const fileRef = useRef<HTMLInputElement>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const [cropOpen, setCropOpen] = useState(false);
  /** When set, crop apply replaces this gallery index instead of appending. */
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    setTitle(product?.title ?? "");
    setDescription(product?.description ?? "");
    setPrice(product?.price != null ? String(product.price) : "");
    setUnit(product?.unit ?? "");
    setMoq(product?.moq ?? "");
    setCity(product?.city ?? "");
    setActive(product?.active !== false);
    setFeatured(product?.featured === true);
    setGallery(
      (product?.media ?? [])
        .filter((m) => m.url)
        .slice(0, PRODUCT_IMAGE_MAX)
        .map((m, i) => ({
          id: m.id,
          url: m.url,
          key: m.id || `m-${i}-${m.url.slice(-12)}`,
        })),
    );
    setCropFile(null);
    setCropOpen(false);
    setReplaceIndex(null);
    void countFeaturedProducts(businessId, product?.id).then((n) => {
      setFeaturedSlotsLeft(Math.max(0, MAX_FEATURED_PRODUCTS - n));
    });
  }, [open, product, businessId]);

  function openPicker(forIndex: number | null = null) {
    if (uploading || busy) return;
    if (forIndex === null && gallery.length >= PRODUCT_IMAGE_MAX) {
      toast(`Up to ${PRODUCT_IMAGE_MAX} product photos`, "info");
      return;
    }
    setReplaceIndex(forIndex);
    fileRef.current?.click();
  }

  function onFilePicked(f: File | null) {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      toast("Please choose an image (JPG, PNG, WebP…)", "danger");
      return;
    }
    const preset = slotPreset("product_photo");
    if (f.size > preset.maxSourceMb * 1024 * 1024) {
      toast(`Image is too large — keep under ${preset.maxSourceMb} MB`, "danger");
      return;
    }
    setCropFile(f);
    setCropOpen(true);
  }

  async function onCropApply(blob: Blob) {
    setUploading(true);
    try {
      const { url, error } = await uploadProfileMedia(
        blob,
        "product_photo",
        authUser?.id ?? null,
      );
      if (error || !url) {
        toast(error ?? "Upload failed", "danger");
        return;
      }

      if (replaceIndex != null && gallery[replaceIndex]) {
        const prev = gallery[replaceIndex];
        setGallery((g) =>
          g.map((item, i) =>
            i === replaceIndex
              ? { ...item, url, key: `new-${Date.now()}` }
              : item,
          ),
        );
        // Purge previous object now (row may still point at old until save, but
        // we update url in local state; on save sync will purge again safely).
        void purgeReplacedMedia(prev.url, url);
      } else {
        setGallery((g) => {
          if (g.length >= PRODUCT_IMAGE_MAX) return g;
          return [...g, { url, key: `new-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` }];
        });
      }

      setCropOpen(false);
      setCropFile(null);
      setReplaceIndex(null);
      toast("Photo ready — save to publish", "success");
    } finally {
      setUploading(false);
    }
  }

  function removePhoto(index: number) {
    const item = gallery[index];
    if (!item) return;
    setGallery((g) => g.filter((_, i) => i !== index));
    // If not yet saved to this product (no id), purge immediately
    if (!item.id) void purgeReplacedMedia(item.url, "");
    // Saved rows: purge happens on save via syncProductMedia delete path
  }

  async function submit() {
    if (!title.trim()) {
      toast("Give the product a name", "danger");
      return;
    }
    const amount = Number(String(price).replace(/[^0-9.]/g, ""));
    if (!amount || amount <= 0) {
      toast("Enter a valid price", "danger");
      return;
    }
    if (featured && !product?.featured && featuredSlotsLeft <= 0) {
      toast(
        `You can feature at most ${MAX_FEATURED_PRODUCTS} products. Unfeature another first.`,
        "danger",
      );
      return;
    }
    setBusy(true);
    const { error } = await saveProduct({
      id: product?.id,
      businessId,
      title,
      description,
      price: amount,
      unit,
      moq,
      city,
      active,
      featured,
      media: gallery.map((g) => ({ id: g.id, url: g.url })),
    });
    setBusy(false);
    if (error) {
      toast(error, "danger");
      return;
    }
    toast(product?.id ? "Product updated" : "Product listed", "success");
    onSaved?.();
    onClose();
  }

  const preset = slotPreset("product_photo");

  return (
    <>
      <Modal
        open={open}
        onClose={() => {
          if (busy || uploading) return;
          onClose();
        }}
        title={product?.id ? "Edit product" : "Add product"}
        sub="Title, price and photos — first photo is the marketplace cover"
        footer={
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              disabled={busy || uploading}
              className={btn("outline", "md", "flex-1 sm:flex-none")}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void submit()}
              disabled={busy || uploading}
              className={btn("market", "md", "flex-1 sm:flex-none")}
            >
              {busy ? (
                <>
                  <Loader2 className="size-3.5 animate-spin" /> Saving…
                </>
              ) : product?.id ? (
                "Save product"
              ) : (
                "Publish product"
              )}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          {/* Gallery — pick → crop → upload (same as DP/cover) */}
          <div>
            <div className="mb-2 flex items-baseline justify-between">
              <p className="text-xs font-semibold text-ink-2">Photos</p>
              <p className="text-[11px] text-ink-3">
                {gallery.length}/{PRODUCT_IMAGE_MAX} · {preset.hint}
              </p>
            </div>
            <div className="grid grid-cols-4 gap-2">
              {gallery.map((item, i) => (
                <div
                  key={item.key}
                  className="group relative aspect-square overflow-hidden rounded-xl border border-line bg-card-2"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={item.url} alt="" className="size-full object-cover" />
                  {i === 0 && (
                    <span className="absolute bottom-1 left-1 rounded bg-black/55 px-1.5 py-0.5 text-[9px] font-bold text-white">
                      Cover
                    </span>
                  )}
                  <div className="absolute inset-0 flex items-center justify-center gap-1 bg-black/0 opacity-0 transition group-hover:bg-black/40 group-hover:opacity-100 max-sm:bg-black/40 max-sm:opacity-100">
                    <button
                      type="button"
                      onClick={() => openPicker(i)}
                      className="flex size-8 items-center justify-center rounded-full bg-white/95 text-ink shadow-soft"
                      aria-label="Replace photo"
                      title="Replace & crop"
                    >
                      <Camera className="size-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removePhoto(i)}
                      className="flex size-8 items-center justify-center rounded-full bg-white/95 text-danger shadow-soft"
                      aria-label="Remove photo"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </div>
                </div>
              ))}
              {gallery.length < PRODUCT_IMAGE_MAX && (
                <button
                  type="button"
                  onClick={() => openPicker(null)}
                  disabled={uploading}
                  className="flex aspect-square flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-line-strong bg-card-2/50 transition hover:border-market/40 disabled:opacity-50"
                >
                  {uploading ? (
                    <Loader2 className="size-4 animate-spin text-ink-3" />
                  ) : (
                    <>
                      <ImagePlus className="size-4 text-ink-3" />
                      <span className="text-[10px] font-semibold text-ink-3">
                        {gallery.length === 0 ? "Add & crop" : "+"}
                      </span>
                    </>
                  )}
                </button>
              )}
            </div>
            <p className="mt-1.5 text-[11px] text-ink-3">
              Upload opens the crop editor (like profile photo) before the image is saved.
            </p>
          </div>

          <Field label="Product title *">
            <input
              className="input text-[15px]"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Brass CNC inserts (M6)"
              autoFocus
            />
          </Field>

          <div className="grid grid-cols-2 gap-3">
            <Field label="Price *">
              <input
                className="input"
                value={price}
                onChange={(e) => setPrice(e.target.value)}
                placeholder="₹18"
                inputMode="decimal"
              />
            </Field>
            <Field label="Unit">
              <input
                className="input"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="/pc"
              />
            </Field>
            <Field label="MOQ">
              <input
                className="input"
                value={moq}
                onChange={(e) => setMoq(e.target.value)}
                placeholder="MOQ 5,000"
              />
            </Field>
            <Field label="City">
              <input
                className="input"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="City"
              />
            </Field>
          </div>

          <Field label="Description">
            <textarea
              className="input min-h-24 resize-y"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Specs, materials, lead time, certifications…"
            />
          </Field>

          <div className="space-y-2">
            {product?.id ? (
              <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-line bg-card-2/40 px-3 py-2.5">
                <input
                  type="checkbox"
                  checked={active}
                  onChange={(e) => setActive(e.target.checked)}
                  className="size-4 rounded border-line accent-[var(--brand)]"
                />
                <span className="min-w-0">
                  <span className="block text-[13px] font-semibold text-ink">Published</span>
                  <span className="block text-[11px] text-ink-3">
                    Uncheck to hide from marketplace while keeping the listing
                  </span>
                </span>
              </label>
            ) : null}

            <label
              className={cn(
                "flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5",
                featured
                  ? "border-gold/30 bg-gold/10"
                  : "border-line bg-card-2/40",
                !featured && featuredSlotsLeft <= 0 && !product?.featured && "opacity-60",
              )}
            >
              <input
                type="checkbox"
                checked={featured}
                disabled={!featured && featuredSlotsLeft <= 0 && !product?.featured}
                onChange={(e) => setFeatured(e.target.checked)}
                className="size-4 rounded border-line accent-[var(--color-gold,#f59e0b)]"
              />
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-ink">
                  Feature on profiles
                </span>
                <span className="block text-[11px] text-ink-3">
                  Pin to the top of your business page and personal product tab
                  {" · "}
                  {product?.featured
                    ? "Currently featured"
                    : featuredSlotsLeft > 0
                      ? `${featuredSlotsLeft} of ${MAX_FEATURED_PRODUCTS} slots free`
                      : `Limit reached (${MAX_FEATURED_PRODUCTS} max)`}
                </span>
              </span>
            </label>
          </div>

          {!product?.id && (
            <p className="flex items-center gap-2 text-[12px] text-ink-3">
              <Package className="size-3.5 shrink-0 text-market" />
              Lists on marketplace, your business page and workspace catalogue.
            </p>
          )}
        </div>
      </Modal>

      <input
        ref={fileRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*"
        className="hidden"
        onChange={(e) => {
          void onFilePicked(e.target.files?.[0] ?? null);
          e.target.value = "";
        }}
      />

      <ImageCropEditor
        open={cropOpen}
        file={cropFile}
        slot="product_photo"
        onClose={() => {
          if (uploading) return;
          setCropOpen(false);
          setCropFile(null);
          setReplaceIndex(null);
        }}
        onApply={onCropApply}
      />
    </>
  );
}
