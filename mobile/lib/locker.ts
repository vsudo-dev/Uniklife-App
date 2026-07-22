/**
 * Locker — PIN-locked business file manager (web `src/lib/locker.ts` parity).
 *
 * The PIN is enforced in the DATABASE, not here: `locker_files` RLS and the
 * storage policies both require an active server-side unlock session, so a
 * locked locker returns no rows and cannot mint a signed URL — the gate below
 * is UX convenience only.
 */
import { supabase } from "@/lib/supabase";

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

function uid() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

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
 * Upload a picked image/video into the private `locker` bucket, then record the
 * metadata row. Path is prefixed with the business id — the storage policies
 * key off it and require an active unlock session (so this only works unlocked).
 */
export async function uploadLockerAsset(
  input: LockerUploadInput,
): Promise<{ ok: boolean; error?: string }> {
  if (!supabase) return { ok: false, error: "Offline" };
  const { data: auth } = await supabase.auth.getUser();
  const owner = auth.user?.id;
  if (!owner) return { ok: false, error: "Sign in first" };

  let blob: Blob;
  try {
    const res = await fetch(input.uri);
    blob = await res.blob();
  } catch {
    return { ok: false, error: "Could not read the file" };
  }

  const key = `${input.businessId}/${uid()}-${safeName(input.name)}`;
  const up = await supabase.storage.from(LOCKER_BUCKET).upload(key, blob, {
    contentType: input.mime || "application/octet-stream",
    upsert: false,
  });
  if (up.error) return { ok: false, error: up.error.message };

  const { error } = await supabase.from("locker_files").insert({
    business_id: input.businessId,
    name: input.name,
    path: key,
    folder: input.folder || "",
    mime: input.mime || "",
    size_bytes: (blob as { size?: number }).size ?? 0,
    created_by: owner,
  });
  if (error) {
    await supabase.storage.from(LOCKER_BUCKET).remove([key]);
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
