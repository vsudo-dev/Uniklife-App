"use client";

/**
 * The community's chat, beside the community.
 *
 * WHY IT IS A RAIL MODULE AND NOT A TAB
 *
 * A tab makes reading and talking mutually exclusive: you cannot see what
 * somebody posted while you answer it. In the products this is modelled on —
 * Slack, Telegram on desktop, Discord — the conversation is a COLUMN, always
 * there, and the content sits beside it. So on a community page the right rail
 * stops being four discovery cards and becomes the room, and the middle keeps
 * the posts, events and people.
 *
 * The Chat tab stays for narrow screens, where there is no rail at all and a
 * column is not an option.
 *
 * WHAT IT COSTS
 *
 * One query for the community's rooms, keyed on the slug in the path. Messages,
 * unread state and realtime come from the store's conversation layer, which is
 * already hydrated app-wide — the same source the inbox and the community tab
 * read, so a message shows in all three without a second subscription.
 */

import { useEffect, useMemo, useState } from "react";
import { usePathname } from "next/navigation";
import { MessageCircle } from "@/components/ui/icons";
import { ChatThread } from "@/components/messages/chat-thread";
import { Avatar } from "@/components/ui/avatar";
import { Skeleton } from "@/components/ui/skeleton";
import { supabase } from "@/lib/supabase/client";
import { selectConversation, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Room = {
  id: string;
  kind: "group" | "channel";
  title: string;
  postPolicy: string;
  avatarUrl: string | null;
};

const s = (v: unknown, fb = "") => (typeof v === "string" ? v : fb);

/** The slug in /community/<slug>, or null anywhere else. */
function communitySlugFrom(pathname: string | null): string | null {
  const m = (pathname || "").match(/^\/community\/([^/?#]+)/);
  return m ? decodeURIComponent(m[1]) : null;
}

export function CommunityChatRail() {
  const pathname = usePathname();
  const slug = communitySlugFrom(pathname);
  const [rooms, setRooms] = useState<Room[] | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const threads = useStore((st) => st.threads);
  const authUser = useStore((st) => st.authUser);

  useEffect(() => {
    if (!supabase || !slug || !authUser?.id) {
      setRooms(slug ? [] : null);
      return;
    }
    let alive = true;
    void (async () => {
      /* The path carries a slug; the conversation carries a community id. One
         hop to join them, and the community row is tiny. */
      const { data: community } = await supabase
        .from("communities")
        .select("id")
        .eq("slug", slug)
        .maybeSingle();
      const communityId = s((community as { id?: string } | null)?.id);
      if (!alive) return;
      if (!communityId) {
        setRooms([]);
        return;
      }
      const { data } = await supabase
        .from("conversations")
        .select("id, kind, title, avatar_url, post_policy")
        .eq("community_id", communityId)
        .in("kind", ["group", "channel"])
        .is("archived_at", null)
        .order("last_message_at", { ascending: false, nullsFirst: false });
      if (!alive) return;
      setRooms(
        (data ?? []).map((r) => ({
          id: s(r.id),
          kind: s(r.kind) === "channel" ? "channel" : "group",
          title: s(r.title, "Chat"),
          postPolicy: s(r.post_policy, "everyone"),
          avatarUrl: s(r.avatar_url) || null,
        })),
      );
    })();
    return () => {
      alive = false;
    };
  }, [slug, authUser?.id]);

  useEffect(() => {
    if (!rooms?.length) return;
    setActiveId((current) => (current && rooms.some((r) => r.id === current) ? current : rooms[0].id));
  }, [rooms]);

  useEffect(() => {
    if (activeId) selectConversation(activeId);
  }, [activeId]);

  const active = useMemo(() => rooms?.find((r) => r.id === activeId) ?? null, [rooms, activeId]);
  const messages = activeId ? (threads[activeId] ?? []) : [];

  if (!slug) return null;

  if (rooms === null) {
    return <Skeleton className="h-[60vh] w-full rounded-2xl" />;
  }

  /* Not a member — the rooms are simply not theirs yet. The page's own Join
     button sits a few centimetres away, so this says why and stops rather than
     growing a second one. */
  if (!rooms.length) {
    return (
      <div className="card flex flex-col items-center gap-2 p-6 text-center">
        <span className="flex size-10 items-center justify-center rounded-2xl bg-brand/10 text-brand">
          <MessageCircle className="size-5" />
        </span>
        <p className="text-[13px] font-bold">Members only</p>
        <p className="text-[12px] text-ink-3">Join this community to read and post in its chat.</p>
      </div>
    );
  }

  return (
    <div className="card flex h-[calc(100dvh-3.5rem-2.5rem)] flex-col overflow-hidden p-0">
      <div className="flex items-center gap-2.5 border-b border-line px-3 py-2.5">
        <Avatar
          name={active?.title ?? "Chat"}
          src={active?.avatarUrl || undefined}
          size={28}
          shape="squircle"
          seed={active?.id ?? "chat"}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-extrabold">{active?.title ?? "Chat"}</p>
          <p className="text-[11px] text-ink-3">
            {active?.kind === "channel" ? "Channel" : "Group"}
          </p>
        </div>
        {/* More than one room is rare today — one group per community — so the
            switch is a compact select rather than a rail of its own. */}
        {rooms.length > 1 ? (
          <select
            aria-label="Room"
            className="input h-7 max-w-[8rem] py-0 text-[11px]"
            value={activeId ?? ""}
            onChange={(e) => setActiveId(e.target.value)}
          >
            {rooms.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title}
              </option>
            ))}
          </select>
        ) : null}
      </div>

      {/* ChatThread brings its own composer, and its own explanation for a
          channel this member may not post in. Adding either here is how the
          screenshot ended up with two message fields. */}
      {activeId ? (
        <ChatThread convId={activeId} messages={messages} className={cn("min-h-0 flex-1")} />
      ) : null}
    </div>
  );
}
