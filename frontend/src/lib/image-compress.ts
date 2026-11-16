"use client";

/* ---------------------------------------------------------------------------
   Client-side image compression.

   Any raster image → WebP, high quality (visually lossless) + downscaled so
   oversized phone photos (often 4000px+) don't ship at full size. Runs in the
   browser at upload time via <canvas>, so there is zero server compute and it
   works with the existing storage gateway unchanged (it just stores the bytes).

   Safety rules:
   • Never touch SVG (vector — rasterizing destroys it) or animated GIF
     (canvas keeps only the first frame).
   • Never re-inflate a WebP: if the source is already WebP and re-encoding
     isn't smaller (and we didn't downscale), keep it. Other formats always
     come out as WebP.
   • Fail-safe: any decode/encode error returns the original file untouched, so
     an upload never breaks because compression failed.
--------------------------------------------------------------------------- */

export type CompressOptions = {
  /** Longest edge in px; larger images are scaled down to fit. */
  maxEdge?: number;
  /** WebP quality 0–1 (0.9 ≈ no visible loss). */
  quality?: number;
};

const DEFAULT_MAX_EDGE = 2560;
const DEFAULT_QUALITY = 0.9;

/** Raster images we can safely re-encode to WebP. */
function isCompressibleImage(file: File): boolean {
  const t = (file.type || "").toLowerCase();
  if (t.startsWith("image/")) {
    if (t.includes("svg")) return false; // vector
    if (t.includes("gif")) return false; // may be animated
    return true;
  }
  // Some browsers report an empty mime for HEIC/HEIF etc. — go by extension,
  // but still exclude svg/gif.
  if (!t && /\.(jpe?g|png|webp|heic|heif|avif|bmp|tiff?)$/i.test(file.name)) return true;
  return false;
}

/** iPhone photos are HEIC/HEIF — a format browsers can neither decode via
    <canvas> nor display. Detect them so we can run them through a WASM decoder
    first. */
function isHeic(file: File): boolean {
  const t = (file.type || "").toLowerCase();
  return t.includes("heic") || t.includes("heif") || /\.(heic|heif)$/i.test(file.name);
}

/** Decode a HEIC/HEIF file to a JPEG File (via libheif WASM, loaded lazily only
    when an iPhone image is actually encountered). Returns null on failure. */
async function heicToJpegFile(file: File): Promise<File | null> {
  try {
    const heic2any = (await import("heic2any")).default;
    const converted = await heic2any({ blob: file, toType: "image/jpeg", quality: 0.94 });
    const blob = Array.isArray(converted) ? converted[0] : converted;
    if (!blob) return null;
    const base = file.name.replace(/\.(heic|heif)$/i, "") || "photo";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
  } catch {
    return null;
  }
}

async function decode(file: File): Promise<ImageBitmap | HTMLImageElement | null> {
  // createImageBitmap is fastest + handles orientation in modern browsers.
  try {
    if (typeof createImageBitmap === "function") {
      return await createImageBitmap(file, { imageOrientation: "from-image" } as ImageBitmapOptions);
    }
  } catch {
    /* fall through to <img> */
  }
  // Fallback: decode via an <img> + object URL.
  try {
    const url = URL.createObjectURL(file);
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("decode failed"));
      img.src = url;
    });
    URL.revokeObjectURL(url);
    return img;
  } catch {
    return null;
  }
}

/**
 * Compress an image File to WebP (downscaled to `maxEdge`). Returns the original
 * File unchanged for non-images, SVG/GIF, SSR, or on any failure.
 */
