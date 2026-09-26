/**
 * Locker — PIN-locked business file manager (web `frontend/src/lib/locker.ts` parity).
 *
 * The PIN is enforced in the DATABASE, not here: `locker_files` RLS and the
 * storage policies both require an active server-side unlock session, so a
 * locked locker returns no rows and cannot mint a signed URL — the gate below
 * is UX convenience only.
 */
import * as FileSystem from "expo-file-system/legacy";
import { currentUserId } from "@/lib/auth-cache";
import { supabase } from "@/lib/supabase";
import { uploadFileViaGateway } from "@/lib/storage-upload";

export const LOCKER_BUCKET = "locker";

export type LockerStatus = {
  hasPin: boolean;
  unlocked: boolean;
  lockedUntil: string | null;
  failedAttempts: number;
};

export type LockerFile = {
  id: string;
  name: string;
  path: string;
  folder: string;
  mime: string;
  sizeBytes: number;
  createdAt: string;
};

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);
const n = (v: unknown) => (typeof v === "number" ? v : Number(v ?? 0) || 0);

function safeName(name: string): string {
  return name.replace(/[^\w.\-() ]+/g, "_").slice(0, 120) || "file";
}

/* ------------------------------ PIN / status ----------------------------- */

export async function getLockerStatus(businessId: string): Promise<LockerStatus> {
  if (!supabase || !businessId) {
    return { hasPin: false, unlocked: false, lockedUntil: null, failedAttempts: 0 };
  }
  const { data, error } = await supabase.rpc("locker_status", { p_business: businessId });
  if (error || !data) {
    return { hasPin: false, unlocked: false, lockedUntil: null, failedAttempts: 0 };
  }
  const r = data as Record<string, unknown>;
  return {
    hasPin: r.hasPin === true,
    unlocked: r.unlocked === true,
    lockedUntil: r.lockedUntil ? s(r.lockedUntil) : null,
    failedAttempts: n(r.failedAttempts),
  };
}

export async function setLockerPin(
  businessId: string,
  pin: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Offline" };
  const { data, error } = await supabase.rpc("set_locker_pin", {
    p_business: businessId,
    p_pin: pin,
  });
  if (error) return { ok: false, error: error.message };
  return { ok: (data as { ok?: boolean })?.ok === true };
}

export async function verifyLockerPin(
  businessId: string,
  pin: string,
): Promise<{ ok: boolean; error?: string; attemptsLeft?: number; lockedUntil?: string }> {
  if (!supabase) return { ok: false, error: "Offline" };
  const { data, error } = await supabase.rpc("verify_locker_pin", {
    p_business: businessId,
    p_pin: pin,
  });
  if (error) return { ok: false, error: error.message };
  const r = (data ?? {}) as Record<string, unknown>;
  return {
    ok: r.ok === true,
    error: r.error ? s(r.error) : undefined,
    attemptsLeft: r.attemptsLeft != null ? n(r.attemptsLeft) : undefined,
    lockedUntil: r.lockedUntil ? s(r.lockedUntil) : undefined,
  };
}

export async function lockLocker(businessId: string): Promise<void> {
  await supabase?.rpc("lock_locker", { p_business: businessId });
}

/** Email a reset code to the signed-in owner's own address. */
export async function sendLockerResetCode(): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Offline" };
  const { data: auth } = await supabase.auth.getUser();
  const email = auth.user?.email;
  if (!email) return { ok: false, error: "No email on your account" };
  try {
    const { data, error } = await supabase.functions.invoke("auth-otp", {
      body: { action: "send", channel: "email", identity: email, purpose: "verify" },
    });
    if (error) return { ok: false, error: error.message };
    const r = (data ?? {}) as { ok?: boolean; error?: string };
    return r.ok ? { ok: true } : { ok: false, error: r.error || "Could not send code" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not send code" };
  }
}

export async function resetLockerPinWithOtp(
  businessId: string,
  code: string,
  newPin: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Offline" };
  const { data, error } = await supabase.rpc("reset_locker_pin_with_otp", {
    p_business: businessId,
    p_code: code,
    p_new_pin: newPin,
  });
  if (error) return { ok: false, error: error.message };
  const r = (data ?? {}) as { ok?: boolean; error?: string };
  return r.ok === true ? { ok: true } : { ok: false, error: r.error || "Could not reset PIN" };
}

/* -------------------------------- files ---------------------------------- */

export async function listLockerFiles(
  businessId: string,
  folder = "",
): Promise<LockerFile[]> {
  if (!supabase || !businessId) return [];
  const { data } = await supabase
    .from("locker_files")
    .select("id, name, path, folder, mime, size_bytes, created_at")
    .eq("business_id", businessId)
    .eq("folder", folder)
    .order("created_at", { ascending: false });
  return (data ?? []).map((row) => {
    const r = row as Record<string, unknown>;
    return {
      id: s(r.id),
      name: s(r.name),
      path: s(r.path),
      folder: s(r.folder),
      mime: s(r.mime),
      sizeBytes: n(r.size_bytes),
      createdAt: s(r.created_at),
    };
  });
}

