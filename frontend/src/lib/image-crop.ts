/* Canvas helpers for load → pan/zoom crop → exact-size export. */

import type { ImageSlotPreset } from "./image-presets";

export type CropView = {
  /** Scale relative to the minimum scale that covers the crop frame */
  zoom: number;
  /** Pan in crop-frame pixels (image centre offset from frame centre) */
  offsetX: number;
  offsetY: number;
};

export const DEFAULT_CROP_VIEW: CropView = { zoom: 1, offsetX: 0, offsetY: 0 };

export function loadImageFromFile(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read this image"));
    };
    img.src = url;
  });
}

export function loadImageFromUrl(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load image"));
    img.src = src;
  });
}

/** Minimum scale so the image fully covers a frame of frameW × frameH. */
export function coverScale(imgW: number, imgH: number, frameW: number, frameH: number): number {
  return Math.max(frameW / imgW, frameH / imgH);
}

export function clampCropView(
  view: CropView,
  imgW: number,
  imgH: number,
  frameW: number,
  frameH: number,
): CropView {
  const zoom = Math.min(4, Math.max(1, view.zoom));
  const base = coverScale(imgW, imgH, frameW, frameH);
  const scale = base * zoom;
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const maxX = Math.max(0, (drawW - frameW) / 2);
  const maxY = Math.max(0, (drawH - frameH) / 2);
  return {
    zoom,
    offsetX: Math.min(maxX, Math.max(-maxX, view.offsetX)),
    offsetY: Math.min(maxY, Math.max(-maxY, view.offsetY)),
  };
}

/**
 * Draw the image into a crop frame (for live preview canvas).
 * Frame is frameW × frameH CSS pixels; devicePixelRatio optional.
 */
export function paintCropPreview(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  view: CropView,
  frameW: number,
  frameH: number,
  dpr = 1,
) {
  const w = frameW * dpr;
  const h = frameH * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, frameW, frameH);
  ctx.fillStyle = "#0a0a0c";
  ctx.fillRect(0, 0, frameW, frameH);

  const clamped = clampCropView(view, img.naturalWidth, img.naturalHeight, frameW, frameH);
  const base = coverScale(img.naturalWidth, img.naturalHeight, frameW, frameH);
  const scale = base * clamped.zoom;
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const x = (frameW - drawW) / 2 + clamped.offsetX;
  const y = (frameH - drawH) / 2 + clamped.offsetY;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, x, y, drawW, drawH);
  void w;
  void h;
}

/**
 * Export the crop to an exact outW × outH blob.
 */
export async function exportCroppedBlob(
  img: HTMLImageElement,
  view: CropView,
  preset: ImageSlotPreset,
  /** Logical frame size used while editing (same aspect as preset). */
  frameW: number,
  frameH: number,
): Promise<Blob> {
  const clamped = clampCropView(view, img.naturalWidth, img.naturalHeight, frameW, frameH);
  const base = coverScale(img.naturalWidth, img.naturalHeight, frameW, frameH);
  const scale = base * clamped.zoom;

  // Map frame crop rect back into source image pixels.
  // Image top-left in frame coords:
  const drawW = img.naturalWidth * scale;
  const drawH = img.naturalHeight * scale;
  const imgX = (frameW - drawW) / 2 + clamped.offsetX;
  const imgY = (frameH - drawH) / 2 + clamped.offsetY;

  // Source rect in image pixel space for the full frame:
  const sx = (0 - imgX) / scale;
  const sy = (0 - imgY) / scale;
  const sw = frameW / scale;
  const sh = frameH / scale;

  const canvas = document.createElement("canvas");
  canvas.width = preset.outW;
  canvas.height = preset.outH;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas not available");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  // White background so JPEG never has black transparency edges
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, preset.outW, preset.outH);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, preset.outW, preset.outH);

  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob((b) => resolve(b), preset.mime, preset.quality),
  );
  if (!blob) throw new Error("Could not encode image");
  return blob;
}

export function blobToObjectUrl(blob: Blob): string {
  return URL.createObjectURL(blob);
}
