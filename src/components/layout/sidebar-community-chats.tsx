"use client";

/**
 * The member's community chats, in the sidebar.
 *
 * WHY HERE
 *
 * Community conversation moved onto the community page and out of the inbox, so
 * the one place it could be reached from was the community itself — two or
 * three navigations from anywhere else in the app. A chat you have to go
 * looking for is a chat with no unread badge in your eyeline, and this is the
 * part of the platform that is supposed to feel live.
 *
 * WHAT IT COSTS: nothing new. Rooms are conversations, and the conversation
 * list is already hydrated app-wide at sign-in for the topbar's unread count.
 * This reads that cache — the same one the right rail reads — so the sidebar
 * adds no query to any page.
 *
 * WHY IT LINKS TO THE COMMUNITY AND NOT TO /messages
 *
 * Because that is where the chat now lives. The link carries `?tab=chat` and
 * the room id, which the community page understands, so one click lands in the
 * right room with the right pane open rather than on the community's overview.
 */

import { useEffect, useMemo, useState } from "react";
import { Hash, Megaphone } from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { useConvMetaVersion } from "@/components/messages/use-conv-meta";
import { getConvMeta } from "@/lib/chat";
import { supabase } from "@/lib/supabase/client";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { FastLink } from "./nav-progress";

/** Slug per community id, so a room can link to the page it belongs to. */
type SlugMap = Record<string, string>;

export function SidebarCommunityChats({ collapsed }: { collapsed: boolean }) {
  const convOrder = useStore((s) => s.convOrder);
  const conv = useStore((s) => s.conv);
  const authUser = useStore((s) => s.authUser);
  const [slugs, setSlugs] = useState<SlugMap>({});
  useConvMetaVersion();

  const rooms = useMemo(
    () =>
      convOrder
        .map((id) => ({ id, meta: getConvMeta(id) }))
        .filter((r) => !!r.meta?.communityId && (r.meta?.kind === "group" || r.meta?.kind === "channel"))
        /* Unread first — the reason to glance at this list at all — then by
           whatever the conversation loader's ordering already settled. */
        .sort((a, b) => (conv[b.id]?.unread ?? 0) - (conv[a.id]?.unread ?? 0))
        .slice(0, 6),
    [convOrder, conv],
  );

  /* One query for the slugs of the communities actually listed, not a join on
     every conversation the member has. Re-run only when the set changes. */
  const idsKey = rooms.map((r) => r.meta?.communityId).join(",");
  useEffect(() => {
    const ids = [...new Set(rooms.map((r) => r.meta?.communityId).filter(Boolean))] as string[];
    if (!supabase || !ids.length) return;
    let alive = true;
    void supabase
      .from("communities")
      .select("id, slug")
      .in("id", ids)
      .then(({ data }) => {
        if (!alive || !data) return;
        const next: SlugMap = {};
        for (const row of data) {
          const id = String((row as { id?: string }).id ?? "");
          const slug = String((row as { slug?: string }).slug ?? "");
          if (id && slug) next[id] = slug;
        }
        setSlugs(next);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsKey]);

  if (!authUser?.id || !rooms.length) return null;

  return (
    <div className={cn("mt-1 border-t border-line pt-2", collapsed ? "px-0" : "px-0.5")}>
      {!collapsed && (
        <p className="px-2 pb-1 text-[10.5px] font-bold tracking-wide text-ink-3 uppercase">
          Community chats
        </p>
      )}
      {rooms.map(({ id, meta }) => {
        const slug = meta?.communityId ? slugs[meta.communityId] : null;
        /* Without a slug the community page cannot be addressed yet — the row
           waits rather than linking somewhere wrong. */
        if (!slug) return null;
        const unread = conv[id]?.unread ?? 0;
        const Icon = meta?.kind === "channel" ? Megaphone : Hash;
        const title = meta?.title || "Community";
        return (
          <FastLink
            key={id}
            href={`/community/${slug}?tab=chat&room=${id}`}
            title={collapsed ? title : undefined}
            className={cn(
              "group flex items-center gap-2 rounded-xl py-1.5 transition hover:bg-card-2",
              collapsed ? "justify-center px-0" : "px-2",
            )}
          >
            <span className="relative shrink-0">
              <Avatar
                name={title}
                src={meta?.avatarUrl || undefined}
                size={collapsed ? 26 : 24}
                shape="squircle"
                seed={id}
              />
              {/* Collapsed, the badge is the only way the rail can say a room
                  has something waiting — the label that would have said so is
                  not rendered. */}
              {collapsed && unread > 0 ? (
                <span className="absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-brand ring-2 ring-bg" />
              ) : null}
            </span>
            {!collapsed && (
              <>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-semibold text-ink group-hover:text-brand">
                    {title}
                  </span>
                  <span className="flex items-center gap-1 text-[10.5px] text-ink-3">
                    <Icon className="size-3" />
                    {meta?.kind === "channel" ? "Channel" : "Group"}
                  </span>
                </span>
                {unread > 0 ? (
                  <span className="shrink-0 rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
                    {unread > 99 ? "99+" : unread}
                  </span>
                ) : null}
              </>
            )}
          </FastLink>
        );
      })}
    </div>
  );
}
