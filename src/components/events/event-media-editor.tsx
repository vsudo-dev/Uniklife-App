"use client";

/**
 * Photos and videos the organiser attaches to an event.
 * Used by the admin composer and the host edit modal.
 */

import { useRef, useState } from "react";
import { Film, ImagePlus, Loader2, Play, Trash2, Upload } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import {
  galleryItemKind,
  MAX_EVENT_GALLERY,
  uploadEventMedia,
} from "@/lib/event-gallery";
import type { EventGalleryItem } from "@/lib/mock";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

export function EventMediaEditor({
  items,
  onChange,
  max = MAX_EVENT_GALLERY,
}: {
  items: EventGalleryItem[];
  onChange: (next: EventGalleryItem[]) => void;
  max?: number;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [label, setLabel] = useState("");
  const [pasteUrl, setPasteUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const remaining = Math.max(0, max - items.length);

  async function addFiles(files: FileList | File[]) {
    if (!remaining) {
      toast(`Gallery holds ${max} items`, "info");
      return;
    }
    const list = Array.from(files).slice(0, remaining);
    if (!list.length) return;
    setBusy(true);
    const next = [...items];
    for (const file of list) {
      const { url, kind, error } = await uploadEventMedia(file);
      if (error || !url) {
        toast(error || `Could not upload ${file.name}`, "danger");
        continue;
      }
      next.push({
        url,
        kind,
        label: label.trim() || undefined,
      });
    }
    setBusy(false);
    onChange(next.slice(0, max));
    setLabel("");
    if (next.length > items.length) toast("Added to the gallery", "success");
  }

  function addPastedUrl() {
    const url = pasteUrl.trim();
    if (!url) return;
    if (!/^https?:\/\//i.test(url)) {
      toast("Paste a full http(s) link", "danger");
      return;
    }
    if (!remaining) {
      toast(`Gallery holds ${max} items`, "info");
      return;
    }
    onChange(
      [
        ...items,
        { url, label: label.trim() || undefined },
      ].slice(0, max),
    );
    setPasteUrl("");
    setLabel("");
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[12px] font-bold text-ink">Photos &amp; videos</p>
          <p className="text-[11px] text-ink-3">
            What the room looks like — venue, agenda, clips. Members see these on the event page.
          </p>
        </div>
        <span className="text-[11px] font-semibold text-ink-3">
          {items.length}/{max}
        </span>
      </div>

      {items.length > 0 ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((item, i) => {
            const video = galleryItemKind(item) === "video";
            return (
              <div
                key={`${item.url}-${i}`}
                className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-line bg-card-2"
              >
                {video ? (
                  item.thumb ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={item.thumb} alt="" className="size-full object-cover" />
                  ) : (
                    <video
                      src={item.url}
                      className="size-full object-cover"
                      muted
                      playsInline
                      preload="metadata"
                    />
                  )
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={item.url} alt={item.label || ""} className="size-full object-cover" />
                )}
                {video ? (
                  <span className="pointer-events-none absolute inset-0 grid place-items-center bg-black/25">
                    <span className="grid size-9 place-items-center rounded-full bg-white/95 text-ink shadow-soft">
                      <Play className="size-4" />
                    </span>
                  </span>
                ) : null}
                {item.label ? (
                  <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/65 to-transparent px-2 py-1.5 text-[10px] font-semibold text-white">
                    {item.label}
                  </span>
                ) : null}
                <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 rounded-full bg-black/55 px-1.5 py-0.5 text-[9px] font-bold tracking-wide text-white uppercase">
                  {video ? <Film className="size-2.5" /> : <ImagePlus className="size-2.5" />}
                  {video ? "Video" : "Photo"}
                </span>
                <button
                  type="button"
                  onClick={() => onChange(items.filter((_, j) => j !== i))}
                  className="absolute top-1.5 right-1.5 grid size-7 place-items-center rounded-full bg-black/55 text-white opacity-0 transition group-hover:opacity-100 max-sm:opacity-100"
                  aria-label="Remove from gallery"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      ) : null}

      {remaining > 0 ? (
        <div className="space-y-2 rounded-xl border border-dashed border-line bg-card-2/40 p-3">
          <input
            className="w-full rounded-xl border border-line bg-card px-3 py-2 text-[12px] text-ink placeholder:text-ink-3 focus:border-events focus:outline-none"
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            placeholder="Optional caption (venue hall, welcome clip…)"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
              className={cn(btn("soft", "sm"), busy && "opacity-60")}
            >
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
              Upload photo or video
            </button>
            <input
              ref={inputRef}
              type="file"
              accept="image/*,video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = e.target.files;
                e.target.value = "";
                if (files?.length) void addFiles(files);
              }}
            />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              className="min-w-0 flex-1 rounded-xl border border-line bg-card px-3 py-2 text-[12px] text-ink placeholder:text-ink-3 focus:border-events focus:outline-none"
              value={pasteUrl}
              onChange={(e) => setPasteUrl(e.target.value)}
              placeholder="…or paste an image, video or YouTube URL"
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addPastedUrl();
                }
              }}
            />
            <button type="button" onClick={addPastedUrl} className={btn("outline", "sm")}>
              Add link
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
