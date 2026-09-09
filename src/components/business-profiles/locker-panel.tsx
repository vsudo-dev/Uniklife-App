"use client";

/**
 * Workspace → Locker. A PIN-locked file manager for the business owner.
 *
 * The gate below is UX only — locker_files RLS and the storage policies both
 * require an active server-side unlock session, so a locked locker returns no
 * rows and cannot mint a signed URL even if this component were bypassed.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  FolderPlus,
  KeyRound,
  LayoutGrid,
  LayoutList,
  List,
  Loader2,
  Lock,
  LockOpen,
  Pencil,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "@/components/ui/icons";
import { FilePreview, familyIcon, previewFamily } from "@/components/media/file-preview";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { confirmDialog, promptDialog } from "@/lib/confirm";
import { toast } from "@/lib/store";
import {
  deleteLockerFile,
  formatBytes,
  getLockerStatus,
  listLockerFiles,
  listLockerFolders,
  lockLocker,
  lockerFileUrl,
  renameLockerFile,
  resetLockerPinWithOtp,
  sendLockerResetCode,
  setLockerPin,
  uploadLockerFile,
  verifyLockerPin,
  type LockerFile,
  type LockerStatus,
} from "@/lib/locker";
import type { MyBusiness } from "@/lib/business-profiles";
import { cn } from "@/lib/utils";

export function LockerPanel({ business }: { business: MyBusiness }) {
  const [status, setStatus] = useState<LockerStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!business.id) return;
    setStatus(await getLockerStatus(business.id));
    setLoading(false);
  }, [business.id]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Unlock expires server-side after 30 min — re-check so the UI relocks too.
  useEffect(() => {
    const t = setInterval(() => void refresh(), 60_000);
    return () => clearInterval(t);
  }, [refresh]);

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Opening locker…
      </div>
    );
  }
  if (!status) return null;

  if (!status.unlocked) {
    return <LockerGate business={business} status={status} onUnlocked={refresh} />;
  }
  return <LockerFiles business={business} onLock={refresh} />;
}

/* ------------------------------- the gate -------------------------------- */

function PinInput({
  value,
  onChange,
  onSubmit,
  autoFocus,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  onSubmit?: () => void;
  autoFocus?: boolean;
  label: string;
}) {
  return (
    <label className="block">
      <span className="text-[12px] font-semibold text-ink-2">{label}</span>
      <input
        autoFocus={autoFocus}
        inputMode="numeric"
        type="password"
        maxLength={4}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, "").slice(0, 4))}
        onKeyDown={(e) => {
          if (e.key === "Enter" && onSubmit) onSubmit();
        }}
        placeholder="••••"
        aria-label={label}
        className="input mt-1 w-full text-center text-[22px] font-extrabold tracking-[0.6em]"
      />
    </label>
  );
}

