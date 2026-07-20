"use client";

import Link from "next/link";
import {
  CalendarClock,
  Check,
  CheckCheck,
  Clock,
  FileText,
  MapPin,
  Navigation,
  Package,
  Receipt,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import type { ChatMessage } from "@/lib/mock";
import { profilePath } from "@/lib/profiles";
import {
  acceptQuote,
  counterQuote,
  deleteChatMessage,
  retryMessage,
  toast,
  useStore,
} from "@/lib/store";
import { acceptQuote as acceptQuoteRpc } from "@/lib/rfq";
import { cn } from "@/lib/utils";

function BizCard({ mine, children }: { mine: boolean; children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "max-w-[min(100%,22rem)] rounded-[16px] border border-line bg-card p-3.5 shadow-soft",
        mine ? "ml-auto rounded-br-md" : "rounded-bl-md",
      )}
    >
      {children}
    </div>
  );
}

/**
 * Wraps every bubble kind with a hover "Delete" affordance for your own
 * messages. Delete-for-everyone removes the row outright — no "this message was
 * deleted" tombstone is left behind.
 */
export function MessageBubble({ m, convId }: { m: ChatMessage; convId?: string }) {
  const activeId = useStore((s) => s.activeConvId);
  const conversationId = convId || activeId;
  const mine = m.from === "me";
  const canDelete = mine && !!conversationId && m.status !== "sending";

  async function onDelete() {
    if (!conversationId) return;
    const ok = await confirmDialog({
      title: "Delete message?",
      description:
        "This removes it for everyone in this chat. No “message deleted” note is left behind.",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    await deleteChatMessage(conversationId, m.id);
  }

  return (
    <div className="group/msg relative">
      <MessageBubbleBody m={m} convId={convId} />
      {canDelete && (
        <button
          type="button"
          onClick={() => void onDelete()}
          aria-label="Delete message"
          title="Delete message"
          className={cn(
            "absolute top-1 right-1 z-10 flex size-7 items-center justify-center rounded-full",
            "bg-card/90 text-ink-3 shadow-soft ring-1 ring-line backdrop-blur-sm",
            "opacity-0 transition hover:text-danger group-hover/msg:opacity-100",
            "focus-visible:opacity-100 focus-visible:outline-none",
          )}
        >
          <Trash2 className="size-3.5" />
        </button>
      )}
    </div>
  );
}

function MessageBubbleBody({ m, convId }: { m: ChatMessage; convId?: string }) {
  const mine = m.from === "me";
  const activeId = useStore((s) => s.activeConvId);
  const conversationId = convId || activeId;

  if (m.kind === "ai") {
    return (
      <div className="mx-auto max-w-md rounded-[16px] border border-ai/20 bg-gradient-to-br from-ai/8 to-brand/5 p-3.5 shadow-soft">
        <p className="flex items-center gap-1.5 text-[11px] font-bold tracking-wide text-ai uppercase">
          <span className="flex size-5 items-center justify-center rounded-md bg-ai/15">
            <Sparkles className="size-3" strokeWidth={2.2} />
          </span>
          Unik AI
        </p>
        <p className="mt-2 text-[13px] leading-relaxed whitespace-pre-line text-ink">{m.text}</p>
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
        <div className="mt-2.5 flex items-baseline justify-between border-t border-line pt-2.5">
          <span className="text-xs text-ink-3">Lead time {m.lead}</span>
          <span className="text-sm font-extrabold tracking-tight">{m.total}</span>
        </div>
        {!mine && (
          <div className="mt-3 flex gap-2">
            <button
              type="button"
              onClick={() => {
                // Real server-sent quotation → award it through the RPC (which
                // also declines the others). Seeded demo messages have no
                // quoteId, so they keep the local optimistic behaviour.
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
        <div className="mt-2.5 flex items-baseline justify-between border-t border-line pt-2.5">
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
        <div className="flex h-24 items-center justify-center rounded-[12px] bg-gradient-to-br from-analytics/15 to-brand/10 ring-1 ring-analytics/10">
          <MapPin className="size-6 text-analytics" strokeWidth={1.75} />
        </div>
        <p className="mt-2.5 text-sm font-bold tracking-tight">{m.place}</p>
        <p className="text-xs text-ink-3">{m.city}, India</p>
        <button type="button" className={btn("soft", "sm", "mt-2 w-full")}>
          <Navigation className="size-3.5" /> Directions
        </button>
        <p className="mt-2 text-right text-[10px] text-ink-3">{m.time}</p>
      </BizCard>
    );
  }

  const isVoice = m.kind === "text" && !!m.audioUrl;

  return (
    <div
      className={cn(
        "max-w-[min(100%,22rem)] rounded-[16px] px-3.5 py-2.5 text-[14px] leading-relaxed",
        mine
          ? "ml-auto rounded-br-md bg-gradient-to-br from-brand to-[#1e40af] text-white shadow-glow"
          : "rounded-bl-md border border-line/70 bg-card text-ink shadow-soft",
        m.status === "failed" && mine && "ring-1 ring-danger/50",
      )}
    >
      {isVoice ? (
        <div className="flex min-w-[12rem] flex-col gap-1.5">
          <audio
            controls
            preload="metadata"
            src={m.audioUrl}
            className="h-9 w-full max-w-[16rem]"
          />
          {m.durationSec ? (
            <span
              className={cn(
                "text-[10px] font-semibold",
                mine ? "text-white/70" : "text-ink-3",
              )}
            >
              {Math.floor(m.durationSec / 60)}:
              {String(m.durationSec % 60).padStart(2, "0")}
            </span>
          ) : null}
        </div>
      ) : (
        <p className="whitespace-pre-wrap break-words">{m.text}</p>
      )}
      <span
        className={cn(
          "mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums",
          mine ? "text-white/70" : "text-ink-3",
          m.status === "failed" && "text-danger",
        )}
      >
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
        {/* WhatsApp-style ticks: clock → single → double → blue double when read */}
        {mine && m.status === "sending" && (
          <Clock className="size-3 opacity-80" />
        )}
        {mine && (m.status === "sent" || m.status === "delivered") && (
          <CheckCheck className="size-3.5 opacity-80" strokeWidth={2.2} />
        )}
        {mine && m.status === "read" && (
          <CheckCheck
            className="size-3.5 text-sky-300"
            strokeWidth={2.4}
          />
        )}
        {mine && !m.status && (
          <Check className="size-3 opacity-80" strokeWidth={2.2} />
        )}
      </span>
    </div>
  );
}
