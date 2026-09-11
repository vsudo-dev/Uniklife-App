"use client";

/**
 * A community's conversation, in the community.
 *
 * WHAT THIS REPLACES
 *
 * Two half-features. `community_channels` + `community_messages` was a text-only
 * stub with no unread state, no images, no realtime and no membership of its
 * own — 60 channels, all called "general", and two messages ever sent. Beside
 * it sat Discussions, a second place to say something, with its own threading
 * model and its own empty state. Neither was a place anyone talked.
 *
 * Migration 0175 already moved the substance: a community's chat IS a
 * conversation, with `community_id` on it, and membership mirrored from
 * `community_members` by trigger in both directions. So this screen is not a
 * new chat implementation — it is the chat the app already has, pointed at the
 * rooms that belong to this community. Images, voice notes, replies, unread
 * counts, read receipts, realtime and now reactions come with it, because they
 * are properties of that spine rather than of the screen.
 *
 * GROUPS AND CHANNELS ARE THE SAME THING WITH ONE COLUMN CHANGED
 *
 * `post_policy` decides who may post, and `can_post_in_conversation()` enforces
 * it in the database. A group is a room where anyone may speak; a channel is one
 * where only admins may. The rail labels which is which, and the composer
 * explains itself when it is not there — a missing composer with no explanation
 * reads as something broken.
 */

import { useEffect, useMemo, useState } from "react";
import { Hash, Lock, Megaphone, MessageCircle } from "@/components/ui/icons";
import { ChatThread } from "@/components/messages/chat-thread";
import { ChatComposer } from "@/components/messages/chat-composer";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/lib/supabase/client";
import { selectConversation, useStore } from "@/lib/store";
import { useUrlParam } from "@/lib/url-state";
import { cn } from "@/lib/utils";

type Room = {
  id: string;
  kind: "group" | "channel";
  title: string;
  description: string | null;
  avatarUrl: string | null;
  /** "everyone" or "admins" — the one column that separates a group from a channel. */
  postPolicy: string;
  lastMessageAt: string | null;
};

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);

