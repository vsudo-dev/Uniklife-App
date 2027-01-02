"use client";

/* Browser side of the google-drive edge function. The browser never holds a Google refresh token;
   it only ever sees results. The one exception is picker mode, where Google Picker needs a short-lived
   drive.file access token (fetched via picker_token and kept in memory only). */

import { supabase } from "@/lib/supabase/client";
import { backoffMs, chunkRange as chunkRangeFn, driveErrorCopy, nextOffsetFrom308 as nextOffset, statusCheckHeader as statusHeader, type DriveFile, type DriveMode } from "@/lib/google-drive";

export type DriveStatus = {
  mode: DriveMode;
  configured: boolean;
  connected: boolean;
  needs_reconnect: boolean;
  email?: string | null;
  import_ready?: boolean;
  redirect_uri?: string | null;
  picker?: { api_key: string; app_id: string };
};

export type ImportJob = {
  id: string;
  file_id: string;
  name: string;
  status: "running" | "done" | "failed" | "cancelled";
  error: string | null;
  size_bytes: number;
  copied_bytes: number;
  final_url: string | null;
};

export class DriveError extends Error {
  constructor(public code: string, message: string, public retryAfter?: number) {
    super(message);
  }
}

const base = () => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/functions/v1/google-drive`;

/** One call to the function, with 429 backoff (2 retries) and friendly errors. Aborts with `signal`. */
export async function driveCall<T = Record<string, unknown>>(
  action: string,
  body: Record<string, unknown> = {},
  signal?: AbortSignal,
): Promise<T> {
  if (!supabase) throw new DriveError("not_configured", driveErrorCopy("not_configured"));
  for (let attempt = 0; ; attempt++) {
    const { data } = await supabase.auth.getSession();
    const jwt = data.session?.access_token;
    if (!jwt) throw new DriveError("not_allowed", "Sign in again to use Google Drive.");
    let res: Response;
    try {
      res = await fetch(base(), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${jwt}`,
          apikey: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "",
        },
        body: JSON.stringify({ action, ...body }),
        signal,
      });
    } catch (e) {
      if ((e as Error)?.name === "AbortError") throw e;
      throw new DriveError("network", "Couldn't reach the server. Check your connection and try again.");
    }
    const j = (await res.json().catch(() => ({}))) as Record<string, unknown>;
    if (res.ok) return j as T;
    const code = String(j.code ?? "");
    if (code === "rate_limited" && attempt < 2) {
      await new Promise((r) => setTimeout(r, backoffMs(attempt, String(j.retry_after ?? ""))));
      continue;
    }
    throw new DriveError(code || "error", driveErrorCopy(code, typeof j.error === "string" ? j.error : undefined), Number(j.retry_after) || undefined);
  }
}

/* ---- tiny in-memory cache (30s) for search results ------------------------------------------ */
const cache = new Map<string, { at: number; value: unknown }>();
export async function cachedSearch(
  params: { q?: string; folder_id?: string; scope?: "mine" | "shared"; page_token?: string },
  signal?: AbortSignal,
): Promise<{ files: DriveFile[]; next_page_token: string | null }> {
  const key = JSON.stringify(params);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 30_000) return hit.value as { files: DriveFile[]; next_page_token: string | null };
  const value = await driveCall<{ files: DriveFile[]; next_page_token: string | null }>("search", params, signal);
  cache.set(key, { at: Date.now(), value });
  if (cache.size > 60) cache.delete(cache.keys().next().value as string);
  return value;
}
export const clearDriveCache = () => cache.clear();

/* ---- resumable upload straight to Google ---------------------------------------------------- */
export type UploadHandle = { pause: () => void; resume: () => void; cancel: () => void; done: Promise<string> };

/** Uploads `file` in chunks to a Google resumable session. Pause = stop between chunks; resume asks
    Google how much it already has (a status-check PUT) and continues. Transient failures retry with backoff. */
