"use client";

import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "@/components/ui/icons";
import {
  Image as ImageIcon,
  Contact,
  Loader2,
  Lock,
  MapPin,
  Mic,
  Paperclip,
  Megaphone,
  Send,
  Smile,
  Trash2,
} from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { RecordingWave } from "@/components/messages/voice-note";
import { useConvMeta } from "@/components/messages/use-conv-meta";
import {
  selectConversation,
  sendBusinessCard,
  sendLocation,
  sendMessage,
  toast,
  useStore,
} from "@/lib/store";
import { uploadChatAudio } from "@/lib/chat";
import { cn } from "@/lib/utils";

type Props = {
  convId: string;
  compact?: boolean;
  className?: string;
  autoFocus?: boolean;
};

const EMOJI_PACK = [
  "😀", "😁", "😂", "🤣", "😊", "😍", "🥰", "😘", "😎", "🤗",
  "👍", "👎", "👏", "🙌", "🙏", "💪", "🔥", "✨", "💯", "🎉",
  "❤️", "💙", "💚", "💛", "🧡", "💜", "🤝", "✅", "❌", "⚡",
  "📦", "💼", "📈", "💬", "📞", "📍", "🧾", "📎", "🗓️", "🚀",
];

/**
 * Light composer bar — soft pill field, ghost actions, mic↔send swap.
 * Recording replaces the field with a live waveform + cancel / send.
 */
