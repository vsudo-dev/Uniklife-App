"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  CalendarDays,
  Check,
  CheckCheck,
  Clock,
  CreditCard,
  GraduationCap,
  Handshake,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Store,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Tabs } from "@/components/ui/tabs";
import { noticeActionHref, noticeHref, noticeLeadsSomewhere } from "@/lib/notice-links";
import { useSurfaces } from "@/lib/surfaces";
import { type Notice as MockNotice, type NoticeAction, type NoticeType } from "@/lib/mock";
import {
  acceptConnectionRequest,
  declineConnectionRequest,
  dismissNotice,
  markAllNoticesRead,
  openAndDismissNotice,
  snoozeNotice,
  startChatWith,
  useStore,
} from "@/lib/store";
import { cn } from "@/lib/utils";

type Notice = MockNotice & { read: boolean };

const ICON: Record<NoticeType, { icon: LucideIcon; cls: string }> = {
  connection: { icon: UserPlus, cls: "bg-brand/10 text-brand" },
  marketplace: { icon: Store, cls: "bg-market/10 text-market" },
  business: { icon: Handshake, cls: "bg-gold/10 text-gold" },
  event: { icon: CalendarDays, cls: "bg-events/10 text-events" },
  community: { icon: Users, cls: "bg-community/10 text-community" },
  system: { icon: ShieldCheck, cls: "bg-ink-2/10 text-ink-2" },
  security: { icon: ShieldAlert, cls: "bg-danger/10 text-danger" },
  payment: { icon: CreditCard, cls: "bg-analytics/10 text-analytics" },
  learning: { icon: GraduationCap, cls: "bg-learn/10 text-learn" },
  ai: { icon: Sparkles, cls: "bg-ai/10 text-ai" },
};

const ACTION_META: Record<NoticeAction, { label: string; variant: Parameters<typeof btn>[0] }> = {
  connect: { label: "Accept", variant: "primary" },
  decline: { label: "Decline", variant: "outline" },
  quote: { label: "Send quote", variant: "market" },
  view: { label: "View", variant: "soft" },
  reply: { label: "Reply", variant: "soft" },
  pay: { label: "Pay now", variant: "primary" },
  review: { label: "Review", variant: "soft" },
  chat: { label: "Chat", variant: "soft" },
};

function NoticeRow({ n }: { n: Notice }) {
  const router = useRouter();
  /**
   * Live connection state. A request notice keeps its static `connect` action
   * forever, so an already-accepted request still offered "Accept" — acting on
   * it re-sent a request to someone you're already connected to.
   */
  const connState = useStore((s) => (n.actor ? s.conn[n.actor] : undefined));
  const alreadyConnected = n.type === "connection" && connState === "connected";
  const typeKey = (n.type in ICON ? n.type : "system") as NoticeType;
  const meta = ICON[typeKey] ?? ICON.system;
  const Icon = meta.icon;
  const accent =
    n.priority === "critical"
      ? "border-l-danger"
      : n.priority === "important"
        ? "border-l-warning"
        : "border-l-transparent";

  const dest = noticeHref(n);

  /**
   * Tap-to-open: remove from inbox (+ DB) then navigate.
   * Connection Accept/Decline keep their own handlers so they can update
   * connection state before the row disappears.
   */
  function openNotice(href?: string | null) {
    const target = (href || dest || "").trim();
    openAndDismissNotice(n.id);
    if (!target || target === "/notifications") return;
    router.push(target);
  }

  function run(a: NoticeAction) {
    if (a === "connect" && n.actor) {
      acceptConnectionRequest(n.id, n.actor);
      // After accept, land on the actor's profile when we can
      const profile = noticeHref(n);
      if (profile && profile !== "/notifications") router.push(profile);
      return;
    }
    if (a === "decline" && n.actor) {
      declineConnectionRequest(n.id, n.actor);
      return;
    }

    if (a === "chat" || a === "reply") {
      openAndDismissNotice(n.id);
      if (n.actor) startChatWith(n.actor);
      router.push("/messages");
      return;
    }

    const href = noticeActionHref(n, a);
    openNotice(href);
  }

  return (
    <div
      className={cn(
        "flex items-start gap-3 border-l-2 p-4 transition hover:bg-card-2",
        accent,
        !n.read && "bg-brand/[0.04]",
      )}
    >
      <button
        type="button"
        className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", meta.cls)}
        onClick={() => openNotice(dest)}
        aria-label="Open notification"
      >
        <Icon className="size-[18px]" strokeWidth={1.9} />
      </button>
      <div className="min-w-0 flex-1">
        {n.priority && (
          <Chip
            className={cn(
              "mb-1.5 font-semibold",
              n.priority === "critical" ? "bg-danger/10 text-danger" : "bg-warning/10 text-warning",
            )}
          >
            {n.priority === "critical" ? "Critical" : "Important"}
          </Chip>
        )}
        <button
          type="button"
          onClick={() => openNotice(dest)}
          className={cn(
            "w-full text-left text-[13px] leading-relaxed transition hover:text-brand",
            !n.read && "font-medium",
          )}
        >
          {n.text}
        </button>
        <p className="mt-0.5 text-[11px] text-ink-3">{n.time} ago</p>
        {(n.actions?.length || !n.read || (n.type === "connection" && n.actor && !n.read)) && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            {alreadyConnected && (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2.5 py-1 text-[11.5px] font-bold text-success">
                <Check className="size-3.5" /> Connected
              </span>
            )}
            {n.actions?.map((a) => {
              const am = ACTION_META[a];
              if (!am) return null;
              if (a === "decline") return null;
              // Don't offer "Accept" for a connection that already exists.
              if (a === "connect" && alreadyConnected) return null;
              return (
                <button key={a} type="button" onClick={() => run(a)} className={btn(am.variant, "sm")}>
                  {am.label}
                </button>
              );
            })}
            {n.type === "connection" && n.actor && n.actions?.includes("connect") && !n.read && !alreadyConnected ? (
              <button
                type="button"
                onClick={() => declineConnectionRequest(n.id, n.actor!)}
                className={btn("outline", "sm")}
              >
                Decline
              </button>
            ) : null}
            {dest && dest !== "/notifications" && !n.actions?.includes("view") ? (
              <button type="button" onClick={() => openNotice(dest)} className={btn("soft", "sm")}>
                Open
              </button>
            ) : null}
            {!n.read && (
              <button type="button" onClick={() => snoozeNotice(n.id)} className={btn("ghost", "sm")}>
                <Clock className="size-3.5" /> Mark read
              </button>
            )}
          </div>
        )}
      </div>
      <div className="flex shrink-0 flex-col items-center gap-2">
        {!n.read && <span className="mt-1 size-2 rounded-full bg-brand" aria-label="Unread" />}
        <button
          type="button"
          onClick={() => dismissNotice(n.id)}
          aria-label="Remove notification"
          title="Remove permanently"
          className="icon-btn-sm size-8 text-ink-3"
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}

