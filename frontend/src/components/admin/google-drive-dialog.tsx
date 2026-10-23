"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle, ArrowLeft, Check, Cloud, CloudUpload, ExternalLink, FolderOpen, Globe, Loader2, Pause, Play,
  RefreshCw, Search, Video, X,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { confirmDialog } from "@/lib/confirm";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  DRIVE_BUSY_BADGE, SHARE_CONFIRM_COPY, durationLabel, formatBytes, validateUploadFile, DEFAULT_CHUNK, type DriveFile,
} from "@/lib/google-drive";
import {
  cachedSearch, clearDriveCache, driveCall, DriveError, openDrivePicker, resumableUpload,
  type DriveStatus, type ImportJob, type UploadHandle,
} from "@/lib/google-drive-client";

/* "Pick from Google Drive" — owner / super admin only (drive.manage; the function checks it again on every call).
   Three ways in, by GOOGLE_DRIVE_MODE: search Drive (internal / readonly), Google's own Picker (picker), and
   Upload to Drive (resumable, browser → Google directly). The chosen file is then reviewed — sharing status,
   optional "make viewable by anyone with the link", optional import to Cloudflare R2 — before it is used. */

export type DriveChoice =
  | { kind: "drive"; fileId: string; name: string; durationMs?: string; link: DriveFile["link"] }
  | { kind: "r2"; url: string; name: string; durationMs?: string };

const errMsg = (e: unknown) => (e instanceof DriveError ? e.message : e instanceof Error ? e.message : "Something went wrong.");

export function GoogleDriveDialog({ open, onClose, onUse }: { open: boolean; onClose: () => void; onUse: (c: DriveChoice) => void }) {
  const [status, setStatus] = useState<DriveStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"browse" | "upload">("browse");
  const [chosen, setChosen] = useState<DriveFile | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      setStatus(await driveCall<DriveStatus>("status"));
    } catch (e) {
      setErr(errMsg(e));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    if (open) {
      setChosen(null);
      void loadStatus();
    }
  }, [open, loadStatus]);

  // The OAuth popup tells us when it is done.
  useEffect(() => {
    if (!open) return;
    const h = (e: MessageEvent) => {
      if (e.origin === window.location.origin && e.data?.type === "google-drive-connected") {
        clearDriveCache();
        void loadStatus();
      }
    };
    window.addEventListener("message", h);
    return () => window.removeEventListener("message", h);
  }, [open, loadStatus]);

  async function connect() {
    try {
      const { url } = await driveCall<{ url: string }>("auth_url");
      if (!/^https:\/\/accounts\.google\.com\//.test(url)) throw new DriveError("error", "Unexpected sign-in address.");
      const w = window.open(url, "google-drive-connect", "width=520,height=680");
      if (!w) window.location.assign(url);
    } catch (e) {
      toast(errMsg(e), "danger");
    }
  }

  async function disconnect() {
    if (!(await confirmDialog({
      title: "Disconnect Google Drive?",
      description: "Lessons already linked to Drive keep working for members. You will need to reconnect to search or upload.",
      confirmLabel: "Disconnect",
      tone: "warning",
    }))) return;
    try {
      setStatus(await driveCall<DriveStatus>("disconnect"));
      clearDriveCache();
    } catch (e) {
      toast(errMsg(e), "danger");
    }
  }

  const connected = !!status?.connected;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Google Drive"
      sub="Search, upload and link videos to this lesson"
      size="lg"
      layer="nested"
    >
      <div className="space-y-3">
        {loading ? (
          <p className="flex items-center gap-2 py-8 text-sm text-ink-3"><Loader2 className="size-4 animate-spin" /> Checking Google connection…</p>
        ) : err ? (
          <Notice tone="danger" action={<button className={btn("soft", "sm")} onClick={() => void loadStatus()}>Retry</button>}>{err}</Notice>
        ) : !status?.configured ? (
          <Notice tone="warn">
            Google Drive isn&apos;t set up yet. The owner needs to create the Google credentials and add them as function secrets — step by
            step in <b>docs/GOOGLE_DRIVE_SETUP.md</b>.
          </Notice>
        ) : !connected ? (
          <div className="space-y-3 rounded-2xl border border-line bg-card-2/50 p-4">
            {status.needs_reconnect ? (
              <Notice tone="warn">
                Google access has ended (it expires after 7 days while the Google app is in &ldquo;Testing&rdquo;, or if access was revoked).
                Reconnect to continue.
              </Notice>
            ) : (
              <p className="text-sm text-ink-2">
                Connect the owner&apos;s Google account once. Only admins sign in to Google — members never do; they just watch.
              </p>
            )}
            <p className="text-[11.5px] text-ink-3">
              Mode: <b>{status.mode}</b>
              {status.mode === "picker" ? " — Google's own picker, access only to files you pick or upload." : " — search your Drive and upload."}
            </p>
            <button className={btn("primary", "md")} onClick={() => void connect()}>
              <Cloud className="size-4" /> {status.needs_reconnect ? "Reconnect Google" : "Connect Google Drive"}
            </button>
          </div>
        ) : chosen ? (
          <ReviewPane
            file={chosen}
            status={status}
            onBack={() => setChosen(null)}
            onUse={(c) => {
              onUse(c);
              onClose();
            }}
            onReconnect={() => void loadStatus()}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-ink-3">
              <span className="inline-flex items-center gap-1 rounded-full bg-learn/10 px-2 py-0.5 font-bold text-learn"><Check className="size-3" /> {status.email || "Connected"}</span>
              <button className="font-semibold text-brand hover:underline" onClick={() => void disconnect()}>Disconnect</button>
            </div>
            <div className="flex gap-1 rounded-xl bg-card-2 p-1">
              {([["browse", status.mode === "picker" ? "Pick with Google" : "Browse Drive"], ["upload", "Upload to Google Drive"]] as const).map(([id, label]) => (
                <button
                  key={id}
                  onClick={() => setTab(id)}
                  className={cn("flex-1 rounded-lg px-3 py-1.5 text-xs font-bold", tab === id ? "bg-card text-ink shadow-xs" : "text-ink-3")}
                >
                  {label}
                </button>
              ))}
            </div>
            {tab === "browse" ? (
              status.mode === "picker" ? <PickerPane status={status} onPick={setChosen} /> : <BrowsePane onPick={setChosen} onReconnect={() => void loadStatus()} />
            ) : (
              <UploadPane onUploaded={setChosen} onReconnect={() => void loadStatus()} />
            )}
          </>
        )}
      </div>
    </Modal>
  );
}

