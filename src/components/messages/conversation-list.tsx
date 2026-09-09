"use client";

import { useMemo, useState } from "react";
import { Building2, MessageSquarePlus, Pin, Search, Sparkles, Trash2 } from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import {
  convPerson,
  useStore,
  type ConvState,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { NavScrollArea } from "@/components/layout/nav-scroll-area";
import { NewMessageDialog } from "@/components/messages/new-message-dialog";
import { TypingDots } from "@/components/messages/typing-dots";
import { isAgentConv } from "@/lib/agent-chat";

export type ConvFilter = "all" | "unread" | "online";

/**
 * Which inbox you are looking at.
 *
 * Business threads (conversations.business_id) used to be impossible, so one flat
 * rail was enough. A manager now has two distinct inboxes — their own DMs and
 * enquiries addressed to their company — and mixing them buries customer
 * enquiries among personal chats. The switch only appears when the user actually
 * has a business side, so a normal member sees no change.
 */
export type ConvScope = "personal" | "business";

type Props = {
  activeId: string;
  onSelect: (id: string) => void;
  /** Delete the whole thread. Omit to hide the control. */
  onDelete?: (id: string) => void;
  /** Compact list for the Messenger launcher. */
  compact?: boolean;
  className?: string;
  headerRight?: React.ReactNode;
};

export function ConversationList({
  activeId,
  onSelect,
  onDelete,
  compact,
  className,
  headerRight,
}: Props) {
  const convOrder = useStore((s) => s.convOrder);
  const conv = useStore((s) => s.conv);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ConvFilter>("all");
  const [scope, setScope] = useState<ConvScope>("personal");
  const [newMsgOpen, setNewMsgOpen] = useState(false);

  const businessIds = useMemo(
    () => convOrder.filter((id) => conv[id]?.iAmBusiness),
    [convOrder, conv],
  );
  const hasBusinessInbox = businessIds.length > 0;
  const businessUnread = businessIds.reduce((n, id) => n + (conv[id]?.unread || 0), 0);
  const personalUnread = convOrder
    .filter((id) => !conv[id]?.iAmBusiness)
    .reduce((n, id) => n + (conv[id]?.unread || 0), 0);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matching = convOrder.filter((id) => {
      const p = convPerson[id];
      const c = conv[id];
      if (!p || !c) return false;
      // Business threads live in their own inbox and vice versa.
      const isBiz = !!c.iAmBusiness;
      if (hasBusinessInbox && (scope === "business") !== isBiz) return false;
      if (filter === "unread" && !c.unread) return false;
      if (filter === "online" && !c.online) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.company || "").toLowerCase().includes(q) ||
        (c.last || "").toLowerCase().includes(q)
      );
    });
    /* Pinned threads hold the top. Recency governs everything else, which is
       right for people and wrong for the agents — a mentor you can reach in one
       tap is only useful if it is always in the same place, and two incoming
       messages would otherwise bury it. Filters and search still apply: a
       pinned row that does not match the query does not survive it. */
    return [
      ...matching.filter((id) => conv[id]?.pinned),
      ...matching.filter((id) => !conv[id]?.pinned),
    ];
  }, [convOrder, conv, query, filter, scope, hasBusinessInbox]);

  const unreadTotal = Object.values(conv).reduce((n, c) => n + (c.unread || 0), 0);

  return (
    <div className={cn("ub-msg-rail flex min-h-0 flex-col", className)}>
      <div className={cn("shrink-0", compact ? "p-3" : "px-3.5 pt-4 pb-3")}>
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1
              className={cn(
                "font-bold tracking-tight text-ink",
                compact ? "text-sm" : "text-[17px]",
              )}
            >
              Messages
            </h1>
            {!compact && (
              <p className="mt-0.5 text-[11.5px] text-ink-3">
                {shown.length} conversation{shown.length === 1 ? "" : "s"}
                {unreadTotal > 0 ? (
                  <>
                    {" · "}
                    <span className="font-semibold text-msg">{unreadTotal} unread</span>
                  </>
                ) : null}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1">
            {headerRight}
            <button
              type="button"
              onClick={() => setNewMsgOpen(true)}
              className={btn("primary", "sm")}
              aria-label="New message"
              title="New message"
            >
              <MessageSquarePlus className="size-3.5" strokeWidth={2} />
              <span className={compact ? "sr-only" : undefined}>New</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-3"
            aria-hidden
          />
          <input
            className={cn(
              "input input-search-sm min-h-10 rounded-xl border-line bg-card py-2 text-[13px] shadow-none",
              "placeholder:text-ink-3 focus:border-brand/35 focus:bg-card focus:shadow-none",
            )}
            placeholder="Search messages"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search messages"
          />
        </div>

        {/* Personal | Business — only when there is a business inbox to show. */}
        {hasBusinessInbox && (
          <div className={cn("mt-2.5 flex gap-1 rounded-xl border border-line bg-card p-1", compact && "mt-2")}>
            {(
              [
                { id: "personal", label: "Personal", n: personalUnread },
                { id: "business", label: "Business", n: businessUnread },
              ] as const
            ).map((sc) => {
              const on = scope === sc.id;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setScope(sc.id)}
                  aria-pressed={on}
                  className={cn(
                    "flex-1 rounded-lg px-2 py-1.5 text-[12px] font-bold transition",
                    on ? "bg-card-2 text-ink" : "text-ink-3 hover:bg-card-2/60 hover:text-ink",
                  )}
                >
                  {sc.label}
                  {sc.n > 0 ? (
                    <span className={cn("ml-1 tabular-nums", on ? "text-msg" : "text-ink-3")}>
                      {sc.n}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}

        <div className={cn("mt-2.5 flex gap-1 rounded-xl bg-card-2/70 p-1", compact && "mt-2")}>
          {(
            [
              { id: "all", label: "All" },
              { id: "unread", label: "Unread" },
              { id: "online", label: "Online" },
            ] as const
          ).map((f) => {
            const on = filter === f.id;
            return (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={cn(
                  "min-h-7 flex-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors",
                  on
                    ? "bg-ink text-card"
                    : "text-ink-3 hover:bg-card hover:text-ink",
                )}
              >
                {f.label}
                {f.id === "unread" && unreadTotal > 0 ? (
                    <span className={cn("ml-1 tabular-nums", on ? "text-card/80" : "text-msg")}>
                    {unreadTotal}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      <NavScrollArea contentClassName="px-2 pb-2" showMoreHint={false}>
        {shown.length === 0 ? (
          <div className="flex flex-col items-center px-4 py-14 text-center">
            <span className="mb-3 flex size-12 items-center justify-center rounded-[14px] border border-line bg-card text-msg">
              <MessageSquarePlus className="size-6" strokeWidth={1.75} />
            </span>
            <p className="text-sm font-semibold tracking-tight">No conversations</p>
            <p className="mt-1 max-w-[14rem] text-[12px] leading-relaxed text-ink-3">
              {query || filter !== "all"
                ? "Try a different search or filter."
                : "When you message a contact, it will show up here."}
            </p>
            {!query && filter === "all" ? (
              <button type="button" className={btn("primary", "sm", "mt-4")} onClick={() => setNewMsgOpen(true)}>
                <MessageSquarePlus className="size-3.5" /> New message
              </button>
            ) : null}
          </div>
        ) : (
          <div className="flex flex-col gap-0.5">
            {shown.map((id) => {
              const c = conv[id];
              const person = convPerson[id];
              if (!c || !person) return null;
              return (
                <ConvRow
                  key={id}
                  id={id}
                  personName={person.name}
                  personAvatar={person.avatarUrl}
                  verified={!!person.verified}
                  company={person.company}
                  state={c}
                  active={id === activeId}
                  compact={compact}
                  onSelect={onSelect}
                  onDelete={
                    onDelete && !conv[id]?.pinned ? () => onDelete(id) : undefined
                  }
                />
              );
            })}
          </div>
        )}
      </NavScrollArea>

      <NewMessageDialog open={newMsgOpen} onClose={() => setNewMsgOpen(false)} />
    </div>
  );
}

function ConvRow({
  id,
  personName,
  personAvatar,
  verified,
  company,
  state: c,
  active,
  compact,
  onSelect,
  onDelete,
}: {
  id: string;
  personName: string;
  personAvatar?: string;
  verified: boolean;
  company: string;
  state: ConvState;
  active: boolean;
  compact?: boolean;
  onSelect: (id: string) => void;
  onDelete?: () => void;
}) {
  const isAgent = isAgentConv(id);
  return (
    /* The row is a <button>, so the delete control cannot be nested inside it —
       nested interactive elements are invalid and the click would be ambiguous.
       It is a sibling in a relative wrapper, revealed on hover or keyboard focus
       so it never sits permanently over the message preview. */
    <div className="group/row relative">
    <button
      type="button"
      onClick={() => onSelect(id)}
      aria-current={active ? "true" : undefined}
      className={cn(
        "group relative flex w-full items-center gap-3 overflow-hidden rounded-[14px] text-left",
        "transition-all duration-150",
        compact ? "px-2.5 py-2.5" : "px-2.5 py-2.5",
        /* The open thread has to be unmistakable. It used to be card-2/90
           against a card-2/55 hover — two greys a shade apart, which is why
           the selected row and the one above it looked the same. It now takes
           the messaging hue and a full-height edge. */
        active
          ? "bg-msg/[0.08] dark:bg-msg/[0.12]"
          : "hover:bg-card-2/60",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "absolute inset-y-1 left-0 w-[3px] rounded-r-full transition-all duration-150",
          active ? "bg-msg opacity-100" : "bg-msg opacity-0",
        )}
      />

      <span className="relative shrink-0">
        {/* Seeded per conversation so the quotation threads — all named
            "Chat" until someone replies — don't stack up as one colour. */}
        <Avatar
          name={personName}
          src={personAvatar}
          size={compact ? 40 : 46}
          seed={`${personName}-${id}`}
        />
        {c.online && (
          <span className="absolute right-0 bottom-0 size-2.5 rounded-full bg-success ring-2 ring-[var(--msg-rail-bg,var(--card))]" />
        )}
        {/* An agent is not a member, and the row should not pretend otherwise
            — one small mark is enough to say so without a second label. */}
        {isAgent && (
          <span
            className="absolute -top-0.5 -left-0.5 flex size-4 items-center justify-center rounded-full bg-ai text-white ring-2 ring-[var(--msg-rail-bg,var(--card))]"
            title="Unik AI agent"
          >
            <Sparkles className="size-2.5" strokeWidth={2.4} />
          </span>
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          {/* Weight carries the unread state, not colour alone: an unread
              thread is heavier and darker, a read one steps back to ink-2.
              Before, every row was the same semibold ink and the only signal
              was a small pill at the far right. */}
          <span
            className={cn(
              "flex min-w-0 items-center gap-1 text-[13.5px] tracking-tight",
              c.unread ? "font-bold text-ink" : "font-medium text-ink-2",
            )}
          >
            <span className="truncate">{personName}</span>
            {verified && <Verified className="size-3.5 shrink-0" />}
          </span>
          <span
            className={cn(
              "flex shrink-0 items-center gap-1 text-[10.5px] tabular-nums",
              c.unread ? "font-bold text-msg" : "text-ink-3",
            )}
          >
            {c.pinned && <Pin className="size-3 rotate-45 opacity-70" strokeWidth={2} />}
            {c.time}
          </span>
        </span>
        {/* On the business side of a thread the counterparty is a person, so the
            row would otherwise be indistinguishable from a personal DM with that
            same person — which is exactly how a business enquiry ended up looking
            like a duplicate. Name the business the enquiry came through. */}
        {!compact &&
          (c.iAmBusiness && c.businessName ? (
            <span className="mt-0.5 flex items-center gap-1 text-[11px] text-market">
              <Building2 className="size-3 shrink-0" aria-hidden />
              <span className="truncate font-medium">Enquiry · {c.businessName}</span>
            </span>
          ) : company ? (
            <span className="mt-0.5 block truncate text-[11px] text-ink-3">{company}</span>
          ) : null)}
        <span className="mt-0.5 flex items-center justify-between gap-2">
          {/* Mid-reply, the preview says so — same as every messenger. The
              last line is about to change anyway, so showing the stale one
              while dots run in the thread would contradict it. */}
          {c.typing ? (
            <span className="flex items-center gap-1.5 truncate text-[12.5px] leading-snug font-semibold text-msg">
              <TypingDots />
              typing…
            </span>
          ) : (
            <span
              className={cn(
                "truncate text-[12.5px] leading-snug",
                c.unread ? "font-medium text-ink" : "text-ink-3",
              )}
            >
              {c.last}
            </span>
          )}
          {c.unread ? (
            <span className="flex min-w-[1.25rem] shrink-0 items-center justify-center rounded-full bg-msg px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
              {c.unread > 99 ? "99+" : c.unread}
            </span>
          ) : null}
        </span>
      </span>
    </button>

      {onDelete ? (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          aria-label={`Delete chat with ${personName}`}
          title="Delete chat"
          className={cn(
            "absolute top-1/2 right-1.5 -translate-y-1/2 rounded-full p-1.5",
            "text-ink-3 opacity-0 transition hover:bg-danger/10 hover:text-danger",
            /* max-sm keeps it visible on phones — hover-reveal has no touch
               equivalent, and Messages is a phone-first surface. Same rule the
               locker's row actions already follow. */
            "group-hover/row:opacity-100 focus-visible:opacity-100 max-sm:opacity-100",
          )}
        >
          <Trash2 className="size-3.5" strokeWidth={1.75} />
        </button>
      ) : null}
    </div>
  );
}
