"use client";

import { useEffect, useRef, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  CalendarClock,
  Contact,
  FileText,
  MapPin,
  Mic,
  Package,
  Paperclip,
  Receipt,
  Send,
  Smile,
  Square,
  X,
} from "lucide-react";
import { Modal } from "@/components/ui/modal";
import {
  selectConversation,
  sendBusinessCard,
  sendInvoice,
  sendLocation,
  sendMeeting,
  sendMessage,
  sendProductCard,
  sendQuotation,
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

export function ChatComposer({ convId, compact, className, autoFocus }: Props) {
  const [draft, setDraft] = useState("");
  const [attach, setAttach] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recSecs, setRecSecs] = useState(0);
  const [uploadingAudio, setUploadingAudio] = useState(false);
  const taRef = useRef<HTMLTextAreaElement>(null);
  /** Wraps the emoji trigger + panel so an outside click can dismiss it. */
  const emojiWrapRef = useRef<HTMLDivElement>(null);
  const mediaRec = useRef<MediaRecorder | null>(null);
  const chunks = useRef<Blob[]>([]);
  const timer = useRef<number | null>(null);
  const authUser = useStore((s) => s.authUser);

  useEffect(() => {
    return () => {
      if (timer.current) window.clearInterval(timer.current);
      mediaRec.current?.stream.getTracks().forEach((t) => t.stop());
    };
  }, []);

  // Dismiss the emoji picker on outside click / Escape — it previously stayed
  // open until you picked an emoji and overlaid the thread.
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

  /**
   * Grow the textarea with its content up to the CSS max-height, then let it
   * scroll. rows={1} alone never expands, so multi-line drafts were stuck in a
   * one-line box.
   */
  function autoGrow(el: HTMLTextAreaElement) {
    el.style.height = "auto";
    const max = parseFloat(getComputedStyle(el).maxHeight) || 112;
    el.style.height = `${Math.min(el.scrollHeight, max)}px`;
  }

  /** Reset to a single row after the draft is cleared (send / emoji insert). */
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
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        void finalizeRecording(rec.mimeType || "audio/webm");
      };
      mediaRec.current = rec;
      rec.start(200);
      setRecording(true);
      setRecSecs(0);
      if (timer.current) window.clearInterval(timer.current);
      timer.current = window.setInterval(() => setRecSecs((s) => s + 1), 1000);
    } catch {
      toast("Microphone permission needed for voice notes", "danger");
    }
  }

  function stopRecording(cancel = false) {
    if (!recording) return;
    if (timer.current) {
      window.clearInterval(timer.current);
      timer.current = null;
    }
    setRecording(false);
    if (cancel) {
      mediaRec.current?.stream.getTracks().forEach((t) => t.stop());
      mediaRec.current = null;
      chunks.current = [];
      return;
    }
    mediaRec.current?.stop();
  }

  async function finalizeRecording(mimeType: string) {
    const blob = new Blob(chunks.current, { type: mimeType });
    chunks.current = [];
    mediaRec.current = null;
    if (blob.size < 800) {
      toast("Recording too short", "info");
      return;
    }
    if (!authUser?.id) {
      toast("Sign in to send voice notes", "info");
      return;
    }
    setUploadingAudio(true);
    const res = await uploadChatAudio(blob, authUser.id);
    setUploadingAudio(false);
    if (res.error || !res.url) {
      toast(res.error || "Could not upload voice note", "danger");
      return;
    }
    sendMessage("Voice message", convId, {
      audioUrl: res.url,
      durationSec: recSecs || 1,
    });
    setRecSecs(0);
  }

  const canSend = !!draft.trim() && !recording && !uploadingAudio;

  return (
    <>
      <div
        className={cn(
          "relative flex shrink-0 items-end gap-1.5 border-t border-line/80 bg-card/90 p-2.5 backdrop-blur-xl sm:gap-2 sm:p-3",
          className,
        )}
      >
        <button
          type="button"
          onClick={() => {
            setAttach(true);
            setEmojiOpen(false);
          }}
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-[12px]",
            "text-ink-2 transition hover:bg-card-2 hover:text-ink",
          )}
          aria-label="Attach business content"
          disabled={recording}
        >
          <Paperclip className="size-[18px]" strokeWidth={1.9} />
        </button>

        <div className="relative min-w-0 flex-1">
          {recording ? (
            <div className="flex min-h-10 items-center gap-2 rounded-[14px] border border-danger/30 bg-danger/5 px-3 py-2.5">
              <span className="size-2 animate-pulse rounded-full bg-danger" />
              <span className="text-[13px] font-bold text-danger">
                Recording {Math.floor(recSecs / 60)}:
                {String(recSecs % 60).padStart(2, "0")}
              </span>
              <button
                type="button"
                onClick={() => stopRecording(true)}
                className="ml-auto rounded-lg p-1 text-ink-3 hover:bg-card-2"
                aria-label="Cancel recording"
              >
                <X className="size-4" />
              </button>
            </div>
          ) : (
            <textarea
              ref={taRef}
              rows={1}
              className={cn(
                "input max-h-28 min-h-10 w-full resize-none rounded-[14px] border-line bg-card-2/50 py-2.5 pr-10 text-[14px] leading-snug shadow-soft",
                /* ink-2, not ink-3: ink-3 placeholder measured ~2.4:1 on this
                   surface (light) — under the 4.5:1 bar. Scoped here so the
                   global tertiary-ink token is unchanged. */
                /* `!` needed: globals' `textarea.input::placeholder` rule out-
                   specifies the utility and pins ink-3 (~2.4:1 contrast). */
                "placeholder:text-ink-2! focus:bg-card",
                compact && "min-h-9 rounded-[12px] py-2 text-[13px]",
              )}
              placeholder="Write a message…"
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
          )}
          <div ref={emojiWrapRef}>
          {!recording ? (
            <button
              type="button"
              onClick={() => setEmojiOpen((v) => !v)}
              className={cn(
                "absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 transition hover:bg-card-2",
                emojiOpen ? "text-brand" : "text-ink-3 hover:text-ink",
              )}
              aria-label="Emoji"
              aria-expanded={emojiOpen}
            >
              <Smile className="size-4" strokeWidth={1.9} />
            </button>
          ) : null}

          {emojiOpen ? (
            <div className="absolute right-0 bottom-[calc(100%+6px)] z-30 w-[min(100vw-2rem,17rem)] rounded-2xl border border-line bg-card p-2 shadow-lift">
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

        {!compact && !canSend ? (
          <button
            type="button"
            onClick={() =>
              recording ? stopRecording(false) : void startRecording()
            }
            disabled={uploadingAudio}
            className={cn(
              "flex size-10 shrink-0 items-center justify-center rounded-[12px] transition",
              recording
                ? "bg-danger text-white"
                : "text-ink-2 hover:bg-card-2 hover:text-ink",
              uploadingAudio && "opacity-50",
            )}
            aria-label={recording ? "Stop and send voice note" : "Voice note"}
          >
            {recording ? (
              <Square className="size-3.5 fill-current" />
            ) : (
              <Mic className="size-[18px]" strokeWidth={1.9} />
            )}
          </button>
        ) : null}

        <button
          type="button"
          onClick={send}
          disabled={!canSend}
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-[12px] text-white transition-all duration-150",
            "disabled:opacity-40",
            canSend
              ? "bg-gradient-to-br from-msg to-brand shadow-glow hover:brightness-110 active:scale-[0.96]"
              : "bg-msg/70",
          )}
          aria-label="Send"
        >
          <Send className="size-4" strokeWidth={2.2} />
        </button>
      </div>

      <AttachMenu
        open={attach}
        convId={convId}
        onClose={() => setAttach(false)}
      />
    </>
  );
}