/* --------------------------------------------------------------------------------------- bits */
function Notice({ tone, children, action }: { tone: "danger" | "warn" | "info"; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className={cn("flex items-start gap-2 rounded-xl border p-3 text-[12.5px]", tone === "danger" ? "border-danger/30 bg-danger/5 text-danger" : tone === "warn" ? "border-amber-500/30 bg-amber-500/10 text-ink-2" : "border-line bg-card-2 text-ink-2")}>
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}

function LinkBadge({ link }: { link: DriveFile["link"] }) {
  return link === "anyone" ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-learn/10 px-2 py-0.5 text-[10px] font-bold text-learn"><Globe className="size-3" /> Anyone with link</span>
  ) : link === "restricted" ? (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700 dark:text-amber-300"><AlertTriangle className="size-3" /> Not shared — members can&apos;t play</span>
  ) : (
    <span className="inline-flex items-center gap-1 rounded-full bg-card-2 px-2 py-0.5 text-[10px] font-bold text-ink-3">Sharing unknown</span>
  );
}

function FileRow({ f, onOpen }: { f: DriveFile; onOpen: (f: DriveFile) => void }) {
  return (
    <button type="button" onClick={() => onOpen(f)} className="flex w-full items-center gap-3 rounded-xl border border-line bg-card p-2 text-left hover:border-brand/50">
      <span className="grid h-12 w-20 shrink-0 place-items-center overflow-hidden rounded-lg bg-card-2 text-ink-3">
        {f.thumbnailLink && !f.isFolder ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={f.thumbnailLink} alt="" referrerPolicy="no-referrer" loading="lazy" className="size-full object-cover" />
        ) : f.isFolder ? <FolderOpen className="size-5" /> : <Video className="size-5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-bold text-ink">{f.name}</span>
        <span className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-3">
          {f.isFolder ? <span>Folder</span> : (
            <>
              {durationLabel(f.durationMs) && <span>{durationLabel(f.durationMs)}</span>}
              {formatBytes(f.size) && <span>{formatBytes(f.size)}</span>}
              {f.owner && <span className="truncate">{f.owner}</span>}
              <LinkBadge link={f.link} />
            </>
          )}
        </span>
      </span>
    </button>
  );
}

