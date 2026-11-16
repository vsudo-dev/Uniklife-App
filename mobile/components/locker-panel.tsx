/**
 * Workspace → Locker (mobile). PIN-gated business file manager — web
 * `locker-panel.tsx` parity. The gate is UX only; RLS + storage policies
 * enforce the unlock session server-side.
 *
 * Mobile scope: full PIN flow (create / enter / forgot→reset), view + manage
 * every file (incl. docs synced from web), and upload photos/videos from the
 * device. Document uploads from the phone need expo-document-picker (not yet
 * installed) — everything else is here.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { WebView } from "react-native-webview";
import {
  AppIcon,
  Lock,
  Unlock,
  Upload,
  FolderOpen,
  Pencil,
  Trash2,
  ExternalLink,
  X,
  FileText,
  File,
  ImageIcon,
  Video,
} from "@/components/ui/app-icon";
import * as ImagePicker from "expo-image-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  deleteLockerFile,
  formatBytes,
  getLockerStatus,
  listLockerFiles,
  listLockerFolders,
  lockLocker,
  lockerFileFamily,
  lockerFileUrl,
  renameLockerFile,
  resetLockerPinWithOtp,
  sendLockerResetCode,
  setLockerPin,
  uploadLockerAsset,
  verifyLockerPin,
  type LockerFile,
  type LockerStatus,
} from "@/lib/locker";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { confirm, toastError, toastSuccess, toastWarn } from "@/lib/feedback";

const FAMILY_ICON: Record<ReturnType<typeof lockerFileFamily>, string> = {
  image: "image",
  video: "videocam",
  pdf: "document-text",
  doc: "document",
};

export function LockerPanel({ businessId }: { businessId: string }) {
  const [status, setStatus] = useState<LockerStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    if (!businessId) return;
    setStatus(await getLockerStatus(businessId));
    setLoading(false);
  }, [businessId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Unlock expires server-side after 30 min — re-check so the UI relocks too.
  useEffect(() => {
    const t = setInterval(() => void refresh(), 60_000);
    return () => clearInterval(t);
  }, [refresh]);

  const { colors } = useTheme();
  const s = useStyles();

  if (loading) {
    return (
      <View style={s.loadingWrap}>
        <ActivityIndicator color={colors.blue} />
        <Text style={s.loadingText}>Opening locker…</Text>
      </View>
    );
  }
  if (!status) return null;
  if (!status.unlocked) {
    return <LockerGate businessId={businessId} status={status} onUnlocked={refresh} />;
  }
  return <LockerFiles businessId={businessId} onLock={refresh} />;
}

/* ------------------------------- the gate -------------------------------- */

