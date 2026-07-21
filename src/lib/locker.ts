"use client";

/**
 * Locker — PIN-locked business file manager (migration 0065).
 *
 * The PIN is enforced in the database, not here: locker_files RLS and the
 * storage.objects policies both require an active unlock session, so this
 * module simply cannot read files (or mint a signed URL) while locked, even
 * with a valid session. Treat everything below as UI convenience.
 */

import { supabase } from "@/lib/supabase/client";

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

export async function getLockerStatus(businessId: string): Promise<LockerStatus> {
  const sb = supabase;
  if (!sb || !businessId) {
    return { hasPin: false, unlocked: false, lockedUntil: null, failedAttempts: 0 };
  }
  const { data, error } = await sb.rpc("locker_status", { p_business: businessId });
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
  const sb = supabase;
  if (!sb) return { ok: false, error: "Offline" };
  const { data, error } = await sb.rpc("set_locker_pin", { p_business: businessId, p_pin: pin });
  if (error) return { ok: false, error: error.message };
  return { ok: (data as { ok?: boolean })?.ok === true };
}

export async function verifyLockerPin(
  businessId: string,
  pin: string,
): Promise<{ ok: boolean; error?: string; attemptsLeft?: number; lockedUntil?: string }> {
  const sb = supabase;
  if (!sb) return { ok: false, error: "Offline" };
  const { data, error } = await sb.rpc("verify_locker_pin", { p_business: businessId, p_pin: pin });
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

/** Send a reset code to the signed-in owner's own email. */
export async function sendLockerResetCode(): Promise<{ ok: boolean; error?: string }> {
  const sb = supabase;
  if (!sb) return { ok: false, error: "Offline" };
  const { data: auth } = await sb.auth.getUser();
  const email = auth.user?.email;
  if (!email) return { ok: false, error: "No email on your account" };
  try {
    const { data, error } = await sb.functions.invoke("auth-otp", {
      body: { action: "send", channel: "email", identity: email, purpose: "verify" },
    });
    if (error) return { ok: false, error: error.message };
    const r = (data ?? {}) as { ok?: boolean; error?: string };
    return r.ok ? { ok: true } : { ok: false, error: r.error || "Could not send code" };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : "Could not send code" };
  }
}

/**
 * Verify the emailed code and set a new PIN. The code is checked in SQL against
 * auth_otp_challenges for the caller's own identity — we deliberately don't use
 * auth-otp's verify endpoint, which is unauthenticated and mints sessions.
 */
export async function resetLockerPinWithOtp(
  businessId: string,
  code: string,
  newPin: string,
): Promise<{ ok: boolean; error?: string }> {
  const sb = supabase;
  if (!sb) return { ok: false, error: "Offline" };
  const { data, error } = await sb.rpc("reset_locker_pin_with_otp", {
    p_business: businessId,
    p_code: code,
    p_new_pin: newPin,
  });
  if (error) return { ok: false, error: error.message };
  const r = (data ?? {}) as { ok?: boolean; error?: string };
  return r.ok === true ? { ok: true } : { ok: false, error: r.error || "Could not reset PIN" };
}

/* ------------------------------- files ----------------------------------- */

