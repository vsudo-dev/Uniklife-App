"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  CalendarPlus,
  CheckCircle2,
  ChevronDown,
  Crown,
  Hash,
  Link2,
  Lock,
  LogOut,
  MapPin,
  MessageSquare,
  MessagesSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  Plus,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Chip } from "@/components/ui/badge";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Field, Modal } from "@/components/ui/modal";
import { PhotoSlot } from "@/components/media/photo-slot";
import { Tabs } from "@/components/ui/tabs";
import { EventCard } from "@/components/events/event-card";
import { PostCard } from "@/components/feed/post-card";
import { ShareSheet } from "@/components/feed/share-sheet";
import { confirmDialog } from "@/lib/confirm";
import {
  addCommunityMember,
  communityInviteUrl,
  createDiscussion,
  ensureGeneralChannel,
  listChannelMessages,
  listChannels,
  listDiscussionReplies,
  listDiscussions,
  deleteChannelMessage,
  deleteDiscussion,
  deleteDiscussionReply,
  postDiscussionReply,
  relTime,
  removeCommunityMember,
  searchProfiles,
  sendChannelMessage,
  setCommunityMemberRole,
  type CommunityChannel,
  type CommunityChatMessage,
  type CommunityDiscussion,
  type DiscussionReply,
  type ProfileHit,
} from "@/lib/community-ops";
import { OfficialBadge } from "@/components/communities/official-badge";
import { eventPath } from "@/lib/events";
import type { Community, EventItem } from "@/lib/mock";
import { communityPathSlug, slugify } from "@/lib/entities";
import { supabase } from "@/lib/supabase/client";
import {
  deleteCommunity,
  openComposer,
  startChatWith,
  toast,
  toggleEntityBookmark,
  toggleJoin,
  updateCommunity,
  useStore,
  type FeedPost,
} from "@/lib/store";
import { cn } from "@/lib/utils";

type MemberRow = {
  userId: string;
  role: string;
  badge?: string;
  name: string;
  roleLabel?: string;
  company?: string;
  city?: string;
  avatarUrl?: string;
};

