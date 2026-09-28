"use client";

/**
 * Channels — one place for every room, out of the inbox.
 *
 * WHY THIS IS NOT THE INBOX
 *
 * A room and a direct message are different kinds of attention. A DM is a
 * person waiting for you; a channel is something to catch up on. Mixed into one
 * list, the channel with forty unread posts buries the one message that was
 * actually for you. So Messages is direct messages only, and everything with a
 * `kind` of group or channel lives here.
 *
 * LAYOUT (redesigned 2026-09-28)
 *
 * The pattern members already know from Slack, Discord and Telegram, desktop
 * and mobile web alike:
 *
 *   rail   — Joined | Discover, search, and collapsible sections per member
 *            level (yours first). One compact row per room: icon, name, the
 *            last message or what the room is for, time, unread badge.
 *   pane   — a clear header (name, type, members, who it is for, actions),
 *            pinned posts that do not scroll away, then the thread.
 *   info   — an About panel beside the thread on wide screens: what the room
 *            is, who may post, who it is for, member count, pinned posts.
 *   phone  — list and room one at a time, like the inbox.
 *
 * The previous version spent most of the rail on a coloured gradient header
 * per level and gave every row the same subtitle ("Announcements · read
 * only"), so rooms were hard to tell apart and nothing said what was new.
 *
 * WHAT IT IS MADE OF
 *
 * Nothing new underneath: `browse_rooms()` for the list, `ChatThread` for the
 * room (history, realtime, unread, replies, read receipts), `join_room()` for
 * joining, `fetchPinned()` for pinned posts.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronLeft,
  Compass,
  Hash,
  Info,
  Loader2,
  Lock,
  Megaphone,
  MessageCircle,
  Pin,
  Search,
  Users,
  X,
} from "@/components/ui/icons";
import { ChatThread } from "@/components/messages/chat-thread";
import { Skeleton } from "@/components/ui/skeleton";
import { selectConversation, toast, useStore } from "@/lib/store";
import { useUrlParam } from "@/lib/url-state";
import { browseRooms, fetchPinned, joinRoom, type Room } from "@/lib/rooms";
import { describeAudience, journeyStage, JOURNEY_STAGES, type JourneyKey } from "@/lib/uniklife";
import { useMemberLevel } from "@/lib/use-member-level";
import { cn } from "@/lib/utils";

/** "#14406E" + "24" -> "#14406E24". Every JOURNEY_STAGES colour is a 6-digit hex. */
const tint = (hex: string, alpha: string) => `${hex}${alpha}`;

/** Full main column — same measurements as the inbox. */
const SHELL = cn(
  "flex w-full overflow-hidden",
  "h-[calc(100dvh-var(--topbar-h,3.5rem)-4.5rem-env(safe-area-inset-bottom,0px))]",
  "lg:h-[calc(100dvh-var(--topbar-h,5rem))]",
);

type Tab = "joined" | "discover";

type Section = { key: string; code: string; color: string; mine: boolean; rooms: Room[] };

const fmtCount = (n: number) => n.toLocaleString("en-IN");

/** "now", "5m", "3h", "Tue", "12 Sep" — the rail's time column. */
function shortTime(iso: string | null): string {
  if (!iso) return "";
  const t = new Date(iso).getTime();
  if (!Number.isFinite(t)) return "";
  const s = (Date.now() - t) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  const d = new Date(t);
  if (s < 6 * 86400) return d.toLocaleDateString("en-IN", { weekday: "short" });
  return d.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
}

function roomColor(room: Room): string {
  return (room.programme && journeyStage(room.programme)?.color) || "#2563EB";
}

