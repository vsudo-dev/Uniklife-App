"use client";

import { supabase } from "@/lib/supabase/client";
import { maybeCompressImage } from "@/lib/image-compress";
import type { PostMediaItem } from "@/lib/mock";

function localId(prefix = "med"): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export type LocalMediaDraft = {
  id: string;
  file: File;
  kind: PostMediaItem["kind"];
  /** Object URL for local preview (revoke when removed). */
  previewUrl: string;
  name: string;
};

const IMAGE_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
  "image/avif",
  // Rendered via <img> everywhere, so embedded scripts never execute.
  "image/svg+xml",
]);
const GIF_TYPES = new Set(["image/gif"]);
const VIDEO_TYPES = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
  "video/x-m4v",
  "video/3gpp",
]);

const MAX_IMAGE_BYTES = 12 * 1024 * 1024; // 12 MB
const MAX_VIDEO_BYTES = 80 * 1024 * 1024; // 80 MB
const MAX_DOC_BYTES = 25 * 1024 * 1024; // 25 MB
const MAX_FILES = 10;

export function detectMediaKind(file: File): PostMediaItem["kind"] | null {
  const t = file.type.toLowerCase();
  if (GIF_TYPES.has(t) || file.name.toLowerCase().endsWith(".gif")) return "gif";
  if (IMAGE_TYPES.has(t) || t.startsWith("image/")) return "image";
  if (VIDEO_TYPES.has(t) || t.startsWith("video/")) return "video";
  if (t === "application/pdf" || t.startsWith("application/") || t.startsWith("text/"))
    return "doc";
  // Some Windows configs report empty mime for office files — go by extension.
  if (!t && /\.(pdf|docx?|pptx?|xlsx?|csv|txt|md)$/i.test(file.name)) return "doc";
  return null;
}

export function acceptFor(kind: "image" | "video" | "gif" | "doc" | "any"): string {
  if (kind === "image")
    return "image/jpeg,image/png,image/webp,image/heic,image/avif,image/svg+xml,.svg";
  if (kind === "gif") return "image/gif";
  if (kind === "video") return "video/mp4,video/webm,video/quicktime,.mp4,.mov,.webm";
  if (kind === "doc")
    return ".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt,.md,application/pdf";
  return "image/*,video/*,.gif,.mp4,.mov,.webm,.png,.jpg,.jpeg,.webp,.svg,.pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv,.txt";
}

export function filesToDrafts(files: FileList | File[]): { drafts: LocalMediaDraft[]; errors: string[] } {
  const list = Array.from(files);
  const drafts: LocalMediaDraft[] = [];
  const errors: string[] = [];

  for (const file of list) {
    if (drafts.length >= MAX_FILES) {
      errors.push(`You can attach up to ${MAX_FILES} files.`);
      break;
    }
    const kind = detectMediaKind(file);
    if (!kind) {
      errors.push(`Unsupported file: ${file.name}`);
      continue;
    }
    const max =
      kind === "video" ? MAX_VIDEO_BYTES : kind === "doc" ? MAX_DOC_BYTES : MAX_IMAGE_BYTES;
    if (file.size > max) {
      errors.push(`${file.name} is too large (max ${Math.round(max / (1024 * 1024))} MB).`);
      continue;
    }
    drafts.push({
      id: localId("med"),
      file,
      kind,
      previewUrl: URL.createObjectURL(file),
      name: file.name,
    });
  }
  return { drafts, errors };
}

export function revokeDrafts(drafts: LocalMediaDraft[]) {
  for (const d of drafts) {
    try {
      URL.revokeObjectURL(d.previewUrl);
    } catch {
      /* ignore */
    }
  }
}

/** Map UI kind → Supabase media_kind enum (image | video | doc). */
function storageKind(kind: PostMediaItem["kind"]): "image" | "video" | "doc" {
  if (kind === "video") return "video";
  if (kind === "doc") return "doc";
  return "image"; // image + gif
}

function extOf(file: File, kind: PostMediaItem["kind"]): string {
  const fromName = file.name.split(".").pop()?.toLowerCase();
  if (fromName && fromName.length <= 5) return fromName;
  if (kind === "gif") return "gif";
  if (kind === "video") return "mp4";
  if (kind === "doc") return "pdf";
  return "jpg";
}

/**
 * Upload drafts to Supabase Storage (`post-media` bucket).
 * Falls back to local blob URLs when Supabase is unavailable (demo / offline).
 */
export async function uploadPostMediaDrafts(
  drafts: LocalMediaDraft[],
  userId: string | null,
): Promise<PostMediaItem[]> {
  if (drafts.length === 0) return [];

  const sb = supabase;
  if (!sb || !userId) {
    // Local / demo fallback — blob URLs work for the session only.
    return drafts.map((d) => ({
      id: d.id,
      kind: d.kind,
      url: d.previewUrl,
      label: d.name,
    }));
  }

  const uploaded: PostMediaItem[] = [];
  for (const d of drafts) {
    // Compress images to WebP (downscaled) before upload. GIF/SVG/video/doc
    // pass through untouched; a failure returns the original file.
    const file = d.kind === "image" ? await maybeCompressImage(d.file) : d.file;

    // 1) Route through the `storage` gateway → R2 / Bunny / Supabase per admin config.
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("kind", d.kind);
      fd.append("service", "posts");
      const { data, error } = await sb.functions.invoke("storage", { body: fd });
      if (!error && data?.url) {
        uploaded.push({ id: d.id, kind: d.kind, url: data.url, label: d.name });
        continue;
      }
    } catch {
      /* gateway not deployed / unreachable — fall back to direct Supabase Storage */
    }

    // 2) Fallback: direct Supabase Storage upload.
    const ext = file === d.file ? extOf(d.file, d.kind) : "webp";
    const path = `${userId}/${Date.now()}-${d.id}.${ext}`;
    const { error } = await sb.storage.from("post-media").upload(path, file, {
      cacheControl: "3600",
      upsert: false,
      contentType: file.type || undefined,
    });
    if (error) {
      // Keep local preview so the post still shows something.
      uploaded.push({ id: d.id, kind: d.kind, url: d.previewUrl, label: d.name });
      continue;
    }
    const { data } = sb.storage.from("post-media").getPublicUrl(path);
    uploaded.push({
      id: d.id,
      kind: d.kind,
      url: data.publicUrl,
      label: d.name,
    });
  }
  return uploaded;
}

export { storageKind, MAX_FILES };