function LockerGate({
  businessId,
  status,
  onUnlocked,
}: {
  businessId: string;
  status: LockerStatus;
  onUnlocked: () => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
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
    const r = await setLockerPin(businessId, pin);
    setBusy(false);
    if (!r.ok) return setMsg(r.error || "Could not set PIN");
    toastSuccess("Locker secured", "Your PIN is set.");
    onUnlocked();
  }

  async function enter() {
    if (pin.length !== 4) return setMsg("Enter your 4-digit PIN");
    setBusy(true);
    const r = await verifyLockerPin(businessId, pin);
    setBusy(false);
    if (!r.ok) {
      setPin("");
      setMsg(
        r.lockedUntil
          ? `Too many attempts — try after ${new Date(r.lockedUntil).toLocaleTimeString()}`
          : r.attemptsLeft != null
            ? `${r.error ?? "Incorrect PIN"} · ${r.attemptsLeft} left`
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
    const r = await resetLockerPinWithOtp(businessId, code.trim(), pin);
    setBusy(false);
    if (!r.ok) return setMsg(r.error || "Could not reset PIN");
    toastSuccess("PIN reset", "Locker unlocked.");
    onUnlocked();
  }

  return (
    <View style={s.gateWrap}>
      <View style={s.gateCard}>
        <View style={s.gateHead}>
          <View style={s.gateLockIcon}>
            <Lock size={22} color={colors.blue} strokeWidth={2} />
          </View>
          <Text style={s.gateTitle}>
            {mode === "create" ? "Secure your Locker" : mode === "reset" ? "Reset your PIN" : "Locker is locked"}
          </Text>
          <Text style={s.gateSub}>
            {mode === "create"
              ? "Set a 4-digit PIN. Only you can open this business’s files."
              : mode === "reset"
                ? "We’ll email a code to the address on your account."
                : "Enter your 4-digit PIN to open the files."}
          </Text>
        </View>

        <View style={s.gateBody}>
          {mode === "create" ? (
            <>
              <PinField label="Choose a 4-digit PIN" value={pin} onChange={setPin} autoFocus />
              <PinField label="Confirm PIN" value={confirmPin} onChange={setConfirmPin} />
              <PrimaryBtn label="Set PIN & open" icon="shield-checkmark" busy={busy} onPress={create} />
            </>
          ) : mode === "enter" ? (
            <>
              <PinField label="Enter PIN" value={pin} onChange={setPin} autoFocus />
              <PrimaryBtn
                label="Unlock"
                icon="lock-open"
                busy={busy}
                disabled={!!cooldown}
                onPress={enter}
              />
              <Touchable
                onPress={() => {
                  setMode("reset");
                  setPin("");
                  setConfirmPin("");
                  setMsg(null);
                }}
              >
                <Text style={s.gateLink}>Forgot PIN?</Text>
              </Touchable>
            </>
          ) : (
            <>
              {!sent ? (
                <PrimaryBtn label="Email me a code" icon="key" busy={busy} onPress={sendCode} />
              ) : (
                <>
                  <View style={s.field}>
                    <Text style={s.fieldLabel}>Code from email</Text>
                    <TextInput
                      value={code}
                      onChangeText={(v) => setCode(v.replace(/\D/g, "").slice(0, 6))}
                      keyboardType="number-pad"
                      placeholder="******"
                      placeholderTextColor={colors.muted3}
                      style={s.codeInput}
                    />
                  </View>
                  <PinField label="New PIN" value={pin} onChange={setPin} />
                  <PinField label="Confirm new PIN" value={confirmPin} onChange={setConfirmPin} />
                  <PrimaryBtn label="Reset PIN & open" icon="shield-checkmark" busy={busy} onPress={doReset} />
                </>
              )}
              <Touchable
                onPress={() => {
                  setMode("enter");
                  setSent(false);
                  setMsg(null);
                }}
              >
                <Text style={s.gateBack}>Back</Text>
              </Touchable>
            </>
          )}

          {cooldown ? (
            <Text style={s.gateCooldown}>Locked until {cooldown.toLocaleTimeString()}</Text>
          ) : null}
          {msg ? <Text style={s.gateMsg}>{msg}</Text> : null}
        </View>
      </View>
    </View>
  );
}

function PinField({
  label,
  value,
  onChange,
  autoFocus,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  autoFocus?: boolean;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.field}>
      <Text style={s.fieldLabel}>{label}</Text>
      <TextInput
        autoFocus={autoFocus}
        value={value}
        onChangeText={(v) => onChange(v.replace(/\D/g, "").slice(0, 4))}
        keyboardType="number-pad"
        secureTextEntry
        maxLength={4}
        placeholder="••••"
        placeholderTextColor={colors.muted3}
        style={s.pinInput}
      />
    </View>
  );
}

function PrimaryBtn({
  label,
  icon,
  busy,
  disabled,
  onPress,
}: {
  label: string;
  icon: string;
  busy?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const s = useStyles();
  return (
    <Touchable
      style={[s.primaryBtn, (busy || disabled) && { opacity: 0.6 }]}
      onPress={onPress}
      disabled={busy || disabled}
    >
      {busy ? (
        <ActivityIndicator color="#fff" />
      ) : (
        <>
          <AppIcon name={icon} size={16} color="#fff" strokeWidth={2.2} />
          <Text style={s.primaryBtnText}>{label}</Text>
        </>
      )}
    </Touchable>
  );
}

/* ----------------------------- file manager ------------------------------ */

function LockerFiles({ businessId, onLock }: { businessId: string; onLock: () => void }) {
  const { colors } = useTheme();
  const s = useStyles();
  const [files, setFiles] = useState<LockerFile[]>([]);
  const [folders, setFolders] = useState<string[]>([]);
  const [folder, setFolder] = useState("");
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(0);
  const [preview, setPreview] = useState<{ file: LockerFile; url: string } | null>(null);
  const [prompt, setPrompt] = useState<
    | { kind: "folder" }
    | { kind: "rename"; file: LockerFile }
    | null
  >(null);
  const localFolders = useRef<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    const [f, fo] = await Promise.all([
      listLockerFiles(businessId, folder),
      listLockerFolders(businessId),
    ]);
    setFiles(f);
    setFolders([...new Set([...fo, ...localFolders.current])].sort((a, b) => a.localeCompare(b)));
    setLoading(false);
  }, [businessId, folder]);

  useEffect(() => {
    void load();
  }, [load]);

  const totalSize = useMemo(() => files.reduce((acc, f) => acc + f.sizeBytes, 0), [files]);

  async function pickAndUpload() {
    /* No permission request: launchImageLibraryAsync uses the Android photo
       picker, which grants access to the chosen items only. Asking for
       READ_MEDIA_IMAGES here would be a Play policy violation, and since that
       permission is no longer in the manifest the request would just deny and
       block the picker. */
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images", "videos"],
      allowsMultipleSelection: true,
      selectionLimit: 10,
      quality: 1,
    });
    if (res.canceled || !res.assets?.length) return;
    setUploading(res.assets.length);
    let failed = 0;
    for (const a of res.assets) {
      const r = await uploadLockerAsset({
        businessId,
        uri: a.uri,
        name: a.fileName || `file-${Date.now()}.${(a.mimeType || "image/jpeg").split("/")[1] || "jpg"}`,
        mime: a.mimeType || "",
        folder,
      });
      if (!r.ok) {
        failed += 1;
        toastError("Upload failed", r.error);
      }
      setUploading((u) => u - 1);
    }
    setUploading(0);
    if (failed < res.assets.length) toastSuccess("Uploaded", `${res.assets.length - failed} file(s) added.`);
    void load();
  }

  async function openFile(f: LockerFile) {
    const url = await lockerFileUrl(f.path);
    if (!url) return toastError("Couldn’t open", "Try unlocking again.");
    setPreview({ file: f, url });
  }

  async function remove(f: LockerFile) {
    const ok = await confirm({
      title: `Delete “${f.name}”?`,
      message: "This permanently removes the file from your locker.",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    const r = await deleteLockerFile(f.id, f.path);
    if (!r.ok) return toastError("Could not delete", r.error);
    toastSuccess("Deleted");
    void load();
  }

  async function submitPrompt(value: string) {
    const v = value.trim();
    if (!prompt) return;
    if (prompt.kind === "folder") {
      if (!v) return;
      if (folders.some((f) => f.toLowerCase() === v.toLowerCase())) {
        return toastWarn("Folder exists", "Pick a different name.");
      }
      localFolders.current.add(v);
      setFolders((f) => [...new Set([...f, v])].sort((a, b) => a.localeCompare(b)));
      setFolder(v);
      setPrompt(null);
    } else {
      const r = await renameLockerFile(prompt.file.id, v);
      if (!r.ok) return toastError("Could not rename", r.error);
      setPrompt(null);
      void load();
    }
  }

  async function lock() {
    await lockLocker(businessId);
    toastSuccess("Locker locked");
    onLock();
  }

  return (
    <View style={{ gap: 14 }}>
      {/* Header */}
      <View style={s.filesHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={s.filesTitleRow}>
            <Unlock size={15} color={colors.green} strokeWidth={2} />
            <Text style={s.filesTitle}>Locker</Text>
          </View>
          <Text style={s.filesSub}>
            {files.length} file{files.length === 1 ? "" : "s"} · {formatBytes(totalSize)} · private
          </Text>
        </View>
        <Touchable style={s.lockBtn} onPress={() => void lock()}>
          <Lock size={14} color={colors.text} strokeWidth={2} />
          <Text style={s.lockBtnText}>Lock</Text>
        </Touchable>
      </View>

      {/* Actions */}
      <View style={s.actionRow}>
        <Touchable style={[s.uploadBtn, uploading > 0 && { opacity: 0.7 }]} onPress={() => void pickAndUpload()} disabled={uploading > 0}>
          {uploading > 0 ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Upload size={16} color="#fff" strokeWidth={2.2} />
          )}
          <Text style={s.uploadBtnText}>
            {uploading > 0 ? `Uploading ${uploading}…` : "Upload"}
          </Text>
        </Touchable>
        <Touchable style={s.folderBtn} onPress={() => setPrompt({ kind: "folder" })}>
          <FolderOpen size={16} color={colors.blue} strokeWidth={2} />
          <Text style={s.folderBtnText}>New folder</Text>
        </Touchable>
      </View>

      {/* Folder chips */}
      {folders.length > 0 ? (
        <View style={s.folderChips}>
          {["", ...folders].map((f) => {
            const on = folder === f;
            return (
              <Touchable
                key={f || "__root"}
                onPress={() => setFolder(f)}
                style={[s.folderChip, on && { backgroundColor: colors.text, borderColor: colors.text }]}
              >
                <Text style={[s.folderChipText, on && { color: colors.bg }]}>{f || "All files"}</Text>
              </Touchable>
            );
          })}
        </View>
      ) : null}

      {/* List */}
      {loading ? (
        <View style={s.loadingWrap}>
          <ActivityIndicator color={colors.blue} />
          <Text style={s.loadingText}>Loading files…</Text>
        </View>
      ) : files.length === 0 ? (
        <View style={s.emptyBlock}>
          <View style={s.emptyOrb}>
            <FolderOpen size={28} color={colors.blue} strokeWidth={2} />
          </View>
          <Text style={s.emptyTitle}>{folder ? `“${folder}” is empty` : "Locker is empty"}</Text>
          <Text style={s.emptyCopy}>
            Add contracts, GST filings, invoices or certificates. Only you can open them.
          </Text>
        </View>
      ) : (
        <View style={{ gap: 10 }}>
          {files.map((f) => {
            const fam = lockerFileFamily(f.mime, f.name);
            return (
              <View key={f.id} style={s.fileRow}>
                <View style={s.fileIcon}>
                  <AppIcon name={FAMILY_ICON[fam]} size={18} color={colors.blue} strokeWidth={2} />
                </View>
                <Touchable style={{ flex: 1, minWidth: 0 }} onPress={() => void openFile(f)}>
                  <Text style={s.fileName} numberOfLines={1}>
                    {f.name}
                  </Text>
                  <Text style={s.fileMeta} numberOfLines={1}>
                    {formatBytes(f.sizeBytes)}
                    {f.folder ? ` · ${f.folder}` : ""}
                    {f.createdAt ? ` · ${new Date(f.createdAt).toLocaleDateString()}` : ""}
                  </Text>
                </Touchable>
                <Touchable style={s.fileAct} hitSlop={6} onPress={() => setPrompt({ kind: "rename", file: f })}>
                  <Pencil size={15} color={colors.muted} strokeWidth={2} />
                </Touchable>
                <Touchable style={s.fileAct} hitSlop={6} onPress={() => void remove(f)}>
                  <Trash2 size={15} color={colors.danger} strokeWidth={2} />
                </Touchable>
              </View>
            );
          })}
        </View>
      )}

      {preview ? (
        <PreviewModal
          file={preview.file}
          url={preview.url}
          onClose={() => setPreview(null)}
        />
      ) : null}

      {prompt ? (
        <PromptModal
          title={prompt.kind === "folder" ? "New folder" : "Rename file"}
          placeholder={prompt.kind === "folder" ? "e.g. GST filings" : "File name"}
          initial={prompt.kind === "rename" ? prompt.file.name : ""}
          confirmLabel={prompt.kind === "folder" ? "Create" : "Rename"}
          onCancel={() => setPrompt(null)}
          onSubmit={submitPrompt}
        />
      ) : null}
    </View>
  );
}

function PreviewModal({
  file,
  url,
  onClose,
}: {
  file: LockerFile;
  url: string;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const s = useStyles();
  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onClose}>
      <View style={s.previewBackdrop}>
        <View style={[s.previewHead, { paddingTop: insets.top + 8 }]}>
          <Text style={s.previewName} numberOfLines={1}>
            {file.name}
          </Text>
          <Touchable style={s.previewBtn} onPress={() => void Linking.openURL(url)} hitSlop={8}>
            <ExternalLink size={20} color="#fff" strokeWidth={2} />
          </Touchable>
          <Touchable style={s.previewBtn} onPress={onClose} hitSlop={8}>
            <X size={24} color="#fff" strokeWidth={2} />
          </Touchable>
        </View>
        <View style={s.previewBody}>
          <WebView
            source={{ uri: url }}
            style={{ flex: 1, backgroundColor: "#000" }}
            startInLoadingState
            allowsInlineMediaPlayback
          />
        </View>
      </View>
    </Modal>
  );
}