export function resumableUpload(
  sessionUri: string,
  file: File,
  chunkBytes: number,
  onProgress: (sent: number, total: number) => void,
): UploadHandle {
  let paused = false;
  let cancelled = false;
  let wake: (() => void) | null = null;
  let ctrl = new AbortController();
  const total = file.size;

  const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

  async function queryOffset(): Promise<number | { fileId: string }> {
    const res = await fetch(sessionUri, { method: "PUT", headers: { "Content-Range": statusHeader(total) }, signal: ctrl.signal });
    if (res.status === 308) return nextOffset(res.headers.get("range"));
    if (res.ok) return { fileId: String((await res.json()).id) };
    throw new DriveError("upload", "Google rejected the upload session. Start the upload again.");
  }

  const done = (async () => {
    let offset = 0;
    let failures = 0;
    while (offset < total) {
      if (cancelled) throw new DriveError("cancelled", "Upload cancelled.");
      if (paused) await new Promise<void>((r) => (wake = r));
      if (cancelled) throw new DriveError("cancelled", "Upload cancelled.");
      const { start, end, header } = chunkRangeFn(offset, total, chunkBytes);
      try {
        ctrl = new AbortController();
        const res = await fetch(sessionUri, {
          method: "PUT",
          headers: { "Content-Range": header },
          body: file.slice(start, end),
          signal: ctrl.signal,
        });
        if (res.status === 308) {
          offset = nextOffset(res.headers.get("range")) || end;
          failures = 0;
          onProgress(offset, total);
          continue;
        }
        if (res.ok) {
          onProgress(total, total);
          return String((await res.json()).id);
        }
        if (res.status === 404 || res.status === 410) {
          throw new DriveError("upload", "The upload session expired. Start the upload again.");
        }
        if (res.status === 403 || res.status === 401) throw new DriveError("upload", driveErrorCopy("quota"));
        // 429 / 5xx — transient
        if (++failures > 6) throw new DriveError("upload", "Google kept failing. Try again later.");
        await sleep(backoffMs(failures, res.headers.get("retry-after")));
        const q = await queryOffset();
        if (typeof q !== "number") return q.fileId;
        offset = q;
      } catch (e) {
        if (e instanceof DriveError) throw e;
        if (cancelled) throw new DriveError("cancelled", "Upload cancelled.");
        if (paused) continue; // pause aborted the in-flight chunk; resume re-queries the offset
        // network drop — back off, ask Google where we are, continue
        if (++failures > 6) throw new DriveError("network", "Connection lost. Check your internet and resume.");
        await sleep(backoffMs(failures));
        try {
          const q = await queryOffset();
          if (typeof q !== "number") return q.fileId;
          offset = q;
        } catch { /* loop retries */ }
      }
    }
    throw new DriveError("upload", "Upload finished without a file id.");
  })();

  return {
    pause: () => {
      paused = true;
      ctrl.abort();
    },
    resume: () => {
      paused = false;
      wake?.();
      wake = null;
    },
    cancel: () => {
      cancelled = true;
      ctrl.abort();
      wake?.();
      // Tell Google to drop the session (best effort).
      void fetch(sessionUri, { method: "DELETE" }).catch(() => {});
    },
    done,
  };
}

/* ---- Google Picker (picker mode) ------------------------------------------------------------ */
declare global {
  interface Window {
    gapi?: { load: (n: string, cb: () => void) => void };
    google?: { picker?: Record<string, any> };
  }
}
let pickerLoad: Promise<void> | null = null;
function loadPicker(): Promise<void> {
  if (pickerLoad) return pickerLoad;
  pickerLoad = new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = "https://apis.google.com/js/api.js";
    s.async = true;
    s.onload = () => window.gapi?.load("picker", () => resolve());
    s.onerror = () => {
      pickerLoad = null;
      reject(new DriveError("network", "Couldn't load Google Picker."));
    };
    document.head.appendChild(s);
  });
  return pickerLoad;
}

const VIDEO_MIMES = "video/mp4,video/quicktime,video/webm,video/x-matroska,video/x-m4v,video/x-msvideo,video/mpeg,video/3gpp";
// Real binary files only (PDF, uploaded Word/PPT/Excel) — NOT the three
// application/vnd.google-apps.* native-Google-Doc mime types. A native Google Doc/
// Slides/Sheet has no /file/d/ webContentLink the way an uploaded file does, so the
// drive.google.com/file/d/<id>/view link this dialog constructs below would not
// resolve for one; only real files live at that path.
const DOCUMENT_MIMES =
  "application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document," +
  "application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation," +
  "application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** GOOGLE_PICKER_APP_ID must be the Google Cloud PROJECT NUMBER (digits). With a wrong id the Picker still opens but its
    "Select" button does nothing / the picked file is not granted to this app (drive.file). */