function LockerGate({
  business,
  status,
  onUnlocked,
}: {
  business: MyBusiness;
  status: LockerStatus;
  onUnlocked: () => void;
}) {
  const [mode, setMode] = useState<"enter" | "create" | "reset">(
    status.hasPin ? "enter" : "create",
  );
  const [pin, setPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const cooldown =
    status.lockedUntil && new Date(status.lockedUntil).getTime() > Date.now()
      ? new Date(status.lockedUntil)
      : null;

  async function create() {
    if (pin.length !== 4) return setMsg("Enter a 4-digit PIN");
    if (pin !== confirmPin) return setMsg("PINs don’t match");
    setBusy(true);
    const r = await setLockerPin(business.id, pin);
    setBusy(false);
    if (!r.ok) return setMsg(r.error || "Could not set PIN");
    toast("Locker PIN set", "success");
    onUnlocked();
  }

  async function enter() {
    if (pin.length !== 4) return setMsg("Enter your 4-digit PIN");
    setBusy(true);
    const r = await verifyLockerPin(business.id, pin);
    setBusy(false);
    if (!r.ok) {
      setPin("");
      setMsg(
        r.lockedUntil
          ? `Too many attempts — try again after ${new Date(r.lockedUntil).toLocaleTimeString()}`
          : r.attemptsLeft != null
            ? `${r.error} · ${r.attemptsLeft} attempt${r.attemptsLeft === 1 ? "" : "s"} left`
            : r.error || "Incorrect PIN",
      );
      return;
    }
    onUnlocked();
  }

  async function sendCode() {
    setBusy(true);
    const r = await sendLockerResetCode();
    setBusy(false);
    if (!r.ok) return setMsg(r.error || "Could not send code");
    setSent(true);
    setMsg("Code sent to your registered email");
  }

  async function doReset() {
    if (code.trim().length < 4) return setMsg("Enter the code from your email");
    if (pin.length !== 4) return setMsg("Enter a new 4-digit PIN");
    if (pin !== confirmPin) return setMsg("PINs don’t match");
    setBusy(true);
    const r = await resetLockerPinWithOtp(business.id, code.trim(), pin);
    setBusy(false);
    if (!r.ok) return setMsg(r.error || "Could not reset PIN");
    toast("Locker PIN reset", "success");
    onUnlocked();
  }

  return (
    <div className="mx-auto max-w-sm">
      <div className="card overflow-hidden">
        <div className="flex flex-col items-center gap-2 border-b border-line bg-gradient-to-br from-brand/[0.07] via-card to-card px-5 py-6 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-brand/10 text-brand">
            <Lock className="size-5" />
          </span>
          <h2 className="text-[16px] font-extrabold tracking-tight">
            {mode === "create" ? "Secure your Locker" : mode === "reset" ? "Reset your PIN" : "Locker is locked"}
          </h2>
          <p className="max-w-[15rem] text-[12px] leading-relaxed text-ink-3">
            {mode === "create"
              ? "Set a 4-digit PIN. Only you can open this business's files."
              : mode === "reset"
                ? "We’ll email a code to the address on your account."
                : "Enter your 4-digit PIN to open the files."}
          </p>
        </div>

        <div className="space-y-3 p-5">
          {mode === "create" && (
            <>
              <PinInput autoFocus label="Choose a 4-digit PIN" value={pin} onChange={setPin} />
              <PinInput label="Confirm PIN" value={confirmPin} onChange={setConfirmPin} onSubmit={create} />
              <button type="button" disabled={busy} onClick={() => void create()} className={btn("primary", "md", "w-full")}>
                {busy ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                Set PIN & open
              </button>
            </>
          )}

          {mode === "enter" && (
            <>
              <PinInput autoFocus label="Enter PIN" value={pin} onChange={setPin} onSubmit={enter} />
              <button
                type="button"
                disabled={busy || !!cooldown}
                onClick={() => void enter()}
                className={btn("primary", "md", "w-full")}
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : <LockOpen className="size-4" />}
                Unlock
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("reset");
                  setPin("");
                  setConfirmPin("");
                  setMsg(null);
                }}
                className="w-full text-center text-[12px] font-semibold text-brand hover:underline"
              >
                Forgot PIN?
              </button>
            </>
          )}

          {mode === "reset" && (
            <>
              {!sent ? (
                <button type="button" disabled={busy} onClick={() => void sendCode()} className={btn("primary", "md", "w-full")}>
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
                  Email me a code
                </button>
              ) : (
                <>
                  <label className="block">
                    <span className="text-[12px] font-semibold text-ink-2">Code from email</span>
                    <input
                      className="input mt-1 w-full tracking-[0.3em]"
                      inputMode="numeric"
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="******"
                    />
                  </label>
                  <PinInput label="New PIN" value={pin} onChange={setPin} />
                  <PinInput label="Confirm new PIN" value={confirmPin} onChange={setConfirmPin} onSubmit={doReset} />
                  <button type="button" disabled={busy} onClick={() => void doReset()} className={btn("primary", "md", "w-full")}>
                    {busy ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
                    Reset PIN & open
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => {
                  setMode("enter");
                  setSent(false);
                  setMsg(null);
                }}
                className="w-full text-center text-[12px] font-semibold text-ink-3 hover:text-ink"
              >
                Back
              </button>
            </>
          )}

          {cooldown && (
            <p className="rounded-lg bg-danger/10 px-3 py-2 text-center text-[12px] font-semibold text-danger">
              Locked until {cooldown.toLocaleTimeString()}
            </p>
          )}
          {msg && <p className="text-center text-[12px] font-medium text-ink-2">{msg}</p>}
        </div>
      </div>
    </div>
  );
}

/* ----------------------------- file manager ------------------------------ */

type LockerView = "list" | "tile" | "grid";

const VIEW_KEY = "unikbiz.locker.view";

const VIEWS: { id: LockerView; label: string; icon: typeof List }[] = [
  { id: "list", label: "List", icon: List },
  { id: "tile", label: "Tiles", icon: LayoutList },
  { id: "grid", label: "Large icons", icon: LayoutGrid },
];

function FileActions({
  f,
  onDownload,
  onRename,
  onRemove,
  className,
}: {
  f: LockerFile;
  onDownload: (f: LockerFile) => Promise<void>;
  onRename: (f: LockerFile) => Promise<void>;
  onRemove: (f: LockerFile) => Promise<void>;
  className?: string;
}) {
  return (
    <div className={cn("flex shrink-0 gap-1", className)}>
      <button type="button" onClick={() => void onDownload(f)} className={btn("soft", "sm")} aria-label={`Download ${f.name}`}>
        <Download className="size-3.5" />
      </button>
      <button type="button" onClick={() => void onRename(f)} className={btn("ghost", "sm")} aria-label={`Rename ${f.name}`}>
        <Pencil className="size-3.5" />
      </button>
      <button type="button" onClick={() => void onRemove(f)} className={btn("ghost", "sm")} aria-label={`Delete ${f.name}`}>
        <Trash2 className="size-3.5 text-danger" />
      </button>
    </div>
  );
}

/**
 * Large-icon tile. Images and videos get a real thumbnail, which needs a signed
 * URL — minted lazily per tile so opening the grid doesn't sign every file.
 */
function LockerTile({
  file: f,
  onOpen,
  onDownload,
  onRename,
  onRemove,
}: {
  file: LockerFile;
  onOpen: (f: LockerFile) => Promise<void>;
  onDownload: (f: LockerFile) => Promise<void>;
  onRename: (f: LockerFile) => Promise<void>;
  onRemove: (f: LockerFile) => Promise<void>;
}) {
  const family = previewFamily(f.mime, f.name);
  const Icon = familyIcon(family, f.name);
  const thumbable = family === "image";
  const [thumb, setThumb] = useState<string | null>(null);

  useEffect(() => {
    if (!thumbable) return;
    let live = true;
    void lockerFileUrl(f.path).then((u) => {
      if (live) setThumb(u);
    });
    return () => {
      live = false;
    };
  }, [thumbable, f.path]);

  return (
    <div className="card group relative overflow-hidden">
      <button
        type="button"
        onClick={() => void onOpen(f)}
        className="block w-full text-left"
        aria-label={`Preview ${f.name}`}
      >
        <span className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden bg-card-2">
          {thumb ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumb}
              alt=""
              loading="lazy"
              // Vector art is usually a logo — cropping it looks broken, so
              // contain SVGs and cover photos.
              className={cn(
                "size-full",
                /\.svg$/i.test(f.name) ? "object-contain p-3" : "object-cover",
              )}
            />
          ) : (
            <Icon className={cn("size-10", thumbable ? "text-ink-3" : "text-brand")} />
          )}
        </span>
        <span className="block px-2.5 py-2">
          <span className="block truncate text-[12.5px] font-bold hover:text-brand">{f.name}</span>
          <span className="block text-[11px] text-ink-3">{formatBytes(f.sizeBytes)}</span>
        </span>
      </button>
      <FileActions
        f={f}
        onDownload={onDownload}
        onRename={onRename}
        onRemove={onRemove}
        className="absolute top-1.5 right-1.5 rounded-lg bg-card/90 p-0.5 opacity-0 shadow-sm backdrop-blur-sm transition group-focus-within:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
      />
    </div>
  );
}

