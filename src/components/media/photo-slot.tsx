"use client";

import { useRef, useState } from "react";
import { Camera, ImagePlus, Loader2, Trash2 } from "@/components/ui/icons";
import { ImageCropEditor } from "@/components/media/image-crop-editor";
import { btn } from "@/components/ui/button";
import { slotPreset, type ImageSlot } from "@/lib/image-presets";
import { uploadProfileMedia } from "@/lib/profile-media";
import { purgeReplacedMedia } from "@/lib/storage-cleanup";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Props = {
  slot: ImageSlot;
  url: string | null | undefined;
  onChange: (url: string | null) => void;
  /** Visual presentation of the current photo */
  variant?: "avatar" | "logo" | "cover";
  className?: string;
  /** Compact control (icon-only over media) vs card editor */
  mode?: "overlay" | "card";
  size?: number;
  disabled?: boolean;
};

/**
 * Pick → crop/resize editor → upload → callback with public URL.
 * Use on profile DP/cover and business logo/cover.
 */
export function PhotoSlot({
  slot,
  url,
  onChange,
  variant,
  className,
  mode = "card",
  size = 88,
  disabled,
}: Props) {
  const preset = slotPreset(slot);
  const authUser = useStore((s) => s.authUser);
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [editorOpen, setEditorOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const shape =
    variant ??
    (slot === "profile_avatar"
      ? "avatar"
      : slot === "business_logo" || slot === "community_avatar" || slot === "event_logo"
        ? "logo"
        : slot === "event_gallery"
          ? "logo"
          : "cover");

  function openPicker() {
    if (disabled || busy) return;
    inputRef.current?.click();
  }

  function onFile(f: File | null) {
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      toast("Please choose an image file (JPG, PNG, WebP…)", "danger");
      return;
    }
    const max = preset.maxSourceMb * 1024 * 1024;
    if (f.size > max) {
      toast(`Image is too large — keep under ${preset.maxSourceMb} MB`, "danger");
      return;
    }
    setFile(f);
    setEditorOpen(true);
  }

  async function onApply(blob: Blob) {
    setBusy(true);
    const previous = url || "";
    try {
      const { url: uploaded, error } = await uploadProfileMedia(blob, slot, authUser?.id ?? null);
      if (error || !uploaded) {
        toast(error ?? "Upload failed", "danger");
        return;
      }
      onChange(uploaded);
      // Drop previous object from Supabase / R2 / Bunny (cost saving)
      void purgeReplacedMedia(previous, uploaded);
      toast(`${preset.label} updated`, "success");
      setEditorOpen(false);
      setFile(null);
    } finally {
      setBusy(false);
    }
  }

  function clear() {
    const previous = url || "";
    onChange(null);
    void purgeReplacedMedia(previous, "");
    toast(`${preset.label} removed`, "info");
  }

  const input = (
    <input
      ref={inputRef}
      type="file"
      accept="image/jpeg,image/png,image/webp,image/heic,image/heif,image/*"
      className="hidden"
      disabled={disabled || busy}
      onChange={(e) => {
        void onFile(e.target.files?.[0] ?? null);
        e.target.value = "";
      }}
    />
  );

  const editor = (
    <ImageCropEditor
      open={editorOpen}
      file={file}
      slot={slot}
      onClose={() => {
        if (busy) return;
        setEditorOpen(false);
        setFile(null);
      }}
      onApply={onApply}
    />
  );

  if (mode === "overlay") {
    const isCover = shape === "cover";
    return (
      <>
        {input}
        <button
          type="button"
          onClick={openPicker}
          disabled={disabled || busy}
          aria-label={`Change ${preset.label}`}
          title={`Change ${preset.label}`}
          className={cn(
            "absolute z-10 flex items-center justify-center gap-1.5 bg-black/55 text-white backdrop-blur-sm transition hover:bg-black/70 disabled:opacity-60",
            isCover
              ? "right-3 bottom-3 min-h-8 rounded-xl px-2.5 py-1.5 text-[11px] font-bold"
              : "right-0 bottom-0 size-8 rounded-full ring-2 ring-card",
            className,
          )}
        >
          {busy ? (
            <Loader2 className={cn("animate-spin", isCover ? "size-3.5" : "size-3.5")} />
          ) : (
            <Camera className={isCover ? "size-3.5" : "size-3.5"} />
          )}
          {isCover ? <span>{url ? "Edit cover" : "Add cover"}</span> : null}
        </button>
        {editor}
      </>
    );
  }

  // Card mode — used inside edit modals
  return (
    <>
      {input}
      <div className={cn("rounded-xl border border-line bg-card-2/30 p-3", className)}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <div>
            <p className="text-[13px] font-bold">{preset.label}</p>
            <p className="text-[11px] text-ink-3">
              {preset.hint} · {preset.outW}×{preset.outH}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={openPicker}
            disabled={disabled || busy}
            className={cn(
              "relative shrink-0 overflow-hidden border border-dashed border-line bg-card transition hover:border-brand/40",
              shape === "avatar" && "rounded-full",
              shape === "logo" && "rounded-[28%]",
              shape === "cover" && "rounded-xl",
            )}
            style={
              shape === "cover"
                ? { width: 168, height: 56 }
                : { width: size, height: size }
            }
          >
            {url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={url} alt="" className="size-full object-cover" />
            ) : (
              <span className="flex size-full flex-col items-center justify-center gap-1 text-ink-3">
                <ImagePlus className="size-5" />
                <span className="text-[10px] font-semibold">Add</span>
              </span>
            )}
            {busy ? (
              <span className="absolute inset-0 grid place-items-center bg-black/40">
                <Loader2 className="size-5 animate-spin text-white" />
              </span>
            ) : null}
          </button>
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <button type="button" className={btn("soft", "sm", "w-full")} onClick={openPicker} disabled={busy}>
              <Camera className="size-3.5" />
              {url ? "Change & crop" : "Upload & crop"}
            </button>
            {url ? (
              <button type="button" className={btn("ghost", "sm", "w-full")} onClick={clear} disabled={busy}>
                <Trash2 className="size-3.5 text-danger" /> Remove
              </button>
            ) : null}
          </div>
        </div>
      </div>
      {editor}
    </>
  );
}