function NoticeList({ items }: { items: Notice[] }) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="You're all caught up"
        description="Connection requests, marketplace activity and system alerts appear here. Tapping one opens it and clears it from this list. Alerts auto-delete after 15 days."
      />
    );
  }
  return (
    <div className="card divide-y divide-line overflow-hidden">
      {items.map((n) => (
        <NoticeRow key={n.id} n={n} />
      ))}
    </div>
  );
}

export function NotificationsScreen() {
  const all = useStore((s) => s.notifications);
  const live = useStore((s) => s.live);
  const surfaces = useSurfaces();
  const notifications = useMemo(
    () => all.filter((n) => noticeLeadsSomewhere(n, surfaces)),
    [all, surfaces],
  );
  const unread = notifications.filter((n) => !n.read).length;
  /**
   * "Mark all read" answers to every notice, not just the listed ones.
   *
   * The badges now hide what the inbox hides, so the two agree — but a row that
   * is filtered out is still unread in the store, and `markAllNoticesRead`
   * clears the lot. Guarding the button on the visible count would mean that
   * with, say, only product notices unread and Products switched off, the
   * button never appears and those rows stay unread forever. Nobody can act on
   * them, so marking them read is the honest end state.
   */
  const unreadAll = all.filter((n) => !n.read).length;

  const has = (n: Notice, ...types: NoticeType[]) => types.includes(n.type);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="page-title text-xl">Notifications</h1>
          <p className="page-sub">
            {live
              ? "Tap to open — that clears it. Alerts older than 15 days are removed automatically."
              : "Connecting to live alerts…"}
          </p>
        </div>
        {unreadAll > 0 && (
          <button type="button" onClick={markAllNoticesRead} className={btn("soft", "sm", "shrink-0")}>
            <CheckCheck className="size-3.5" /> Mark all read
          </button>
        )}
      </div>

      <Tabs
        items={[
          { id: "all", label: "All", badge: unread || undefined, content: <NoticeList items={notifications} /> },
          {
            id: "unread",
            label: "Unread",
            content: <NoticeList items={notifications.filter((n) => !n.read)} />,
          },
          {
            id: "business",
            label: "Business",
            content: (
              <NoticeList items={notifications.filter((n) => has(n, "business", "connection"))} />
            ),
          },
          {
            id: "marketplace",
            label: "Marketplace",
            content: <NoticeList items={notifications.filter((n) => has(n, "marketplace"))} />,
          },
          {
            id: "ai",
            label: "AI",
            content: <NoticeList items={notifications.filter((n) => has(n, "ai"))} />,
          },
          {
            id: "security",
            label: "Security",
            content: (
              <NoticeList
                items={notifications.filter((n) => has(n, "security", "payment", "system"))}
              />
            ),
          },
        ]}
      />
    </div>
  );
}