export const isPickerAppId = (v: string | undefined | null) => /^\d{6,}$/.test(String(v ?? "").trim());

/** Opens Google's own picker (search + browse) restricted to videos; resolves with the picked file id/name or null. */
export async function openDrivePicker(cfg: { api_key: string; app_id: string }): Promise<{ id: string; name: string } | null> {
  const { access_token } = await driveCall<{ access_token: string }>("picker_token");
  await loadPicker();
  const g = window.google?.picker;
  if (!g?.PickerBuilder) throw new DriveError("network", "Google Picker didn't load. Check your connection and try again.");
  return new Promise((resolve) => {
    const videos = new g.DocsView(g.ViewId.DOCS_VIDEOS).setIncludeFolders(true).setSelectFolderEnabled(false);
    const myDrive = new g.DocsView(g.ViewId.DOCS).setParent("root").setIncludeFolders(true).setSelectFolderEnabled(false).setMimeTypes(VIDEO_MIMES);
    const shared = new g.DocsView(g.ViewId.DOCS_VIDEOS).setOwnedByMe(false).setIncludeFolders(true).setSelectFolderEnabled(false);
    const picker = new g.PickerBuilder()
      .addView(videos)
      .addView(myDrive)
      .addView(shared)
      .setTitle("Choose a lesson video")
      .setOAuthToken(access_token)
      .setDeveloperKey(cfg.api_key)
      .setAppId(cfg.app_id.trim())
      .setOrigin(window.location.protocol + "//" + window.location.host)
      .setLocale("en")
      .setSize(1051, 650)
      .setMaxItems(1)
      .setCallback((d: { action: string; docs?: { id: string; name: string; mimeType?: string }[] }) => {
        if (d.action === g.Action.PICKED && d.docs?.[0]) resolve({ id: d.docs[0].id, name: d.docs[0].name });
        else if (d.action === g.Action.CANCEL) resolve(null);
      })
      .build();
    picker.setVisible(true);
  });
}

/** Opens Google's own picker restricted to documents (PDF/Word/Slides/Sheets, including native Google Docs/Slides/
    Sheets) — the same widget as `openDrivePicker`, just a different view/mime filter, so a video lesson's picker
    and a document's picker never show each other's files. Resolves with the picked file id/name or null. */
export async function openDriveDocumentPicker(cfg: { api_key: string; app_id: string }): Promise<{ id: string; name: string } | null> {
  const { access_token } = await driveCall<{ access_token: string }>("picker_token");
  await loadPicker();
  const g = window.google?.picker;
  if (!g?.PickerBuilder) throw new DriveError("network", "Google Picker didn't load. Check your connection and try again.");
  return new Promise((resolve) => {
    const myDrive = new g.DocsView(g.ViewId.DOCS).setParent("root").setIncludeFolders(true).setSelectFolderEnabled(false).setMimeTypes(DOCUMENT_MIMES);
    const shared = new g.DocsView(g.ViewId.DOCS).setOwnedByMe(false).setIncludeFolders(true).setSelectFolderEnabled(false).setMimeTypes(DOCUMENT_MIMES);
    const picker = new g.PickerBuilder()
      .addView(myDrive)
      .addView(shared)
      .setTitle("Choose a document")
      .setOAuthToken(access_token)
      .setDeveloperKey(cfg.api_key)
      .setAppId(cfg.app_id.trim())
      .setOrigin(window.location.protocol + "//" + window.location.host)
      .setLocale("en")
      .setSize(1051, 650)
      .setMaxItems(1)
      .setCallback((d: { action: string; docs?: { id: string; name: string; mimeType?: string }[] }) => {
        if (d.action === g.Action.PICKED && d.docs?.[0]) resolve({ id: d.docs[0].id, name: d.docs[0].name });
        else if (d.action === g.Action.CANCEL) resolve(null);
      })
      .build();
    picker.setVisible(true);
  });
}