export function ChannelsScreen() {
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("joined");
  const [query, setQuery] = useState("");
  const [joining, setJoining] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [infoOpen, setInfoOpen] = useState(true);
  const threads = useStore((st) => st.threads);
  const convState = useStore((st) => st.conv);
  const myLevel = useMemberLevel();

  /* Which room you are reading is where you are: a link to a room opens it,
     and a reload keeps you there. */
  const writeRoomUrl = useUrlParam("room", (value) => {
    if (value) setActiveId(value);
  });

  const load = useCallback(async () => {
    const { data, error } = await browseRooms();
    if (error) {
      setRooms([]);
      return toast(error, "danger");
    }
    setRooms(data);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* Opening a room is one action in the store — history, mark read, realtime. */
  useEffect(() => {
    if (!activeId) return;
    const room = rooms?.find((r) => r.id === activeId);
    if (room?.isMember) selectConversation(activeId);
  }, [activeId, rooms]);

  const mine = useMemo(() => (rooms ?? []).filter((r) => r.isMember), [rooms]);
  const open = useMemo(() => (rooms ?? []).filter((r) => !r.isMember), [rooms]);

  const sections = useMemo<Section[]>(() => {
    const q = query.trim().toLowerCase();
    const base = tab === "discover" ? open : mine;
    const shown = q
      ? base.filter(
          (r) =>
            r.title.toLowerCase().includes(q) ||
            (r.description ?? "").toLowerCase().includes(q) ||
            (r.programme ?? "").includes(q),
        )
      : base;
    const byLevel = new Map<string, Room[]>();
    for (const r of shown) {
      const k = r.programme ?? "other";
      byLevel.set(k, [...(byLevel.get(k) ?? []), r]);
    }
    // Announcements first inside a level, then groups.
    const sortRooms = (list: Room[]) =>
      [...list].sort((a, b) => (a.kind === b.kind ? a.title.localeCompare(b.title) : a.kind === "channel" ? -1 : 1));
    const out: Section[] = JOURNEY_STAGES.filter((st) => byLevel.has(st.key)).map((st) => ({
      key: st.key,
      code: st.code,
      color: st.color,
      mine: myLevel === st.key,
      rooms: sortRooms(byLevel.get(st.key) ?? []),
    }));
    if (byLevel.has("other")) {
      out.push({ key: "other", code: "More rooms", color: "#2563EB", mine: false, rooms: sortRooms(byLevel.get("other") ?? []) });
    }
    // Your own level's rooms are the ones you came for: always on top.
    out.sort((a, b) => Number(b.mine) - Number(a.mine));
    return out;
  }, [tab, query, mine, open, myLevel]);

  /* Open something on arrival — once, wide screens only, and only a room you
     are in (auto-opening one from Discover would mark it read unasked). */
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !mine.length) return;
    opened.current = true;
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches) return;
    const first =
      mine.find((r) => r.programme === myLevel && r.kind === "channel") ??
      mine.find((r) => r.programme === myLevel) ??
      mine[0];
    setActiveId((current) => (current && rooms?.some((r) => r.id === current) ? current : first.id));
  }, [mine, rooms, myLevel]);

  const active = useMemo(() => rooms?.find((r) => r.id === activeId) ?? null, [rooms, activeId]);

  async function join(room: Room) {
    setJoining(room.id);
    const { error } = await joinRoom(room.id);
    setJoining(null);
    if (error) return toast(error, "danger");
    toast(`Joined ${room.title}`, "success");
    await load();
    setTab("joined");
    setActiveId(room.id);
    writeRoomUrl(room.id);
  }

  function openRoom(room: Room) {
    setActiveId(room.id);
    writeRoomUrl(room.id);
  }

  if (rooms === null) {
    return (
      <div className={SHELL}>
        <div className="hidden w-[320px] shrink-0 flex-col gap-2.5 border-r border-line/50 p-4 lg:flex">
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
          {Array.from({ length: 7 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </div>
        <Skeleton className="min-h-0 flex-1 rounded-none" />
      </div>
    );
  }

  const showThread = !!active;
  const unreadTotal = mine.reduce((n, r) => n + (convState[r.id]?.unread ?? 0), 0);

  return (
    <div className={SHELL}>
      {/* ------------------------------------------------------------ rail */}
      <aside
        className={cn(
          "flex w-full min-w-0 flex-col border-r border-line/50 bg-card",
          "lg:w-[320px] lg:shrink-0 xl:w-[340px]",
          showThread ? "hidden lg:flex" : "flex",
        )}
      >
        <div className="shrink-0 space-y-3 px-4 pt-4 pb-3">
          <div className="flex items-baseline justify-between">
            <h1 className="text-[20px] font-extrabold tracking-tight">Channels</h1>
            {unreadTotal > 0 ? (
              <span className="text-[11.5px] font-semibold text-brand">{unreadTotal} unread</span>
            ) : null}
          </div>

          <label className="flex items-center gap-2 rounded-xl border border-line/60 bg-card-2/60 px-3 py-2 transition focus-within:border-brand/50 focus-within:bg-card focus-within:ring-2 focus-within:ring-brand/15">
            <Search className="size-4 shrink-0 text-ink-3" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={tab === "discover" ? "Search rooms to join" : "Search your channels"}
              className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-ink-3"
            />
            {query ? (
              <button type="button" onClick={() => setQuery("")} aria-label="Clear search" className="text-ink-3 hover:text-ink">
                <X className="size-3.5" />
              </button>
            ) : null}
          </label>

          <div role="tablist" aria-label="Channel list" className="grid grid-cols-2 rounded-xl bg-card-2 p-1">
            {(
              [
                { id: "joined", label: "Joined", n: mine.length },
                { id: "discover", label: "Discover", n: open.length },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={cn(
                  "flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12.5px] font-semibold transition",
                  tab === t.id ? "bg-card text-ink shadow-sm" : "text-ink-3 hover:text-ink",
                )}
              >
                {t.label}
                <span className={cn("rounded-full px-1.5 text-[10.5px] tabular-nums", tab === t.id ? "bg-brand/10 text-brand" : "bg-line/60")}>
                  {t.n}
                </span>
              </button>
            ))}
          </div>
        </div>

        <nav aria-label="Rooms" className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {sections.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-12 text-center">
              <span className="flex size-10 items-center justify-center rounded-2xl bg-brand/10 text-brand">
                {tab === "discover" ? <Compass className="size-5" /> : <MessageCircle className="size-5" />}
              </span>
              <p className="text-[13px] font-semibold text-ink-2">
                {query
                  ? `Nothing matches “${query}”`
                  : tab === "discover"
                    ? "You're in every room open to you"
                    : "You haven't joined a room yet"}
              </p>
              {!query && tab === "joined" ? (
                <button type="button" onClick={() => setTab("discover")} className="text-[12px] font-semibold text-brand hover:underline">
                  Browse rooms to join
                </button>
              ) : null}
            </div>
          ) : (
            sections.map((sec) => {
              const isCollapsed = collapsed[sec.key] ?? false;
              const secUnread = sec.rooms.reduce((n, r) => n + (convState[r.id]?.unread ?? 0), 0);
              return (
                <section key={sec.key} className="mt-2 first:mt-0">
                  <button
                    type="button"
                    aria-expanded={!isCollapsed}
                    onClick={() => setCollapsed((c) => ({ ...c, [sec.key]: !isCollapsed }))}
                    className="group flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left hover:bg-card-2"
                  >
                    <ChevronDown className={cn("size-3.5 text-ink-3 transition-transform", isCollapsed && "-rotate-90")} />
                    <span className="size-2 rounded-full" style={{ backgroundColor: sec.color }} />
                    <span className="text-[11.5px] font-extrabold tracking-wide text-ink-2 uppercase">{sec.code}</span>
                    {sec.mine ? (
                      <span className="rounded-full px-1.5 py-px text-[9.5px] font-bold uppercase" style={{ backgroundColor: tint(sec.color, "1f"), color: sec.color }}>
                        Your level
                      </span>
                    ) : null}
                    {isCollapsed && secUnread > 0 ? (
                      <span className="ml-auto rounded-full bg-brand px-1.5 text-[10px] font-bold text-white tabular-nums">{secUnread}</span>
                    ) : (
                      <span className="ml-auto text-[10.5px] text-ink-3 tabular-nums">{sec.rooms.length}</span>
                    )}
                  </button>
                  {!isCollapsed ? (
                    <ul className="mt-0.5 space-y-px">
                      {sec.rooms.map((room) => (
                        <RoomRow
                          key={room.id}
                          room={room}
                          active={room.id === activeId}
                          unread={convState[room.id]?.unread ?? 0}
                          preview={convState[room.id]?.last || ""}
                          busy={joining === room.id}
                          onOpen={() => openRoom(room)}
                          onJoin={() => void join(room)}
                        />
                      ))}
                    </ul>
                  ) : null}
                </section>
              );
            })
          )}
        </nav>
      </aside>

      {/* ------------------------------------------------------------ pane */}
      <section className={cn("flex min-w-0 flex-1 overflow-hidden bg-bg", showThread ? "flex" : "hidden lg:flex")}>
        {active && active.isMember ? (
          <RoomPane
            room={active}
            messages={threads[active.id] ?? []}
            infoOpen={infoOpen}
            onToggleInfo={() => setInfoOpen((v) => !v)}
            onBack={() => {
              setActiveId(null);
              writeRoomUrl("");
            }}
          />
        ) : active ? (
          <JoinPrompt
            room={active}
            busy={joining === active.id}
            onJoin={() => void join(active)}
            onBack={() => {
              setActiveId(null);
              writeRoomUrl("");
            }}
          />
        ) : (
          <Welcome
            mineCount={mine.length}
            openCount={open.length}
            onDiscover={() => setTab("discover")}
          />
        )}
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ rail row */

function RoomRow({
  room,
  active,
  unread,
  preview,
  busy,
  onOpen,
  onJoin,
}: {
  room: Room;
  active: boolean;
  unread: number;
  preview: string;
  busy: boolean;
  onOpen: () => void;
  onJoin: () => void;
}) {
  const color = roomColor(room);
  const Icon = room.kind === "channel" ? Megaphone : Hash;
  const sub =
    preview ||
    room.description ||
    (room.kind === "channel" ? "Announcements from the team" : "Chat with your cohort");
  return (
    <li>
      <div
        className={cn(
          "group relative flex items-center gap-3 rounded-xl px-2.5 py-2 transition",
          active ? "bg-brand/10" : "hover:bg-card-2",
        )}
      >
        {active ? <span className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-brand" aria-hidden /> : null}
        <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 text-left">
          <span
            className="flex size-10 shrink-0 items-center justify-center rounded-xl"
            style={{ backgroundColor: tint(color, "1c"), color }}
          >
            <Icon className="size-[18px]" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <span className={cn("truncate text-[13.5px]", unread > 0 || active ? "font-bold text-ink" : "font-semibold text-ink")}>
                {room.title}
              </span>
              {room.kind === "channel" ? (
                <span className="shrink-0 rounded px-1 text-[9px] font-bold tracking-wide text-ink-3 uppercase ring-1 ring-line">Read</span>
              ) : null}
            </span>
            <span className={cn("block truncate text-[12px]", unread > 0 ? "font-medium text-ink-2" : "text-ink-3")}>{sub}</span>
          </span>
        </button>
        {room.isMember ? (
          <span className="flex shrink-0 flex-col items-end gap-1 self-stretch pt-0.5">
            <span className={cn("text-[10.5px] tabular-nums", unread > 0 ? "font-semibold text-brand" : "text-ink-3")}>
              {shortTime(room.lastMessageAt)}
            </span>
            {unread > 0 ? (
              <span className="min-w-[18px] rounded-full bg-brand px-1.5 text-center text-[10px] font-bold leading-[18px] text-white tabular-nums">
                {unread > 99 ? "99+" : unread}
              </span>
            ) : null}
          </span>
        ) : (
          <button
            type="button"
            onClick={onJoin}
            disabled={busy || !room.canJoin}
            className={cn(
              "shrink-0 rounded-lg px-2.5 py-1 text-[11.5px] font-bold transition disabled:opacity-60",
              room.canJoin ? "bg-brand text-white hover:bg-brand/90" : "bg-card-2 text-ink-3",
            )}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : room.canJoin ? "Join" : <Lock className="size-3.5" />}
          </button>
        )}
      </div>
    </li>
  );
}

/* ------------------------------------------------------------------ pane */

function RoomPane({
  room,
  messages,
  infoOpen,
  onToggleInfo,
  onBack,
}: {
  room: Room;
  messages: unknown[];
  infoOpen: boolean;
  onToggleInfo: () => void;
  onBack: () => void;
}) {
  const [pinned, setPinned] = useState<{ id: string; text: string; at: string }[]>([]);
  const [pinsOpen, setPinsOpen] = useState(false);
  const color = roomColor(room);
  const Icon = room.kind === "channel" ? Megaphone : Hash;
  const level = room.programme ? journeyStage(room.programme)?.code : null;

  useEffect(() => {
    let alive = true;
    setPinsOpen(false);
    void fetchPinned(room.id).then((p) => {
      if (alive) setPinned(p);
    });
    return () => {
      alive = false;
    };
  }, [room.id]);

  return (
    <>
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden bg-card">
        <header className="flex shrink-0 items-center gap-3 border-b border-line/60 px-4 py-3">
          <button
            type="button"
            onClick={onBack}
            className="-ml-1 rounded-lg p-1 text-ink-3 hover:bg-card-2 hover:text-ink lg:hidden"
            aria-label="Back to channels"
          >
            <ChevronLeft className="size-5" />
          </button>
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl" style={{ backgroundColor: tint(color, "1c"), color }}>
            <Icon className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-[15.5px] font-extrabold tracking-tight">{room.title}</h2>
              {level ? (
                <span className="shrink-0 rounded-full px-2 py-px text-[10px] font-bold" style={{ backgroundColor: tint(color, "1c"), color }}>
                  {level}
                </span>
              ) : null}
            </div>
            <p className="mt-0.5 flex items-center gap-1.5 truncate text-[12px] text-ink-3">
              <span>{room.kind === "channel" ? "Announcements" : "Group chat"}</span>
              <span aria-hidden>·</span>
              <Users className="size-3.5" />
              <span className="tabular-nums">{fmtCount(room.memberCount)}</span>
              <span className="hidden sm:inline" aria-hidden>·</span>
              <span className="hidden sm:inline">{describeAudience(room.audience)}</span>
            </p>
          </div>
          {pinned.length > 0 ? (
            <button
              type="button"
              onClick={() => setPinsOpen((v) => !v)}
              aria-pressed={pinsOpen}
              className={cn(
                "flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] font-semibold transition",
                pinsOpen ? "bg-brand/10 text-brand" : "text-ink-3 hover:bg-card-2 hover:text-ink",
              )}
              title="Pinned posts"
            >
              <Pin className="size-4" />
              <span className="tabular-nums">{pinned.length}</span>
            </button>
          ) : null}
          <button
            type="button"
            onClick={onToggleInfo}
            aria-pressed={infoOpen}
            className={cn(
              "hidden rounded-lg p-1.5 transition xl:inline-flex",
              infoOpen ? "bg-brand/10 text-brand" : "text-ink-3 hover:bg-card-2 hover:text-ink",
            )}
            title="About this room"
            aria-label="About this room"
          >
            <Info className="size-5" />
          </button>
        </header>

        {/* The newest pinned post always shows as a slim bar (it is why pins
            exist); the pin button expands the rest. */}
        {pinned.length > 0 ? (
          <div className="shrink-0 border-b border-line/60 bg-brand/[0.04]">
            {(pinsOpen ? pinned : pinned.slice(0, 1)).map((p) => (
              <p key={p.id} className="flex gap-2 px-4 py-2 text-[12.5px] text-ink-2">
                <Pin className="mt-0.5 size-3.5 shrink-0 text-brand" />
                <span className={cn("min-w-0 flex-1 break-words", pinsOpen ? "whitespace-pre-wrap" : "truncate")}>{p.text}</span>
              </p>
            ))}
          </div>
        ) : null}

        {/* The thread owns the composer, including the "only admins can post"
            strip in a channel — see chat-composer.tsx. */}
        <ChatThread convId={room.id} messages={messages as never} className="min-h-0 flex-1" />
      </div>

      {infoOpen ? <InfoPanel room={room} pinned={pinned} onClose={onToggleInfo} /> : null}
    </>
  );
}

/** About panel beside the thread on wide screens (xl+). */
function InfoPanel({
  room,
  pinned,
  onClose,
}: {
  room: Room;
  pinned: { id: string; text: string; at: string }[];
  onClose: () => void;
}) {
  const color = roomColor(room);
  const Icon = room.kind === "channel" ? Megaphone : Hash;
  const level = room.programme ? journeyStage(room.programme) : null;
  return (
    <aside className="hidden w-[300px] shrink-0 flex-col overflow-y-auto border-l border-line/60 bg-card xl:flex" aria-label="About this room">
      <div className="flex items-center justify-between px-4 pt-4">
        <p className="text-[12px] font-bold tracking-wide text-ink-3 uppercase">About</p>
        <button type="button" onClick={onClose} className="rounded-lg p-1 text-ink-3 hover:bg-card-2 hover:text-ink" aria-label="Close">
          <X className="size-4" />
        </button>
      </div>
      <div className="flex flex-col items-center gap-2 px-5 pt-4 pb-5 text-center">
        <span className="flex size-16 items-center justify-center rounded-2xl" style={{ backgroundColor: tint(color, "1c"), color }}>
          <Icon className="size-7" />
        </span>
        <p className="text-[16px] font-extrabold tracking-tight">{room.title}</p>
        <p className="text-[12.5px] leading-relaxed text-ink-3">
          {room.description ||
            (room.kind === "channel"
              ? "Official announcements. The team posts here; members read and react."
              : "Your cohort's group chat. Everyone in it can post.")}
        </p>
      </div>
      <dl className="mx-4 divide-y divide-line/60 rounded-xl border border-line/60 text-[12.5px]">
        <Fact label="Type" value={room.kind === "channel" ? "Announcements" : "Group chat"} />
        <Fact label="Who can post" value={room.postPolicy === "admins" || room.kind === "channel" ? "Admins only" : "Everyone"} />
        <Fact label="Open to" value={describeAudience(room.audience)} />
        {level ? <Fact label="Member level" value={level.code} dot={level.color} /> : null}
        <Fact label="Members" value={fmtCount(room.memberCount)} />
      </dl>
      {pinned.length > 0 ? (
        <div className="px-4 pt-5 pb-4">
          <p className="mb-2 flex items-center gap-1.5 text-[12px] font-bold tracking-wide text-ink-3 uppercase">
            <Pin className="size-3.5" /> Pinned
          </p>
          <ul className="space-y-2">
            {pinned.map((p) => (
              <li key={p.id} className="rounded-xl bg-card-2 px-3 py-2 text-[12.5px] whitespace-pre-wrap break-words text-ink-2">
                {p.text}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </aside>
  );
}

function Fact({ label, value, dot }: { label: string; value: string; dot?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-3 py-2.5">
      <dt className="text-ink-3">{label}</dt>
      <dd className="flex items-center gap-1.5 font-semibold text-ink tabular-nums">
        {dot ? <span className="size-2 rounded-full" style={{ backgroundColor: dot }} /> : null}
        {value}
      </dd>
    </div>
  );
}

function JoinPrompt({ room, busy, onJoin, onBack }: { room: Room; busy: boolean; onJoin: () => void; onBack: () => void }) {
  const color = roomColor(room);
  const Icon = room.kind === "channel" ? Megaphone : Hash;
  return (
    <div className="relative flex flex-1 flex-col items-center justify-center gap-4 bg-card p-8 text-center">
      <button
        type="button"
        onClick={onBack}
        className="absolute top-3 left-3 rounded-lg p-1 text-ink-3 hover:bg-card-2 hover:text-ink lg:hidden"
        aria-label="Back to channels"
      >
        <ChevronLeft className="size-5" />
      </button>
      <span className="flex size-16 items-center justify-center rounded-2xl" style={{ backgroundColor: tint(color, "1c"), color }}>
        <Icon className="size-7" />
      </span>
      <div>
        <p className="text-[18px] font-extrabold tracking-tight">{room.title}</p>
        <p className="mx-auto mt-1.5 max-w-sm text-[13px] leading-relaxed text-ink-3">
          {room.description ||
            (room.kind === "channel" ? "Announcements — the team posts, members read." : "A group chat — everyone in it can post.")}
        </p>
        <p className="mt-2 text-[12px] text-ink-3">
          <span className="tabular-nums">{fmtCount(room.memberCount)}</span> members · Open to {describeAudience(room.audience)}
        </p>
      </div>
      <button
        type="button"
        onClick={onJoin}
        disabled={busy || !room.canJoin}
        className={cn(
          "inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-[13.5px] font-bold transition disabled:opacity-60",
          room.canJoin ? "bg-brand text-white hover:bg-brand/90" : "bg-card-2 text-ink-3",
        )}
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : room.canJoin ? <Check className="size-4" /> : <Lock className="size-4" />}
        {room.canJoin ? `Join ${room.title}` : "Not open to your level yet"}
      </button>
    </div>
  );
}

/** Wide-screen state before a room is picked. Quiet, with one next step. */
function Welcome({ mineCount, openCount, onDiscover }: { mineCount: number; openCount: number; onDiscover: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-card p-10 text-center">
      <span className="flex size-14 items-center justify-center rounded-2xl bg-brand/10 text-brand">
        <MessageCircle className="size-7" />
      </span>
      <p className="text-[18px] font-extrabold tracking-tight">Pick a channel to start reading</p>
      <p className="max-w-sm text-[13px] leading-relaxed text-ink-3">
        Every member level has an announcements channel and a cohort group. You&apos;re in {mineCount}{" "}
        room{mineCount === 1 ? "" : "s"}.
      </p>
      {openCount > 0 ? (
        <button type="button" onClick={onDiscover} className="mt-1 inline-flex items-center gap-1.5 rounded-xl bg-brand/10 px-4 py-2 text-[13px] font-semibold text-brand hover:bg-brand/15">
          <Compass className="size-4" /> Discover {openCount} more
        </button>
      ) : null}
    </div>
  );
}
