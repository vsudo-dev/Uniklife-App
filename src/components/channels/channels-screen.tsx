"use client";

/**
 * Channels — one place for every room, out of the inbox.
 *
 * WHY THIS IS NOT THE INBOX
 *
 * A room and a direct message are different kinds of attention. A DM is a
 * person waiting for you; a channel is something to catch up on. Mixed into one
 * list, the channel with forty unread posts buries the one message that was
 * actually for you, and the inbox stops being a list of things to answer.
 *
 * So Messages is now direct messages only, and everything with a `kind` of
 * group or channel lives here. Community rooms were already hidden from the
 * inbox — they were readable only on the community's own page, which meant a
 * member had to remember which community a conversation belonged to in order
 * to find it again. Here they are simply listed with everything else.
 *
 * WHAT IT IS MADE OF
 *
 * Almost nothing new. The rail lists what `browse_rooms()` returns; the pane is
 * `ChatThread`, the same component the inbox and the community page use, so
 * history, realtime, unread counts, images, replies and read receipts are the
 * ones the app already has. The only new behaviour is joining a room you found
 * rather than were added to, and the announcement banner above the thread.
 *
 * A room is shown with what it is — a group you talk in, or a channel you read
 * — and who it is for, because "UBM and above" is the answer to the question a
 * member asks when they cannot find a room a colleague mentioned.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  Compass,
  Hash,
  LayoutGrid,
  Loader2,
  Megaphone,
  MessageCircle,
  Pin,
  Search,
  Sparkles,
  Users,
} from "@/components/ui/icons";
import { ChatThread } from "@/components/messages/chat-thread";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { selectConversation, toast, useStore } from "@/lib/store";
import { useUrlParam } from "@/lib/url-state";
import { browseRooms, fetchPinned, joinRoom, type Room } from "@/lib/rooms";
import { describeAudience, journeyStage, JOURNEY_STAGES, type JourneyKey } from "@/lib/uniklife";
import { useMemberLevel } from "@/lib/use-member-level";
import { cn } from "@/lib/utils";

/** "#14406E" -> "#14406Ecc" — an alpha suffix on a hex colour, for the level
    gradients below. Every JOURNEY_STAGES colour is already a plain 6-digit
    hex, so this never needs to handle rgb()/named colours. */
function withAlpha(hex: string, alpha: string) {
  return `${hex}${alpha}`;
}

/**
 * The full main column, not a card in the middle of one.
 *
 * Same measurements as the inbox: the top bar's height comes from --topbar-h so
 * a change there cannot leave this page scrolled by a few pixels, and the phone
 * also clears the fixed bottom tab bar. Wrapped in the standard centred column
 * this read as a widget embedded in a page rather than as the page itself.
 */
const SHELL = cn(
  "flex w-full overflow-hidden",
  "h-[calc(100dvh-var(--topbar-h,3.5rem)-4.5rem-env(safe-area-inset-bottom,0px))]",
  "lg:h-[calc(100dvh-var(--topbar-h,5rem))]",
);

type Scope = "all" | "group" | "channel" | "discover";

const SCOPES: { id: Scope; label: string; icon: typeof LayoutGrid }[] = [
  { id: "all", label: "All", icon: LayoutGrid },
  { id: "group", label: "Groups", icon: Users },
  { id: "channel", label: "Channels", icon: Megaphone },
  { id: "discover", label: "Discover", icon: Compass },
];

