/**
 * Event gallery — photos and videos the organiser attaches so the event
 * page can show what the room looks like.
 *
 * Stored as jsonb on events.gallery. Kind is optional on old rows; we infer
 * it from the URL so a video uploaded before this field existed still plays.
 */

import type { EventGalleryItem } from "@/lib/mock";
import { supabase } from "@/lib/supabase/client";
import { maybeCompressImage } from "@/lib/image-compress";

export const MAX_EVENT_GALLERY = 24;
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const MAX_VIDEO_BYTES = 80 * 1024 * 1024;

const VIDEO_EXT = /\.(mp4|webm|mov|m4v|3gp)(\?|#|$)/i;
const VIDEO_HOST = /(youtube\.com|youtu\.be|vimeo\.com)\//i;

export function galleryItemKind(
  item: Pick<EventGalleryItem, "url" | "kind">,
): "image" | "video" {
  if (item.kind === "video" || item.kind === "image") return item.kind;
  return inferGalleryKind(item.url);
}

export function inferGalleryKind(url: string): "image" | "video" {
  const u = (url || "").trim();
  if (!u) return "image";
  if (VIDEO_EXT.test(u) || VIDEO_HOST.test(u)) return "video";
  return "image";
}

export function isExternalVideoUrl(url: string): boolean {
  return VIDEO_HOST.test(url || "");
}

export function parseEventGallery(raw: unknown): EventGalleryItem[] {
  if (!Array.isArray(raw)) return [];
  const out: EventGalleryItem[] = [];
  for (const item of raw) {
    if (typeof item === "string" && item.trim()) {
      const url = item.trim();
      out.push({ url, kind: inferGalleryKind(url) });
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const url = typeof o.url === "string" ? o.url.trim() : "";
    if (!url) continue;
    const kindRaw = typeof o.kind === "string" ? o.kind.toLowerCase() : "";
    const kind: EventGalleryItem["kind"] =
      kindRaw === "video" || kindRaw === "image"
        ? kindRaw
        : inferGalleryKind(url);
    const label = typeof o.label === "string" && o.label.trim() ? o.label.trim() : undefined;
    const thumb = typeof o.thumb === "string" && o.thumb.trim() ? o.thumb.trim() : undefined;
    out.push({ url, label, kind, thumb });
  }
  return out.slice(0, MAX_EVENT_GALLERY);
}

export function serializeEventGallery(list?: EventGalleryItem[]) {
  return (list || [])
    .filter((g) => g?.url?.trim())
    .slice(0, MAX_EVENT_GALLERY)
    .map((g) => ({
      url: g.url.trim(),
      label: g.label?.trim() || null,
      kind: galleryItemKind(g),
      thumb: g.thumb?.trim() || null,
    }));
}

function detectFileKind(file: File): "image" | "video" | null {
  const t = (file.type || "").toLowerCase();
  if (t.startsWith("video/") || VIDEO_EXT.test(file.name)) return "video";
  if (t.startsWith("image/") || t === "image/gif") return "image";
  return null;
}

/** Upload a photo or video through the storage gateway (Cloudflare R2). */
export async function uploadEventMedia(
  file: File,
): Promise<{ url: string | null; kind: "image" | "video"; error: string | null }> {
  const kind = detectFileKind(file);
  if (!kind) {
    return { url: null, kind: "image", error: "Choose a photo (JPG, PNG, WebP) or a video (MP4, WebM, MOV)." };
  }
  const max = kind === "video" ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (file.size > max) {
    return {
      url: null,
      kind,
      error: `${file.name} is too large (max ${Math.round(max / (1024 * 1024))} MB).`,
    };
  }

  const body = kind === "image" ? await maybeCompressImage(file) : file;

  if (!supabase) {
    return { url: URL.createObjectURL(body), kind, error: null };
  }

  try {
    const fd = new FormData();
    fd.append("file", body);
    fd.append("kind", kind);
    fd.append("service", kind === "video" ? "posts" : "covers");
    const { data, error } = await supabase.functions.invoke("storage", { body: fd });
    if (error) return { url: null, kind, error: error.message || "Upload failed" };
    if (data?.url) return { url: String(data.url), kind, error: null };
    return {
      url: null,
      kind,
      error: (data as { error?: string })?.error || "Upload failed",
    };
  } catch (e) {
    return { url: null, kind, error: e instanceof Error ? e.message : "Upload failed" };
  }
}
