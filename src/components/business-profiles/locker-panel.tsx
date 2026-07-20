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
  FileText,
  FolderOpen,
  FolderPlus,
  KeyRound,
  Loader2,
  Lock,
  LockOpen,
  Pencil,
  ShieldCheck,
  Trash2,
  Upload,
} from "lucide-react";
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

function LockerFiles({ business, onLock }: { business: MyBusiness; onLock: () => void }) {
  const [files, setFiles] = useState<LockerFile[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [folder, setFolder] = useState("");
  const [loading, setLoading] = useState(true);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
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
    window.open(url, "_blank", "noopener,noreferrer");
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
        <div className="flex flex-wrap gap-1.5">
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
      ) : (
        <div className="card divide-y divide-line overflow-hidden">
          {files.map((f) => (
            <div key={f.id} className="flex items-center gap-3 p-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <FileText className="size-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold">{f.name}</p>
                <p className="text-[11px] text-ink-3">
                  {formatBytes(f.sizeBytes)}
                  {f.folder ? ` · ${f.folder}` : ""} ·{" "}
                  {new Date(f.createdAt).toLocaleDateString()}
                </p>
              </div>
              <div className="flex shrink-0 gap-1">
                <button type="button" onClick={() => void open(f)} className={btn("soft", "sm")} aria-label={`Open ${f.name}`}>
                  <Download className="size-3.5" />
                </button>
                <button type="button" onClick={() => void rename(f)} className={btn("ghost", "sm")} aria-label={`Rename ${f.name}`}>
                  <Pencil className="size-3.5" />
                </button>
                <button type="button" onClick={() => void remove(f)} className={btn("ghost", "sm")} aria-label={`Delete ${f.name}`}>
                  <Trash2 className="size-3.5 text-danger" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