export async function listLockerFolders(businessId: string): Promise<string[]> {
  if (!supabase || !businessId) return [];
  const { data } = await supabase
    .from("locker_files")
    .select("folder")
    .eq("business_id", businessId);
  const set = new Set<string>();
  for (const r of data ?? []) {
    const f = s((r as Record<string, unknown>).folder);
    if (f) set.add(f);
  }
  return [...set].sort((a, b) => a.localeCompare(b));
}

export type LockerUploadInput = {
  businessId: string;
  uri: string;
  name: string;
  mime: string;
  folder?: string;
};

/**
 * Upload a picked image/video/doc into private Cloudflare R2 (via the storage
 * gateway), then record the metadata row. The stored path is `r2:<key>` and is
 * business-scoped; reads/deletes mint an authorized signed URL through the
 * gateway, which requires an active unlock session (so this only works unlocked).
 */
export async function uploadLockerAsset(
  input: LockerUploadInput,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Offline" };
  const owner = await currentUserId();
  if (!owner) return { ok: false, error: "Sign in first" };

  // File size for the metadata row — read without loading the bytes into memory.
  let sizeBytes = 0;
  try {
    const info = await FileSystem.getInfoAsync(input.uri);
    if (info.exists) sizeBytes = (info as { size?: number }).size ?? 0;
  } catch {
    /* size is best-effort metadata */
  }

  // R2-only: upload to the private R2 bucket through the gateway. It returns a
  // raw object key which we store prefixed with `r2:` so reads/deletes route
  // through the gateway's authorized sign-get. No Supabase `locker` bucket
  // fallback — if private R2 isn't configured or the upload fails, we error out.
  const family = lockerFileFamily(input.mime, input.name);
  const kind = family === "image" ? "image" : family === "video" ? "video" : "doc";
  // Native multipart upload (business-scoped, private) — a JS FormData file part
  // throws "Unsupported FormDataPart implementation" on current RN.
  const up = await uploadFileViaGateway({
    uri: input.uri,
    type: input.mime || "application/octet-stream",
    kind,
    category: "files",
    visibility: "private",
    scope: input.businessId,
  });
  if (!up.key) return { ok: false, error: up.error || "Private storage is not configured" };
  const storedPath = `r2:${up.key}`;

  const { error } = await supabase.from("locker_files").insert({
    business_id: input.businessId,
    name: input.name,
    path: storedPath,
    folder: input.folder || "",
    mime: input.mime || "",
    size_bytes: sizeBytes,
    created_by: owner,
  });
  if (error) {
    await supabase.functions.invoke("storage", {
      body: { action: "delete-private", path: storedPath },
    });
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

/** Short-lived signed URL — only mintable while unlocked. */
export async function lockerFileUrl(path: string, expiresIn = 600): Promise<string | null> {
  if (!supabase) return null;
  if (path.startsWith("r2:")) {
    const { data, error } = await supabase.functions.invoke<{ url?: string }>("storage", {
      body: { action: "sign-get", path, expiresIn },
    });
    if (error || !data?.url) return null;
    return data.url;
  }
  const { data, error } = await supabase.storage.from(LOCKER_BUCKET).createSignedUrl(path, expiresIn);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function deleteLockerFile(
  id: string,
  path: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Offline" };
  if (path.startsWith("r2:")) {
    await supabase.functions.invoke("storage", { body: { action: "delete-private", path } });
    const { error } = await supabase.from("locker_files").delete().eq("id", id);
    return error ? { ok: false, error: error.message } : { ok: true };
  }
  const { error } = await supabase.from("locker_files").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  await supabase.storage.from(LOCKER_BUCKET).remove([path]);
  return { ok: true };
}

export async function renameLockerFile(
  id: string,
  name: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Offline" };
  const clean = name.trim();
  if (!clean) return { ok: false, error: "Name required" };
  const { error } = await supabase.from("locker_files").update({ name: clean }).eq("id", id);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export async function moveLockerFile(
  id: string,
  folder: string,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Offline" };
  const { error } = await supabase.from("locker_files").update({ folder: folder.trim() }).eq("id", id);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

/** Coarse family for icon + preview handling. */
export function lockerFileFamily(mime: string, name: string): "image" | "video" | "pdf" | "doc" {
  const m = (mime || "").toLowerCase();
  const ext = (name.split(".").pop() || "").toLowerCase();
  if (m.startsWith("image/") || ["png", "jpg", "jpeg", "gif", "webp", "svg", "heic"].includes(ext)) {
    return "image";
  }
  if (m.startsWith("video/") || ["mp4", "mov", "webm", "avi", "mkv"].includes(ext)) return "video";
  if (m === "application/pdf" || ext === "pdf") return "pdf";
  return "doc";
}
