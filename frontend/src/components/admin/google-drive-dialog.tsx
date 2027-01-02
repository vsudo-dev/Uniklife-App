"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle, ArrowLeft, Check, Cloud, CloudUpload, ExternalLink, FileText, FolderOpen, Globe, Loader2, Pause, Play,
  RefreshCw, Search, Video, X,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { confirmDialog } from "@/lib/confirm";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  DRIVE_BUSY_BADGE, SHARE_CONFIRM_COPY, STREAM_HONEST_COPY, classifyVideoFormat, durationLabel, formatBytes, formatBytesOr0, copyPercent, copySpeed, isRetryableStepError, validateUploadFile, DEFAULT_CHUNK, type DriveFile,
} from "@/lib/google-drive";
import {
  cachedSearch, clearDriveCache, driveCall, DriveError, isPickerAppId, openDrivePicker, openDriveDocumentPicker, resumableUpload,
  type DriveStatus, type ImportJob, type UploadHandle,
} from "@/lib/google-drive-client";

/* "Pick from Google Drive" — owner / super admin only (drive.manage; the function checks it again on every call).
   Three ways in, by GOOGLE_DRIVE_MODE: search Drive (internal / readonly), Google's own Picker (picker), and
   Upload to Drive (resumable, browser → Google directly). The chosen file is then reviewed — sharing status,
   optional "make viewable by anyone with the link", optional import to Cloudflare R2 — before it is used. */

export type DriveChoice =
  | { kind: "drive"; fileId: string; name: string; durationMs?: string; link: DriveFile["link"] }
  | { kind: "stream"; fileId: string; ownerUid: string; name: string; durationMs?: string }
  | { kind: "r2"; url: string; name: string; durationMs?: string };

const errMsg = (e: unknown) => (e instanceof DriveError ? e.message : e instanceof Error ? e.message : "Something went wrong.");