export async function listLockerFiles(
  businessId: string,
  folder = "",
): Promise<LockerFile[]> {
  const sb = supabase;
  if (!sb || !businessId) return [];
  const { data } = await sb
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

/** Distinct folders for the sidebar/breadcrumb. */
export async function listLockerFolders(businessId: string): Promise<string[]> {
  const sb = supabase;
  if (!sb || !businessId) return [];
  const { data } = await sb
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

function safeName(name: string): string {
  return name.replace(/[^\w.\-() ]+/g, "_").slice(0, 120) || "file";
}

export async function uploadLockerFile(
  businessId: string,
  file: File,
  folder = "",
): Promise<{ ok: boolean; error?: string }> {
  const sb = supabase;
  if (!sb) return { ok: false, error: "Offline" };
  const { data: auth } = await sb.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { ok: false, error: "Sign in first" };

  // Try the private R2 gateway first. It returns a raw object key which we
  // store prefixed with `r2:` so reads/deletes know to route through the
  // gateway's authorized sign-get. If private R2 isn't configured (or errors),
  // the gateway responds with `fallback` and we use the Supabase locker bucket.
  let storedPath: string | null = null;
  let r2Key: string | null = null;
  try {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", file.type.startsWith("image/") ? "image" : file.type.startsWith("video/") ? "video" : "doc");
    fd.append("category", "files");
    fd.append("visibility", "private");
    fd.append("scope", businessId); // business-scoped, not per-user
    const { data, error } = await sb.functions.invoke<{ key?: string; error?: string }>("storage", { body: fd });
    if (!error && data?.key) {
      r2Key = data.key;
      storedPath = `r2:${data.key}`;
    }
  } catch {
    /* fall through to the Supabase locker bucket */
  }

  // Fallback: direct to the private Supabase `locker` bucket.
  // Path must start with the business id — the storage policies key off it.
  if (!storedPath) {
    const key = `${businessId}/${crypto.randomUUID()}-${safeName(file.name)}`;
    const up = await sb.storage.from(LOCKER_BUCKET).upload(key, file, {
      contentType: file.type || "application/octet-stream",
      upsert: false,
    });
    if (up.error) return { ok: false, error: up.error.message };
    storedPath = key;
  }

  const { error } = await sb.from("locker_files").insert({
    business_id: businessId,
    name: file.name,
    path: storedPath,
    folder,
    mime: file.type || "",
    size_bytes: file.size,
    created_by: uid,
  });
  if (error) {
    // Don't leave an orphaned object behind if the metadata row is rejected.
    if (r2Key) {
      await sb.functions.invoke("storage", { body: { action: "delete-private", path: storedPath } });
    } else {
      await sb.storage.from(LOCKER_BUCKET).remove([storedPath]);
    }
    return { ok: false, error: error.message };
  }
  return { ok: true };
}

/**
 * Short-lived signed URL — only mintable while the locker is unlocked.
 * Default 10 min: long enough for in-app preview (video seeking, the Office
 * viewer's server-side fetch) without leaving a long-lived public link.
 */
export async function lockerFileUrl(path: string, expiresIn = 600): Promise<string | null> {
  const sb = supabase;
  if (!sb) return null;

  // R2-private files carry an `r2:` marker — mint the presigned URL through the
  // gateway, which re-checks the unlock session before signing.
  if (path.startsWith("r2:")) {
    const { data, error } = await sb.functions.invoke<{ url?: string; error?: string }>("storage", {
      body: { action: "sign-get", path, expiresIn },
    });
    if (error || !data?.url) return null;
    return data.url;
  }

  const { data, error } = await sb.storage.from(LOCKER_BUCKET).createSignedUrl(path, expiresIn);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function deleteLockerFile(
  id: string,
  path: string,
): Promise<{ ok: boolean; error?: string }> {
  const sb = supabase;
  if (!sb) return { ok: false, error: "Offline" };

  // Remove the object first for R2 (the gateway authorizes by the still-present
  // unlock session), then drop the metadata row. For Supabase the order is
  // immaterial — RLS lets the owner remove either way.
  if (path.startsWith("r2:")) {
    await sb.functions.invoke("storage", { body: { action: "delete-private", path } });
    const { error } = await sb.from("locker_files").delete().eq("id", id);
    if (error) return { ok: false, error: error.message };
    return { ok: true };
  }

  const { error } = await sb.from("locker_files").delete().eq("id", id);
  if (error) return { ok: false, error: error.message };
  await sb.storage.from(LOCKER_BUCKET).remove([path]);
  return { ok: true };
}

export async function renameLockerFile(
  id: string,
  name: string,
): Promise<{ ok: boolean; error?: string }> {
  const sb = supabase;
  if (!sb) return { ok: false, error: "Offline" };
  const clean = name.trim();
  if (!clean) return { ok: false, error: "Name required" };
  const { error } = await sb.from("locker_files").update({ name: clean }).eq("id", id);
  return error ? { ok: false, error: error.message } : { ok: true };
}

/** Move a file into a folder ("" = root). Folders are just labels. */
export async function moveLockerFile(
  id: string,
  folder: string,
): Promise<{ ok: boolean; error?: string }> {
  const sb = supabase;
  if (!sb) return { ok: false, error: "Offline" };
  const { error } = await sb.from("locker_files").update({ folder: folder.trim() }).eq("id", id);
  return error ? { ok: false, error: error.message } : { ok: true };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${(bytes / 1024 / 1024 / 1024).toFixed(1)} GB`;
}