function AttachMenu({
  open,
  convId,
  onClose,
}: {
  open: boolean;
  convId: string;
  onClose: () => void;
}) {
  const profile = useStore((s) => s.userProfile);
  const business = useStore((s) => s.userBusiness);
  const products = useStore((s) => s.products);
  const busy = useRef(false);

  const company = business.name?.trim() || profile.company?.trim() || "My business";
  const city = business.city?.trim() || profile.city?.trim() || "";
  const firstProduct = products.find(
    (p) => p.seller === business.name || p.seller === profile.company,
  );

  const items: {
    label: string;
    hint: string;
    icon: LucideIcon;
    cls: string;
    run: () => void;
  }[] = [
    {
      label: "Product",
      hint: firstProduct
        ? "Share from your catalogue"
        : "Add products in marketplace first",
      icon: Package,
      cls: "bg-market/10 text-market",
      run: () => {
        if (!firstProduct) return;
        sendProductCard(
          {
            title: firstProduct.title,
            price: firstProduct.price,
            seller: firstProduct.seller,
          },
          convId,
        );
      },
    },
    {
      label: "Quotation",
      hint: "Attach a formal quote",
      icon: FileText,
      cls: "bg-market/10 text-market",
      run: () =>
        sendQuotation(
          {
            ref: `QT-${Date.now().toString().slice(-4)}`,
            item: firstProduct?.title || "Catalogue item",
            terms: "As discussed",
            total: firstProduct?.price || "TBD",
            lead: "—",
          },
          convId,
        ),
    },
    {
      label: "Invoice",
      hint: "Request payment",
      icon: Receipt,
      cls: "bg-analytics/10 text-analytics",
      run: () =>
        sendInvoice(
          {
            ref: `INV-${Date.now().toString().slice(-4)}`,
            item: firstProduct?.title || "Services",
            total: firstProduct?.price || "TBD",
            due: "Net 15 days",
          },
          convId,
        ),
    },
    {
      label: "Meeting",
      hint: "Propose a call",
      icon: CalendarClock,
      cls: "bg-events/10 text-events",
      run: () =>
        sendMeeting(
          {
            title: "Intro & pricing call",
            when: "Tomorrow · 4:00 PM",
            mode: "Video call",
          },
          convId,
        ),
    },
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
      sub="Turn the conversation into business"
    >
      <div className="grid grid-cols-2 gap-2">
        {items.map((a) => {
          const Icon = a.icon;
          return (
            <button
              key={a.label}
              type="button"
              onClick={() => {
                // Guard double-tap — attach once only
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
                "flex items-center gap-3 rounded-[14px] border border-line bg-card p-3 text-left",
                "shadow-soft transition hover:border-line-strong hover:bg-card-2/60",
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