function LockerFiles({ business, onLock }: { business: MyBusiness; onLock: () => void }) {
  const [files, setFiles] = useState<LockerFile[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [folder, setFolder] = useState("");
  const [loading, setLoading] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(0);
  const [preview, setPreview] = useState<{ file: LockerFile; url: string } | null>(null);
  const [view, setView] = useState<LockerView>("list");
  const inputRef = useRef<HTMLInputElement>(null);

  // Restore the last view like a file explorer does. Read in an effect, not in
  // useState's initialiser, so SSR and the first client render agree.
  useEffect(() => {
    const saved = localStorage.getItem(VIEW_KEY);
    if (saved === "list" || saved === "tile" || saved === "grid") setView(saved);
  }, []);

  function chooseView(v: LockerView) {
    setView(v);
    try {
      localStorage.setItem(VIEW_KEY, v);
    } catch {
      /* private mode — the view just won't persist */
    }
  }
  // Folders are derived from file rows, so an empty one has nothing to derive
  // from — without this, a folder you just created vanishes on the next load.
  const localFolders = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    const [f, fo] = await Promise.all([
      listLockerFiles(business.id, folder),
      listLockerFolders(business.id),
    ]);
    setFiles(f);
    setFolders([...new Set([...fo, ...localFolders.current])].sort((a, b) => a.localeCompare(b)));
    setLoading(false);
  }, [business.id, folder]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalSize = useMemo(() => files.reduce((n, f) => n + f.sizeBytes, 0), [files]);

  async function addFiles(list: FileList | null) {
    if (!list?.length) return;
    const arr = Array.from(list);
    setUploading(arr.length);
    let failed = 0;
    for (const file of arr) {
      const r = await uploadLockerFile(business.id, file, folder);
      if (!r.ok) {
        failed += 1;
        toast(`${file.name}: ${r.error}`, "danger");
      }
      setUploading((n) => n - 1);
    }
    setUploading(0);
    if (failed < arr.length) toast(`${arr.length - failed} file(s) uploaded`, "success");
    void load();
  }

  async function open(f: LockerFile) {
    const url = await lockerFileUrl(f.path);
    if (!url) return toast("Could not open — try unlocking again", "danger");
    setPreview({ file: f, url });
  }

  async function download(f: LockerFile) {
    const url = await lockerFileUrl(f.path, 120);
    if (!url) return toast("Could not download — try unlocking again", "danger");
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = objectUrl;
      a.download = f.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(objectUrl);
    } catch {
      toast("Couldn’t download this file", "danger");
    }
  }

  async function remove(f: LockerFile) {
    const ok = await confirmDialog({
      title: `Delete “${f.name}”?`,
      description: "This permanently removes the file from your locker.",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    const r = await deleteLockerFile(f.id, f.path);
    if (!r.ok) return toast(r.error || "Could not delete", "danger");
    toast("Deleted", "success");
    void load();
  }

  async function rename(f: LockerFile) {
    const next = await promptDialog({
      title: "Rename file",
      description: "Only the display name changes — the stored file stays the same.",
      confirmLabel: "Rename",
      input: { label: "File name", defaultValue: f.name, maxLength: 120 },
    });
    if (next == null) return;
    const r = await renameLockerFile(f.id, next);
    if (!r.ok) return toast(r.error || "Could not rename", "danger");
    void load();
  }

  async function newFolder() {
    const name = await promptDialog({
      title: "New folder",
      description: "Folders group files inside this locker.",
      confirmLabel: "Create",
      input: {
        label: "Folder name",
        placeholder: "e.g. GST filings",
        maxLength: 60,
        validate: (v) =>
          !v
            ? "Give the folder a name"
            : folders.some((f) => f.toLowerCase() === v.toLowerCase())
              ? "That folder already exists"
              : null,
      },
    });
    if (!name) return;
    localFolders.current.add(name);
    setFolders((f) => [...new Set([...f, name])].sort((a, b) => a.localeCompare(b)));
    setFolder(name);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-1.5 text-[16px] font-extrabold tracking-tight">
            <LockOpen className="size-4 text-success" /> Locker
          </h2>
          <p className="text-[12px] text-ink-3">
            {files.length} file{files.length === 1 ? "" : "s"} · {formatBytes(totalSize)} · private to
            this business
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <div
            role="group"
            aria-label="View"
            className="mr-0.5 flex items-center gap-0.5 rounded-xl bg-card-2 p-0.5 ring-1 ring-line"
          >
            {VIEWS.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => chooseView(v.id)}
                aria-pressed={view === v.id}
                aria-label={`${v.label} view`}
                title={`${v.label} view`}
                className={cn(
                  "flex size-7 items-center justify-center rounded-lg transition",
                  view === v.id
                    ? "bg-card text-ink shadow-sm ring-1 ring-line"
                    : "text-ink-3 hover:text-ink",
                )}
              >
                <v.icon className="size-3.5" />
              </button>
            ))}
          </div>
          <button type="button" className={btn("outline", "sm")} onClick={newFolder}>
            <FolderPlus className="size-3.5" /> New folder
          </button>
          <button type="button" className={btn("primary", "sm")} onClick={() => inputRef.current?.click()}>
            <Upload className="size-3.5" /> Upload
          </button>
          <button
            type="button"
            className={btn("soft", "sm")}
            onClick={async () => {
              await lockLocker(business.id);
              toast("Locker locked", "success");
              onLock();
            }}
          >
            <Lock className="size-3.5" /> Lock
          </button>
        </div>
      </div>

      {folders.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {["", ...folders].map((f) => (
            <button
              key={f || "__root"}
              type="button"
              onClick={() => setFolder(f)}
              className={cn(
                "pill font-semibold",
                folder === f ? "bg-ink text-bg" : "bg-card-2 text-ink-2 hover:text-ink",
              )}
            >
              {f || "All files"}
            </button>
          ))}
        </div>
      )}

      <input
        ref={inputRef}
        type="file"
        multiple
        hidden
        onChange={(e) => {
          void addFiles(e.target.files);
          e.target.value = "";
        }}
      />

      {/* Drop zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          void addFiles(e.dataTransfer.files);
        }}
        className={cn(
          "rounded-2xl border-2 border-dashed p-6 text-center transition",
          dragging ? "border-brand bg-brand/5" : "border-line bg-card-2/40",
        )}
      >
        {uploading > 0 ? (
          <p className="flex items-center justify-center gap-2 text-[13px] font-semibold text-ink-2">
            <Loader2 className="size-4 animate-spin" /> Uploading {uploading} file(s)…
          </p>
        ) : (
          <p className="text-[13px] text-ink-3">
            Drag &amp; drop files here{folder ? ` into “${folder}”` : ""} — or{" "}
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="font-semibold text-brand hover:underline"
            >
              browse
            </button>
          </p>
        )}
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-ink-3">
          <Loader2 className="size-4 animate-spin" /> Loading files…
        </div>
      ) : files.length === 0 ? (
        <EmptyState
          icon={FolderOpen}
          title={folder ? `“${folder}” is empty` : "Locker is empty"}
          description="Drop contracts, GST filings, invoices or certificates here. Only you can open them."
        />
      ) : view === "list" ? (
        <div className="card divide-y divide-line overflow-hidden">
          {files.map((f) => {
            const Icon = familyIcon(previewFamily(f.mime, f.name), f.name);
            return (
              <div key={f.id} className="flex items-center gap-3 p-3">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
                  <Icon className="size-4" />
                </span>
                <button
                  type="button"
                  onClick={() => void open(f)}
                  className="min-w-0 flex-1 text-left"
                  aria-label={`Preview ${f.name}`}
                >
                  <p className="truncate text-[13px] font-bold hover:text-brand">{f.name}</p>
                  <p className="text-[11px] text-ink-3">
                    {formatBytes(f.sizeBytes)}
                    {f.folder ? ` · ${f.folder}` : ""} ·{" "}
                    {new Date(f.createdAt).toLocaleDateString()}
                  </p>
                </button>
                <FileActions f={f} onDownload={download} onRename={rename} onRemove={remove} />
              </div>
            );
          })}
        </div>
      ) : view === "tile" ? (
        // Tiles — Windows "Tiles": medium icon, name + type/size beside it.
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {files.map((f) => {
            const Icon = familyIcon(previewFamily(f.mime, f.name), f.name);
            return (
              <div key={f.id} className="card group flex items-center gap-3 p-3">
                <span className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
                  <Icon className="size-6" />
                </span>
                <button
                  type="button"
                  onClick={() => void open(f)}
                  className="min-w-0 flex-1 text-left"
                  aria-label={`Preview ${f.name}`}
                >
                  <p className="truncate text-[13px] font-bold hover:text-brand">{f.name}</p>
                  <p className="truncate text-[11px] font-semibold tracking-wide text-ink-3 uppercase">
                    {f.name.split(".").pop() || "file"}
                  </p>
                  <p className="text-[11px] text-ink-3">{formatBytes(f.sizeBytes)}</p>
                </button>
                <FileActions
                  f={f}
                  onDownload={download}
                  onRename={rename}
                  onRemove={remove}
                  className="opacity-0 transition group-focus-within:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
                />
              </div>
            );
          })}
        </div>
      ) : (
        // Grid — Windows "Large icons": image/video files show a real thumbnail.
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {files.map((f) => (
            <LockerTile
              key={f.id}
              file={f}
              onOpen={open}
              onDownload={download}
              onRename={rename}
              onRemove={remove}
            />
          ))}
        </div>
      )}

      {preview && (
        <LockerPreviewModal
          file={preview.file}
          url={preview.url}
          onClose={() => setPreview(null)}
          onDownload={() => void download(preview.file)}
        />
      )}
    </div>
  );
}

/**
 * Fullscreen in-app viewer — locker files never leave the app for a browser
 * tab. The signed URL expires in 10 minutes; reopening mints a fresh one.
 */
function LockerPreviewModal({
  file,
  url,
  onClose,
  onDownload,
}: {
  file: LockerFile;
  url: string;
  onClose: () => void;
  onDownload: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Preview ${file.name}`}
      className="fixed inset-0 z-[90] flex flex-col bg-black/85 backdrop-blur-sm"
    >
      <header className="flex items-center gap-2 px-3 py-2.5 sm:px-4">
        <p className="min-w-0 flex-1 truncate text-[13px] font-bold text-white">
          {file.name}
          <span className="ml-2 font-medium text-white/50">{formatBytes(file.sizeBytes)}</span>
        </p>
        <button
          type="button"
          onClick={onDownload}
          className="flex size-9 items-center justify-center rounded-full text-white/90 transition hover:bg-white/15"
          aria-label="Download"
          title="Download"
        >
          <Download className="size-[18px]" />
        </button>
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex size-9 items-center justify-center rounded-full text-white/90 transition hover:bg-white/15"
          aria-label="Open in new tab"
          title="Open in new tab"
        >
          <ExternalLink className="size-[18px]" />
        </a>
        <button
          type="button"
          onClick={onClose}
          className="flex size-9 items-center justify-center rounded-full text-white transition hover:bg-white/15"
          aria-label="Close preview"
        >
          <X className="size-5" />
        </button>
      </header>
      <div className="min-h-0 flex-1 p-2 pt-0 sm:p-4 sm:pt-0">
        <div className="flex h-full w-full items-center justify-center overflow-hidden rounded-xl bg-card">
          <FilePreview url={url} name={file.name} mime={file.mime} onDownload={onDownload} />
        </div>
      </div>
    </div>
  );
}
