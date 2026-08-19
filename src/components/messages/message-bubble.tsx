"use client";

import Link from "next/link";
import {
  Ban,
  Download,
  CalendarClock,
  Check,
  CheckCheck,
  Clock,
  FileText,
  MapPin,
  Package,
  Receipt,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { MarkdownView } from "@/components/ai/markdown-view";
import { OpenInMapsMenu } from "@/components/maps/open-in-maps-menu";
import { VoiceNotePlayer } from "@/components/messages/voice-note";
import { confirmDialog } from "@/lib/confirm";
import type { ChatMessage } from "@/lib/mock";
import { profilePath } from "@/lib/profiles";
import { openViewer,
  acceptQuote,
  counterQuote,
  deleteChatMessage,
  retryMessage,
  toast,
  useStore,
} from "@/lib/store";
import { acceptQuote as acceptQuoteRpc } from "@/lib/rfq";
import { cn } from "@/lib/utils";

/**
 * Soft business card — fill-only surface, no hairline border chrome.
 * Tail radius tightens on the “pointing” corner (mine → bottom-right).
 */
function BizCard({ mine, children }: { mine: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "ub-msg-biz max-w-[min(100%,20.5rem)] p-3.5",
        mine && "ub-msg-biz-mine ml-auto",
      )}
    >
      {children}
    </div>
  );
}

/**
 * Message bubble with clean hover-delete (desktop) and WhatsApp-style
 * “This message was deleted” tombstone after soft-delete.
 */
/** Where this bubble sits in a run from the same sender. */
export type BubbleGroup = "single" | "first" | "mid" | "last";

