/** Save a remote image/video to the device photo library (download button). */
import * as FileSystem from "expo-file-system/legacy";
import * as MediaLibrary from "expo-media-library";

function extFromUrl(url: string, fallback: string): string {
  const clean = url.split(/[?#]/)[0];
  const m = clean.match(/\.(jpg|jpeg|png|webp|gif|mp4|mov|m4v)$/i);
  return (m?.[1] || fallback).toLowerCase();
}

export async function saveMediaToLibrary(
  url: string,
  kind: "image" | "video" = "image",
): Promise<{ ok: boolean; error?: string }> {
  if (!url || !/^https?:\/\//i.test(url)) {
    return { ok: false, error: "Nothing to download" };
  }
  try {
    // Write-only intent — a "download to gallery" needs to add media, not read
    // the whole library, so this avoids the broad photos prompt where possible.
    const perm = await MediaLibrary.requestPermissionsAsync(true);
    if (!perm.granted) {
      return { ok: false, error: "Allow photo access in Settings to save." };
    }
    const ext = extFromUrl(url, kind === "video" ? "mp4" : "jpg");
    const local = `${FileSystem.cacheDirectory}uniklife-${Date.now()}.${ext}`;
    const dl = await FileSystem.downloadAsync(url, local);
    if (!dl?.uri) return { ok: false, error: "Download failed" };
    await MediaLibrary.saveToLibraryAsync(dl.uri);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Download failed" };
  }
}
