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
  Hash,
  Loader2,
  Megaphone,
  MessageCircle,
  Pin,
  Search,
  Users,
} from "@/components/ui/icons";
import { ChatThread } from "@/components/messages/chat-thread";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { selectConversation, toast, useStore } from "@/lib/store";
import { useUrlParam } from "@/lib/url-state";
import { browseRooms, fetchPinned, joinRoom, type Room } from "@/lib/rooms";
import { describeAudience, journeyStage } from "@/lib/uniklife";
import { cn } from "@/lib/utils";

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

const SCOPES: { id: Scope; label: string }[] = [
  { id: "all", label: "All" },
  { id: "group", label: "Groups" },
  { id: "channel", label: "Channels" },
  { id: "discover", label: "Discover" },
];

export function ChannelsScreen() {
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [scope, setScope] = useState<Scope>("all");
  const [query, setQuery] = useState("");
  const [joining, setJoining] = useState<string | null>(null);
  const threads = useStore((st) => st.threads);
  const convState = useStore((st) => st.conv);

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
          "flex w-full min-w-0 flex-col gap-2 border-r border-line/40 p-3 lg:w-[min(340px,34%)] lg:max-w-[360px] lg:shrink-0",
          showThread ? "hidden lg:flex" : "flex",
        )}
      >
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 text-[17px] font-bold tracking-tight">
            <Users className="size-4.5 text-community" /> Channels
          </h1>
          <p className="text-[11.5px] text-ink-3">
            A cohort group and an announcements channel for each member level.
          </p>
        </div>

        <label className="flex items-center gap-2 rounded-xl bg-card-2 px-3 py-2">
            <Search className="size-4 shrink-0 text-ink-3" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Find a room…"
              className="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
            />
          </label>

          <div className="flex gap-1.5 overflow-x-auto">
            {SCOPES.map((sc) => {
              const count = sc.id === "discover" ? open.length : null;
              return (
                <button
                  key={sc.id}
                  type="button"
                  onClick={() => setScope(sc.id)}
                  className={cn(
                    "shrink-0 rounded-full px-3 py-1.5 text-[12px] font-semibold transition",
                    scope === sc.id ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:text-ink",
                  )}
                >
                  {sc.label}
                  {count ? ` · ${count}` : ""}
                </button>
              );
            })}
          </div>

          <div className="-mx-1 flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-1">
            {shown.length === 0 ? (
              <p className="px-2 py-8 text-center text-[12.5px] text-ink-3">
                {scope === "discover"
                  ? "Nothing open to join right now. Rooms appear here when they are open to your member level."
                  : query
                    ? `No room matches “${query}”.`
                    : "You are not in any room yet — try Discover."}
              </p>
            ) : (
              shown.map((room) => (
                <RoomRow
                  key={room.id}
                  room={room}
                  active={room.id === activeId}
                  unread={convState[room.id]?.unread ?? 0}
                  busy={joining === room.id}
                  onOpen={() => {
                    setActiveId(room.id);
                    writeRoomUrl(room.id);
                  }}
                  onJoin={() => void join(room)}
                />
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
          <Empty />
        )}
      </section>
    </div>
  );
}

/* --------------------------------- the rail -------------------------------- */

function RoomRow({
  room,
  active,
  unread,
  busy,
  onOpen,
  onJoin,
}: {
  room: Room;
  active: boolean;
  unread: number;
  busy: boolean;
  onOpen: () => void;
  onJoin: () => void;
}) {
  const Icon = room.kind === "channel" ? Megaphone : Hash;
  return (
    <div
      className={cn(
        "flex items-center gap-2 rounded-xl px-2.5 py-2 transition",
        active ? "bg-brand/10" : "hover:bg-card-2",
      )}
    >
      <button type="button" onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <Avatar name={room.title} src={room.avatarUrl || undefined} size={28} shape="squircle" seed={room.id} />
        <span className="min-w-0 flex-1">
          <span className={cn("block truncate text-[12.5px] font-bold", active && "text-brand")}>
            {room.title}
          </span>
          <span className="flex items-center gap-1 truncate text-[10.5px] text-ink-3">
            <Icon className="size-3 shrink-0" />
            {room.kind === "channel" ? "Channel" : "Group"}
            {room.programme ? ` · ${journeyStage(room.programme)?.code ?? ""}` : ""}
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
          className={btn("ghost", "sm")}
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : "Join"}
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
      <button type="button" onClick={onJoin} disabled={busy || !room.canJoin} className={btn("primary", "md")}>
        {busy ? <Loader2 className="size-4 animate-spin" /> : `Join ${room.kind}`}
      </button>
    </div>
  );
}

function Empty() {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
      <span className="flex size-12 items-center justify-center rounded-2xl bg-community/10 text-community">
        <MessageCircle className="size-6" />
      </span>
      <div>
        <p className="text-[15px] font-extrabold">Nothing open yet</p>
        <p className="mt-1 max-w-sm text-[13px] text-ink-3">
          Pick a room on the left, or look in Discover for the ones open to your member level.
        </p>
      </div>
    </div>
  );
}