export function MessageBubble({
  m,
  convId,
  group = "single",
}: {
  m: ChatMessage;
  convId?: string;
  group?: BubbleGroup;
}) {
  const activeId = useStore((s) => s.activeConvId);
  const conversationId = convId || activeId;
  const mine = m.from === "me";
  const canDelete =
    mine && !!conversationId && m.status !== "sending" && !m.deleted;

  async function onDelete() {
    if (!conversationId) return;
    const ok = await confirmDialog({
      title: "Delete message?",
      description:
        "This message will be deleted for everyone. They’ll see “This message was deleted”.",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    await deleteChatMessage(conversationId, m.id);
  }

  if (m.deleted) {
    return <DeletedTombstone mine={mine} time={m.time} />;
  }

  return (
    <div className="group/msg relative">
      <MessageBubbleBody m={m} convId={convId} group={group} />
      {canDelete ? (
        <button
          type="button"
          onClick={() => void onDelete()}
          aria-label="Delete message"
          title="Delete message"
          className={cn(
            "absolute top-0.5 right-0.5 z-10 flex size-7 items-center justify-center rounded-full",
            "border border-line bg-card text-ink-3",
            "opacity-0 transition hover:text-danger group-hover/msg:opacity-100",
            "focus-visible:opacity-100 focus-visible:outline-none",
          )}
        >
          <Trash2 className="size-3.5" />
        </button>
      ) : null}
    </div>
  );
}

function DeletedTombstone({ mine, time }: { mine: boolean; time: string }) {
  return (
    <div
      className={cn(
        "w-fit max-w-[min(100%,16rem)] px-3.5 py-2 text-[13px] leading-snug",
        mine ? "ub-msg-bubble-mine ml-auto" : "ub-msg-bubble-them",
        "opacity-90",
      )}
    >
      <p
        className={cn(
          "flex items-center gap-1.5 italic",
          mine ? "text-white/80" : "text-ink-3",
        )}
      >
        <Ban className="size-3.5 shrink-0 opacity-80" strokeWidth={2} />
        This message was deleted
      </p>
      <span
        className={cn(
          "mt-1 flex justify-end text-[10px] tabular-nums",
          mine ? "text-white/55" : "text-ink-3",
        )}
      >
        {time}
      </span>
    </div>
  );
}

function MessageBubbleBody({
  m,
  convId,
  group = "single",
}: {
  m: ChatMessage;
  convId?: string;
  group?: BubbleGroup;
}) {
  const mine = m.from === "me";
  const activeId = useStore((s) => s.activeConvId);
  const conversationId = convId || activeId;

  if (m.deleted) {
    return <DeletedTombstone mine={mine} time={m.time} />;
  }

  if (m.kind === "ai") {
    return (
      <div className="mx-auto max-w-md rounded-[18px] bg-gradient-to-br from-ai/10 to-brand/5 px-3.5 py-3">
        <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-ai uppercase">
          <span className="flex size-5 items-center justify-center rounded-md bg-ai/15">
            <Sparkles className="size-3" strokeWidth={2.2} />
          </span>
          Unik AI
        </p>
        <p className="mt-2 text-[13px] leading-relaxed whitespace-pre-line text-ink">
          {m.text}
        </p>
      </div>
    );
  }

  if (m.kind === "quote") {
    return (
      <BizCard mine={mine}>
        <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-market uppercase">
          <span className="flex size-6 items-center justify-center rounded-[8px] bg-market/10">
            <FileText className="size-3.5" />
          </span>
          Quotation {m.ref}
        </p>
        <p className="mt-2.5 text-sm font-bold tracking-tight">{m.item}</p>
        <p className="mt-0.5 text-xs text-ink-2">{m.terms}</p>
        <div className="mt-2.5 flex items-baseline justify-between border-t border-line/50 pt-2.5">
          <span className="text-xs text-ink-3">Lead time {m.lead}</span>
          <span className="text-sm font-extrabold tracking-tight">{m.total}</span>
        </div>
        {!mine && (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                if (m.quoteId) {
                  void acceptQuoteRpc(m.quoteId).then(({ error }) => {
                    if (error) {
                      toast(error, "danger");
                      return;
                    }
                    acceptQuote(m.ref);
                    toast(`Quotation ${m.ref} accepted — requirement awarded`, "success");
                  });
                  return;
                }
                acceptQuote(m.ref);
              }}
              className={btn("community", "sm", "flex-1")}
            >
              Accept
            </button>
            <button type="button" onClick={counterQuote} className={btn("outline", "sm", "flex-1")}>
              Counter
            </button>
          </div>
        )}
        <p className="mt-2 text-right text-[10px] text-ink-3">{m.time}</p>
      </BizCard>
    );
  }

  if (m.kind === "invoice") {
    return (
      <BizCard mine={mine}>
        <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-analytics uppercase">
          <span className="flex size-6 items-center justify-center rounded-[8px] bg-analytics/10">
            <Receipt className="size-3.5" />
          </span>
          Invoice {m.ref}
        </p>
        <p className="mt-2.5 text-sm font-bold tracking-tight">{m.item}</p>
        <div className="mt-2.5 flex items-baseline justify-between border-t border-line/50 pt-2.5">
          <span className="text-xs text-ink-3">Due · {m.due}</span>
          <span className="text-sm font-extrabold tracking-tight">{m.total}</span>
        </div>
        <button type="button" className={btn("primary", "sm", "mt-3 w-full")}>
          Pay via UPI
        </button>
        <p className="mt-2 text-right text-[10px] text-ink-3">{m.time}</p>
      </BizCard>
    );
  }

  if (m.kind === "meeting") {
    return (
      <BizCard mine={mine}>
        <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-events uppercase">
          <span className="flex size-6 items-center justify-center rounded-[8px] bg-events/10">
            <CalendarClock className="size-3.5" />
          </span>
          Meeting invite
        </p>
        <p className="mt-2.5 text-sm font-bold tracking-tight">{m.title}</p>
        <p className="mt-0.5 text-xs text-ink-2">
          {m.when} · {m.mode}
        </p>
        {!mine && (
          <div className="mt-3 flex gap-2">
            <button type="button" className={btn("events", "sm", "flex-1")}>
              Accept
            </button>
            <button type="button" className={btn("outline", "sm", "flex-1")}>
              Propose new time
            </button>
          </div>
        )}
        <p className="mt-2 text-right text-[10px] text-ink-3">{m.time}</p>
      </BizCard>
    );
  }

  if (m.kind === "product") {
    return (
      <BizCard mine={mine}>
        <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-market uppercase">
          <span className="flex size-6 items-center justify-center rounded-[8px] bg-market/10">
            <Package className="size-3.5" />
          </span>
          Product
        </p>
        <p className="mt-2.5 text-sm font-bold tracking-tight">{m.title}</p>
        <p className="mt-0.5 text-xs text-ink-2">
          {m.price} · {m.seller}
        </p>
        <div className="mt-3 flex gap-2">
          <button type="button" className={btn("market", "sm", "flex-1")}>
            Get quote
          </button>
          <button type="button" className={btn("outline", "sm", "flex-1")}>
            View
          </button>
        </div>
        <p className="mt-2 text-right text-[10px] text-ink-3">{m.time}</p>
      </BizCard>
    );
  }

  if (m.kind === "card") {
    return (
      <BizCard mine={mine}>
        <div className="flex items-center gap-2.5">
          <Avatar name={m.name} size={40} />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold tracking-tight">{m.name}</p>
            <p className="truncate text-xs text-ink-3">
              {m.role} · {m.company}
            </p>
          </div>
        </div>
        <Link
          href={profilePath({ name: m.name })}
          className={btn("outline", "sm", "mt-3 w-full")}
        >
          View profile
        </Link>
        <p className="mt-2 text-right text-[10px] text-ink-3">{m.time}</p>
      </BizCard>
    );
  }

  if (m.kind === "location") {
    return (
      <BizCard mine={mine}>
        <div className="flex h-24 items-center justify-center rounded-[12px] bg-gradient-to-br from-analytics/12 to-brand/8">
          <MapPin className="size-6 text-analytics" strokeWidth={1.75} />
        </div>
        <p className="mt-2.5 text-sm font-bold tracking-tight">{m.place}</p>
        <p className="text-xs text-ink-3">{m.city}, India</p>
        <OpenInMapsMenu
          destination={{ label: m.place, address: m.city ? `${m.city}, India` : "India" }}
          triggerClassName="mt-2 w-full"
        />
        <p className="mt-2 text-right text-[10px] text-ink-3">{m.time}</p>
      </BizCard>
    );
  }

  /**
   * Photo bubble.
   *
   * The aspect ratio comes from the stored intrinsic size, so the bubble occupies
   * its final height before the image arrives and the thread does not jump as
   * pictures load. Clamped either side so a panorama stays legible and a very tall
   * shot cannot take over the column. Falls back to 4:5 for messages sent by an
   * older client that recorded no dimensions.
   */
  if (m.kind === "image" && m.mediaUrl) {
    const raw = m.mediaWidth && m.mediaHeight ? m.mediaWidth / m.mediaHeight : 4 / 5;
    const ratio = Math.min(Math.max(raw, 0.6), 1.9);
    return (
      <div
        className={cn(
          "max-w-[min(100%,18rem)] overflow-hidden rounded-[16px]",
          mine ? "ml-auto" : "",
        )}
      >
        {/* Opens the app's own viewer rather than a new tab: leaving the page loses
            the thread's scroll position, and the viewer already has zoom, pan,
            keyboard paging, download and click-the-black-to-dismiss. Whatever the
            browser can decode renders here — the viewer uses a plain <img>, so JPEG,
            PNG, WebP, AVIF, GIF and SVG all work. */}
        <button
          type="button"
          onClick={() =>
            openViewer([
              {
                id: m.id,
                kind: "image",
                label: m.fileName || "Photo",
                grad: "from-slate-800 to-slate-950",
                url: m.mediaUrl,
              },
            ])
          }
          className="block w-full cursor-zoom-in"
          aria-label={`Open ${m.fileName || "photo"}`}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={m.mediaUrl}
            alt={m.fileName || "Photo"}
            style={{ aspectRatio: ratio }}
            className="w-full bg-card-2 object-cover"
            loading="lazy"
          />
        </button>
        {m.text ? (
          <p className="bg-card-2 px-3 py-2 text-[13.5px] leading-snug">{m.text}</p>
        ) : null}
        <p className="bg-card-2 px-3 pb-1.5 text-right text-[10px] text-ink-3">{m.time}</p>
      </div>
    );
  }

  if (m.kind === "file" && m.mediaUrl) {
    return (
      <button
        type="button"
        onClick={() =>
          openViewer([
            {
              id: m.id,
              // The viewer previews documents in-app (pdf natively, office via the
              // Office viewer, text inline) and offers a download for anything it
              // cannot render, so "doc" is right for every file type here.
              kind: "doc",
              label: m.fileName || "File",
              grad: "from-slate-800 to-slate-950",
              url: m.mediaUrl,
            },
          ])
        }
        aria-label={`Open ${m.fileName || "file"}`}
        className={cn(
          "flex max-w-[min(100%,20rem)] items-center gap-3 rounded-[16px] bg-card-2 px-3 py-2.5 text-left transition hover:bg-card-3",
          mine ? "ml-auto" : "",
        )}
      >
        <span className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-brand/10 text-brand">
          <FileText className="size-[18px]" strokeWidth={1.75} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13.5px] font-semibold">{m.fileName}</span>
          <span className="block text-[11px] text-ink-3">
            {[fileSizeLabel(m.fileSize), m.time].filter(Boolean).join(" · ")}
          </span>
        </span>
        <Download className="size-4 shrink-0 text-ink-3" strokeWidth={1.75} />
      </button>
    );
  }
  const isVoice = m.kind === "text" && !!m.audioUrl;

  /* Time + delivery ticks, built once and placed differently per bubble type.
     On a plain-text bubble the meta tucks into the bottom-right gutter beside
     the last line, so a two-letter "Hey" is a small bubble rather than a wide
     box with a stranded timestamp. Voice and Markdown carry their own width, so
     there the meta keeps its own line below the content. */
  const metaTone = cn(
    "text-[10px] tabular-nums",
    mine ? "text-white/70" : "text-ink-3",
    m.status === "failed" && "text-danger",
  );
  const metaInner = (
    <>
      {m.status === "failed" ? (
        <button
          type="button"
          className="font-semibold underline-offset-2 hover:underline"
          onClick={() => conversationId && retryMessage(conversationId, m.id)}
        >
          Failed · Tap to retry
        </button>
      ) : (
        m.time
      )}
      {mine && m.status === "sending" && <Clock className="size-3 opacity-80" />}
      {mine && (m.status === "sent" || m.status === "delivered") && (
        <CheckCheck className="size-3.5 opacity-75" strokeWidth={2.2} />
      )}
      {mine && m.status === "read" && (
        <CheckCheck className="size-3.5 text-sky-300" strokeWidth={2.4} />
      )}
      {mine && !m.status && <Check className="size-3 opacity-80" strokeWidth={2.2} />}
    </>
  );

  return (
    <div
      className={cn(
        /* Agent replies carry numbered steps and lists; at the DM width every
           one of them wraps after three words. cn() is a plain join, so the
           width is picked here rather than layered as a second max-w. */
        m.markdown ? "max-w-[min(100%,27rem)]" : "max-w-[min(100%,20.5rem)]",
        /* w-fit so the bubble hugs its content: a block box otherwise fills the
           whole column up to max-width, which is what made a short "Hey" balloon
           into a wide rectangle with the time floating alone at the bottom. */
        "w-fit px-3.5 py-2 text-[14.5px] leading-[1.45] tracking-[-0.011em]",
        mine ? "ub-msg-bubble-mine ml-auto" : "ub-msg-bubble-them",
        group !== "single" && `ub-msg-${group}`,
        isVoice && "min-w-[13.5rem] px-3 py-2.5",
        m.status === "failed" && mine && "ring-1 ring-danger/40",
      )}
    >
      {isVoice ? (
        <>
          <div className="ub-msg-voice px-2.5 py-1.5">
            <VoiceNotePlayer src={m.audioUrl!} durationSec={m.durationSec} mine={mine} />
          </div>
          <span className={cn("mt-1.5 flex items-center justify-end gap-1", metaTone)}>
            {metaInner}
          </span>
        </>
      ) : m.markdown ? (
        <>
          {/* Agent replies arrive as Markdown — bold contrast lines, numbered
             steps. Rendered plain they land full of asterisks and hashes. */}
          <div className="ub-msg-md break-words">
            <MarkdownView text={m.text ?? ""} />
          </div>
          <span className={cn("mt-1 flex items-center justify-end gap-1", metaTone)}>
            {metaInner}
          </span>
        </>
      ) : (
        /* One baseline row: the message wraps in the left column, and the
           time+ticks ride the bottom-right corner next to the final line. */
        <div className="flex items-end gap-2">
          <p className="min-w-0 whitespace-pre-wrap break-words">{m.text}</p>
          <span className={cn("flex shrink-0 items-center gap-1 self-end", metaTone)}>
            {metaInner}
          </span>
        </div>
      )}
    </div>
  );
}

/** "2.4 MB". Empty when unknown, so the meta line simply omits it. */
function fileSizeLabel(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes)) return "";
  const u = ["B", "KB", "MB", "GB"];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v < 10 && i > 0 ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
}