export function GoogleDriveDialog({ open, onClose, onUse }: { open: boolean; onClose: () => void; onUse: (c: DriveChoice) => Promise<boolean | void> | boolean | void }) {
  const [status, setStatus] = useState<DriveStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [tab, setTab] = useState<"browse" | "upload">("browse");
  const [chosen, setChosen] = useState<DriveFile | null>(null);
  const [resume, setResume] = useState<ImportJob | null>(null);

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
      setResume(null);
      void loadStatus();
    }
  }, [open, loadStatus]);

  // A copy still running when the window/lesson was closed: offer to carry on.
  useEffect(() => {
    if (!open || !status?.connected || !status.import_ready) return;
    let off = false;
    driveCall<{ job: ImportJob | null }>("import_active", {}).then((r) => { if (!off) setResume(r.job); }).catch(() => {});
    return () => { off = true; };
  }, [open, status?.connected, status?.import_ready]);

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
      sub="Pick a video; it plays in the platform player — streamed from Drive, or copied into our storage"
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
            onUse={onUse}
            onClose={onClose}
            onReconnect={() => void loadStatus()}
          />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-2 text-[11.5px] text-ink-3">
              <span className="inline-flex items-center gap-1 rounded-full bg-learn/10 px-2 py-0.5 font-bold text-learn"><Check className="size-3" /> {status.email || "Connected"}</span>
              <button className="font-semibold text-brand hover:underline" onClick={() => void disconnect()}>Disconnect</button>
            </div>
            {resume && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-brand/30 bg-brand/5 p-3 text-[12.5px] text-ink-2">
                <span className="min-w-0 flex-1">Still copying: <b className="text-ink">{resume.name.trim()}</b> ({copyPercent(resume)}%).</span>
                <button className={btn("primary", "sm")} onClick={() => setChosen({ id: resume.file_id, name: resume.name, mimeType: "video/mp4", isFolder: false, size: String(resume.size_bytes), link: "unknown" })}>Resume copy</button>
              </div>
            )}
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
  const badAppId = !missing && !isPickerAppId(status.picker?.app_id);
  async function open() {
    setBusy(true);
    try {
      const p = await openDrivePicker(status.picker!);
      if (!p) return;
      // The picked file is now accessible to the app (drive.file), so we can read its real sharing state.
      try {
        const { file } = await driveCall<{ file: DriveFile }>("get_file", { file_id: p.id });
        onPick(file);
      } catch {
        throw new DriveError("forbidden", "Google didn't give this app access to that file. Make sure GOOGLE_PICKER_APP_ID is the Google Cloud project number, then pick the file again.");
      }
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
      {badAppId && <Notice tone="warn">GOOGLE_PICKER_APP_ID should be the numeric Google Cloud project number. A wrong value makes the Picker&apos;s Select button do nothing.</Notice>}
      <button className={btn("primary", "md")} disabled={busy || missing} onClick={() => void open()}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Open Google Drive picker
      </button>
      <p className="text-[11px] text-ink-3">Thumbnails missing in Google&apos;s window? Allow third-party cookies for google.com, or stay signed in to only one Google account in this browser.</p>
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

function WayCard({
  selected, disabled, onSelect, title, badge, children,
}: { selected: boolean; disabled?: boolean; onSelect: () => void; title: string; badge?: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        "block w-full rounded-2xl border p-3 text-left text-[12px] text-ink-2 transition",
        selected ? "border-brand bg-brand/5 ring-1 ring-brand/30" : "border-line bg-card hover:border-brand/40",
        disabled && "cursor-not-allowed opacity-60",
      )}
    >
      <span className="mb-1 flex items-center gap-2">
        <span className={cn("grid size-4 shrink-0 place-items-center rounded-full border", selected ? "border-brand bg-brand text-white" : "border-line")}>
          {selected ? <Check className="size-3" /> : null}
        </span>
        <span className="text-[13px] font-bold text-ink">{title}</span>
        {badge ? <span className="rounded-full bg-learn/10 px-2 py-0.5 text-[10px] font-bold text-learn">{badge}</span> : null}
      </span>
      <span className="block pl-6">{children}</span>
    </button>
  );
}

/* ------------------------------------------------------------------------------------ review */
/* Default path: the picked Drive video is copied to Cloudflare R2 automatically and, when the copy finishes, the lesson
   is switched to the R2 file (the same "upload" provider + URL a normal upload stores) so OUR player plays it. The
   lesson keeps its previous video until then. Google's own Drive player is an explicit, secondary escape hatch. */