export function ChatComposer({ convId, compact, className, autoFocus }: Props) {
  const meta = useConvMeta(convId);
  const [draft, setDraft] = useState("");
  const [attach, setAttach] = useState(false);
  const photoInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  /**
   * Upload a picked file to R2 and post it into the thread.
   *
   * Guarded against a second pick while one is in flight: two concurrent uploads
   * from one composer would race on the toast and could post out of order.
   */
  async function sendAttachment(file: File) {
    if (uploading) return;
    setUploading(true);
    toast(file.type.startsWith("image/") ? "Sending photo…" : "Sending file…", "info");
    const { sendChatAttachment } = await import("@/lib/chat");
    const res = await sendChatAttachment(convId, file);
    setUploading(false);
    if (res.error) toast(res.error, "danger");
  }
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const emojiWrapRef = useRef<HTMLDivElement>(null);
  const mediaRec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number | null>(null);
  /** Wall-clock start so finalize always gets real length (avoids stale state). */
  const recStartedAt = useRef(0);
  const recSecsRef = useRef(0);
  /** When true, onstop must discard — never upload/send. */
  const discardRef = useRef(false);
  const authUserIdRef = useRef<string | undefined>(undefined);
  const authUser = useStore((s) => s.authUser);
  authUserIdRef.current = authUser?.id;

  useEffect(() => {
    return () => {
      if (timer.current) window.clearInterval(timer.current);
      discardRef.current = true;
      try {
        if (mediaRec.current && mediaRec.current.state !== "inactive") {
          mediaRec.current.stop();
        }
      } catch {
        /* ignore */
      }
      mediaRec.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  useEffect(() => {
    if (!emojiOpen) return;
    function onPointerDown(e: PointerEvent) {
      const t = e.target as Node | null;
      if (t && emojiWrapRef.current && !emojiWrapRef.current.contains(t)) {
        setEmojiOpen(false);
      }
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setEmojiOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKey);
    };
  }, [emojiOpen]);

  function autoGrow(el: HTMLTextAreaElement) {
    el.style.height = "auto";
    const max = parseFloat(getComputedStyle(el).maxHeight) || 112;
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
  }

  function resetGrow() {
    const el = taRef.current;
    if (!el) return;
    el.style.height = "";
  }

  function insertEmoji(e: string) {
    setDraft((d) => d + e);
    setEmojiOpen(false);
    requestAnimationFrame(() => {
      const el = taRef.current;
      if (!el) return;
      el.focus();
      autoGrow(el);
    });
  }

  function send() {
    if ((!draft.trim() && !uploadingAudio) || !convId) return;
    const text = draft;
    setDraft("");
    resetGrow();
    setEmojiOpen(false);
    sendMessage(text, convId);
  }

  async function startRecording() {
    if (recording || uploadingAudio) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : "";
      const rec = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      chunks.current = [];
      discardRef.current = false;
      rec.ondataavailable = (ev) => {
        if (discardRef.current) return;
        if (ev.data.size > 0) chunks.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        void finalizeRecording(rec.mimeType || "audio/webm");
      };
      mediaRec.current = rec;
      rec.start(200);
      setRecording(true);
      recStartedAt.current = performance.now();
      recSecsRef.current = 0;
      setRecSecs(0);
      setEmojiOpen(false);
      if (timer.current) window.clearInterval(timer.current);
      // 100ms ticks so the live counter feels continuous (still shown as mm:ss).
      timer.current = window.setInterval(() => {
        const secs = Math.floor((performance.now() - recStartedAt.current) / 1000);
        recSecsRef.current = secs;
        setRecSecs(secs);
      }, 100);
    } catch {
      toast("Microphone permission needed for voice notes", "danger");
    }
  }

  function stopRecording(cancel = false) {
    if (!recording && !mediaRec.current) return;
    if (timer.current) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
    setRecording(false);
    discardRef.current = cancel;
    if (cancel) {
      // Drop data before stop so a late ondataavailable cannot rebuild the blob.
      chunks.current = [];
      recSecsRef.current = 0;
      setRecSecs(0);
    }
    const rec = mediaRec.current;
    if (rec && rec.state !== "inactive") {
      try {
        rec.stop(); // always go through onstop; finalize checks discardRef
      } catch {
        mediaRec.current = null;
        chunks.current = [];
      }
    } else {
      mediaRec.current = null;
      chunks.current = [];
    }
  }

  async function measureBlobDurationSec(blob: Blob): Promise<number> {
    // Prefer decoded PCM length — MediaRecorder wall-clock can drift a bit.
    try {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!Ctx) throw new Error("no AudioContext");
      const ctx = new Ctx();
      const copy = await blob.arrayBuffer();
      const audioBuf = await ctx.decodeAudioData(copy.slice(0));
      const sec = audioBuf.duration;
      void ctx.close();
      if (Number.isFinite(sec) && sec > 0) return sec;
    } catch {
      /* fall through */
    }
    // HTMLAudioElement duration (works better for some browsers / codecs)
    try {
      const url = URL.createObjectURL(blob);
      const sec = await new Promise<number>((resolve, reject) => {
        const a = new Audio();
        a.preload = "metadata";
        a.onloadedmetadata = () => {
          const d = a.duration;
          URL.revokeObjectURL(url);
          if (Number.isFinite(d) && d > 0 && d !== Infinity) resolve(d);
          else reject(new Error("bad duration"));
        };
        a.onerror = () => {
          URL.revokeObjectURL(url);
          reject(new Error("audio error"));
        };
        a.src = url;
      });
      return sec;
    } catch {
      /* fall through */
    }
    const wall = (performance.now() - recStartedAt.current) / 1000;
    return wall > 0 ? wall : recSecsRef.current || 1;
  }

  async function finalizeRecording(mimeType: string) {
    const discarded = discardRef.current;
    discardRef.current = false;
    mediaRec.current = null;

    if (discarded) {
      chunks.current = [];
      recSecsRef.current = 0;
      setRecSecs(0);
      return;
    }

    const blob = new Blob(chunks.current, { type: mimeType });
    chunks.current = [];

    if (blob.size < 800) {
      toast("Recording too short", "info");
      recSecsRef.current = 0;
      setRecSecs(0);
      return;
    }

    const uid = authUserIdRef.current;
    if (!uid) {
      toast("Sign in to send voice notes", "info");
      recSecsRef.current = 0;
      setRecSecs(0);
      return;
    }

    // Exact media length so the player progress matches the file.
    const measured = await measureBlobDurationSec(blob);
    const durationSec = Math.max(1, Math.round(measured));

    setUploadingAudio(true);
    const res = await uploadChatAudio(blob, uid);
    setUploadingAudio(false);
    if (res.error || !res.url) {
      toast(res.error || "Could not upload voice note", "danger");
      recSecsRef.current = 0;
      setRecSecs(0);
      return;
    }
    // Guard again after await — user may have navigated away.
    if (discardRef.current) {
      discardRef.current = false;
      recSecsRef.current = 0;
      setRecSecs(0);
      return;
    }
    sendMessage("Voice message", convId, {
      audioUrl: res.url,
      durationSec,
    });
    recSecsRef.current = 0;
    setRecSecs(0);
  }

  const canSend = !!draft.trim() && !recording && !uploadingAudio;
  const showMic = !compact && !canSend && !recording;

  /**
   * A channel a member may only read.
   *
   * `post_policy = 'admins'` is the whole definition of a channel, and the
   * database refuses the insert regardless of what this renders. What matters
   * here is that the member is told: a greyed-out box with no explanation reads
   * as something broken, and people report it as a bug. An archived thread gets
   * the same treatment for the same reason.
   */
  if (meta && !meta.canPost) {
    const archived = !!meta.archivedAt;
    return (
      <div
        className={cn(
          "flex shrink-0 items-center gap-2.5 border-t border-line bg-card px-3.5 py-3",
          className,
        )}
      >
        <span className="flex size-8 shrink-0 items-center justify-center rounded-[10px] bg-events/10 text-events">
          {archived ? (
            <Lock className="size-4" strokeWidth={1.9} />
          ) : (
            <Megaphone className="size-4" strokeWidth={1.9} />
          )}
        </span>
        <span className="min-w-0">
          <span className="block text-[12.5px] font-semibold text-ink">
            {archived ? "This conversation is archived" : "Only admins can post"}
          </span>
          <span className="block text-[11px] leading-snug text-ink-3">
            {archived
              ? "You can still read everything that was said here."
              : "This is an announcement channel — you’ll get every update here."}
          </span>
        </span>
      </div>
    );
  }

  return (
    <>
      <div
        className={cn(
          "relative flex shrink-0 items-end gap-1.5 border-t border-line bg-card px-2.5 pt-2 pb-2.5 sm:gap-2 sm:px-3 sm:pb-3",
          className,
        )}
      >
        {recording || uploadingAudio ? (
          /* ── Recording / uploading strip ───────────────────────────── */
          <div className="flex min-h-11 w-full items-center gap-2.5 rounded-[22px] bg-danger/[0.07] px-2.5 py-1.5 dark:bg-danger/10">
            <button
              type="button"
              onClick={() => stopRecording(true)}
              disabled={uploadingAudio}
              className="flex size-9 shrink-0 items-center justify-center rounded-full text-danger transition hover:bg-danger/10 disabled:opacity-40"
              aria-label="Cancel recording"
            >
              <Trash2 className="size-4" strokeWidth={1.9} />
            </button>

            <div className="flex min-w-0 flex-1 items-center gap-2.5">
              <span className="size-2 shrink-0 animate-pulse rounded-full bg-danger" />
              {uploadingAudio ? (
                <span className="flex items-center gap-2 text-[13px] font-semibold text-ink-2">
                  <Loader2 className="size-3.5 animate-spin" />
                  Sending voice…
                </span>
              ) : (
                <>
                  <RecordingWave className="min-w-0 flex-1" />
                  <span className="shrink-0 text-[13px] font-bold tabular-nums tracking-tight text-danger">
                    {Math.floor(recSecs / 60)}:
                    {String(recSecs % 60).padStart(2, "0")}
                  </span>
                </>
              )}
            </div>

            <button
              type="button"
              onClick={() => stopRecording(false)}
              disabled={uploadingAudio}
              className={cn(
                "flex size-10 shrink-0 items-center justify-center rounded-full text-white transition active:scale-[0.96]",
                "bg-brand hover:brightness-110 disabled:opacity-50",
              )}
              aria-label="Send voice note"
            >
              {uploadingAudio ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Send className="size-4" strokeWidth={2.2} />
              )}
            </button>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={() => {
                setAttach(true);
                setEmojiOpen(false);
              }}
              className={cn(
                "mb-0.5 flex size-9 shrink-0 items-center justify-center rounded-[10px]",
                "text-ink-2 transition hover:bg-card-2 hover:text-ink",
                compact && "size-8",
              )}
              aria-label="Attach business content"
            >
              <Paperclip className="size-[18px]" strokeWidth={1.75} />
            </button>

            {/* One calm field, with attachments and send kept outside. */}
            <div
              className={cn(
                "relative flex min-w-0 flex-1 items-end gap-0.5 rounded-[14px] border border-line bg-card-2/70 px-3",
                compact && "rounded-[12px] px-2.5",
              )}
            >
              <textarea
                ref={taRef}
                rows={1}
                className={cn(
                  "ub-msg-compose-input max-h-28 min-h-[2.25rem] w-full flex-1",
                  compact && "min-h-8 text-[13px]",
                )}
                placeholder="Write a message…"
                aria-label="Message"
                value={draft}
                autoFocus={autoFocus}
                onChange={(e) => {
                  setDraft(e.target.value);
                  autoGrow(e.currentTarget);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                }}
              />

              <div ref={emojiWrapRef} className="relative shrink-0 self-center">
                <button
                  type="button"
                  onClick={() => setEmojiOpen((v) => !v)}
                  className={cn(
                    "mb-0.5 flex size-8 items-center justify-center rounded-[9px] transition",
                    emojiOpen
                      ? "bg-brand/10 text-brand"
                      : "text-ink-3 hover:bg-black/5 hover:text-ink dark:hover:bg-white/8",
                  )}
                  aria-label="Emoji"
                  aria-expanded={emojiOpen}
                >
                  <Smile className="size-4" strokeWidth={1.8} />
                </button>

                {emojiOpen ? (
                  <div className="absolute right-0 bottom-[calc(100%+8px)] z-30 w-[min(100vw-2rem,17rem)] rounded-2xl border border-line/60 bg-card p-2 shadow-lift">
                    <div className="grid grid-cols-8 gap-0.5">
                      {EMOJI_PACK.map((em) => (
                        <button
                          key={em}
                          type="button"
                          className="flex size-8 items-center justify-center rounded-lg text-lg transition hover:bg-card-2"
                          onClick={() => insertEmoji(em)}
                        >
                          {em}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            </div>

            {showMic ? (
              <button
                type="button"
                onClick={() => void startRecording()}
                className={cn(
                  "mb-0.5 flex size-10 shrink-0 items-center justify-center rounded-[12px] transition",
                  "text-ink-2 hover:bg-card-2 hover:text-ink active:scale-[0.96]",
                )}
                aria-label="Voice note"
              >
                <Mic className="size-[19px]" strokeWidth={1.85} />
              </button>
            ) : (
              <button
                type="button"
                onClick={send}
                disabled={!canSend}
                className={cn(
                  "mb-0.5 flex size-10 shrink-0 items-center justify-center rounded-[12px] text-white transition-all duration-150",
                  "active:scale-[0.96] disabled:opacity-35",
                  canSend
                    ? "bg-brand hover:brightness-110"
                    : "bg-brand/45",
                )}
                aria-label="Send"
              >
                <Send className="size-4" strokeWidth={2.2} />
              </button>
            )}
          </>
        )}
      </div>

      <AttachMenu
        open={attach}
        convId={convId}
        onClose={() => setAttach(false)}
        onPickPhoto={() => {
          setAttach(false);
          photoInput.current?.click();
        }}
        onPickFile={() => {
          setAttach(false);
          fileInput.current?.click();
        }}
      />

      {/* Two inputs rather than one: the photo picker should offer the camera roll
          and image types only, while the file picker must accept anything. A single
          input with a combined accept list gives a worse dialog for both. */}
      <input
        ref={photoInput}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          // Reset first: picking the same file twice in a row fires no change event
          // unless the value is cleared.
          e.target.value = "";
          if (f) void sendAttachment(f);
        }}
      />
      <input
        ref={fileInput}
        type="file"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void sendAttachment(f);
        }}
      />
    </>
  );
}