export function ChannelsScreen() {
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope>("all");
  const [query, setQuery] = useState("");
  const [joining, setJoining] = useState<string | null>(null);
  const threads = useStore((st) => st.threads);
  const convState = useStore((st) => st.conv);
  const myLevel = useMemberLevel();

  /* Which room you are reading is where you are: a link to a room opens it, and
     a reload keeps you there. Same rule as the community page. */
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

  /* Opening a room is one action in the store — load history, mark read, open
     realtime — and it is the same one the inbox uses. */
  useEffect(() => {
    if (!activeId) return;
    const room = rooms?.find((r) => r.id === activeId);
    if (room?.isMember) selectConversation(activeId);
  }, [activeId, rooms]);

  const mine = useMemo(() => (rooms ?? []).filter((r) => r.isMember), [rooms]);
  const open = useMemo(() => (rooms ?? []).filter((r) => !r.isMember), [rooms]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const base =
      scope === "discover" ? open : scope === "all" ? mine : mine.filter((r) => r.kind === scope);
    if (!q) return base;
    return base.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        (r.description ?? "").toLowerCase().includes(q) ||
        (r.programme ?? "").includes(q),
    );
  }, [scope, query, mine, open]);

  /* One block per member level, in journey order — the mobile app's own
     Channels screen groups the same ten rooms this way (a cohort group and
     an announcements channel per level), and a flat list of near-identical
     rows was throwing that structure away here. Rooms with no level (none
     today, but the type allows it) fall into a final "More rooms" block. */
  const blocks = useMemo(() => {
    const byLevel = new Map<string, Room[]>();
    for (const r of shown) {
      const k = r.programme ?? "other";
      byLevel.set(k, [...(byLevel.get(k) ?? []), r]);
    }
    const ordered = JOURNEY_STAGES.filter((st) => byLevel.has(st.key)).map((st) => ({
      key: st.key as string,
      code: st.code,
      color: st.color,
      rooms: (byLevel.get(st.key) ?? []).sort(
        (a, b) => (a.kind === "channel" ? -1 : 1) - (b.kind === "channel" ? -1 : 1),
      ),
    }));
    if (byLevel.has("other")) {
      ordered.push({ key: "other", code: "More rooms", color: "#2563EB", rooms: byLevel.get("other") ?? [] });
    }
    return ordered;
  }, [shown]);

  /**
   * Open something on arrival — once, and only on a wide screen.
   *
   * Once, because this used to re-run whenever the list reloaded, which put the
   * first room back the moment someone tapped Back out of one. Wide only,
   * because on a phone the thread covers the list: landing straight inside a
   * room means never seeing what else there is.
   *
   * Only ever a room this member is in. Auto-opening one from Discover would
   * mark a room read that they have not chosen to join.
   */
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current || !mine.length) return;
    opened.current = true;
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 1023px)").matches) return;
    setActiveId((current) => (current && rooms?.some((r) => r.id === current) ? current : mine[0].id));
  }, [mine, rooms]);

  const active = useMemo(
    () => rooms?.find((r) => r.id === activeId) ?? null,
    [rooms, activeId],
  );

  async function join(room: Room) {
    setJoining(room.id);
    const { error } = await joinRoom(room.id);
    setJoining(null);
    if (error) return toast(error, "danger");
    toast(`Joined ${room.title}`, "success");
    await load();
    setActiveId(room.id);
    writeRoomUrl(room.id);
  }

  if (rooms === null) {
    return (
      <div className={cn(SHELL, "gap-0")}>
        <div className="hidden w-[min(340px,34%)] shrink-0 flex-col gap-2 border-r border-line/40 p-3 lg:flex">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-8 w-full" />
          <Skeleton className="min-h-0 flex-1" />
        </div>
        <Skeleton className="min-h-0 flex-1 rounded-none" />
      </div>
    );
  }

  /* On the phone the list and the thread are one column at a time, the way the
     inbox works: showing a 40%-wide rail beside a 60%-wide thread on a 390px
     screen gives neither enough room to be usable. */
  const showThread = !!active;

  return (
    <div className={SHELL}>
      <aside
        className={cn(
          "flex w-full min-w-0 flex-col gap-3.5 border-r border-line/40 bg-card-2/30 p-4",
          "lg:w-[min(360px,34%)] lg:max-w-[380px] lg:shrink-0",
          showThread ? "hidden lg:flex" : "flex",
        )}
      >
        <div className="flex items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-community to-brand text-white shadow-sm">
            <Sparkles className="size-5" />
          </span>
          <div className="min-w-0 pt-0.5">
            <h1 className="text-[18px] font-extrabold tracking-tight">Find your people</h1>
            <p className="text-[11.5px] leading-snug text-ink-3">
              A friendly cohort group and an announcements channel for every member level.
            </p>
          </div>
        </div>

        <label className="flex items-center gap-2 rounded-full border border-line/50 bg-card px-3.5 py-2.5 shadow-sm transition focus-within:border-brand/50 focus-within:ring-2 focus-within:ring-brand/15">
            <Search className="size-4 shrink-0 text-ink-3" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search a room, topic, or level…"
              className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-ink-3"
            />
          </label>

          <div className="no-scrollbar flex gap-1.5 overflow-x-auto">
            {SCOPES.map((sc) => {
              const count = sc.id === "discover" ? open.length : null;
              const Icon = sc.icon;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setScope(sc.id)}
                  className={cn(
                    "flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 text-[12px] font-semibold transition",
                    scope === sc.id
                      ? "bg-brand text-white shadow-sm"
                      : "bg-card text-ink-2 hover:bg-card-2 hover:text-ink",
                  )}
                >
                  <Icon className="size-3.5" />
                  {sc.label}
                  {count ? ` · ${count}` : ""}
                </button>
              );
            })}
          </div>

          <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-1 pb-1">
            {blocks.length === 0 ? (
              <div className="flex flex-col items-center gap-2 px-4 py-10 text-center">
                <span className="flex size-10 items-center justify-center rounded-2xl bg-community/10 text-community">
                  <Compass className="size-5" />
                </span>
                <p className="text-[12.5px] font-medium text-ink-2">
                  {scope === "discover"
                    ? "Nothing open to join right now."
                    : query
                      ? `No room matches "${query}".`
                      : "You're not in a room yet."}
                </p>
                <p className="max-w-[220px] text-[11.5px] text-ink-3">
                  {scope === "discover"
                    ? "Rooms show up here as soon as they're open to your member level."
                    : query
                      ? "Try a different word, or browse Discover instead."
                      : "Tap Discover below to find one that's open to you."}
                </p>
              </div>
            ) : (
              blocks.map((b) => (
                <div
                  key={b.key}
                  className="shrink-0 overflow-hidden rounded-3xl border border-line/60 bg-card shadow-sm transition hover:shadow-md"
                >
                  <div
                    className="relative flex items-center gap-2 overflow-hidden px-4 py-3.5"
                    style={{ background: `linear-gradient(135deg, ${b.color}, ${withAlpha(b.color, "bb")})` }}
                  >
                    <span
                      aria-hidden
                      className="absolute -top-8 -right-6 size-24 rounded-full bg-white/10"
                    />
                    <div className="relative min-w-0 flex-1">
                      <p className="text-[10px] font-extrabold tracking-wide text-white/75 uppercase">
                        {b.key === "other" ? "Rooms" : "Member level"}
                      </p>
                      <p className="truncate text-[15px] font-extrabold text-white">{b.code}</p>
                    </div>
                    {myLevel === (b.key as JourneyKey) ? (
                      <span className="relative shrink-0 rounded-full bg-white/20 px-2.5 py-1 text-[9.5px] font-extrabold tracking-wide text-white uppercase">
                        Your level
                      </span>
                    ) : null}
                  </div>
                  <div className="px-2.5">
                    {b.rooms.map((room, i) => (
                      <RoomRow
                        key={room.id}
                        room={room}
                        color={b.color}
                        active={room.id === activeId}
                        last={i === b.rooms.length - 1}
                        unread={convState[room.id]?.unread ?? 0}
                        busy={joining === room.id}
                        onOpen={() => {
                          setActiveId(room.id);
                          writeRoomUrl(room.id);
                        }}
                        onJoin={() => void join(room)}
                      />
                    ))}
                  </div>
                </div>
              ))
            )}
          </div>
      </aside>

      <section
        className={cn(
          "flex min-w-0 flex-1 flex-col overflow-hidden bg-card",
          showThread ? "flex" : "hidden lg:flex",
        )}
      >
        {active && active.isMember ? (
          <RoomPane
            room={active}
            messages={threads[active.id] ?? []}
            onBack={() => {
              setActiveId(null);
              writeRoomUrl("");
            }}
          />
        ) : active ? (
          <JoinPrompt room={active} busy={joining === active.id} onJoin={() => void join(active)} />
        ) : (
          <Empty
            blocks={blocks}
            myLevel={myLevel}
            joining={joining}
            onPick={(room) => {
              setActiveId(room.id);
              writeRoomUrl(room.id);
            }}
            onJoin={(room) => void join(room)}
          />
        )}
      </section>
    </div>
  );
}

