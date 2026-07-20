"use client";

import { useMemo, useState } from "react";
import { Edit3, MessageSquarePlus, Search } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import {
  convPerson,
  useStore,
  type ConvState,
} from "@/lib/store";
import { cn } from "@/lib/utils";
import { NavScrollArea } from "@/components/layout/nav-scroll-area";
import { NewMessageDialog } from "@/components/messages/new-message-dialog";

export type ConvFilter = "all" | "unread" | "online";

type Props = {
  activeId: string;
  onSelect: (id: string) => void;
  /** Compact list for the Messenger launcher. */
  compact?: boolean;
  className?: string;
  headerRight?: React.ReactNode;
};

export function ConversationList({
  activeId,
  onSelect,
  compact,
  className,
  headerRight,
}: Props) {
  const convOrder = useStore((s) => s.convOrder);
  const conv = useStore((s) => s.conv);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ConvFilter>("all");
  const [newMsgOpen, setNewMsgOpen] = useState(false);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return convOrder.filter((id) => {
      const p = convPerson[id];
      const c = conv[id];
      if (!p || !c) return false;
      if (filter === "unread" && !c.unread) return false;
      if (filter === "online" && !c.online) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.company || "").toLowerCase().includes(q) ||
        (c.last || "").toLowerCase().includes(q)
      );
    });
  }, [convOrder, conv, query, filter]);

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
              className={cn(
                "flex size-9 items-center justify-center rounded-[12px]",
                "bg-gradient-to-br from-msg to-brand text-white shadow-soft",
                "transition hover:brightness-110 active:scale-[0.96]",
              )}
              aria-label="New message"
              title="New message"
            >
              <Edit3 className="size-4" strokeWidth={2.2} />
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
              "input input-search-sm min-h-10 rounded-[12px] border-line bg-card/80 py-2 text-[13px] shadow-soft",
              "placeholder:text-ink-3",
            )}
            placeholder="Search messages"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search messages"
          />
        </div>

        <div className={cn("mt-2.5 flex gap-1", compact && "mt-2")}>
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
                  "rounded-full px-2.5 py-1 text-[11px] font-semibold transition-all duration-150",
                  on
                    ? "bg-msg text-white shadow-soft"
                    : "bg-card-2/80 text-ink-3 hover:bg-card-2 hover:text-ink",
                )}
              >
                {f.label}
                {f.id === "unread" && unreadTotal > 0 ? (
                  <span className={cn("ml-1 tabular-nums", on ? "text-white/90" : "text-msg")}>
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
            <span className="mb-3 flex size-14 items-center justify-center rounded-[16px] bg-gradient-to-br from-msg/15 to-brand/10 text-msg shadow-soft ring-1 ring-msg/10">
              <MessageSquarePlus className="size-6" strokeWidth={1.75} />
            </span>
            <p className="text-sm font-semibold tracking-tight">No conversations</p>
            <p className="mt-1 max-w-[14rem] text-[12px] leading-relaxed text-ink-3">
              {query || filter !== "all"
                ? "Try a different search or filter."
                : "When you message a contact, it will show up here."}
            </p>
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
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(id)}
      className={cn(
        "group relative flex w-full items-center gap-3 rounded-[14px] text-left transition-all duration-150",
        compact ? "px-2.5 py-2.5" : "px-2.5 py-2.5",
        active
          ? "bg-card shadow-soft ring-1 ring-black/[0.04] dark:ring-white/[0.06]"
          : "hover:bg-card-2/70",
      )}
    >
      {/* Active brand edge */}
      <span
        aria-hidden
        className={cn(
          "absolute left-0 top-1/2 h-8 w-[3px] -translate-y-1/2 rounded-full transition-all duration-150",
          active ? "bg-msg opacity-100" : "opacity-0",
        )}
      />

      <span className="relative shrink-0">
        <Avatar name={personName} src={personAvatar} size={compact ? 40 : 46} />
        {c.online && (
          <span className="absolute right-0 bottom-0 size-2.5 rounded-full bg-success ring-2 ring-[var(--msg-rail-bg,var(--card))]" />
        )}
      </span>

      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-2">
          <span className="flex min-w-0 items-center gap-1 text-[13.5px] font-semibold tracking-tight text-ink">
            <span className="truncate">{personName}</span>
            {verified && <Verified className="size-3.5 shrink-0" />}
          </span>
          <span
            className={cn(
              "shrink-0 text-[10.5px] tabular-nums",
              c.unread ? "font-semibold text-msg" : "text-ink-3",
            )}
          >
            {c.time}
          </span>
        </span>
        {!compact && company && (
          <span className="mt-0.5 block truncate text-[11px] text-ink-3">{company}</span>
        )}
        <span className="mt-0.5 flex items-center justify-between gap-2">
          <span
            className={cn(
              "truncate text-[12.5px] leading-snug",
              c.unread ? "font-medium text-ink" : "text-ink-3",
            )}
          >
            {c.last}
          </span>
          {c.unread ? (
            <span className="flex min-w-[1.25rem] shrink-0 items-center justify-center rounded-full bg-msg px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white shadow-soft">
              {c.unread > 99 ? "99+" : c.unread}
            </span>
          ) : null}
        </span>
      </span>
    </button>
  );
}