export function CommunityProfile({ community: initial }: { community: Community }) {
  const router = useRouter();
  const authUser = useStore((s) => s.authUser);
  const storeCommunity = useStore((s) =>
    s.communities.find(
      (c) =>
        c.id === initial.id ||
        c.slug === initial.slug ||
        communityPathSlug(c) === communityPathSlug(initial),
    ),
  );
  const community = storeCommunity ?? initial;

  const joined = useStore((s) => !!s.joined[community.id]);
  const bookKey = `community:${community.id}`;
  const bookmarked = useStore((s) => !!s.bookmarks[bookKey]);
  const posts = useStore((s) => s.posts);

  const [share, setShare] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(true);

  const isUuid = /^[0-9a-f-]{36}$/i.test(community.id);
  /** Events posted into this community (community-scoped events). */
  const allEvents = useStore((s) => s.events);
  const communityEvents = useMemo(
    () => allEvents.filter((e) => e.communityId === community.id),
    [allEvents, community.id],
  );
  const isMember = joined || members.some((m) => m.userId === authUser?.id);
  const isOwner =
    !!authUser?.id &&
    (!!community.ownerId
      ? community.ownerId === authUser.id
      : members.some((m) => m.userId === authUser.id && (m.role === "owner" || m.role === "admin")));
  const canManage = isOwner || members.some((m) => m.userId === authUser?.id && ["owner", "admin", "moderator"].includes(m.role));

  const loadMembers = useCallback(async () => {
    if (!supabase || !isUuid) {
      setMembers([]);
      setLoadingMembers(false);
      return;
    }
    setLoadingMembers(true);
    const plain = await supabase
      .from("community_members")
      .select("user_id, role, badge")
      .eq("community_id", community.id);
    if (!plain.data?.length) {
      setMembers([]);
      setLoadingMembers(false);
      return;
    }
    const ids = plain.data.map((r) => String((r as { user_id: string }).user_id));
    const { data: profiles } = await supabase
      .from("profiles")
      .select("id, name, role, company, city, avatar_url")
      .in("id", ids);
    const byId = new Map((profiles ?? []).map((p) => [String((p as { id: string }).id), p as Record<string, unknown>]));
    setMembers(
      plain.data.map((r) => {
        const row = r as { user_id: string; role: string; badge?: string };
        const p = byId.get(row.user_id) ?? {};
        return {
          userId: row.user_id,
          role: row.role,
          badge: row.badge,
          name: String(p.name ?? "Member"),
          roleLabel: p.role ? String(p.role) : undefined,
          company: p.company ? String(p.company) : undefined,
          city: p.city ? String(p.city) : undefined,
          avatarUrl: p.avatar_url ? String(p.avatar_url) : undefined,
        };
      }),
    );
    setLoadingMembers(false);
  }, [community.id, isUuid]);

  useEffect(() => {
    void loadMembers();
  }, [loadMembers]);

  useEffect(() => {
    const sb = supabase;
    if (!sb || !isUuid) return;
    const channel = sb
      .channel(`community-live-${community.id}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "communities", filter: `id=eq.${community.id}` },
        (payload) => {
          const r = payload.new as Record<string, unknown> | null;
          if (!r?.id) return;
          updateCommunity(
            community.id,
            {
              name: typeof r.name === "string" ? r.name : undefined,
              blurb: typeof r.blurb === "string" ? r.blurb : undefined,
              category: typeof r.category === "string" ? r.category : undefined,
              location: typeof r.location === "string" ? r.location : undefined,
              type: typeof r.type === "string" ? r.type : undefined,
              avatarUrl: r.avatar_url != null ? String(r.avatar_url || "") : undefined,
              coverUrl: r.cover_url != null ? String(r.cover_url || "") : undefined,
            },
            { silent: true },
          );
        },
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "community_members", filter: `community_id=eq.${community.id}` },
        () => {
          void loadMembers();
        },
      )
      .subscribe();
    return () => {
      void sb.removeChannel(channel);
    };
  }, [community.id, isUuid, loadMembers]);

  const membership = community.membership ?? "Public";
  const memberCount = members.length || Number(String(community.members).replace(/[^\d.]/g, "")) || 0;
  const participating = isMember || isOwner;
  const defaultBlurb =
    (community.type || "").toLowerCase() === "district" || community.district
      ? `A local business community for owners and professionals in ${community.district || community.location || community.name}. Ask practical questions, share trusted referrals, and stay close to local opportunities.`
      : `A place for people interested in ${community.category || community.name} to exchange practical advice, make useful connections, and learn from one another.`;

  const feed = useMemo(() => {
    const name = community.name.toLowerCase();
    return posts.filter(
      (p) =>
        p.text?.toLowerCase().includes(`posted in: ${name}`) ||
        p.text?.toLowerCase().includes(name),
    );
  }, [posts, community.name]);

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => router.push("/communities")}
        className="inline-flex items-center gap-1 text-xs font-semibold text-ink-2 transition hover:text-ink"
      >
        <ArrowLeft className="size-4" /> Communities
      </button>

      {/* Hero */}
      <div className="overflow-hidden rounded-2xl bg-card">
        <div className="relative h-40 sm:h-52">
          {community.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={community.coverUrl} alt="" className="absolute inset-0 size-full object-cover" />
          ) : (
            <div className={cn("absolute inset-0 bg-gradient-to-br", community.grad || "from-brand/80 to-ink")} />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/50 via-black/10 to-black/20" />
          {isOwner ? (
            <PhotoSlot
              slot="community_cover"
              url={community.coverUrl}
              mode="overlay"
              onChange={(url) => updateCommunity(community.id, { coverUrl: url ?? "" }, { silent: true })}
            />
          ) : null}
        </div>

        <div className="p-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="relative -mt-14">
              <Avatar
                name={community.name}
                src={community.avatarUrl}
                size={84}
                shape="squircle"
                className="ring-4 ring-card"
              />
              {isOwner ? (
                <PhotoSlot
                  slot="community_avatar"
                  url={community.avatarUrl}
                  mode="overlay"
                  onChange={(url) => updateCommunity(community.id, { avatarUrl: url ?? "" }, { silent: true })}
                />
              ) : null}
            </div>
            {/* Primary actions only — secondary live in ⋯ menu */}
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!participating ? (
                <button
                  type="button"
                  onClick={() => toggleJoin(community.id)}
                  className={btn("community", "md")}
                >
                  <UserPlus className="size-4" />
                  {membership === "Approval Required" ? "Request to join" : "Join community"}
                </button>
              ) : null}
              {canManage ? (
                <button type="button" className={btn("soft", "sm")} onClick={() => setAddOpen(true)}>
                  <UserPlus className="size-3.5" />
                  <span className="hidden sm:inline">Add members</span>
                  <span className="sm:hidden">Add</span>
                </button>
              ) : null}
              {participating ? (
                <button type="button" onClick={() => openComposer("update")} className={btn("primary", "sm")}>
                  <MessageSquare className="size-3.5" /> Post
                </button>
              ) : null}
              <div className="relative">
                <button
                  type="button"
                  className={btn("outline", "sm")}
                  aria-label="More actions"
                  aria-expanded={menuOpen}
                  onClick={() => setMenuOpen((v) => !v)}
                >
                  <MoreHorizontal className="size-3.5" />
                  <span className="hidden sm:inline">More</span>
                </button>
                {menuOpen ? (
                  <>
                    <button
                      type="button"
                      className="fixed inset-0 z-10 cursor-default"
                      aria-label="Close menu"
                      onClick={() => setMenuOpen(false)}
                    />
                    <div className="absolute right-0 z-20 mt-1.5 w-52 overflow-hidden rounded-xl border border-line bg-card py-1 shadow-lift">
                      {isOwner ? (
                        <button
                          type="button"
                          className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[12px] font-semibold hover:bg-card-2"
                          onClick={() => {
                            setMenuOpen(false);
                            setEditOpen(true);
                          }}
                        >
                          <Pencil className="size-3.5 text-ink-3" /> Edit community
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[12px] font-semibold hover:bg-card-2"
                        onClick={() => {
                          const url = communityInviteUrl(communityPathSlug(community));
                          void navigator.clipboard?.writeText(url);
                          toast("Invite link copied", "success");
                          setMenuOpen(false);
                        }}
                      >
                        <Link2 className="size-3.5 text-ink-3" /> Copy invite link
                      </button>
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[12px] font-semibold hover:bg-card-2"
                        onClick={() => {
                          setMenuOpen(false);
                          setShare(true);
                        }}
                      >
                        <Share2 className="size-3.5 text-ink-3" /> Share
                      </button>
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[12px] font-semibold hover:bg-card-2"
                        onClick={() => {
                          toggleEntityBookmark(bookKey);
                          setMenuOpen(false);
                        }}
                      >
                        <Bookmark className={cn("size-3.5 text-ink-3", bookmarked && "fill-current text-brand")} />
                        {bookmarked ? "Saved" : "Save"}
                      </button>
                      {isOwner ? (
                        <>
                          <div className="my-1 border-t border-line" />
                          <button
                            type="button"
                            className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-[12px] font-semibold text-danger hover:bg-danger/5"
                            onClick={() => {
                              setMenuOpen(false);
                              setDeleteOpen(true);
                            }}
                          >
                            <Trash2 className="size-3.5" /> Delete community
                          </button>
                        </>
                      ) : null}
                    </div>
                  </>
                ) : null}
              </div>
            </div>
          </div>

          <div className="mt-3">
            <h1 className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xl font-extrabold tracking-tight">
              {community.name}
              {/* Before the owner chip: whether the platform runs this community is
                  more load-bearing than the viewer's own role in it. */}
              <OfficialBadge verified={community.verified} variant="chip" />
              {isOwner ? (
                <Chip className="bg-gold/10 font-semibold text-gold">
                  <CheckCircle2 className="size-3" /> Owner
                </Chip>
              ) : null}
            </h1>
            <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-3">
              <span className="inline-flex items-center gap-1 font-semibold text-community">
                <Users className="size-3.5" /> {memberCount || community.members} members
              </span>
              <span className="inline-flex items-center gap-1">
                {membership === "Public" ? <Users className="size-3.5" /> : <Lock className="size-3.5" />}{" "}
                {community.type ?? "Community"} · {membership}
              </span>
              {community.location ? (
                <span className="inline-flex items-center gap-1">
                  <MapPin className="size-3.5" /> {community.location}
                </span>
              ) : null}
            </div>
            {community.blurb ? (
              <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-ink-2">{community.blurb}</p>
            ) : (
              <p className="mt-2.5 max-w-2xl text-sm leading-relaxed text-ink-2">
                {isOwner ? "Tell members what this community is for and what they can expect here." : defaultBlurb}
              </p>
            )}
          </div>

          {!participating ? (
            <JoinCommunityPanel
              community={community}
              membership={membership}
              onJoin={() => toggleJoin(community.id)}
            />
          ) : null}
        </div>
      </div>

      <Tabs
        urlKey="tab"
        defaultId="feed"
        items={[
          {
            id: "feed",
            label: "Overview",
            badge: feed.length || undefined,
            content: (
              <OverviewTab
                feed={feed}
                communityName={community.name}
                canPost={participating}
                memberCount={memberCount}
                location={community.location || community.district}
                category={community.category}
                nextEvent={communityEvents[0] ?? null}
                onJoin={() => toggleJoin(community.id)}
              />
            ),
          },
          {
            id: "chat",
            label: "Group chat",
            content: (
              <GroupChatTab
                communityId={community.id}
                isUuid={isUuid}
                canChat={isMember || isOwner}
                myId={authUser?.id ?? null}
                myName={authUser?.name ?? "You"}
                onNeedJoin={() => toggleJoin(community.id)}
              />
            ),
          },
          {
            id: "discussions",
            label: "Discussions",
            content: (
              <DiscussionsTab
                communityId={community.id}
                isUuid={isUuid}
                myId={authUser?.id ?? null}
                canPost={isMember || isOwner}
              />
            ),
          },
          {
            id: "events",
            label: "Events",
            badge: communityEvents.length || undefined,
            content: (
              <CommunityEventsTab
                communityId={community.id}
                communityName={community.name}
                canHost={isMember || isOwner}
              />
            ),
          },
          {
            id: "members",
            label: "Members",
            badge: members.length || undefined,
            content: (
              <MembersTab
                members={members}
                loading={loadingMembers}
                communityId={community.id}
                canManage={canManage}
                myId={authUser?.id ?? null}
                onAdd={() => setAddOpen(true)}
                onChanged={() => void loadMembers()}
              />
            ),
          },
          {
            id: "about",
            label: "About",
            content: (
              <AboutTab
                community={community}
                membership={membership}
                isOwner={isOwner}
                isMember={participating}
                memberCount={memberCount}
                onEdit={() => setEditOpen(true)}
                onDelete={() => setDeleteOpen(true)}
                onLeave={() => toggleJoin(community.id)}
              />
            ),
          },
        ]}
      />

      <ShareSheet open={share} onClose={() => setShare(false)} title={community.name} seed={community.id} />
      <EditCommunityModal
        open={editOpen}
        onClose={() => setEditOpen(false)}
        community={community}
        onRequestDelete={() => {
          setEditOpen(false);
          setDeleteOpen(true);
        }}
      />
      <AddMembersModal
        open={addOpen}
        onClose={() => setAddOpen(false)}
        communityId={community.id}
        existingIds={new Set(members.map((m) => m.userId))}
        onAdded={() => void loadMembers()}
      />
      <DeleteCommunityModal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        community={community}
        onDeleted={() => router.push("/communities")}
      />
    </div>
  );
}

function JoinCommunityPanel({
  community,
  membership,
  onJoin,
}: {
  community: Community;
  membership: Community["membership"];
  onJoin: () => void;
}) {
  const label = membership === "Approval Required" ? "Request to join" : "Join community";
  return (
    <section
      aria-label="Why join this community"
      className="mt-4 rounded-2xl bg-card-2 p-4"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="text-[14px] font-bold tracking-tight text-ink">
            Be part of {community.name}
          </h2>
          <p className="mt-0.5 text-[12px] leading-relaxed text-ink-2">
            Joining is free and gives you a voice in the community.
          </p>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[11.5px] font-semibold text-ink-2">
            <span className="inline-flex items-center gap-1.5">
              <MessagesSquare className="size-3.5 text-community" /> Join discussions
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users className="size-3.5 text-community" /> Meet members
            </span>
            <span className="inline-flex items-center gap-1.5">
              <CalendarPlus className="size-3.5 text-community" /> Take part in events
            </span>
          </div>
        </div>
        <button type="button" onClick={onJoin} className={btn("community", "lg", "w-full shrink-0 sm:w-auto")}>
          <UserPlus className="size-4" /> {label}
        </button>
      </div>
    </section>
  );
}

/* ------------------------------- Group chat -------------------------------- */

function GroupChatTab({
  communityId,
  isUuid,
  canChat,
  myId,
  myName,
  onNeedJoin,
}: {
  communityId: string;
  isUuid: boolean;
  canChat: boolean;
  myId: string | null;
  myName: string;
  onNeedJoin: () => void;
}) {
  const myAvatarUrl = useStore((s) => s.userProfile.avatarUrl || undefined);
  const [channel, setChannel] = useState<CommunityChannel | null>(null);
  const [messages, setMessages] = useState<CommunityChatMessage[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  const scrollEnd = () => {
    requestAnimationFrame(() => endRef.current?.scrollIntoView({ behavior: "smooth" }));
  };

  const load = useCallback(async () => {
    if (!isUuid) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const ch = (await listChannels(communityId))[0] ?? (await ensureGeneralChannel(communityId));
    setChannel(ch);
    if (ch) {
      const msgs = await listChannelMessages(ch.id, myId);
      setMessages(msgs);
    }
    setLoading(false);
    scrollEnd();
  }, [communityId, isUuid, myId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const sb = supabase;
    if (!sb || !channel?.id) return;
    const sub = sb
      .channel(`cmsg-${channel.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "community_messages", filter: `channel_id=eq.${channel.id}` },
        async (payload) => {
          const r = payload.new as Record<string, unknown>;
          const id = String(r.id ?? "");
          const authorId = String(r.author_id ?? "");
          let authorName = authorId === myId ? myName : "Member";
          let authorAvatar: string | undefined =
            authorId === myId ? myAvatarUrl : undefined;
          if (authorId !== myId) {
            const { data } = await sb.from("profiles").select("name, avatar_url").eq("id", authorId).maybeSingle();
            if (data) {
              authorName = String((data as { name?: string }).name ?? "Member");
              authorAvatar = (data as { avatar_url?: string }).avatar_url || undefined;
            }
          }
          setMessages((prev) => {
            if (prev.some((m) => m.id === id)) return prev;
            return [
              ...prev,
              {
                id,
                channelId: channel.id,
                authorId,
                authorName,
                authorAvatar,
                text: String(r.text ?? ""),
                createdAt: String(r.created_at ?? new Date().toISOString()),
                mine: authorId === myId,
              },
            ];
          });
          scrollEnd();
        },
      )
      .subscribe();
    return () => {
      void sb.removeChannel(sub);
    };
  }, [channel?.id, myId, myName, myAvatarUrl]);

  /**
   * Removes one of your own messages.
   *
   * Optimistic, and restored on refusal. The server is the authority on who may
   * delete what, and a refused delete that had already vanished from the screen would
   * leave the sender believing something is gone when it is still there for everyone
   * else.
   */
  async function removeMessage(m: CommunityChatMessage) {
    const ok = await confirmDialog({
      title: "Delete this message?",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    const snapshot = messages;
    setMessages((list) => list.filter((x) => x.id !== m.id));
    const res = await deleteChannelMessage(m.id);
    if (res.error) {
      setMessages(snapshot);
      toast(res.error, "danger");
    }
  }

  async function send() {
    if (!channel || !myId || !text.trim()) return;
    if (!canChat) {
      toast("Join the community to chat", "info");
      onNeedJoin();
      return;
    }
    setSending(true);
    const body = text.trim();
    setText("");
    const { error, id } = await sendChannelMessage(channel.id, myId, body);
    setSending(false);
    if (error) {
      toast(error, "danger");
      setText(body);
      return;
    }
    // Optimistic if realtime lags
    if (id && !messages.some((m) => m.id === id)) {
      setMessages((prev) => [
        ...prev,
        {
          id,
          channelId: channel.id,
          authorId: myId,
          authorName: myName,
          authorAvatar: myAvatarUrl,
          text: body,
          createdAt: new Date().toISOString(),
          mine: true,
        },
      ]);
      scrollEnd();
    }
  }

  if (!isUuid) {
    return (
      <EmptyState
        title="Chat unavailable offline"
        description="Finish creating this community while signed in to enable group chat."
      />
    );
  }

  if (loading) {
    return <p className="py-12 text-center text-[13px] text-ink-3">Loading chat…</p>;
  }

  return (
    <div className="card flex h-[min(520px,70dvh)] flex-col overflow-hidden">
      <div className="flex items-center gap-2 border-b border-line px-4 py-2.5">
        <Hash className="size-4 text-community" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-bold">#{channel?.name ?? "general"}</p>
          <p className="text-[10px] text-ink-3">Community group chat · live</p>
        </div>
        <MessagesSquare className="size-4 text-ink-3" />
      </div>

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto bg-gradient-to-b from-bg/80 to-card-2/30 px-3 py-3 scrollbar-thin sm:px-4">
        {messages.length === 0 ? (
          <div className="flex h-full min-h-[160px] flex-col items-center justify-center text-center">
            <p className="text-sm font-semibold">Start the conversation</p>
            <p className="mt-1 max-w-xs text-[12px] text-ink-3">Say hello — messages sync in real time for all members.</p>
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={cn("group flex items-center gap-2", m.mine && "flex-row-reverse")}>
              <Avatar
                name={m.authorName}
                src={m.mine ? m.authorAvatar || myAvatarUrl : m.authorAvatar}
                size={28}
              />
              <div className={cn("max-w-[78%] rounded-2xl px-3 py-2 text-[13px]", m.mine ? "bg-brand text-white" : "bg-card border border-line")}>
                {!m.mine ? <p className="mb-0.5 text-[10px] font-bold opacity-80">{m.authorName}</p> : null}
                <p className="whitespace-pre-wrap leading-relaxed">{m.text}</p>
                <p className={cn("mt-1 text-[9px] font-semibold", m.mine ? "text-white/70" : "text-ink-3")}>
                  {relTime(m.createdAt)}
                </p>
              </div>
              {/* Revealed on hover and always reachable by keyboard — an
                  always-visible bin on every line makes a busy chat unreadable. */}
              {m.mine && (
                <button
                  type="button"
                  onClick={() => void removeMessage(m)}
                  aria-label="Delete message"
                  className="rounded-lg p-1 text-ink-3 opacity-0 transition hover:bg-danger/10 hover:text-danger focus-visible:opacity-100 group-hover:opacity-100 max-sm:opacity-100"
                >
                  <Trash2 className="size-3.5" />
                </button>
              )}
            </div>
          ))
        )}
        <div ref={endRef} />
      </div>

      <div className="border-t border-line p-3">
        {!canChat ? (
          <button type="button" className={btn("community", "md", "w-full")} onClick={onNeedJoin}>
            Join community to chat
          </button>
        ) : (
          <div className="flex items-end gap-2">
            <textarea
              className="input min-h-[42px] max-h-28 flex-1 resize-y py-2.5 text-[13px]"
              placeholder="Message #general…"
              value={text}
              rows={1}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send();
                }
              }}
            />
            <button
              type="button"
              className={btn("primary", "md")}
              disabled={sending || !text.trim()}
              onClick={() => void send()}
            >
              <Send className="size-4" />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* ------------------------------ Discussions ------------------------------- */

function DiscussionsTab({
  communityId,
  isUuid,
  myId,
  canPost,
}: {
  communityId: string;
  isUuid: boolean;
  myId: string | null;
  canPost: boolean;
}) {
  const myAvatarUrl = useStore((s) => s.userProfile.avatarUrl || undefined);
  const [items, setItems] = useState<CommunityDiscussion[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [active, setActive] = useState<CommunityDiscussion | null>(null);
  const [replies, setReplies] = useState<DiscussionReply[]>([]);
  const [reply, setReply] = useState("");

  const load = useCallback(async () => {
    if (!isUuid) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setItems(await listDiscussions(communityId));
    setLoading(false);
  }, [communityId, isUuid]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!active) return;
    void listDiscussionReplies(active.id, myId).then(setReplies);
    const sb = supabase;
    if (!sb) return;
    const ch = sb
      .channel(`drep-${active.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "discussion_replies", filter: `discussion_id=eq.${active.id}` },
        () => {
          void listDiscussionReplies(active.id, myId).then(setReplies);
        },
      )
      .subscribe();
    return () => {
      void sb.removeChannel(ch);
    };
  }, [active, myId]);

  async function create() {
    if (!myId) {
      toast("Sign in to start a discussion", "danger");
      return;
    }
    const { error } = await createDiscussion({ communityId, authorId: myId, title, body });
    if (error) {
      toast(error, "danger");
      return;
    }
    toast("Discussion started", "success");
    setOpen(false);
    setTitle("");
    setBody("");
    void load();
  }

  async function removeReply(r: DiscussionReply) {
    const ok = await confirmDialog({
      title: "Delete this reply?",
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!ok) return;
    const res = await deleteDiscussionReply(r.id);
    if (res.error) return toast(res.error, "danger");
    setReplies((list) => list.filter((x) => x.id !== r.id));
  }

  async function sendReply() {
    if (!active || !myId || !reply.trim()) return;
    const { error } = await postDiscussionReply({ discussionId: active.id, authorId: myId, body: reply });
    if (error) {
      toast(error, "danger");
      return;
    }
    setReply("");
    void listDiscussionReplies(active.id, myId).then(setReplies);
    void load();
  }

  if (!isUuid) {
    return (
      <EmptyState
        title="Discussions unavailable"
        description="Create this community while signed in to enable discussions."
      />
    );
  }

  if (active) {
    return (
      <div className="space-y-3">
        <button type="button" className="text-xs font-semibold text-ink-2 hover:text-ink" onClick={() => setActive(null)}>
          ← All discussions
        </button>
        <div className="card p-4">
          <div className="flex flex-wrap items-center gap-2">
            {active.pinned ? (
              <Chip className="bg-community/10 font-semibold text-community">
                <Pin className="size-3" /> Pinned
              </Chip>
            ) : null}
            {active.tag ? <Chip className="bg-card-2 text-ink-2">{active.tag}</Chip> : null}
          </div>
          <h3 className="mt-2 text-base font-extrabold">{active.title}</h3>
          <div className="mt-2 flex items-center gap-2">
            <Avatar
              name={active.authorName}
              src={
                active.authorId === myId
                  ? active.authorAvatar || myAvatarUrl
                  : active.authorAvatar
              }
              size={28}
            />
            <p className="text-[11px] text-ink-3">
              {active.authorName} · {relTime(active.createdAt)}
            </p>
          </div>
          {active.body ? <p className="mt-3 text-sm leading-relaxed text-ink-2 whitespace-pre-wrap">{active.body}</p> : null}
        </div>

        <div className="space-y-2">
          <p className="text-[12px] font-bold text-ink-2">Replies ({replies.length})</p>
          {replies.length === 0 ? (
            <p className="text-[12px] text-ink-3">No replies yet — be the first.</p>
          ) : (
            replies.map((r) => (
              <div key={r.id} className={cn("card flex items-start gap-2.5 p-3", r.mine && "border-brand/30")}>
                <Avatar
                  name={r.authorName}
                  src={r.mine ? r.authorAvatar || myAvatarUrl : r.authorAvatar}
                  size={32}
                />
                <div className="min-w-0 flex-1">
                  <p className="text-[12px] font-bold">{r.authorName}</p>
                  <p className="mt-1 text-[13px] leading-relaxed text-ink-2 whitespace-pre-wrap">{r.body}</p>
                  <p className="mt-1 text-[10px] text-ink-3">{relTime(r.createdAt)}</p>
                </div>
                {r.mine && (
                  <button
                    type="button"
                    onClick={() => void removeReply(r)}
                    aria-label="Delete reply"
                    className="rounded-lg p-1 text-ink-3 transition hover:bg-danger/10 hover:text-danger"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>

        {canPost && myId ? (
          <div className="flex gap-2">
            <input
              className="input h-10 flex-1"
              placeholder="Write a reply…"
              value={reply}
              onChange={(e) => setReply(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && void sendReply()}
            />
            <button type="button" className={btn("primary", "md")} disabled={!reply.trim()} onClick={() => void sendReply()}>
              <Send className="size-4" />
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-bold">Discussions</p>
        {canPost ? (
          <button type="button" className={btn("community", "sm")} onClick={() => setOpen(true)}>
            <Plus className="size-3.5" /> New topic
          </button>
        ) : (
          <p className="text-[11px] text-ink-3">Join to start a discussion</p>
        )}
      </div>

      {loading ? (
        <p className="py-10 text-center text-[13px] text-ink-3">Loading…</p>
      ) : items.length === 0 ? (
        <EmptyState
          title="No discussions yet"
          description="Start a topic for Q&A, decisions, or announcements."
          action={
            canPost ? (
              <button type="button" className={btn("primary", "sm")} onClick={() => setOpen(true)}>
                Start discussion
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="card divide-y divide-line">
          {items.map((d) => (
            <button
              key={d.id}
              type="button"
              className="flex w-full items-start gap-3 p-3.5 text-left transition hover:bg-card-2/50"
              onClick={() => setActive(d)}
            >
              <Avatar
                name={d.authorName}
                src={
                  d.authorId === myId ? d.authorAvatar || myAvatarUrl : d.authorAvatar
                }
                size={36}
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold">{d.title}</p>
                <p className="text-[11px] text-ink-3">
                  {d.authorName} · {relTime(d.createdAt)} · {d.replyCount} replies
                </p>
              </div>
              {d.pinned ? <Pin className="size-3.5 text-community" /> : null}
            </button>
          ))}
        </div>
      )}

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="New discussion"
        sub="Ask a question or start a topic for the community"
        footer={
          <div className="flex gap-2">
            <button type="button" className={btn("outline", "md", "flex-1")} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="button" className={btn("primary", "md", "flex-1")} disabled={!title.trim()} onClick={() => void create()}>
              Post topic
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <Field label="Title">
            <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What should we discuss?" />
          </Field>
          <Field label="Details">
            <textarea
              className="input min-h-28 resize-y"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Context, links, questions…"
            />
          </Field>
        </div>
      </Modal>
    </div>
  );
}

/* -------------------------------- Members --------------------------------- */

function MembersTab({
  members,
  loading,
  communityId,
  canManage,
  myId,
  onAdd,
  onChanged,
}: {
  members: MemberRow[];
  loading: boolean;
  communityId: string;
  canManage: boolean;
  myId: string | null;
  onAdd: () => void;
  onChanged: () => void;
}) {
  const router = useRouter();

  async function remove(userId: string, name: string) {
    if (userId === myId) {
      toast("Use Leave to remove yourself", "info");
      return;
    }
    const ok = await confirmDialog({
      title: "Remove from community?",
      description: "They’ll lose access to private posts and channels until invited again.",
      detail: name,
      confirmLabel: "Remove member",
      tone: "danger",
    });
    if (!ok) return;
    const { error } = await removeCommunityMember(communityId, userId);
    if (error) {
      toast(error, "danger");
      return;
    }
    toast(`${name} removed`, "info");
    onChanged();
  }

  async function changeRole(userId: string, name: string, role: "member" | "moderator" | "admin") {
    const { error } = await setCommunityMemberRole(communityId, userId, role);
    if (error) {
      toast(error, "danger");
      return;
    }
    toast(`${name} is now ${role}`, "success");
    onChanged();
  }

  function openProfile(m: MemberRow) {
    // Prefer stable user id — never name-slug (breaks after @handle rename)
    if (m.userId) router.push(`/profile/${m.userId}`);
    else router.push("/explore");
  }

  function chatWith(m: MemberRow) {
    if (m.userId === myId) {
      toast("That’s you", "info");
      return;
    }
    startChatWith(m.name, {
      role: m.roleLabel,
      company: m.company,
      city: m.city,
    });
    router.push("/messages");
  }

  if (loading) return <p className="py-10 text-center text-[13px] text-ink-3">Loading members…</p>;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-bold">{members.length} members</p>
        {canManage ? (
          <button type="button" className={btn("community", "sm")} onClick={onAdd}>
            <UserPlus className="size-3.5" /> Add members
          </button>
        ) : null}
      </div>
      {members.length === 0 ? (
        <EmptyState title="No members yet" description="Join or invite people to get started." />
      ) : (
        <div className="card divide-y divide-line">
          {members.map((m) => {
            const RoleIcon =
              m.role === "owner" ? Crown : m.role === "admin" || m.role === "moderator" ? ShieldCheck : Users;
            const isMe = m.userId === myId;
            const canModerate = canManage && m.role !== "owner" && !isMe;
            return (
              /* One line per member.
                 The row used to wrap: the role picker carried `.input`, which
                 sets width:100% and beat the `w-[7.5rem]` utility beside it, so
                 it stretched the full card and pushed Chat and Remove onto a
                 third line. Every member then cost three times the height of
                 the owner row directly above them, and the stretched select
                 read as an empty text field. Identity flexes, the controls are
                 one shrink-0 group, and nothing wraps. */
              <div
                key={m.userId}
                className="group/member flex items-center gap-2 p-3.5 transition hover:bg-card-2/40 sm:gap-3"
              >
                <button
                  type="button"
                  onClick={() => openProfile(m)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <Avatar name={m.name} src={m.avatarUrl} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[13px] font-bold hover:text-brand">
                      {m.name}
                      {isMe ? <span className="ml-1.5 text-[11px] font-semibold text-ink-3">(you)</span> : null}
                    </p>
                    <p className="truncate text-[11px] text-ink-3">
                      {[m.roleLabel, m.company, m.city].filter(Boolean).join(" · ") || "Member"}
                    </p>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
                  {canModerate ? (
                    /* Sized like the role chip it replaces, not like a form
                       field — changing someone's role is a rare admin action
                       and should not out-shout the member's own name. */
                    <span className="relative">
                      <select
                        className={cn(
                          "h-8 appearance-none rounded-full border border-line bg-card-2",
                          "py-0 pr-6 pl-2.5 text-[11px] font-semibold capitalize text-ink-2",
                          "cursor-pointer transition hover:border-line-strong hover:text-ink",
                          "focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:outline-none",
                        )}
                        value={m.role === "admin" || m.role === "moderator" ? m.role : "member"}
                        onChange={(e) =>
                          void changeRole(m.userId, m.name, e.target.value as "member" | "moderator" | "admin")
                        }
                        aria-label={`Role for ${m.name}`}
                        title="Change role"
                      >
                        <option value="member">Member</option>
                        <option value="moderator">Moderator</option>
                        <option value="admin">Admin</option>
                      </select>
                      <ChevronDown
                        className="pointer-events-none absolute top-1/2 right-2 size-3 -translate-y-1/2 text-ink-3"
                        aria-hidden
                      />
                    </span>
                  ) : (
                    <Chip className="bg-card-2 font-semibold text-ink-2 capitalize">
                      <RoleIcon className="size-3" /> {m.role}
                    </Chip>
                  )}

                  {!isMe ? (
                    /* Soft, not solid: one filled blue button per row turned a
                       member list into a wall of calls to action. */
                    <button
                      type="button"
                      className={btn("soft", "sm")}
                      onClick={() => chatWith(m)}
                      title={`Chat with ${m.name}`}
                    >
                      <MessageSquare className="size-3.5" />
                      <span className="hidden sm:inline">Chat</span>
                    </button>
                  ) : null}

                  {canModerate ? (
                    /* Revealed on hover or keyboard focus — permanently visible
                       delete icons down the list invite the one mistake that
                       cannot be undone. Always shown on touch, which has no
                       hover to reveal it. */
                    <button
                      type="button"
                      className={cn(
                        "flex size-8 items-center justify-center rounded-full text-ink-3 transition",
                        "hover:bg-danger/10 hover:text-danger",
                        "focus-visible:ring-2 focus-visible:ring-danger/30 focus-visible:outline-none",
                        "sm:opacity-0 sm:group-hover/member:opacity-100 sm:focus-visible:opacity-100",
                      )}
                      onClick={() => void remove(m.userId, m.name)}
                      aria-label={`Remove ${m.name}`}
                      title={`Remove ${m.name}`}
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* --------------------------------- Overview -------------------------------- */

function OverviewTab({
  feed,
  communityName,
  canPost,
  memberCount,
  location,
  category,
  nextEvent,
  onJoin,
}: {
  feed: FeedPost[];
  communityName: string;
  canPost: boolean;
  memberCount: number;
  location?: string;
  category?: string;
  nextEvent: EventItem | null;
  onJoin: () => void;
}) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-2">
        <Link
          href="?tab=chat"
          className="flex flex-col items-center gap-2 rounded-2xl bg-card-2 px-2 py-3.5 text-center transition hover:bg-card-2/80"
        >
          <span className="grid size-10 place-items-center rounded-2xl bg-brand/10 text-brand">
            <MessageSquare className="size-4.5" />
          </span>
          <span className="text-[13px] font-semibold text-ink">Chat</span>
        </Link>
        <Link
          href="?tab=discussions"
          className="flex flex-col items-center gap-2 rounded-2xl bg-card-2 px-2 py-3.5 text-center transition hover:bg-card-2/80"
        >
          <span className="grid size-10 place-items-center rounded-2xl bg-success/10 text-success">
            <MessagesSquare className="size-4.5" />
          </span>
          <span className="text-[13px] font-semibold text-ink">Ask</span>
        </Link>
        <Link
          href="?tab=events"
          className="flex flex-col items-center gap-2 rounded-2xl bg-card-2 px-2 py-3.5 text-center transition hover:bg-card-2/80"
        >
          <span className="grid size-10 place-items-center rounded-2xl bg-gold/15 text-gold">
            <CalendarPlus className="size-4.5" />
          </span>
          <span className="text-[13px] font-semibold text-ink">Events</span>
        </Link>
      </div>

      <p className="text-[13px] text-ink-3">
        {memberCount.toLocaleString("en-IN")} members
        {category ? ` · ${category}` : ""}
        {location ? ` · ${location}` : ""}
      </p>

      {nextEvent ? (
        <Link
          href={eventPath(nextEvent)}
          className="flex items-center justify-between gap-3 rounded-2xl bg-card-2 px-3.5 py-3 transition hover:bg-card-2/80"
        >
          <div className="min-w-0">
            <p className="text-[11px] font-bold tracking-wider text-ink-3 uppercase">Upcoming</p>
            <p className="mt-0.5 truncate text-[14px] font-semibold text-ink">{nextEvent.title}</p>
          </div>
          <ArrowLeft className="size-4 rotate-180 text-ink-3" />
        </Link>
      ) : null}

      <FeedTab feed={feed} communityName={communityName} canPost={canPost} onJoin={onJoin} />
    </div>
  );
}

function FeedTab({
  feed,
  communityName,
  canPost,
  onJoin,
}: {
  feed: FeedPost[];
  communityName: string;
  canPost: boolean;
  onJoin: () => void;
}) {
  if (feed.length === 0) {
    return (
      <EmptyState
        title={canPost ? "Start the first conversation" : "No conversations yet"}
        description={
          canPost
            ? `Introduce your business, ask a practical question, or share something useful with ${communityName}.`
            : `Join ${communityName} to introduce yourself and start a useful conversation.`
        }
        action={
          <button
            type="button"
            className={btn(canPost ? "primary" : "community", "sm")}
            onClick={canPost ? () => openComposer("update") : onJoin}
          >
            {canPost ? <MessageSquare className="size-3.5" /> : <UserPlus className="size-3.5" />}
            {canPost ? "Start a conversation" : "Join community"}
          </button>
        }
      />
    );
  }
  return (
    <div className="space-y-3">
      {feed.map((p) => (
        <PostCard key={p.id} post={p} className="card-hover" />
      ))}
    </div>
  );
}

/* --------------------------------- About ---------------------------------- */

/**
 * Events posted into this community. Reuses EventCard so RSVP, countdown and
 * routing behave exactly like the main events page.
 */
function CommunityEventsTab({
  communityId,
  communityName,
  canHost,
}: {
  communityId: string;
  communityName: string;
  canHost: boolean;
}) {
  const events = useStore((s) => s.events);
  const list = useMemo(
    () =>
      events
        .filter((e) => e.communityId === communityId)
        .slice()
        .sort((a, b) => {
          const ta = a.startsAt ? new Date(a.startsAt).getTime() : Number.MAX_SAFE_INTEGER;
          const tb = b.startsAt ? new Date(b.startsAt).getTime() : Number.MAX_SAFE_INTEGER;
          return ta - tb;
        }),
    [events, communityId],
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[15px] font-bold tracking-tight">Community events</h3>
          <p className="text-[12px] text-ink-3">
            {list.length > 0
              ? `${list.length} event${list.length === 1 ? "" : "s"} hosted in ${communityName}`
              : `Meetups and sessions hosted in ${communityName}`}
          </p>
        </div>
        {canHost && (
          <button
            type="button"
            className={btn("events", "sm")}
            onClick={() => openComposer("event", { communityId })}
          >
            <CalendarPlus className="size-3.5" /> Host an event
          </button>
        )}
      </div>

      {list.length === 0 ? (
        <EmptyState
          icon={CalendarPlus}
          title="No events yet"
          description={
            canHost
              ? "Host the first meetup, webinar or expo for this community — members will see it here and on their events page."
              : "Members haven’t posted any events in this community yet."
          }
          action={
            canHost ? (
              <button
                type="button"
                className={btn("events", "sm")}
                onClick={() => openComposer("event", { communityId })}
              >
                <CalendarPlus className="size-3.5" /> Host an event
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2">
          {list.map((e, i) => (
            <EventCard key={e.id} event={e} index={i} />
          ))}
        </div>
      )}
    </div>
  );
}

function AboutTab({
  community,
  membership,
  isOwner,
  isMember,
  memberCount,
  onEdit,
  onDelete,
  onLeave,
}: {
  community: Community;
  membership: string;
  isOwner: boolean;
  isMember: boolean;
  memberCount: number;
  onEdit: () => void;
  onDelete: () => void;
  onLeave: () => void;
}) {
  return (
    <div className="space-y-4">
      <div className="card space-y-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold">About</h3>
          {isOwner ? (
            <button type="button" className={btn("soft", "sm")} onClick={onEdit}>
              <Pencil className="size-3.5" /> Edit community
            </button>
          ) : null}
        </div>
        <p className="text-sm leading-relaxed text-ink-2">{community.blurb || "No description yet."}</p>
      </div>

      <div className="card space-y-1 p-4 text-[13px]">
        <Row k="Name" v={community.name} />
        <Row k="Category" v={community.category || "—"} />
        <Row k="Type" v={community.type || "—"} />
        <Row k="Membership" v={membership} />
        <Row k="Members" v={String(memberCount || community.members || "0")} />
        <Row k="Location" v={community.location || "—"} />
        <Row k="Invite path" v={`/community/${community.slug || communityPathSlug(community)}`} />
      </div>

      {isOwner ? (
        <div className="card space-y-3 p-4">
          <h3 className="text-sm font-bold">Community photos</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <PhotoSlot
              slot="community_avatar"
              url={community.avatarUrl}
              mode="card"
              size={80}
              onChange={(url) => updateCommunity(community.id, { avatarUrl: url ?? "" }, { silent: true })}
            />
            <PhotoSlot
              slot="community_cover"
              url={community.coverUrl}
              mode="card"
              onChange={(url) => updateCommunity(community.id, { coverUrl: url ?? "" }, { silent: true })}
            />
          </div>
        </div>
      ) : null}

      <div className="card space-y-2 p-4">
        <h3 className="text-sm font-bold">Actions</h3>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={btn("soft", "sm")}
            onClick={() => {
              const url = communityInviteUrl(communityPathSlug(community));
              void navigator.clipboard?.writeText(url);
              toast("Invite link copied", "success");
            }}
          >
            <Link2 className="size-3.5" /> Copy invite link
          </button>
          {isMember && !isOwner ? (
            <button type="button" className={btn("soft", "sm")} onClick={onLeave}>
              <LogOut className="size-3.5" /> Leave community
            </button>
          ) : null}
          {isOwner ? (
            <button type="button" className={btn("soft", "sm", "text-danger")} onClick={onDelete}>
              <Trash2 className="size-3.5" /> Delete community
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}

/* ----------------------------- Edit community ----------------------------- */

function EditCommunityModal({
  open,
  onClose,
  community,
  onRequestDelete,
}: {
  open: boolean;
  onClose: () => void;
  community: Community;
  onRequestDelete: () => void;
}) {
  const [name, setName] = useState(community.name);
  const [blurb, setBlurb] = useState(community.blurb ?? "");
  const [category, setCategory] = useState(community.category ?? "");
  const [location, setLocation] = useState(community.location ?? "");
  const [type, setType] = useState(community.type ?? "Industry");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(community.name);
    setBlurb(community.blurb ?? "");
    setCategory(community.category ?? "");
    setLocation(community.location ?? "");
    setType(community.type ?? "Industry");
  }, [open, community]);

  function save() {
    if (!name.trim()) {
      toast("Name is required", "danger");
      return;
    }
    setSaving(true);
    updateCommunity(community.id, {
      name: name.trim(),
      blurb: blurb.trim(),
      category: category.trim(),
      location: location.trim(),
      type: type.trim(),
    });
    setSaving(false);
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit community"
      sub="Identity, description and danger zone"
      size="lg"
      footer={
        <div className="flex gap-2">
          <button type="button" className={btn("outline", "md", "flex-1")} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={btn("primary", "md", "flex-1")} disabled={saving} onClick={save}>
            Save changes
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <PhotoSlot
            slot="community_avatar"
            url={community.avatarUrl}
            mode="card"
            size={72}
            onChange={(url) => updateCommunity(community.id, { avatarUrl: url ?? "" }, { silent: true })}
          />
          <PhotoSlot
            slot="community_cover"
            url={community.coverUrl}
            mode="card"
            onChange={(url) => updateCommunity(community.id, { coverUrl: url ?? "" }, { silent: true })}
          />
        </div>
        <Field label="Name">
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label="Description">
          <textarea className="input min-h-24 resize-y" value={blurb} onChange={(e) => setBlurb(e.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Category">
            <input className="input" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Business" />
          </Field>
          <Field label="Type">
            <select className="input" value={type} onChange={(e) => setType(e.target.value)}>
              {["Industry", "Association", "Location", "Interest", "Startup", "Mentorship", "Community"].map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <Field label="Location">
          <input className="input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Hyderabad · Pan-India" />
        </Field>

        <div className="rounded-xl border border-danger/25 bg-danger/5 p-3">
          <p className="text-[13px] font-bold text-danger">Danger zone</p>
          <p className="mt-1 text-[11px] text-ink-3">
            Deleting removes the community for everyone (chat, discussions, memberships).
          </p>
          <button type="button" className={btn("soft", "sm", "mt-2 text-danger")} onClick={onRequestDelete}>
            <Trash2 className="size-3.5" /> Delete community…
          </button>
        </div>
      </div>
    </Modal>
  );
}

function DeleteCommunityModal({
  open,
  onClose,
  community,
  onDeleted,
}: {
  open: boolean;
  onClose: () => void;
  community: Community;
  onDeleted: () => void;
}) {
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const ok = confirm.trim() === community.name;

  useEffect(() => {
    if (open) setConfirm("");
  }, [open]);

  async function run() {
    if (!ok) return;
    setBusy(true);
    const done = await deleteCommunity(community.id);
    setBusy(false);
    if (done) {
      onClose();
      onDeleted();
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Delete community?"
      sub="This cannot be undone for members."
      footer={
        <div className="flex gap-2">
          <button type="button" className={btn("outline", "md", "flex-1")} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            disabled={!ok || busy}
            onClick={() => void run()}
            className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-danger px-4.5 py-2 text-sm font-semibold text-white transition hover:brightness-110 disabled:opacity-40"
          >
            <Trash2 className="size-4" /> {busy ? "Deleting…" : "Delete forever"}
          </button>
        </div>
      }
    >
      <div className="space-y-3 text-[13px]">
        <p className="text-ink-2">
          You are about to delete <strong>{community.name}</strong>. Group chat, discussions and memberships will be
          removed.
        </p>
        <Field label={`Type “${community.name}” to confirm`}>
          <input
            className="input"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder={community.name}
            autoFocus
          />
        </Field>
      </div>
    </Modal>
  );
}

/* ------------------------------ Add members ------------------------------- */

function AddMembersModal({
  open,
  onClose,
  communityId,
  existingIds,
  onAdded,
}: {
  open: boolean;
  onClose: () => void;
  communityId: string;
  existingIds: Set<string>;
  onAdded: () => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ProfileHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setQ("");
      setHits([]);
      return;
    }
  }, [open]);

  useEffect(() => {
    if (!open || q.trim().length < 2) {
      setHits([]);
      return;
    }
    let active = true;
    const t = window.setTimeout(() => {
      setSearching(true);
      void searchProfiles(q).then((rows) => {
        if (!active) return;
        setHits(rows.filter((r) => !existingIds.has(r.id)));
        setSearching(false);
      });
    }, 280);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [q, open, existingIds]);

  async function add(p: ProfileHit) {
    setAdding(p.id);
    const { error } = await addCommunityMember(communityId, p.id, "member");
    setAdding(null);
    if (error) {
      toast(error, "danger");
      return;
    }
    toast(`${p.name} added`, "success");
    onAdded();
    setHits((h) => h.filter((x) => x.id !== p.id));
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add members"
      sub="Search people on Uniklife and invite them into this community"
      size="lg"
      footer={
        <button type="button" className={btn("soft", "md", "w-full")} onClick={onClose}>
          Done
        </button>
      }
    >
      <div className="space-y-3">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3"
            aria-hidden
          />
          <input
            className="input input-search h-10 w-full"
            placeholder="Search by name, email or company…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            autoFocus
            aria-label="Search people"
          />
        </div>
        {searching ? <p className="text-[12px] text-ink-3">Searching…</p> : null}
        {!searching && q.trim().length >= 2 && hits.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-ink-3">No matching profiles.</p>
        ) : null}
        <div className="max-h-72 space-y-1 overflow-y-auto">
          {hits.map((p) => (
            <div key={p.id} className="flex items-center gap-3 rounded-xl border border-line px-3 py-2.5">
              <Avatar name={p.name} src={p.avatarUrl} size={36} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold">{p.name}</p>
                <p className="truncate text-[11px] text-ink-3">
                  {[p.role, p.company, p.email].filter(Boolean).join(" · ")}
                </p>
              </div>
              <button
                type="button"
                className={btn("community", "sm")}
                disabled={adding === p.id}
                onClick={() => void add(p)}
              >
                <UserPlus className="size-3.5" /> Add
              </button>
            </div>
          ))}
        </div>
      </div>
    </Modal>
  );
}

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1.5">
      <span className="text-ink-3">{k}</span>
      <span className="max-w-[60%] truncate text-right font-medium">{v}</span>
    </div>
  );
}