/* --------------------------------- the rail -------------------------------- */

function RoomRow({
  room,
  color,
  active,
  last,
  unread,
  busy,
  onOpen,
  onJoin,
}: {
  room: Room;
  /** The room's level block colour — carries into the icon badge and the
      join pill, so a room reads as belonging to its block at a glance. */
  color: string;
  active: boolean;
  last: boolean;
  unread: number;
  busy: boolean;
  onOpen: () => void;
  onJoin: () => void;
}) {
  const Icon = room.kind === "channel" ? Megaphone : Hash;
  return (
    <div
      className={cn(
        "flex items-center gap-2.5 px-1 py-2.5 transition",
        !last && "border-b border-line/50",
        active ? "-mx-1 rounded-lg bg-brand/10 px-2" : "hover:-mx-1 hover:rounded-lg hover:bg-card-2 hover:px-2",
      )}
    >
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2.5 text-left">
        <span
          className="flex size-9 shrink-0 items-center justify-center rounded-xl"
          style={{ backgroundColor: withAlpha(color, "24") }}
        >
          <Icon className="size-4" style={{ color }} />
        </span>
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-[13px] font-bold", active && "text-brand")}>
            {room.title}
          </span>
          <span className="block truncate text-[10.5px] font-medium text-ink-3">
            {room.kind === "channel" ? "Announcements · read only" : "Group · everyone can post"}
            {room.audience.all === false ? ` · ${describeAudience(room.audience)}` : ""}
          </span>
        </span>
      </button>
      {room.isMember ? (
        unread > 0 ? (
          <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null
      ) : (
        <button
          type="button"
          onClick={onJoin}
          disabled={busy || !room.canJoin}
          className={cn(
            "shrink-0 rounded-full px-3 py-1.5 text-[11.5px] font-bold transition disabled:opacity-70",
            room.canJoin ? "text-white" : "bg-card-2 text-ink-3",
          )}
          style={room.canJoin ? { backgroundColor: color } : undefined}
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : room.canJoin ? "Join" : "Locked"}
        </button>
      )}
    </div>
  );
}