function PromptModal({
  title,
  placeholder,
  initial,
  confirmLabel,
  onCancel,
  onSubmit,
}: {
  title: string;
  placeholder: string;
  initial: string;
  confirmLabel: string;
  onCancel: () => void;
  onSubmit: (v: string) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const [value, setValue] = useState(initial);
  return (
    <Modal visible transparent statusBarTranslucent navigationBarTranslucent animationType="fade" onRequestClose={onCancel}>
      <View style={s.promptBackdrop}>
        <View style={s.promptCard}>
          <Text style={s.promptTitle}>{title}</Text>
          <TextInput
            value={value}
            onChangeText={setValue}
            placeholder={placeholder}
            placeholderTextColor={colors.muted3}
            autoFocus
            maxLength={120}
            style={s.promptInput}
          />
          <View style={s.promptActions}>
            <Touchable style={s.promptCancel} onPress={onCancel}>
              <Text style={s.promptCancelText}>Cancel</Text>
            </Touchable>
            <Touchable style={s.promptConfirm} onPress={() => onSubmit(value)}>
              <Text style={s.promptConfirmText}>{confirmLabel}</Text>
            </Touchable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = createThemedStyles((c) => ({
  loadingWrap: { alignItems: "center", justifyContent: "center", paddingVertical: 40, gap: 10 },
  loadingText: { color: c.muted, fontWeight: "600", fontSize: 14 },

  gateWrap: { paddingTop: 8, alignItems: "center" },
  gateCard: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  gateHead: {
    alignItems: "center",
    gap: 8,
    paddingVertical: 22,
    paddingHorizontal: 20,
    backgroundColor: c.blueSoft,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  gateLockIcon: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: c.card,
    alignItems: "center",
    justifyContent: "center",
  },
  gateTitle: { fontSize: 16, fontWeight: "900", color: c.text, letterSpacing: -0.3 },
  gateSub: { fontSize: 12, fontWeight: "500", color: c.muted, textAlign: "center", lineHeight: 17, maxWidth: 240 },
  gateBody: { padding: 18, gap: 12 },
  gateLink: { textAlign: "center", fontSize: 12, fontWeight: "800", color: c.blue },
  gateBack: { textAlign: "center", fontSize: 12, fontWeight: "700", color: c.muted },
  gateCooldown: {
    textAlign: "center",
    fontSize: 12,
    fontWeight: "700",
    color: c.danger,
    backgroundColor: c.danger + "18",
    paddingVertical: 8,
    borderRadius: 10,
  },
  gateMsg: { textAlign: "center", fontSize: 12, fontWeight: "600", color: c.muted },

  field: { gap: 6 },
  fieldLabel: { fontSize: 12, fontWeight: "700", color: c.muted },
  pinInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.bg,
    borderRadius: 14,
    paddingVertical: 12,
    fontSize: 22,
    fontWeight: "900",
    color: c.text,
    textAlign: "center",
    letterSpacing: 12,
  },
  codeInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.bg,
    borderRadius: 14,
    paddingVertical: 12,
    fontSize: 18,
    fontWeight: "800",
    color: c.text,
    textAlign: "center",
    letterSpacing: 6,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: c.blue,
    paddingVertical: 13,
    borderRadius: 14,
    minHeight: 48,
  },
  primaryBtnText: { color: "#fff", fontSize: 14, fontWeight: "800" },

  filesHead: { flexDirection: "row", alignItems: "center", gap: 10 },
  filesTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  filesTitle: { fontSize: 16, fontWeight: "900", color: c.text, letterSpacing: -0.3 },
  filesSub: { marginTop: 3, fontSize: 12, fontWeight: "600", color: c.muted },
  lockBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  lockBtnText: { fontSize: 12, fontWeight: "800", color: c.text },

  actionRow: { flexDirection: "row", gap: 10 },
  uploadBtn: {
    flex: 1.4,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: c.blue,
    paddingVertical: 12,
    borderRadius: 14,
    minHeight: 46,
  },
  uploadBtnText: { color: "#fff", fontSize: 14, fontWeight: "800" },
  folderBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  folderBtnText: { color: c.text, fontSize: 14, fontWeight: "800" },

  folderChips: { flexDirection: "row", flexWrap: "wrap", gap: 7 },
  folderChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  folderChipText: { fontSize: 12, fontWeight: "800", color: c.muted },

  fileRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 16,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  fileIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: c.blueSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  fileName: { fontSize: 14, fontWeight: "800", color: c.text },
  fileMeta: { marginTop: 2, fontSize: 11, fontWeight: "600", color: c.muted },
  fileAct: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.card2,
  },

  emptyBlock: { alignItems: "center", paddingTop: 30, gap: 8 },
  emptyOrb: {
    width: 64,
    height: 64,
    borderRadius: 20,
    backgroundColor: c.blueSoft,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  emptyTitle: { fontSize: 16, fontWeight: "900", color: c.text },
  emptyCopy: {
    fontSize: 14,
    fontWeight: "500",
    color: c.muted,
    textAlign: "center",
    lineHeight: 19,
    maxWidth: 280,
  },

  previewBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.92)" },
  previewHead: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingBottom: 10,
  },
  previewName: { flex: 1, color: "#fff", fontSize: 14, fontWeight: "800" },
  previewBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.14)",
  },
  previewBody: { flex: 1, margin: 10, borderRadius: 14, overflow: "hidden", backgroundColor: "#000" },

  promptBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  promptCard: {
    width: "100%",
    maxWidth: 340,
    backgroundColor: c.surface,
    borderRadius: 20,
    padding: 18,
    gap: 14,
  },
  promptTitle: { fontSize: 16, fontWeight: "900", color: c.text },
  promptInput: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.bg,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
    fontWeight: "600",
    color: c.text,
  },
  promptActions: { flexDirection: "row", gap: 10 },
  promptCancel: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: c.card2,
  },
  promptCancelText: { fontSize: 14, fontWeight: "800", color: c.text },
  promptConfirm: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: c.blue,
  },
  promptConfirmText: { fontSize: 14, fontWeight: "800", color: "#fff" },
}));