function AttachMenu({
  open,
  convId,
  onClose,
  onPickPhoto,
  onPickFile,
}: {
  open: boolean;
  convId: string;
  onClose: () => void;
  onPickPhoto: () => void;
  onPickFile: () => void;
}) {
  const profile = useStore((s) => s.userProfile);
  const business = useStore((s) => s.userBusiness);
  const busy = useRef(false);

  const company = business.name?.trim() || profile.company?.trim() || "My business";
  const city = business.city?.trim() || profile.city?.trim() || "";

  const items: {
    label: string;
    hint: string;
    icon: LucideIcon;
    cls: string;
    run: () => void;
  }[] = [
    {
      label: "Photo",
      hint: "Send an image",
      icon: ImageIcon,
      cls: "bg-brand/10 text-brand",
      run: () => onPickPhoto(),
    },
    {
      label: "File",
      hint: "PDF, doc, sheet, zip…",
      icon: Paperclip,
      cls: "bg-events/10 text-events",
      run: () => onPickFile(),
    },
    /* Product / Quotation / Invoice / Meeting lived here.

       The last three each fabricated their own content: a quote whose total was
       "TBD" and terms "As discussed", an invoice due "Net 15 days", and a
       meeting already confirmed for "Tomorrow · 4:00 PM" that nobody had
       arranged. Sending an invented commitment to a customer under the user's
       own name is worse than not offering the button.

       Product went for a different reason: it picked the first row out of the
       store's `products` slice, and 0151 dropped the table behind it. The
       message kinds all still render, so existing threads are unchanged. */
    {
      label: "Business card",
      hint: "Share your details",
      icon: Contact,
      cls: "bg-brand/10 text-brand",
      run: () => sendBusinessCard(convId),
    },
    {
      label: "Location",
      hint: city ? `${company} · ${city}` : "Share your business location",
      icon: MapPin,
      cls: "bg-community/10 text-community",
      run: () =>
        sendLocation(
          {
            place: business.address?.trim() || company,
            city: city || "India",
          },
          convId,
        ),
    },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Share into this chat"
      sub="Choose something useful to send"
    >
      <div className="grid grid-cols-2 gap-2">
        {items.map((a) => {
          const Icon = a.icon;
          return (
            <button
              key={a.label}
              type="button"
              onClick={() => {
                if (busy.current) return;
                busy.current = true;
                selectConversation(convId);
                a.run();
                onClose();
                window.setTimeout(() => {
                  busy.current = false;
                }, 600);
              }}
              className={cn(
                "flex items-center gap-3 rounded-[14px] bg-card-2/70 p-3 text-left",
                "transition hover:bg-card-2",
              )}
            >
              <span
                className={cn(
                  "flex size-10 shrink-0 items-center justify-center rounded-[12px]",
                  a.cls,
                )}
              >
                <Icon className="size-[18px]" strokeWidth={1.9} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] leading-tight font-semibold tracking-tight">
                  {a.label}
                </span>
                <span className="mt-0.5 block truncate text-[11px] text-ink-3">
                  {a.hint}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </Modal>
  );
}