/* ----------------------------------------------------------------------------------- browse */
function BrowsePane({ onPick, onReconnect }: { onPick: (f: DriveFile) => void; onReconnect: () => void }) {
  const [q, setQ] = useState("");
  const [dq, setDq] = useState("");
  const [scope, setScope] = useState<"mine" | "shared">("mine");
  const [trail, setTrail] = useState<{ id: string; name: string }[]>([]);
  const [files, setFiles] = useState<DriveFile[]>([]);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState<DriveError | null>(null);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDq(q.trim()), 350); // debounce
    return () => clearTimeout(t);
  }, [q]);

  const folder = trail[trail.length - 1]?.id;

  const run = useCallback(async (pageToken?: string) => {
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    setBusy(true);
    setErr(null);
    try {
      const r = await cachedSearch({ q: dq || undefined, folder_id: folder, scope, page_token: pageToken }, ac.signal);
      setFiles((prev) => (pageToken ? [...prev, ...r.files] : r.files));
      setNext(r.next_page_token);
      setBusy(false);
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
      setErr(e instanceof DriveError ? e : new DriveError("error", errMsg(e)));
      setBusy(false);
    }
  }, [dq, folder, scope]);

  useEffect(() => {
    void run();
    return () => abort.current?.abort(); // abort on unmount / param change
  }, [run]);

  return (
    <div className="space-y-2.5">
      <div className="flex gap-2">
        <label className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
          <input className="input w-full pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search videos by name…" aria-label="Search Google Drive videos" />
        </label>
        <select className="input w-32 shrink-0" value={scope} onChange={(e) => { setScope(e.target.value as "mine" | "shared"); setTrail([]); }} aria-label="Where to look">
          <option value="mine">My Drive</option>
          <option value="shared">Shared with me</option>
        </select>
      </div>
      {!dq && (
        <div className="flex flex-wrap items-center gap-1 text-[11.5px] text-ink-3">
          <button className="font-semibold text-brand hover:underline" onClick={() => setTrail([])}>{scope === "mine" ? "My Drive" : "Shared with me"}</button>
          {trail.map((t, i) => (
            <span key={t.id} className="inline-flex items-center gap-1">/ <button className="font-semibold text-brand hover:underline" onClick={() => setTrail(trail.slice(0, i + 1))}>{t.name}</button></span>
          ))}
        </div>
      )}
      {err ? (
        <Notice tone="danger" action={
          err.code === "reconnect_required"
            ? <button className={btn("soft", "sm")} onClick={onReconnect}>Reconnect</button>
            : <button className={btn("soft", "sm")} onClick={() => void run()}><RefreshCw className="size-3" /> Retry</button>
        }>{err.message}</Notice>
      ) : busy && files.length === 0 ? (
        <p className="flex items-center gap-2 py-6 text-sm text-ink-3"><Loader2 className="size-4 animate-spin" /> Loading…</p>
      ) : files.length === 0 ? (
        <p className="py-6 text-center text-sm text-ink-3">{dq ? `No videos match “${dq}”.` : "No videos or folders here."}</p>
      ) : (
        <div className="max-h-[48vh] space-y-1.5 overflow-y-auto pr-1">
          {files.map((f) => (
            <FileRow key={f.id} f={f} onOpen={(x) => (x.isFolder ? (setQ(""), setTrail([...trail, { id: x.id, name: x.name }])) : onPick(x))} />
          ))}
          {next && (
            <button className={cn(btn("soft", "sm"), "w-full")} disabled={busy} onClick={() => void run(next)}>
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : null} Load more
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* ----------------------------------------------------------------------------------- picker */
function PickerPane({ status, onPick }: { status: DriveStatus; onPick: (f: DriveFile) => void }) {
  const [busy, setBusy] = useState(false);
  const missing = !status.picker?.api_key || !status.picker?.app_id;
  async function open() {
    setBusy(true);
    try {
      const p = await openDrivePicker(status.picker!);
      if (!p) return;
      // The picked file is now accessible to the app (drive.file), so we can read its real sharing state.
      const { file } = await driveCall<{ file: DriveFile }>("get_file", { file_id: p.id });
      onPick(file);
    } catch (e) {
      toast(errMsg(e), "danger");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-2 rounded-2xl border border-line bg-card-2/50 p-4 text-sm text-ink-2">
      <p>Google&apos;s own search and browse window opens. This app can only see the files you pick (or upload here) — nothing else in your Drive.</p>
      {missing && <Notice tone="warn">Picker needs GOOGLE_PICKER_API_KEY and GOOGLE_PICKER_APP_ID (see the setup guide).</Notice>}
      <button className={btn("primary", "md")} disabled={busy || missing} onClick={() => void open()}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Open Google Drive picker
      </button>
    </div>
  );
}

/* ----------------------------------------------------------------------------------- upload */
function UploadPane({ onUploaded, onReconnect }: { onUploaded: (f: DriveFile) => void; onReconnect: () => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [folders, setFolders] = useState<DriveFile[]>([]);
  const [folder, setFolder] = useState("");
  const [sent, setSent] = useState(0);
  const [state, setState] = useState<"idle" | "starting" | "uploading" | "paused" | "finishing">("idle");
  const [err, setErr] = useState<DriveError | null>(null);
  const handle = useRef<UploadHandle | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      handle.current?.cancel(); // abort on unmount
    };
  }, []);

  // Destination folders: the app folder "Uniklife LMS" (created on first upload) and anything under it.
  useEffect(() => {
    const ac = new AbortController();
    (async () => {
      try {
        const r = await driveCall<{ files: DriveFile[] }>("list_app_folders", {}, ac.signal).catch(() => null);
        if (r) setFolders(r.files.filter((f) => f.isFolder));
      } catch { /* optional */ }
    })();
    return () => ac.abort();
  }, []);

  const verdict = file ? validateUploadFile(file) : null;

  async function start() {
    if (!file || verdict) return;
    setErr(null);
    setSent(0);
    setState("starting");
    try {
      const init = await driveCall<{ session_uri: string; chunk_bytes: number }>("upload_init", {
        name: file.name, size: file.size, mime: file.type || "video/mp4", folder_id: folder || undefined,
      });
      if (!alive.current) return;
      const h = resumableUpload(init.session_uri, file, init.chunk_bytes || DEFAULT_CHUNK, (s) => alive.current && setSent(s));
      handle.current = h;
      setState("uploading");
      const id = await h.done;
      setState("finishing");
      const { file: f } = await driveCall<{ file: DriveFile }>("upload_done", { file_id: id });
      clearDriveCache();
      toast("Uploaded to Google Drive", "success");
      if (alive.current) onUploaded(f);
    } catch (e) {
      if (!alive.current) return;
      setState("idle");
      if (e instanceof DriveError && e.code === "cancelled") return;
      setErr(e instanceof DriveError ? e : new DriveError("error", errMsg(e)));
    }
  }

  const pct = file ? Math.min(100, Math.round((sent / file.size) * 100)) : 0;
  const running = state !== "idle";

  return (
    <div className="space-y-3">
      <Notice tone="info">
        Videos upload straight from your browser to Google Drive (not through our servers). This is an intentional exception to the
        platform&apos;s &ldquo;uploads go to R2&rdquo; rule for admin lesson videos.
      </Notice>
      <label className="block">
        <span className="text-xs font-bold text-ink-2">Folder</span>
        <select className="input mt-1 w-full" value={folder} onChange={(e) => setFolder(e.target.value)} disabled={running}>
          <option value="">Uniklife LMS (default)</option>
          {folders.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
      </label>
      <label className={cn(btn("soft", "md"), "w-full cursor-pointer justify-center", running && "pointer-events-none opacity-60")}>
        <CloudUpload className="size-4" /> {file ? "Choose a different video" : "Choose a video file"}
        <input type="file" accept="video/*" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setErr(null); }} />
      </label>
      {file && (
        <p className="text-[12.5px] text-ink-2"><b>{file.name}</b> · {formatBytes(file.size)}{verdict ? <span className="ml-2 font-semibold text-danger">{verdict}</span> : null}</p>
      )}
      {running && (
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-card-2"><div className="h-full bg-brand transition-all" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1 text-[11.5px] text-ink-3">{state === "starting" ? "Starting…" : state === "finishing" ? "Finishing…" : `${pct}% · ${formatBytes(sent)} of ${formatBytes(file?.size)}`}{state === "paused" ? " · paused" : ""}</p>
        </div>
      )}
      {err && (
        <Notice tone="danger" action={err.code === "reconnect_required" ? <button className={btn("soft", "sm")} onClick={onReconnect}>Reconnect</button> : undefined}>{err.message}</Notice>
      )}
      <div className="flex flex-wrap gap-2">
        {!running ? (
          <button className={btn("primary", "md")} disabled={!file || !!verdict} onClick={() => void start()}>
            <CloudUpload className="size-4" /> {err ? "Retry upload" : "Upload to Google Drive"}
          </button>
        ) : (
          <>
            {state === "paused" ? (
              <button className={btn("soft", "md")} onClick={() => { handle.current?.resume(); setState("uploading"); }}><Play className="size-4" /> Resume</button>
            ) : (
              <button className={btn("soft", "md")} disabled={state !== "uploading"} onClick={() => { handle.current?.pause(); setState("paused"); }}><Pause className="size-4" /> Pause</button>
            )}
            <button className={btn("ghost", "md")} onClick={() => { handle.current?.cancel(); setState("idle"); setSent(0); }}><X className="size-4" /> Cancel</button>
          </>
        )}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------------------------ review */
function ReviewPane({
  file, status, onBack, onUse, onReconnect,
}: { file: DriveFile; status: DriveStatus; onBack: () => void; onUse: (c: DriveChoice) => void; onReconnect: () => void }) {
  const [f, setF] = useState(file);
  const [checking, setChecking] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [job, setJob] = useState<ImportJob | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const alive = useRef(true);
  const stop = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stop.current = true;
    };
  }, []);

  // Re-read the exact sharing state (also proves the file is still reachable).
  useEffect(() => {
    const ac = new AbortController();
    driveCall<{ file: DriveFile }>("get_file", { file_id: file.id }, ac.signal)
      .then((r) => { setF({ ...file, ...r.file }); setChecking(false); })
      .catch((e) => { if ((e as Error)?.name !== "AbortError") { setErr(errMsg(e)); setChecking(false); } });
    return () => ac.abort();
  }, [file]);

  async function makePublic() {
    const ok = await confirmDialog({
      title: "Let anyone with the link watch this video?",
      description: `“${f.name}” will become viewable by anyone who has the link — members don't need a Google account. ${SHARE_CONFIRM_COPY}`,
      confirmLabel: "Make viewable by anyone with the link",
      tone: "warning",
    });
    if (!ok) return;
    setSharing(true);
    setErr(null);
    try {
      await driveCall("set_sharing", { file_id: f.id, confirm: true });
      setF({ ...f, link: "anyone" });
      toast("Anyone with the link can now watch it", "success");
    } catch (e) {
      setErr(errMsg(e));
    }
    setSharing(false);
  }

  async function importToR2() {
    setErr(null);
    stop.current = false;
    try {
      let { job: j } = await driveCall<{ job: ImportJob }>("import_start", { file_id: f.id });
      setJob(j);
      let fails = 0;
      while (j.status === "running" && !stop.current) {
        try {
          ({ job: j } = await driveCall<{ job: ImportJob }>("import_step", { job_id: j.id }));
          fails = 0;
          if (alive.current) setJob(j);
        } catch (e) {
          if (++fails > 5 || (e instanceof DriveError && !["rate_limited", "network"].includes(e.code))) throw e;
          await new Promise((r) => setTimeout(r, 1500 * fails));
        }
      }
      if (stop.current) {
        await driveCall("import_cancel", { job_id: j.id }).catch(() => {});
        return;
      }
      if (j.status === "done" && j.final_url) onUse({ kind: "r2", url: j.final_url, name: f.name, durationMs: f.durationMs });
      else setErr("The copy didn't finish. Try again.");
    } catch (e) {
      if (alive.current) setErr(errMsg(e));
    }
  }

  const importing = job?.status === "running";
  const pct = job ? Math.round((job.copied_bytes / job.size_bytes) * 100) : 0;

  return (
    <div className="space-y-3">
      <button className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline" onClick={onBack} disabled={importing}><ArrowLeft className="size-3.5" /> Back</button>
      <div className="flex gap-3 rounded-2xl border border-line bg-card-2/50 p-3">
        <span className="grid h-16 w-28 shrink-0 place-items-center overflow-hidden rounded-lg bg-black/80 text-white/60">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {f.thumbnailLink ? <img src={f.thumbnailLink} alt="" referrerPolicy="no-referrer" className="size-full object-cover" /> : <Video className="size-6" />}
        </span>
        <div className="min-w-0 text-[12.5px]">
          <p className="truncate text-sm font-bold text-ink">{f.name}</p>
          <p className="text-ink-3">{[durationLabel(f.durationMs), formatBytes(f.size), f.owner].filter(Boolean).join(" · ")}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {checking ? <span className="text-[11px] text-ink-3">Checking sharing…</span> : <LinkBadge link={f.link} />}
            <span className="rounded-full bg-card px-2 py-0.5 text-[10px] font-bold text-ink-3 ring-1 ring-line">{DRIVE_BUSY_BADGE}</span>
          </div>
        </div>
      </div>

      {!checking && f.link !== "anyone" && (
        <Notice tone="warn" action={
          <button className={cn(btn("soft", "sm"), "shrink-0")} disabled={sharing} onClick={() => void makePublic()}>
            {sharing ? <Loader2 className="size-3.5 animate-spin" /> : <Globe className="size-3.5" />} Make viewable
          </button>
        }>
          Members can only play a Drive video if it&apos;s shared as &ldquo;anyone with the link can view&rdquo;; otherwise Google asks them to sign in.
          We&apos;ll only change sharing after you confirm.
        </Notice>
      )}

      <p className="rounded-xl bg-card-2 p-3 text-[11.5px] text-ink-3">
        <b className="text-ink-2">Large audience?</b> Google limits how many people can watch or download one Drive file
        (&ldquo;too many users have viewed this file&rdquo;). For popular lessons, <b>import a copy to Cloudflare R2</b> so playback never depends on Drive.
        Drive links aren&apos;t DRM — for protected content use the secure lesson video.
      </p>

      {job && (
        <div>
          <div className="h-2 overflow-hidden rounded-full bg-card-2"><div className="h-full bg-brand transition-all" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1 text-[11.5px] text-ink-3">Copying to R2… {pct}% ({formatBytes(job.copied_bytes)} of {formatBytes(job.size_bytes)}). Keep this window open; it resumes if interrupted.</p>
        </div>
      )}
      {err && (
        <Notice tone="danger" action={/Reconnect/i.test(err) ? <button className={btn("soft", "sm")} onClick={onReconnect}>Reconnect</button> : undefined}>{err}</Notice>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          className={btn("primary", "md")}
          disabled={importing}
          onClick={() => onUse({ kind: "drive", fileId: f.id, name: f.name, durationMs: f.durationMs, link: f.link })}
        >
          <Check className="size-4" /> Play from Drive
        </button>
        {status.import_ready ? (
          importing ? (
            <button className={btn("ghost", "md")} onClick={() => { stop.current = true; }}><X className="size-4" /> Stop copy</button>
          ) : (
            <button className={btn("soft", "md")} onClick={() => void importToR2()}><ExternalLink className="size-4" /> Import to Cloudflare R2 (recommended for big audiences)</button>
          )
        ) : (
          <span className="self-center text-[11px] text-ink-3">R2 import needs Cloudflare R2 configured in Admin → Storage.</span>
        )}
      </div>
    </div>
  );
}