/* --------------------------------- the pane -------------------------------- */

function RoomPane({
  room,
  messages,
  onBack,
}: {
  room: Room;
  messages: unknown[];
  onBack: () => void;
}) {
  const [pinned, setPinned] = useState<{ id: string; text: string; at: string }[]>([]);

  useEffect(() => {
    let alive = true;
    void fetchPinned(room.id).then((p) => {
      if (alive) setPinned(p);
    });
    return () => {
      alive = false;
    };
  }, [room.id]);

  return (
    <>
      <div className="flex items-center gap-2.5 border-b border-line px-3 py-2.5">
        <button
          type="button"
          onClick={onBack}
          className="-ml-1 rounded-lg p-1 text-ink-3 hover:bg-card-2 hover:text-ink lg:hidden"
          aria-label="Back to channels"
        >
          <ChevronLeft className="size-5" />
        </button>
        <Avatar name={room.title} src={room.avatarUrl || undefined} size={30} shape="squircle" seed={room.id} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13.5px] font-extrabold">{room.title}</p>
          <p className="truncate text-[11px] text-ink-3">
            {room.programme ? `${journeyStage(room.programme)?.code} · ` : ""}
            {room.kind === "channel" ? "Channel" : "Group"} · {room.memberCount} member
            {room.memberCount === 1 ? "" : "s"} · {describeAudience(room.audience)}
            {room.description ? ` · ${room.description}` : ""}
          </p>
        </div>
      </div>

      {/* Pinned announcements sit above the thread rather than inside it: the
          point of pinning is that it does not scroll away with the chat. */}
      {pinned.length > 0 ? (
        <div className="space-y-1.5 border-b border-line bg-brand/[0.04] px-3 py-2">
          {pinned.map((p) => (
            <p key={p.id} className="flex gap-2 text-[12px] text-ink-2">
              <Pin className="mt-0.5 size-3.5 shrink-0 text-brand" />
              <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">{p.text}</span>
            </p>
          ))}
        </div>
      ) : null}

      {/* The thread owns the composer, including the "only admins can post"
          strip it shows in a channel — see chat-composer.tsx. */}
      <ChatThread
        convId={room.id}
        messages={messages as never}
        className="min-h-0 flex-1"
      />
    </>
  );
}

function JoinPrompt({ room, busy, onJoin }: { room: Room; busy: boolean; onJoin: () => void }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <Avatar name={room.title} src={room.avatarUrl || undefined} size={56} shape="squircle" seed={room.id} />
      <div>
        <p className="text-[15px] font-extrabold">{room.title}</p>
        <p className="mt-1 max-w-sm text-[13px] text-ink-3">
          {room.description ||
            (room.kind === "channel"
              ? "A channel — admins post, members read."
              : "A group — members talk here.")}
        </p>
        <p className="mt-1 text-[11.5px] text-ink-3">
          {room.memberCount} member{room.memberCount === 1 ? "" : "s"} ·{" "}
          {describeAudience(room.audience)}
        </p>
      </div>
      <button
        type="button"
        onClick={onJoin}
        disabled={busy || !room.canJoin}
        className={cn(btn("primary", "md"), "rounded-full px-5")}
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : room.canJoin ? `Say hi in ${room.title}` : "Locked for your level"}
      </button>
    </div>
  );
}

