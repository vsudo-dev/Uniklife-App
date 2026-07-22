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
   • Never INFLATE: if the WebP isn't smaller and we didn't downscale, keep the
     original file.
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

  const source = await decode(file);
  if (!source) return file;

  const srcW = "width" in source ? source.width : (source as HTMLImageElement).naturalWidth;
  const srcH = "height" in source ? source.height : (source as HTMLImageElement).naturalHeight;
  if (!srcW || !srcH) {
    if ("close" in source) source.close();
    return file;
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
    return file;
  }
  ctx.drawImage(source as CanvasImageSource, 0, 0, w, h);
  if ("close" in source) source.close();

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/webp", quality);
  });
  if (!blob || blob.size === 0) return file;

  // Don't inflate: if we didn't shrink the dimensions and the WebP is no
  // smaller (already-optimized small image), keep the original.
  if (!downscaled && blob.size >= file.size) return file;

  const baseName = file.name.replace(/\.[^./\\]+$/, "") || "image";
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