export function CommunityChat({
  communityId,
  communityName,
  isMember,
  onJoin,
}: {
  communityId: string;
  communityName: string;
  isMember: boolean;
  onJoin: () => void;
}) {
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const threads = useStore((st) => st.threads);
  const convState = useStore((st) => st.conv);

  /* Which room you are reading is part of where you are: a link to a community
     can point at one of its channels, and a reload keeps you there. */
  const writeRoomUrl = useUrlParam("room", (value) => {
    if (value) setActiveId(value);
  });

  useEffect(() => {
    if (!supabase || !communityId) {
      setRooms([]);
      return;
    }
    let alive = true;
    void (async () => {
      /* RLS does the access check: a member was added to these rooms by the
         0175 trigger when they joined, and someone who has not joined sees an
         empty list rather than a locked door they cannot open. */
      const { data } = await supabase
        .from("conversations")
        .select("id, kind, title, description, avatar_url, post_policy, last_message_at")
        .eq("community_id", communityId)
        .in("kind", ["group", "channel"])
        .is("archived_at", null)
        .order("kind", { ascending: true })
        .order("last_message_at", { ascending: false, nullsFirst: false });
      if (!alive) return;
      const list: Room[] = (data ?? []).map((r) => ({
        id: s(r.id),
        kind: s(r.kind) === "channel" ? "channel" : "group",
        title: s(r.title, communityName),
        description: s(r.description) || null,
        avatarUrl: s(r.avatar_url) || null,
        postPolicy: s(r.post_policy, "everyone"),
        lastMessageAt: s(r.last_message_at) || null,
      }));
      setRooms(list);
    })();
    return () => {
      alive = false;
    };
  }, [communityId, communityName]);

  /* Open something: the room named by the URL if it is really here, else the
     busiest one. A URL naming a room this community does not have is ignored
     rather than left showing an empty pane. */
  useEffect(() => {
    if (!rooms?.length) return;
    setActiveId((current) => {
      if (current && rooms.some((r) => r.id === current)) return current;
      return rooms[0].id;
    });
  }, [rooms]);

  /* Loading the history, marking it read and opening realtime are all one
     action in the store — the same one the inbox uses. */
  useEffect(() => {
    if (!activeId) return;
    selectConversation(activeId);
  }, [activeId]);

  const active = useMemo(
    () => rooms?.find((r) => r.id === activeId) ?? null,
    [rooms, activeId],
  );
  const messages = activeId ? (threads[activeId] ?? []) : [];

  if (rooms === null) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  /* Not a member: the rooms are simply not theirs yet. Said plainly, with the
     one action that changes it — rather than an empty chat that looks broken. */
  if (!rooms.length) {
    return (
      <div className="card flex flex-col items-center gap-3 p-8 text-center">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-brand/10 text-brand">
          <MessageCircle className="size-6" />
        </span>
        <div>
          <p className="text-[15px] font-extrabold">
            {isMember ? "No rooms yet" : `Join ${communityName} to see the conversation`}
          </p>
          <p className="mt-1 text-[13px] text-ink-3">
            {isMember
              ? "An admin can add channels for announcements and topics."
              : "Members talk here — chat, photos and announcements, all in one place."}
          </p>
        </div>
        {!isMember ? (
          <button type="button" onClick={onJoin} className={btn("primary", "md")}>
            Join community
          </button>
        ) : null}
      </div>
    );
  }

  const canPost = !active || active.postPolicy !== "admins";

  return (
    <div className="flex min-h-[32rem] flex-col gap-2 lg:h-[36rem] lg:flex-row">
      {/* The rail earns its place only when there is a choice to make. */}
      {rooms.length > 1 ? (
        <div className="flex gap-1.5 overflow-x-auto lg:w-56 lg:shrink-0 lg:flex-col lg:overflow-y-auto">
          {rooms.map((room) => {
            const on = room.id === activeId;
            const unread = convState[room.id]?.unread ?? 0;
            const Icon = room.kind === "channel" ? Megaphone : Hash;
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => {
                  setActiveId(room.id);
                  writeRoomUrl(room.id);
                }}
                className={cn(
                  "flex shrink-0 items-center gap-2 rounded-xl px-2.5 py-2 text-left transition",
                  on ? "bg-brand/10 text-brand" : "text-ink-2 hover:bg-card-2",
                )}
              >
                <Avatar
                  name={room.title}
                  src={room.avatarUrl || undefined}
                  size={26}
                  shape="squircle"
                  seed={room.id}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-bold">{room.title}</span>
                  <span className="flex items-center gap-1 text-[10.5px] text-ink-3">
                    <Icon className="size-3" />
                    {room.kind === "channel" ? "Channel" : "Group"}
                  </span>
                </span>
                {unread > 0 ? (
                  <span className="rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      ) : null}

      <div className="card flex min-h-0 flex-1 flex-col overflow-hidden p-0">
        {active ? (
          <>
            <div className="flex items-center gap-2.5 border-b border-line px-3 py-2.5">
              <Avatar
                name={active.title}
                src={active.avatarUrl || undefined}
                size={30}
                shape="squircle"
                seed={active.id}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-extrabold">{active.title}</p>
                <p className="truncate text-[11px] text-ink-3">
                  {active.kind === "channel" ? "Channel" : "Group"}
                  {active.description ? ` · ${active.description}` : ""}
                </p>
              </div>
            </div>

            <ChatThread convId={active.id} messages={messages} className="min-h-0 flex-1" />

            {canPost ? (
              <ChatComposer convId={active.id} />
            ) : (
              /* A channel with no composer and no explanation looks broken. The
                 database is the authority here (can_post_in_conversation); this
                 only says out loud what it already decided. */
              <p className="flex items-center justify-center gap-1.5 border-t border-line px-3 py-3 text-[12px] text-ink-3">
                <Lock className="size-3.5" />
                Only admins can post in this channel
              </p>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