function ReviewPane({
  file, status, onBack, onUse, onClose, onReconnect,
}: { file: DriveFile; status: DriveStatus; onBack: () => void; onUse: (c: DriveChoice) => Promise<boolean | void> | boolean | void; onClose: () => void; onReconnect: () => void }) {
  const [f, setF] = useState(file);
  const [checking, setChecking] = useState(true);
  const [sharing, setSharing] = useState(false);
  const [job, setJob] = useState<ImportJob | null>(null);
  const [phase, setPhase] = useState<"probing" | "none" | "running" | "done" | "failed">(status.import_ready ? "probing" : "none");
  const [stepping, setStepping] = useState(false);
  const [adopting, setAdopting] = useState(false);
  const [adopted, setAdopted] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showDrive, setShowDrive] = useState(false);
  const [way, setWay] = useState<"stream" | "r2">("stream");
  const [streaming, setStreaming] = useState(false);
  const [adoptedKind, setAdoptedKind] = useState<"stream" | "r2" | "drive">("r2");
  const [, tick] = useState(0);
  const alive = useRef(true);
  const runId = useRef(0);
  const sample = useRef<{ bytes: number; ms: number } | null>(null);
  const cleanName = f.name.trim();
  const advice = useMemo(() => classifyVideoFormat(f), [f]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      runId.current++; // stop stepping; the server job stays "running" so reopening resumes it (no cancel here)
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

  const adopt = useCallback(async (j: ImportJob) => {
    if (!j.final_url) return;
    setAdopting(true);
    setErr(null);
    try {
      const ok = await onUse({ kind: "r2", url: j.final_url, name: f.name, durationMs: f.durationMs });
      if (!alive.current) return;
      if (ok === false) setErr("Couldn't save the copied video to the lesson. Try “Use the copied video” again.");
      else {
        setAdoptedKind("r2");
        setAdopted(true);
      }
    } finally {
      if (alive.current) setAdopting(false);
    }
  }, [onUse, f.name, f.durationMs]);

  /** Steps a running job to the end: one 8 MiB part per call, so the bar moves every few seconds. */
  const run = useCallback(async (start: ImportJob, autoAdopt: boolean) => {
    const id = ++runId.current;
    const live = () => alive.current && runId.current === id;
    let j = start;
    setJob(j);
    setPhase("running");
    setErr(null);
    sample.current = { bytes: j.copied_bytes, ms: Date.now() };
    let fails = 0;
    try {
      while (j.status === "running" && live()) {
        try {
          setStepping(true);
          const r = await driveCall<{ job: ImportJob; conflict?: boolean }>("import_step", { job_id: j.id });
          j = r.job;
          if (!live()) return;
          setJob(j);
          if (r.conflict) await new Promise((res) => setTimeout(res, 1500)); // another tab is stepping the same job
          fails = 0;
        } catch (e) {
          if ((e as Error)?.name === "AbortError" || !live()) return;
          const code = e instanceof DriveError ? e.code : undefined;
          if (++fails > 5 || !isRetryableStepError(code)) throw e;
          await new Promise((res) => setTimeout(res, 1500 * fails));
        }
      }
      if (!live()) return;
      setStepping(false);
      if (j.status === "done" && j.final_url) {
        setPhase("done");
        if (autoAdopt) await adopt(j);
      } else {
        setPhase("failed");
        setErr(j.status === "cancelled" ? "The copy was cancelled." : "The copy didn't finish. Retry to continue.");
      }
    } catch (e) {
      if (!live()) return;
      setStepping(false);
      setPhase("failed");
      setErr(errMsg(e));
    }
  }, [adopt]);

  const begin = useCallback(async () => {
    setErr(null);
    setPhase("running");
    try {
      const { job: j } = await driveCall<{ job: ImportJob }>("import_start", { file_id: file.id });
      if (!alive.current) return;
      if (j.status === "done" && j.final_url) { setJob(j); setPhase("done"); return; }
      void run(j, true);
    } catch (e) {
      if (!alive.current) return;
      setPhase("failed");
      setErr(errMsg(e));
    }
  }, [file.id, run]);

  // On open: resume a running copy of this file, offer a finished one, otherwise wait for the admin's choice
  // (Stream from Drive is preselected; a copy to R2 only starts when it is chosen).
  useEffect(() => {
    if (!status.import_ready) return;
    let cancelled = false;
    (async () => {
      let active: ImportJob | null = null;
      try {
        active = (await driveCall<{ job: ImportJob | null }>("import_active", { file_id: file.id })).job;
      } catch { /* older function build without import_active: just start */ }
      if (cancelled || !alive.current) return;
      if (active?.status === "done" && active.final_url) { setJob(active); setPhase("done"); return; }
      if (active?.status === "running") { void run(active, true); return; }
      setPhase("none");
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [file.id, status.import_ready]);

  // Re-render once a second while copying so speed / ETA stay fresh between steps.
  useEffect(() => {
    if (phase !== "running") return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [phase]);

  async function stopCopy() {
    runId.current++;
    setStepping(false);
    const id = job?.id;
    setPhase("failed");
    setErr("Copy stopped.");
    if (id) await driveCall("import_cancel", { job_id: id }).catch(() => {});
  }

  /** Default path: register the file for streaming (server checks the format and records who owns the Google access),
      then save the lesson straight away. Nothing is copied and the file need not be shared. */
  async function useStream() {
    setStreaming(true);
    setErr(null);
    try {
      const r = await driveCall<{ owner_uid: string }>("register_stream", { file_id: f.id });
      const ok = await onUse({ kind: "stream", fileId: f.id, ownerUid: r.owner_uid, name: f.name, durationMs: f.durationMs });
      if (!alive.current) return;
      if (ok === false) setErr("Couldn't save the video to the lesson. Try again.");
      else {
        setAdoptedKind("stream");
        setAdopted(true);
      }
    } catch (e) {
      if (alive.current) setErr(errMsg(e));
    } finally {
      if (alive.current) setStreaming(false);
    }
  }

  // A format that can't stream leaves only the copy; with no R2 either, nothing can be chosen.
  const effWay: "stream" | "r2" = advice.level === "block" ? "r2" : way;
  const canContinue = effWay === "stream" ? !checking : !!status.import_ready;

  async function makePublic() {
    const ok = await confirmDialog({
      title: "Let anyone with the link watch this video?",
      description: `“${cleanName}” will become viewable by anyone who has the link — members don't need a Google account. ${SHARE_CONFIRM_COPY}`,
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

  const copying = phase === "running";
  const pct = copyPercent(job);
  const size = job?.size_bytes ?? (Number(f.size) || 0);
  const sp = job && sample.current ? copySpeed(sample.current.bytes, sample.current.ms, job.copied_bytes, Date.now(), job.size_bytes) : null;

  return (
    <div className="space-y-3">
      <button className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline" onClick={onBack} disabled={copying}><ArrowLeft className="size-3.5" /> Pick a different video</button>
      <div className="flex gap-3 rounded-2xl border border-line bg-card-2/50 p-3">
        <span className="grid h-16 w-28 shrink-0 place-items-center overflow-hidden rounded-lg bg-black/80 text-white/60">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {f.thumbnailLink ? <img src={f.thumbnailLink} alt="" referrerPolicy="no-referrer" className="size-full object-cover" /> : <Video className="size-6" />}
        </span>
        <div className="min-w-0 text-[12.5px]">
          <p className="truncate text-sm font-bold text-ink">{cleanName}</p>
          <p className="text-ink-3">{[durationLabel(f.durationMs), formatBytes(f.size), f.owner].filter(Boolean).join(" · ")}</p>
        </div>
      </div>

      {adopted ? (
        <div className="space-y-2 rounded-2xl border border-learn/30 bg-learn/10 p-3 text-[12.5px] text-ink-2">
          <p className="flex items-center gap-1.5 font-bold text-learn"><Check className="size-4" /> Video saved to the lesson</p>
          <p>
            {adoptedKind === "stream"
              ? "The lesson plays this video through Uniklife's player straight from your Drive, cached at the edge."
              : adoptedKind === "drive"
                ? "The lesson uses Google's own Drive player."
                : "The lesson now plays this video with the platform player, like any uploaded video."}
          </p>
          <button className={btn("primary", "md")} onClick={onClose}>Done</button>
        </div>
      ) : phase === "done" && job ? (
        <div className="space-y-2 rounded-2xl border border-line bg-card-2/50 p-3 text-[12.5px] text-ink-2">
          <p className="flex items-center gap-1.5 font-bold text-ink"><Check className="size-4 text-learn" /> Copied to Cloudflare R2 ({formatBytesOr0(job.size_bytes)})</p>
          <div className="flex flex-wrap gap-2">
            <button className={btn("primary", "md")} disabled={adopting} onClick={() => void adopt(job)}>
              {adopting ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />} Use the copied video
            </button>
            <button className={btn("ghost", "md")} disabled={adopting} onClick={() => void begin()}>Copy again</button>
          </div>
        </div>
      ) : phase === "probing" ? (
        <p className="flex items-center gap-2 text-sm text-ink-3"><Loader2 className="size-4 animate-spin" /> Checking for an earlier copy&hellip;</p>
      ) : copying || (phase === "failed" && job) ? (
        <div className="space-y-1.5 rounded-2xl border border-line bg-card-2/50 p-3">
          <p className="text-[12.5px] font-bold text-ink">{copying ? "Preparing video…" : "Copy interrupted"}</p>
          <div className="h-2 overflow-hidden rounded-full bg-card">
            <div className={cn("h-full bg-brand transition-all duration-500", copying && stepping && "animate-pulse")} style={{ width: `${pct}%` }} />
          </div>
          <p className="text-[11.5px] text-ink-3">
            {pct}% &middot; {formatBytesOr0(job?.copied_bytes)} of {formatBytesOr0(size)}
            {sp ? ` · ${sp.speed} · about ${sp.eta} left` : ""}
          </p>
          <p className="text-[11px] text-ink-3">
            This copies the video into our own storage so the lesson plays in the platform player. Keep this window open; the lesson
            switches automatically when it finishes, and its current video stays until then. If you close it, reopen to continue.
          </p>
        </div>
      ) : (
        <div className="space-y-2" role="radiogroup" aria-label="How members watch this video">
          <p className="text-[12.5px] font-bold text-ink">How should members watch this video?</p>
          <WayCard
            selected={effWay === "stream"}
            disabled={advice.level === "block"}
            onSelect={() => setWay("stream")}
            title="Stream from Drive (cached)"
            badge="Default"
          >
            <p>{STREAM_HONEST_COPY}</p>
            <p className="text-ink-3">
              {[
                formatBytes(f.size),
                durationLabel(f.durationMs),
                f.width && f.height ? `${f.width}×${f.height}` : "",
              ].filter(Boolean).join(" · ")}
            </p>
            {advice.level !== "ok" && advice.reasons.map((r) => (
              <p key={r} className={cn("mt-1 font-semibold", advice.level === "block" ? "text-danger" : "text-amber-700 dark:text-amber-300")}>{r}</p>
            ))}
          </WayCard>
          <WayCard
            selected={effWay === "r2"}
            disabled={!status.import_ready}
            onSelect={() => setWay("r2")}
            title="Import a copy to R2"
            badge="Best for big audiences"
          >
            <p>
              Copies the video into our own storage (Cloudflare R2), so Google isn&apos;t involved when members watch. Recommended for very
              large audiences, the most popular lessons, and formats browsers can&apos;t play.
            </p>
            {!status.import_ready && <p className="mt-1 text-ink-3">Needs Cloudflare R2 configured in Admin &rarr; Storage.</p>}
          </WayCard>
          <button
            className={btn("primary", "md")}
            disabled={!canContinue || streaming}
            onClick={() => (effWay === "stream" ? void useStream() : void begin())}
          >
            {streaming ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}{" "}
            {effWay === "stream" ? "Use this video (stream from Drive)" : "Copy to R2 and use it"}
          </button>
        </div>
      )}

      {err && (
        <Notice tone="danger" action={
          /Reconnect/i.test(err) ? <button className={btn("soft", "sm")} onClick={onReconnect}>Reconnect</button>
          : phase === "failed" ? <button className={btn("soft", "sm")} onClick={() => (job && job.status === "running" ? void run(job, true) : void begin())}><RefreshCw className="size-3" /> Retry</button>
          : undefined
        }>{err}</Notice>
      )}

      <div className="flex flex-wrap gap-2">
        {copying && <button className={btn("ghost", "md")} onClick={() => void stopCopy()}><X className="size-4" /> Stop copy</button>}
        {!status.import_ready && (
          <span className="self-center text-[11px] text-ink-3">Copying to R2 needs Cloudflare R2 configured in Admin &rarr; Storage.</span>
        )}
      </div>

      {!adopted && (
        <div className="rounded-xl border border-line bg-card-2/40 p-3 text-[11.5px] text-ink-3">
          {!showDrive ? (
            <button className="font-semibold text-brand hover:underline" onClick={() => setShowDrive(true)}>
              Use Google&apos;s Drive player instead (for very large files)
            </button>
          ) : (
            <div className="space-y-2">
              <p>
                <b className="text-ink-2">Large audience?</b>{" "}
                Google limits how many people can watch one Drive file. {DRIVE_BUSY_BADGE}. Drive links aren&apos;t DRM; for protected content use the secure lesson video.
              </p>
              {!checking && <LinkBadge link={f.link} />}
              {!checking && f.link !== "anyone" && (
                <Notice tone="warn" action={
                  <button className={cn(btn("soft", "sm"), "shrink-0")} disabled={sharing} onClick={() => void makePublic()}>
                    {sharing ? <Loader2 className="size-3.5 animate-spin" /> : <Globe className="size-3.5" />} Make viewable
                  </button>
                }>
                  Members can only play a Drive video shared as &ldquo;anyone with the link can view&rdquo;. Sharing only changes after you confirm.
                </Notice>
              )}
              <button
                className={btn("soft", "md")}
                disabled={copying}
                onClick={async () => {
                  const ok = await onUse({ kind: "drive", fileId: f.id, name: f.name, durationMs: f.durationMs, link: f.link });
                  if (ok !== false && alive.current) {
                    setAdoptedKind("drive");
                    setAdopted(true);
                  }
                }}
              >
                <ExternalLink className="size-4" /> Use Google&apos;s Drive player
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ===========================================================================
   DriveDocumentPickerDialog: "Pick from Drive" for Add Document

   A lightweight sibling of GoogleDriveDialog for documents — same connection
   check and Google Picker plumbing, but none of the video-streaming review
   step (Stream from Drive / Import to R2 make no sense for a PDF). Picking a
   file here checks its sharing state (members need "anyone with the link" to
   open it, same rule as a Drive video) and hands back a name + a plain Drive
   share link — exactly what pasting a Drive link by hand already produces,
   just without needing to go copy it from Drive yourself first.
=========================================================================== */
export function DriveDocumentPickerDialog({
  open,
  onClose,
  onUse,
}: {
  open: boolean;
  onClose: () => void;
  onUse: (picked: { name: string; url: string }) => void;
}) {
  const [status, setStatus] = useState<DriveStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [picked, setPicked] = useState<DriveFile | null>(null);
  const [opening, setOpening] = useState(false);
  const [sharing, setSharing] = useState(false);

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
      setPicked(null);
      void loadStatus();
    }
  }, [open, loadStatus]);

  // The OAuth popup tells us when it is done (same message GoogleDriveDialog listens for).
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

  async function openPicker() {
    if (!status?.picker) return;
    setOpening(true);
    try {
      const p = await openDriveDocumentPicker(status.picker);
      if (!p) return;
      try {
        const { file } = await driveCall<{ file: DriveFile }>("get_file", { file_id: p.id });
        setPicked(file);
      } catch {
        throw new DriveError("forbidden", "Google didn't give this app access to that file. Pick it again.");
      }
    } catch (e) {
      toast(errMsg(e), "danger");
    } finally {
      setOpening(false);
    }
  }

  async function makePublic() {
    if (!picked) return;
    const ok = await confirmDialog({
      title: "Let anyone with the link open this file?",
      description: `\u201c${picked.name.trim()}\u201d will become viewable by anyone who has the link \u2014 members don't need a Google account. ${SHARE_CONFIRM_COPY}`,
      confirmLabel: "Make viewable by anyone with the link",
      tone: "warning",
    });
    if (!ok) return;
    setSharing(true);
    try {
      await driveCall("set_sharing", { file_id: picked.id, confirm: true });
      setPicked({ ...picked, link: "anyone" });
      toast("Anyone with the link can now open it", "success");
    } catch (e) {
      toast(errMsg(e), "danger");
    }
    setSharing(false);
  }

  const missing = !status?.picker?.api_key || !status?.picker?.app_id;
  const connected = !!status?.connected;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pick a document from Google Drive"
      sub="PDF, Word, Slides or Sheets — the picked file previews the same way a pasted Drive link does"
      size="md"
      layer="nested"
    >
      <div className="space-y-3">
        {loading ? (
          <p className="flex items-center gap-2 py-8 text-sm text-ink-3"><Loader2 className="size-4 animate-spin" /> Checking Google connection…</p>
        ) : err ? (
          <Notice tone="danger" action={<button className={btn("soft", "sm")} onClick={() => void loadStatus()}>Retry</button>}>{err}</Notice>
        ) : !status?.configured ? (
          <Notice tone="warn">
            Google Drive isn&apos;t set up yet. See <b>docs/GOOGLE_DRIVE_SETUP.md</b>.
          </Notice>
        ) : !connected ? (
          <div className="space-y-3 rounded-2xl border border-line bg-card-2/50 p-4">
            {status.needs_reconnect ? (
              <Notice tone="warn">Google access has ended. Reconnect to continue.</Notice>
            ) : (
              <p className="text-sm text-ink-2">Connect the owner&apos;s Google account once to pick a document from Drive.</p>
            )}
            <button className={btn("primary", "md")} onClick={() => void connect()}>
              <Cloud className="size-4" /> {status.needs_reconnect ? "Reconnect Google" : "Connect Google Drive"}
            </button>
          </div>
        ) : picked ? (
          <div className="space-y-3">
            <button className="inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline" onClick={() => setPicked(null)}>
              <ArrowLeft className="size-3.5" /> Pick a different file
            </button>
            <div className="flex gap-3 rounded-2xl border border-line bg-card-2/50 p-3">
              <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-card text-ink-3">
                {picked.thumbnailLink ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={picked.thumbnailLink} alt="" referrerPolicy="no-referrer" className="size-full object-cover" />
                ) : (
                  <FileText className="size-6" />
                )}
              </span>
              <div className="min-w-0 text-[12.5px]">
                <p className="truncate text-sm font-bold text-ink">{picked.name.trim()}</p>
                <p className="mt-0.5"><LinkBadge link={picked.link} /></p>
              </div>
            </div>
            {picked.link !== "anyone" && (
              <Notice tone="warn" action={
                <button className={cn(btn("soft", "sm"), "shrink-0")} disabled={sharing} onClick={() => void makePublic()}>
                  {sharing ? <Loader2 className="size-3.5 animate-spin" /> : <Globe className="size-3.5" />} Make viewable
                </button>
              }>
                Members can only open a Drive file shared as &ldquo;anyone with the link can view&rdquo;.
              </Notice>
            )}
            <button
              className={btn("primary", "md")}
              onClick={() => {
                onUse({ name: picked.name.trim(), url: `https://drive.google.com/file/d/${picked.id}/view?usp=drive_link` });
                onClose();
              }}
            >
              <Check className="size-4" /> Use this file
            </button>
          </div>
        ) : (
          <div className="space-y-2 rounded-2xl border border-line bg-card-2/50 p-4 text-sm text-ink-2">
            <p>Google&apos;s own search and browse window opens, limited to documents (PDF, Word, Slides, Sheets).</p>
            {missing && <Notice tone="warn">Picker needs GOOGLE_PICKER_API_KEY and GOOGLE_PICKER_APP_ID (see the setup guide).</Notice>}
            <button className={btn("primary", "md")} disabled={opening || missing} onClick={() => void openPicker()}>
              {opening ? <Loader2 className="size-4 animate-spin" /> : <Search className="size-4" />} Open Google Drive picker
            </button>
          </div>
        )}
      </div>
    </Modal>
  );
}