/**
 * The wide-screen landing state — what a desktop visitor sees before picking a
 * room. A centred icon and one line of text is fine on a phone, where the rail
 * is the whole screen a moment earlier, but on desktop it left the entire
 * right two-thirds of the page blank. This mirrors the rail's own level
 * blocks as a picker, so the empty state is a second way to get into a room
 * rather than dead space next to the real UI.
 */
function Empty({
  blocks,
  myLevel,
  joining,
  onPick,
  onJoin,
}: {
  blocks: { key: string; code: string; color: string; rooms: Room[] }[];
  myLevel: JourneyKey | null;
  joining: string | null;
  onPick: (room: Room) => void;
  onJoin: (room: Room) => void;
}) {
  const totalRooms = blocks.reduce((n, b) => n + b.rooms.length, 0);
  const totalMembers = blocks.reduce(
    (n, b) => n + b.rooms.reduce((m, r) => m + (r.isMember ? 1 : 0), 0),
    0,
  );

  return (
    <div className="flex flex-1 flex-col overflow-y-auto">
      <div
        className="relative shrink-0 overflow-hidden px-6 py-10 sm:px-10 sm:py-14"
        style={{ background: "linear-gradient(135deg, #14406E, #2563EB)" }}
      >
        <span aria-hidden className="absolute -top-16 -right-10 size-64 rounded-full bg-white/10" />
        <span aria-hidden className="absolute -bottom-20 left-1/3 size-72 rounded-full bg-white/5" />
        <div className="relative mx-auto flex max-w-2xl flex-col items-center gap-3 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-white/15 text-white">
            <MessageCircle className="size-6" />
          </span>
          <h2 className="text-[22px] font-extrabold tracking-tight text-white sm:text-[26px]">
            Every level has a place to talk
          </h2>
          <p className="max-w-md text-[13.5px] text-white/80">
            A cohort group and an announcements channel for each member level. Pick a room below, or
            find one on the left.
          </p>
          <div className="mt-1 flex items-center gap-4 text-[11.5px] font-semibold text-white/70">
            <span>{totalRooms} room{totalRooms === 1 ? "" : "s"}</span>
            <span className="size-1 rounded-full bg-white/40" />
            <span>You&apos;re in {totalMembers}</span>
          </div>
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl flex-1 px-6 py-8 sm:px-10">
        {blocks.length === 0 ? (
          <p className="py-10 text-center text-[13px] text-ink-3">
            No rooms are open to your member level yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            {blocks.map((b) => (
              <div key={b.key} className="overflow-hidden rounded-2xl border border-line/60 bg-card shadow-sm">
                <div className="flex items-center gap-2 px-4 py-3" style={{ backgroundColor: withAlpha(b.color, "14") }}>
                  <span className="size-2 rounded-full" style={{ backgroundColor: b.color }} />
                  <p className="truncate text-[13px] font-extrabold" style={{ color: b.color }}>
                    {b.code}
                  </p>
                  {myLevel === (b.key as JourneyKey) ? (
                    <span
                      className="ml-auto shrink-0 rounded-full px-2 py-0.5 text-[9px] font-extrabold tracking-wide uppercase"
                      style={{ backgroundColor: withAlpha(b.color, "22"), color: b.color }}
                    >
                      Your level
                    </span>
                  ) : null}
                </div>
                <div className="divide-y divide-line/50 px-4">
                  {b.rooms.map((room) => {
                    const Icon = room.kind === "channel" ? Megaphone : Hash;
                    return (
                      <div key={room.id} className="flex items-center gap-2.5 py-2.5">
                        <button
                          type="button"
                          onClick={() => (room.isMember ? onPick(room) : onJoin(room))}
                          className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                        >
                          <span
                            className="flex size-8 shrink-0 items-center justify-center rounded-lg"
                            style={{ backgroundColor: withAlpha(b.color, "20") }}
                          >
                            <Icon className="size-3.5" style={{ color: b.color }} />
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[12.5px] font-bold">{room.title}</span>
                        </button>
                        {room.isMember ? (
                          <button
                            type="button"
                            onClick={() => onPick(room)}
                            className="shrink-0 text-[11px] font-bold text-brand hover:underline"
                          >
                            Open
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onJoin(room)}
                            disabled={joining === room.id || !room.canJoin}
                            className={cn(
                              "shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-bold transition disabled:opacity-70",
                              room.canJoin ? "text-white" : "bg-card-2 text-ink-3",
                            )}
                            style={room.canJoin ? { backgroundColor: b.color } : undefined}
                          >
                            {joining === room.id ? (
                              <Loader2 className="size-3 animate-spin" />
                            ) : room.canJoin ? (
                              "Join"
                            ) : (
                              "Locked"
                            )}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
