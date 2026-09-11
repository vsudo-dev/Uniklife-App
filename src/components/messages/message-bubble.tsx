"use client";

import { useState } from "react";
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
  Smile,
  Sparkles,
  Trash2,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { MarkdownView } from "@/components/ai/markdown-view";
import { OpenInMapsMenu } from "@/components/maps/open-in-maps-menu";
import { VoiceNotePlayer } from "@/components/messages/voice-note";
import { confirmDialog } from "@/lib/confirm";
import type { MessageReaction, ChatMessage } from "@/lib/mock";
import { profilePath } from "@/lib/profiles";
import {
  openViewer,
  deleteChatMessage,
  retryMessage,
  toast,
  toggleReaction,
  useStore,
} from "@/lib/store";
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

/**
 * The six a room actually uses.
 *
 * Deliberately not a full emoji keyboard: the value of a reaction is that it
 * costs one tap and reads at a glance. A picker with a search field is a second
 * composer, and a wall of one-off emoji says less than six repeated ones.
 * Anything else can be typed as a message.
 */
const QUICK_REACTIONS = ["👍", "❤️", "😂", "🎉", "🙏", "👀"] as const;

/**
 * Reactions under a message: what people chose, and a way to join them.
 *
 * Painted optimistically. A reaction is a one-tap gesture, and a tap that waits
 * for a round trip before showing anything feels broken — so the count moves
 * immediately and the write follows. If the write fails the next load corrects
 * it, which is the right trade for something this small: the alternative is
 * blocking the interface on the network to protect a 👍.
 */
function ReactionRow({
  messageId,
  reactions,
  mine,
  onToggle,
}: {
  messageId: string;
  reactions: MessageReaction[];
  mine: boolean;
  onToggle: (emoji: string) => void;
}) {
  const [picking, setPicking] = useState(false);

  return (
    <div className={cn("mt-1 flex flex-wrap items-center gap-1", mine && "justify-end")}>
      {reactions.map((r) => (
        <button
          key={r.emoji}
          type="button"
          onClick={() => onToggle(r.emoji)}
          aria-pressed={r.mine}
          aria-label={`${r.emoji} ${r.count}${r.mine ? " — including you" : ""}`}
          className={cn(
            "flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[11px] leading-none transition",
            r.mine
              ? "border-brand/40 bg-brand/10 text-brand"
              : "border-line bg-card text-ink-2 hover:bg-card-2",
          )}
        >
          <span className="text-[12px]">{r.emoji}</span>
          <span className="font-bold tabular-nums">{r.count}</span>
        </button>
      ))}

      {picking ? (
        <span className="flex items-center gap-0.5 rounded-full border border-line bg-card px-1 py-0.5 shadow-soft">
          {QUICK_REACTIONS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => {
                onToggle(emoji);
                setPicking(false);
              }}
              aria-label={`React ${emoji}`}
              className="rounded-full px-1 py-0.5 text-[14px] leading-none transition hover:bg-card-2"
            >
              {emoji}
            </button>
          ))}
        </span>
      ) : (
        <button
          type="button"
          onClick={() => setPicking(true)}
          aria-label="Add a reaction"
          title="Add a reaction"
          className={cn(
            "flex size-6 items-center justify-center rounded-full border border-line bg-card text-ink-3 transition",
            "hover:text-ink",
            /* Out of the way until wanted — on a phone every bubble would
               otherwise carry a permanent button nobody asked for. The row of
               existing reactions stays visible always. */
            reactions.length ? "" : "opacity-0 group-hover/msg:opacity-100 focus-visible:opacity-100",
          )}
        >
          <Smile className="size-3.5" />
        </button>
      )}
      <span className="sr-only">{messageId}</span>
    </div>
  );
}

export function MessageBubble({
  m,
  convId,
  group = "single",
  sender,
}: {
  m: ChatMessage;
  convId?: string;
  group?: BubbleGroup;
  /**
   * Who said it, in a room with more than two people.
   *
   * A DM needs none of this — there is only one other person and the side of
   * the thread says which. In a group it is the difference between reading a
   * conversation and reading a wall of anonymous text.
   */
  sender?: { name: string; avatarUrl?: string } | null;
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

  /* Written by the database, about the room rather than by anyone in it. It
     gets no bubble, no avatar, no author and no delete control — attributing
     "Priya left" to Priya would read as something Priya said. */
  if (m.kind === "system") {
    return <SystemNote text={m.text} />;
  }

  /* Avatar gutter for a room: shown once per run, held open on the rest so a
     reply that follows stays aligned under the name it belongs to. */
  const showGutter = !!sender && !mine;
  const showName = showGutter && (group === "single" || group === "first");

  return (
    <div
      className={cn(
        "group/msg relative",
        showGutter && "flex items-end gap-2",
      )}
    >
      {showGutter ? (
        <span className="w-7 shrink-0 self-end">
          {group === "single" || group === "last" ? (
            <Avatar name={sender.name} src={sender.avatarUrl} size={28} />
          ) : null}
        </span>
      ) : null}
      <div className={cn(showGutter && "min-w-0 flex-1")}>
        {showName ? (
          <p className="mb-0.5 truncate text-[11px] font-bold text-ink-2">{sender.name}</p>
        ) : null}
        <MessageBubbleBody m={m} convId={convId} group={group} />
        {/* A tombstone and a system note return earlier, so anything reaching
            here is something a person said and can be answered. */}
        {conversationId ? (
          <ReactionRow
            messageId={m.id}
            reactions={m.reactions ?? []}
            mine={mine}
            onToggle={(emoji) => void toggleReaction(conversationId, m.id, emoji)}
          />
        ) : null}
      </div>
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

/** "Ravi added Priya" — the room narrating itself, centred and quiet. */
function SystemNote({ text }: { text: string }) {
  if (!text.trim()) return null;
  return (
    <div className="flex justify-center px-4 py-1">
      <span className="max-w-[26rem] rounded-full bg-card-2/80 px-3 py-1 text-center text-[11px] leading-snug font-medium text-ink-3">
        {text}
      </span>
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

  /**
   * Quotations, invoices and shared products.
   *
   * The marketplace they belonged to went in 0151, so these are history: an
   * "Accept" button on a quote nothing can accept, or a "Pay via UPI" button
   * wired to no payment, is worse than no button — it promises an action the
   * platform cannot perform. The words are kept and rendered as what they are,
   * a message somebody sent, so old threads still read straight through.
   *
   * Messages loaded from the database arrive here already flattened to text
   * (see mapDbMessage); this branch catches anything still held locally.
   */
  if (m.kind === "quote" || m.kind === "invoice" || m.kind === "product") {
    const text =
      m.kind === "quote"
        ? [`Quotation ${m.ref}`, m.item, m.terms, m.total].filter(Boolean).join(" · ")
        : m.kind === "invoice"
          ? [`Invoice ${m.ref}`, m.item, m.total, m.due && `Due ${m.due}`]
              .filter(Boolean)
              .join(" · ")
          : [`Product · ${m.title}`, m.price, m.seller].filter(Boolean).join(" · ");
    return (
      <div
        className={cn(
          "w-fit max-w-[min(100%,20.5rem)] px-3.5 py-2 text-[14.5px] leading-[1.45]",
          mine ? "ub-msg-bubble-mine ml-auto" : "ub-msg-bubble-them",
        )}
      >
        <p className="whitespace-pre-wrap break-words">{text}</p>
        <span
          className={cn(
            "mt-1 flex justify-end text-[10px] tabular-nums",
            mine ? "text-white/70" : "text-ink-3",
          )}
        >
          {m.time}
        </span>
      </div>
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
