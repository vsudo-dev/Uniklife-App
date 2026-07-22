import { ImageManipulator, SaveFormat } from "expo-image-manipulator";
import { Platform } from "react-native";

/* ---------------------------------------------------------------------------
   Mobile image compression — downscale oversized photos + re-encode for upload.

   WebP on Android (native encode support); JPEG on iOS (iOS can't encode WebP).
   Either way the file is high-quality and much smaller than a raw camera photo.
   Returns null on any failure so the caller uploads the original untouched.
--------------------------------------------------------------------------- */

const MAX_EDGE = 2560;
const QUALITY = 0.9;

export type CompressedImage = { uri: string; mime: string; ext: string };

export async function compressImageAsync(
  uri: string,
  width?: number,
  height?: number,
): Promise<CompressedImage | null> {
  try {
    const ctx = ImageManipulator.manipulate(uri);
    const w = width ?? 0;
    const h = height ?? 0;
    const longEdge = Math.max(w, h);
    // Only downscale (never upscale) — resize proportionally by the long edge.
    if (w > 0 && h > 0 && longEdge > MAX_EDGE) {
      if (w >= h) ctx.resize({ width: MAX_EDGE });
      else ctx.resize({ height: MAX_EDGE });
    }
    const rendered = await ctx.renderAsync();
    const useWebp = Platform.OS === "android";
    const result = await rendered.saveAsync({
      compress: QUALITY,
      format: useWebp ? SaveFormat.WEBP : SaveFormat.JPEG,
    });
    return {
      uri: result.uri,
      mime: useWebp ? "image/webp" : "image/jpeg",
      ext: useWebp ? "webp" : "jpg",
    };
  } catch {
    return null;
  }
}