export async function compressImageToWebp(file: File, opts: CompressOptions = {}): Promise<File> {
  if (typeof window === "undefined" || typeof document === "undefined") return file;
  if (!isCompressibleImage(file)) return file;

  const maxEdge = opts.maxEdge ?? DEFAULT_MAX_EDGE;
  const quality = opts.quality ?? DEFAULT_QUALITY;

  // iPhone HEIC/HEIF: decode to JPEG first (the browser can't), then continue
  // through the normal downscale + WebP path below. If the decode fails we
  // return the original so the upload still goes through.
  let work = file;
  if (isHeic(file)) {
    const jpg = await heicToJpegFile(file);
    if (!jpg) return file;
    work = jpg;
  }

  const source = await decode(work);
  if (!source) return work;

  const srcW = "width" in source ? source.width : (source as HTMLImageElement).naturalWidth;
  const srcH = "height" in source ? source.height : (source as HTMLImageElement).naturalHeight;
  if (!srcW || !srcH) {
    if ("close" in source) source.close();
    return work;
  }

  let w = srcW;
  let h = srcH;
  const longEdge = Math.max(w, h);
  if (longEdge > maxEdge) {
    const scale = maxEdge / longEdge;
    w = Math.max(1, Math.round(w * scale));
    h = Math.max(1, Math.round(h * scale));
  }
  const downscaled = w !== srcW || h !== srcH;

  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    if ("close" in source) source.close();
    return work;
  }
  ctx.drawImage(source as CanvasImageSource, 0, 0, w, h);
  if ("close" in source) source.close();

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/webp", quality);
  });
  if (!blob || blob.size === 0) return work;

  // Don't inflate: if we didn't shrink the dimensions and the WebP is no
  // smaller (already-optimized small image), keep the working file. For HEIC
  // `work` is the decoded JPEG — never the original HEIC (browsers can't show
  // it), so an iPhone photo always comes out viewable.
  // Only applies to files that are already WebP — every upload ends up WebP.
  const alreadyWebp = (work.type || "").toLowerCase() === "image/webp";
  if (alreadyWebp && !downscaled && blob.size >= work.size) return work;

  const baseName = work.name.replace(/\.[^./\\]+$/, "") || "image";
  return new File([blob], `${baseName}.webp`, {
    type: "image/webp",
    lastModified: Date.now(),
  });
}

/** Compress only when the file is an image; otherwise return it as-is.
    Convenience for upload paths that also carry videos/docs. */
export async function maybeCompressImage(file: File, opts?: CompressOptions): Promise<File> {
  return isCompressibleImage(file) ? compressImageToWebp(file, opts) : file;
}

/**
 * Center-crop an image to exactly outW × outH (cover-fit, centered — the same
 * crop `object-cover` shows) and encode it as WebP. Used for fixed-ratio slots
 * like the 16:9 event banner so one upload looks identical on web and mobile.
 * Returns null on failure (SVG/GIF, decode error) so the caller can fall back.
 */
export async function cropToWebp(file: File, outW: number, outH: number, quality = 0.85): Promise<File | null> {
  if (typeof document === "undefined" || !isCompressibleImage(file)) return null;
  let work = file;
  if (isHeic(file)) {
    const jpg = await heicToJpegFile(file);
    if (!jpg) return null;
    work = jpg;
  }
  const source = await decode(work);
  if (!source) return null;
  const sw = "naturalWidth" in source ? source.naturalWidth : source.width;
  const sh = "naturalHeight" in source ? source.naturalHeight : source.height;
  if (!sw || !sh) {
    if ("close" in source) source.close();
    return null;
  }
  const target = outW / outH;
  let cw = sw;
  let ch = sh;
  if (sw / sh > target) cw = Math.round(sh * target);
  else ch = Math.round(sw / target);
  const sx = Math.round((sw - cw) / 2);
  const sy = Math.round((sh - ch) / 2);
  // Never upscale: a smaller source keeps its own (cropped) size.
  const scale = Math.min(1, outW / cw);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(cw * scale));
  canvas.height = Math.max(1, Math.round(ch * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    if ("close" in source) source.close();
    return null;
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(source as CanvasImageSource, sx, sy, cw, ch, 0, 0, canvas.width, canvas.height);
  if ("close" in source) source.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", quality));
  if (!blob || blob.size === 0 || blob.type !== "image/webp") return null;
  const base = work.name.replace(/\.[^./\\]+$/, "") || "image";
  return new File([blob], `${base}.webp`, { type: "image/webp", lastModified: Date.now() });
}
