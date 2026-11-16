"use client";

/**
 * Right-rail modules.
 *
 * Every module here reads the member's live store state. Where there is nothing
 * to show, the module says so and offers the action that would change that —
 * an empty rail card is a prompt, not a placeholder. Nothing in this file
 * invents a count, a buyer or a reward.
 */

import { useEffect, useMemo, useState } from "react";
import { eventStartMs, isPastEvent } from "@/lib/event-timeline";
import {
  ArrowUpRight,
  CalendarPlus,
  Check,
  Copy,
  Handshake,
  Plus,
  Share2,
  Hash,
  Megaphone,
  Store,
  Trophy,
  Users,
} from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { ConnectButton } from "@/components/actions/buttons";
import { EventCard } from "@/components/events/event-card";
import { OfficialBadge } from "@/components/communities/official-badge";
import { useConvMetaVersion } from "@/components/messages/use-conv-meta";
import { getConvMeta } from "@/lib/chat";
import { btn } from "@/components/ui/button";
import { fetchCommunityPeers, type CommunityPeer } from "@/lib/community-people";
import { profilePath } from "@/lib/profiles";
import { communityPathSlug } from "@/lib/entities";
import { districtStateCode, resolveDistrict } from "@/lib/districts";
import {
  fetchLeaderboardFromSupabase,
  POINT_GUIDE,
  rankLeaders,
  subscribeToLeaderboard,
  type RankedLeader,
} from "@/lib/leaderboard";
import {
  commissionLabel,
  estimatedEarning,
  formatInr,
  offerLink,
  shareCopy,
} from "@/lib/affiliates";
import { AFFILIATE_MIN_PAYOUT_INR, useAffiliateHome } from "@/lib/use-affiliate-home";
import { copyTextToClipboard } from "@/lib/posts";
import { openComposer, openCreateSheet, toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { UnikAiBadge } from "@/components/ai/unik-ai-mark";
import { FastLink } from "./nav-progress";

/* ─── Primitives ───────────────────────────────────────────────────────── */

export function RailCard({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn("rounded-2xl border border-line bg-card p-4 shadow-soft", className)}
    >
      {children}
    </section>
  );
}

export function RailHeader({
  title,
  href,
  action = "See all",
}: {
  title: string;
  href?: string;
  action?: string;
}) {
  return (
    <div className="mb-1.5 flex items-center justify-between gap-2">
      {/* Big, bold section title — no colored icon chip (X style).
          One line, always: the rail is ~280px, so a title that needs two lines
          is a title that is too long. Keep them short at the call site rather
          than letting this wrap — a two-line heading beside a "See all" link
          reads as a layout fault. */}
      <h2 className="truncate text-[17px] font-extrabold tracking-tight text-ink">{title}</h2>
      {href ? (
        <FastLink
          href={href}
          className="shrink-0 rounded-full px-2 py-0.5 text-[12px] font-semibold text-brand transition hover:bg-brand/10"
        >
          {action}
        </FastLink>
      ) : null}
    </div>
  );
}

export function EmptyLine({ text }: { text: string }) {
  return <p className="py-1 text-[12px] leading-relaxed text-ink-3">{text}</p>;
}

/** Shared shape for the "do the thing" cards, so they read as one family. */
function CtaCard({
  icon: Icon,
  tint,
  title,
  body,
  label,
  onClick,
  href,
}: {
  icon: typeof Plus;
  tint: string;
  title: string;
  body: string;
  label: string;
  onClick?: () => void;
  href?: string;
}) {
  const inner = (
    <>
      <span className={cn("flex size-8 items-center justify-center rounded-xl", tint)}>
        <Icon className="size-4" strokeWidth={2} />
      </span>
      <span className="mt-2.5 block text-[13px] font-bold tracking-tight text-ink">{title}</span>
      <span className="mt-1 block text-[12px] leading-relaxed text-ink-3">{body}</span>
    </>
  );
  return (
    <RailCard>
      {inner}
      {href ? (
        <FastLink href={href} className={cn(btn("soft", "sm"), "mt-3 w-full")}>
          {label}
        </FastLink>
      ) : (
        <button type="button" onClick={onClick} className={cn(btn("soft", "sm"), "mt-3 w-full")}>
          {label}
        </button>
      )}
    </RailCard>
  );
}

/** One compact community line — used by both community modules. */
function CommunityLine({
  id,
  name,
  slug,
  members,
  verified,
  meta,
}: {
  id: string;
  name: string;
  slug?: string;
  members: string;
  verified?: boolean;
  meta?: string;
}) {
  return (
    <FastLink
      href={`/community/${communityPathSlug({ id, slug, name })}`}
      className="group -mx-1.5 flex items-center gap-2.5 rounded-xl px-1.5 py-1.5 transition hover:bg-card-2/70"
    >
      <Avatar name={name} size={30} shape="squircle" seed={`${name}-${id}`} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 text-[12.5px] font-semibold text-ink group-hover:text-brand">
          <span className="truncate">{name}</span>
          <OfficialBadge verified={verified} className="size-3 shrink-0" />
        </span>
        <span className="block truncate text-[11px] text-ink-3">
          {meta ? `${meta} · ` : ""}
          <span className="tabular-nums">{members}</span> member{members === "1" ? "" : "s"}
        </span>
      </span>
    </FastLink>
  );
}

/* ─── Shared modules ───────────────────────────────────────────────────── */

export function AiBriefModule() {
  /*
    Requirements come out of the feed now, not out of an `rfqs` table.

    This used to match rows in `rfqs` against the titles in the member's
    `products` catalogue; 0151 dropped both. A requirement is a post whose kind
    says so, and the words that describe the business are its category — which
    is the pair this can still honestly compare.
  */
  const posts = useStore((s) => s.posts);
  const myCategory = useStore((s) => s.userBusiness.category);

  const brief = useMemo(() => {
    const terms = (myCategory ?? "")
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3);
    const requirements = posts.filter((p) => p.kind === "requirement");

    if (!terms.length) {
      return "Set your business category — Unik AI then matches live buyer requirements to what you actually sell.";
    }
    const matches = requirements.filter((r) =>
      terms.some((t) => r.text.toLowerCase().includes(t)),
    );
    if (!matches.length) {
      return requirements.length
        ? `No open requirement matches your category yet — ${requirements.length} other${requirements.length === 1 ? " is" : "s are"} open right now.`
        : "No open requirements right now. Unik AI will surface them here as buyers post.";
    }
    return `${matches.length} open requirement${matches.length === 1 ? "" : "s"} match your category — "${matches[0].text.slice(0, 60)}" is the closest fit.`;
  }, [posts, myCategory]);

  return (
    <RailCard className="relative overflow-hidden bg-gradient-to-br from-ai/[0.045] via-card to-brand/[0.025]">
      <div className="relative">
        <div className="flex items-center gap-2">
          <UnikAiBadge size="sm" />
          <div className="min-w-0">
            <h2 className="text-[13px] font-bold tracking-tight">Unik AI</h2>
            <p className="text-[10px] font-medium text-ink-3">Daily business brief</p>
          </div>
        </div>
        <p className="mt-3 text-[12.5px] leading-relaxed text-ink-2">{brief}</p>
        <FastLink
          href="/ai"
          className="mt-3 inline-flex items-center gap-1 text-[12px] font-bold text-ai transition hover:underline"
        >
          Open Unik AI <ArrowUpRight className="size-3.5" />
        </FastLink>
      </div>
    </RailCard>
  );
}


export function EventsUpcomingModule() {
  const all = useStore((s) => s.events);
  /* Only events still ahead, soonest first. The card used to take the first two
     events in store order, so finished ones (12 Sept, 13 Oct…) sat under
     "Upcoming". Same past/upcoming rule as the Events page (isPastEvent). */
  const events = useMemo(() => {
    const now = Date.now();
    return all
      .filter((e) => !isPastEvent(e, now))
      .sort((a, b) => eventStartMs(a) - eventStartMs(b));
  }, [all]);
  return (
    <RailCard>
      <RailHeader title="Upcoming events" href="/events" />
      {events.length > 0 ? (
        <div className="mt-1 space-y-1">
          {events.slice(0, 2).map((e) => (
            <div key={e.id} className="-mx-1.5 rounded-xl px-1.5 py-2 transition hover:bg-card-2/80">
              <EventCard event={e} variant="compact" />
            </div>
          ))}
        </div>
      ) : (
        <EmptyLine text="No upcoming events right now." />
      )}
    </RailCard>
  );
}

/**
 * One room — a channel or a group the member is already in.
 *
 * The kind is shown rather than inferred from the member count, because that is
 * the only thing that separates the two: in a group anyone may post, in a
 * channel only admins do (0172 put it in `post_policy` and enforces it in the
 * database). A member who cannot tell them apart wonders why the composer is
 * missing.
 */
function RoomLine({
  id,
  title,
  kind,
  avatarUrl,
  unread,
}: {
  id: string;
  title: string;
  kind: "group" | "channel";
  avatarUrl?: string | null;
  unread: number;
}) {
  const Icon = kind === "channel" ? Megaphone : Hash;
  return (
    <FastLink
      href={`/messages?c=${id}`}
      className="group -mx-1.5 flex items-center gap-2.5 rounded-xl px-1.5 py-1.5 transition hover:bg-card-2/70"
    >
      <Avatar name={title} src={avatarUrl || undefined} size={30} shape="squircle" seed={`${title}-${id}`} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-semibold text-ink group-hover:text-brand">
          {title}
        </span>
        <span className="flex items-center gap-1 text-[11px] text-ink-3">
          <Icon className="size-3 shrink-0" />
          {kind === "channel" ? "Channel" : "Group"}
        </span>
      </span>
      {unread > 0 && (
        <span className="shrink-0 rounded-full bg-brand px-1.5 py-0.5 text-[10px] font-bold tabular-nums text-white">
          {unread > 99 ? "99+" : unread}
        </span>
      )}
    </FastLink>
  );
}

/**
 * Communities that relate to this member, and the rooms they already have.
 *
 * Replaces "People to know", which offered strangers with no reason attached.
 * Relatedness here is the two things the platform actually knows: the district
 * the member is in, and what their business does. A community matching neither
 * is not a suggestion, it is a directory entry.
 *
 * Order follows the rail's rule — the member's own rooms first, because those
 * have unread messages waiting in them, then communities to join.
 */
export function CommunitiesForYouModule() {
  const communities = useStore((s) => s.communities);
  const joinedMap = useStore((s) => s.joined);
  const myCity = useStore((s) => s.userProfile.city);
  const myCategory = useStore((s) => s.userBusiness.category);
  const convOrder = useStore((s) => s.convOrder);
  const conv = useStore((s) => s.conv);

  /* Room shape lives in the chat meta cache, not the store: it changes when an
     admin says so, where the store re-renders on every keystroke of presence. */
  useConvMetaVersion();
  const rooms = useMemo(
    () =>
      convOrder
        .map((id) => ({ id, meta: getConvMeta(id) }))
        .filter(
          (r): r is { id: string; meta: NonNullable<ReturnType<typeof getConvMeta>> } =>
            r.meta?.kind === "group" || r.meta?.kind === "channel",
        )
        /* Unread first — a room with something waiting is the reason to look at
           this card at all. */
        .sort((a, b) => (conv[b.id]?.unread ?? 0) - (conv[a.id]?.unread ?? 0))
        .slice(0, 3),
    [convOrder, conv],
  );

  /* Not joined yet, ranked by the two signals worth ranking on: same state as
     the member's district, then the same trade as their business. */
  const picks = useMemo(() => {
    const home = resolveDistrict(myCity);
    const trade = (myCategory || "").trim().toLowerCase();
    const open = communities.filter((c) => !(joinedMap[c.id] || c.joined));
    const score = (c: (typeof open)[number]) => {
      let n = 0;
      if (home && districtStateCode(c.district || c.name) === home.state) n += 2;
      if (home && (c.district || "").toLowerCase() === home.name.toLowerCase()) n += 2;
      if (trade && (c.category || "").trim().toLowerCase() === trade) n += 1;
      return n;
    };
    return [...open].sort((a, b) => score(b) - score(a)).slice(0, rooms.length ? 3 : 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communities, joinedMap, myCity, myCategory, rooms.length]);

  const nothing = !rooms.length && !picks.length;

  return (
    <RailCard>
      <RailHeader title="Communities for you" href="/communities" />
      {rooms.length > 0 && (
        <div className="mt-0.5">
          <p className="px-0.5 pt-1 text-[10.5px] font-bold uppercase tracking-wide text-ink-3">
            Channels &amp; groups
          </p>
          {rooms.map((r) => (
            <RoomLine
              key={r.id}
              id={r.id}
              title={r.meta.title}
              kind={r.meta.kind === "channel" ? "channel" : "group"}
              avatarUrl={r.meta.avatarUrl}
              unread={conv[r.id]?.unread ?? 0}
            />
          ))}
        </div>
      )}
      {picks.length > 0 && (
        <div className={cn("mt-0.5", rooms.length > 0 && "border-t border-line pt-1")}>
          {rooms.length > 0 && (
            <p className="px-0.5 pt-1 text-[10.5px] font-bold uppercase tracking-wide text-ink-3">
              Near you
            </p>
          )}
          {picks.map((c) => (
            <CommunityLine
              key={c.id}
              id={c.id}
              name={c.name}
              slug={c.slug}
              members={c.members}
              verified={c.verified}
              meta={c.state}
            />
          ))}
        </div>
      )}
      {nothing && (
        <EmptyLine text="Join your district community and the conversation starts local." />
      )}
    </RailCard>
  );
}

/* ─── Communities ──────────────────────────────────────────────────────── */

export function CommunitiesYoursModule() {
  const communities = useStore((s) => s.communities);
  const joinedMap = useStore((s) => s.joined);
  const joined = communities.filter((c) => joinedMap[c.id] || c.joined);

  return (
    <RailCard>
      <RailHeader
        title="Your communities"
        href="/communities"
        action={joined.length > 4 ? `All ${joined.length}` : "See all"}
      />
      {joined.length ? (
        <div className="mt-0.5">
          {joined.slice(0, 4).map((c) => (
            <CommunityLine
              key={c.id}
              id={c.id}
              name={c.name}
              slug={c.slug}
              members={c.members}
              verified={c.verified}
              meta={c.state}
            />
          ))}
        </div>
      ) : (
        <EmptyLine text="Join your district community and the conversation starts local." />
      )}
    </RailCard>
  );
}

export function CommunitiesDiscoverModule() {
  const communities = useStore((s) => s.communities);
  const joinedMap = useStore((s) => s.joined);
  const myCity = useStore((s) => s.userProfile.city);

  /* Near you first: same state as the member's own district, then anything
     else. A national list of 700 districts is not a suggestion. */
  const picks = useMemo(() => {
    const home = resolveDistrict(myCity);
    const open = communities.filter((c) => !(joinedMap[c.id] || c.joined));
    if (!home) return open.slice(0, 4);
    const sameState = open.filter(
      (c) => districtStateCode(c.district || c.name) === home.state,
    );
    return [...sameState, ...open.filter((c) => !sameState.includes(c))].slice(0, 4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [communities, joinedMap, myCity]);

  return (
    <RailCard>
      <RailHeader title="Communities to join" href="/communities" />
      {picks.length ? (
        <div className="mt-0.5">
          {picks.map((c) => (
            <CommunityLine
              key={c.id}
              id={c.id}
              name={c.name}
              slug={c.slug}
              members={c.members}
              verified={c.verified}
              meta={c.state}
            />
          ))}
        </div>
      ) : (
        <EmptyLine text="You're in every community on the platform." />
      )}
    </RailCard>
  );
}

/**
 * People from the communities you're already in.
 *
 * The mutual count is the whole point: on this page "you're both in Guntur and
 * 2 more" is a reason to connect, where a generic suggestion is noise. Anyone
 * already connected is filtered out server-side, so this list is always
 * something you can act on.
 */
export function CommunityPeersModule() {
  const authId = useStore((s) => s.authUser?.id);
  const joinedMap = useStore((s) => s.joined);
  const [peers, setPeers] = useState<CommunityPeer[] | null>(null);

  // Re-runs when memberships change, so joining a community refreshes who it
  // suggests without a reload.
  const joinedKey = useMemo(
    () => Object.keys(joinedMap).filter((k) => joinedMap[k]).sort().join(","),
    [joinedMap],
  );

  useEffect(() => {
    if (!authId) return;
    let alive = true;
    void fetchCommunityPeers(6).then((rows) => {
      if (alive) setPeers(rows);
    });
    return () => {
      alive = false;
    };
  }, [authId, joinedKey]);

  // Nothing to suggest yet — say nothing rather than hold an empty card open.
  if (!authId || (peers && peers.length === 0)) return null;

  return (
    <RailCard>
      {/* Short enough to sit on one line in a 280px rail. The longer phrasing
          truncated to "People in your communit…"; the community angle is
          carried by the mutual-communities line under each name anyway. */}
      <RailHeader title="People you may know" href="/explore" />
      {peers === null ? (
        <div className="mt-1 space-y-3" aria-label="Loading suggestions">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-2.5">
              <span className="size-9 animate-pulse rounded-full bg-card-2" />
              <span className="flex-1 space-y-1.5">
                <span className="block h-3 w-24 animate-pulse rounded bg-card-2" />
                <span className="block h-2.5 w-32 animate-pulse rounded bg-card-2" />
              </span>
            </div>
          ))}
        </div>
      ) : (
        /*
          Text owns the column; the action sits under it at its natural width.

          Inline beside the name, the action always won: ConnectButton is not
          one width — "Connect", "Revoke request", "Checking…", or Accept AND
          Decline together, depending on where the connection stands. On an
          incoming request those two left a name rendering as "Ma…" over a
          company reading "ABC…", which defeats the point of showing a person.

          Full-width buttons fixed the names and broke everything else: three
          solid blue bars down a narrow rail, with no seam telling you which
          person each one belonged to. So the button keeps its natural size and
          sits indented under the text it acts on, and a hairline separates
          each person from the next.
        */
        <ul className="-mb-1 divide-y divide-line/70">
          {peers.slice(0, 3).map((p) => (
            <li key={p.id} className="flex gap-2.5 py-3 first:pt-1.5 last:pb-1">
              <FastLink
                href={profilePath({ id: p.id, handle: p.handle, name: p.name })}
                aria-label={`View ${p.name}'s profile`}
                className="shrink-0 rounded-full"
              >
                <Avatar name={p.name} src={p.avatarUrl} size={38} />
              </FastLink>
              <div className="min-w-0 flex-1">
                <FastLink
                  href={profilePath({ id: p.id, handle: p.handle, name: p.name })}
                  className="flex items-center gap-1 text-[13px] font-semibold text-ink transition hover:text-brand"
                >
                  <span className="truncate">{p.name}</span>
                  {p.verified ? <Verified className="size-3.5 shrink-0" /> : null}
                </FastLink>
                <span
                  className="block truncate text-[11px] font-medium text-community"
                  title={p.sharedNames.join(", ")}
                >
                  <span className="tabular-nums">{p.mutual}</span> mutual communit
                  {p.mutual === 1 ? "y" : "ies"}
                </span>
                {p.company ? (
                  <span className="block truncate text-[11px] text-ink-3" title={p.company}>
                    {p.company}
                  </span>
                ) : null}
                <div className="mt-2 flex">
                  <ConnectButton name={p.name} profileId={p.id} />
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </RailCard>
  );
}

/** Events that belong to a community — the only ones that fit this page. */
export function CommunityEventsModule() {
  const events = useStore((s) => s.events);
  const communityEvents = events.filter((e) => !!e.communityId);

  return (
    <RailCard>
      <RailHeader title="Community events" href="/events" />
      {communityEvents.length ? (
        <div className="mt-1 space-y-1">
          {communityEvents.slice(0, 2).map((e) => (
            <div key={e.id} className="-mx-1.5 rounded-xl px-1.5 py-2 transition hover:bg-card-2/80">
              <EventCard event={e} variant="compact" />
            </div>
          ))}
        </div>
      ) : (
        <EmptyLine text="Events hosted inside a community show up here." />
      )}
    </RailCard>
  );
}

export function CommunityCreateModule() {
  return (
    <CtaCard
      icon={Users}
      tint="bg-community/12 text-community"
      title="Official Communities"
      body="Explore verified district and manufacturing business channels."
      label="Explore channels"
      href="/communities"
    />
  );
}

/* ─── Events ───────────────────────────────────────────────────────────── */

export function EventsYoursModule() {
  const events = useStore((s) => s.events);
  const registered = useStore((s) => s.registered);
  const interested = useStore((s) => s.eventInterested);

  const mine = events.filter((e) => registered[e.id] || interested[e.id]);

  return (
    <RailCard>
      <RailHeader title="Your events" href="/events" />
      {mine.length ? (
        <div className="mt-1 space-y-1">
          {mine.slice(0, 3).map((e) => (
            <div key={e.id} className="-mx-1.5 rounded-xl px-1.5 py-2 transition hover:bg-card-2/80">
              <EventCard event={e} variant="compact" />
              <p className="mt-1 pl-0.5 text-[10.5px] font-semibold tracking-wide text-ink-3 uppercase">
                {registered[e.id] ? "Going" : "Interested"}
              </p>
            </div>
          ))}
        </div>
      ) : (
        <EmptyLine text="Register for an event and it shows up here with the date." />
      )}
    </RailCard>
  );
}

export function EventHostModule() {
  return (
    <CtaCard
      icon={CalendarPlus}
      tint="bg-events/12 text-events"
      title="Host an event"
      body="Run a meetup, demo or webinar for the businesses you trade with."
      label="Create event"
      onClick={() => openCreateSheet("event")}
    />
  );
}

/* ─── Leaderboard ──────────────────────────────────────────────────────── */

/**
 * Leaderboard — the feed's rail card, showing the top ten.
 *
 * Deliberately the same data path as /leaderboard: fetch, then rankLeaders. If
 * this computed its own order the rail and the page would drift apart the first
 * time either changed, and the member would be told two different truths about
 * the same ten people.
 *
 * Ten rows in a 272px column has to stay quiet, so a row is rank, avatar, name
 * and score — no role, no city, no trend arrow. Those live on the page, which
 * is one click away and has the width for them.
 */
export function LeaderboardTopModule() {
  const authId = useStore((s) => s.authUser?.id);
  const meName = useStore((s) => s.userProfile.name);

  const [top, setTop] = useState<RankedLeader[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;

    const load = async () => {
      try {
        const { leaders, error } = await fetchLeaderboardFromSupabase();
        if (!alive) return;
        // An error with rows is still worth showing; an error with none is not.
        if (error && leaders.length === 0) {
          setFailed(true);
          setTop([]);
          return;
        }
        setFailed(false);
        setTop(rankLeaders(leaders, "").slice(0, 10));
      } catch {
        if (!alive) return;
        setFailed(true);
        setTop([]);
      }
    };

    void load();
    // The same channel the leaderboard page listens on, so a rank that moves
    // while you are reading the feed moves here too.
    const stop = subscribeToLeaderboard(() => void load());
    return () => {
      alive = false;
      stop();
    };
  }, []);

  return (
    <RailCard>
      <RailHeader title="Leaderboard" href="/leaderboard" />

      {top === null ? (
        /* Ten rows of skeleton, not a spinner: the card keeps its height, so the
           events and people cards below it do not jump when this resolves. */
        <ul className="mt-1 space-y-2" aria-hidden>
          {Array.from({ length: 10 }).map((_, i) => (
            <li key={i} className="flex items-center gap-2.5">
              <span className="h-4 w-4 shrink-0 rounded bg-card-2" />
              <span className="size-7 shrink-0 rounded-full bg-card-2" />
              <span className="h-3 flex-1 rounded bg-card-2" />
            </li>
          ))}
        </ul>
      ) : failed ? (
        <EmptyLine text="Live rankings are unavailable right now." />
      ) : top.length === 0 ? (
        <EmptyLine text="Rankings appear once members start earning points." />
      ) : (
        <ol className="mt-1 space-y-0.5">
          {top.map((leader) => {
            const isMe = Boolean(
              (authId && leader.id === authId) ||
                (meName && leader.name.trim().toLowerCase() === meName.trim().toLowerCase()),
            );
            return (
              <li key={leader.id}>
                <FastLink
                  href={profilePath({
                    id: leader.id,
                    name: leader.name,
                    handle: leader.handle,
                    selfId: authId,
                    selfName: meName,
                  })}
                  className={cn(
                    "flex items-center gap-2.5 rounded-xl px-1.5 py-1.5 transition hover:bg-card-2",
                    isMe && "bg-brand/8",
                  )}
                >
                  {/* Gold for the top three, muted for the rest — the only
                      colour in the list, so the podium reads without a legend.
                      tabular-nums keeps 1 and 10 the same width. */}
                  <span
                    className={cn(
                      "w-4 shrink-0 text-right text-[12px] font-black tabular-nums",
                      leader.rank <= 3 ? "text-gold" : "text-ink-3",
                    )}
                  >
                    {leader.rank}
                  </span>
                  <Avatar name={leader.name} src={leader.avatarUrl} size={28} />
                  <span className="flex min-w-0 flex-1 items-center gap-1">
                    <span className="truncate text-[13px] font-semibold text-ink">
                      {leader.name}
                    </span>
                    {leader.verified ? <Verified className="size-3.5 shrink-0" /> : null}
                  </span>
                  <span className="shrink-0 text-[12px] font-bold tabular-nums text-ink-2">
                    {leader.reputation}
                  </span>
                </FastLink>
              </li>
            );
          })}
        </ol>
      )}
    </RailCard>
  );
}

export function StandingModule() {
  const profile = useStore((s) => s.userProfile);
  const business = useStore((s) => s.userBusiness);
  const posts = useStore((s) => s.posts);
  const authId = useStore((s) => s.authUser?.id);

  const myPosts = posts.filter((p) => p.authorId && p.authorId === authId).length;

  const rows: { label: string; value: string }[] = [
    { label: "Trust score", value: profile.trust != null ? String(profile.trust) : "—" },
    { label: "Posts", value: String(myPosts) },
  ];

  return (
    <RailCard>
      <div className="flex items-center gap-2.5">
        <span className="flex size-9 items-center justify-center rounded-xl bg-gold/12 text-gold">
          <Trophy className="size-4" strokeWidth={2} />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-[13px] font-bold tracking-tight text-ink">
            {business.name || profile.name || "Your standing"}
          </h2>
          <p className="truncate text-[11px] text-ink-3">
            {profile.verified ? "Verified member" : "Unverified — verify to rank higher"}
          </p>
        </div>
      </div>
      <dl className="mt-3 grid grid-cols-3 gap-1.5">
        {rows.map((r) => (
          <div key={r.label} className="rounded-xl bg-card-2/70 px-2 py-2 text-center">
            <dt className="text-[10px] font-medium tracking-wide text-ink-3 uppercase">
              {r.label}
            </dt>
            <dd className="mt-0.5 text-[15px] font-black tabular-nums text-ink">{r.value}</dd>
          </div>
        ))}
      </dl>
      <FastLink
        href="/profile"
        className="mt-3 inline-flex items-center gap-1 text-[12px] font-bold text-brand transition hover:underline"
      >
        Improve your profile <ArrowUpRight className="size-3.5" />
      </FastLink>
    </RailCard>
  );
}

export function PointsGuideModule() {
  return (
    <RailCard>
      <RailHeader title="How points are earned" />
      <ul className="mt-0.5 space-y-2">
        {POINT_GUIDE.slice(0, 4).map((c) => {
          const Icon = c.icon;
          const top = c.actions[0];
          return (
            <li key={c.id} className="flex items-start gap-2.5">
              <span
                className={cn(
                  "flex size-7 shrink-0 items-center justify-center rounded-[9px]",
                  c.tint,
                  c.accent,
                )}
              >
                <Icon className="size-3.5" strokeWidth={2} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-[12.5px] font-semibold text-ink">{c.title}</span>
                {top ? (
                  <span className="block truncate text-[11px] text-ink-3">
                    {top.label} <span className="font-bold text-success">{top.points}</span>
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ul>
    </RailCard>
  );
}

/* ─── Affiliate programme ──────────────────────────────────────────────
 *
 * Three cards, ONE read.
 *
 * Each of these used to call the affiliate loader for itself. Standing on
 * /refer — which renders all three of them beside the portal — therefore fired
 * the same offers/balances/ledger queries FOUR times per page load, and the
 * four answers could disagree with each other: the rail could still be saying
 * "not joined" seconds after the portal said "pending". They now share
 * `useAffiliateHome`, which fetches once per member, hands the same snapshot to
 * every subscriber, and refetches for all of them when the portal changes
 * something.
 *
 * Two modules that used to sit here are gone: the invite link and the "how
 * rewards work" ladder. No rail plan referenced either, and the ladder walked
 * through milestones the database has never had.
 */

function AffiliateStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-card-2 px-2.5 py-2">
      <p className="text-[10px] font-semibold text-ink-3">{label}</p>
      <p className="mt-0.5 text-[13px] font-extrabold tabular-nums tracking-tight text-ink">{value}</p>
    </div>
  );
}

export function AffiliatePartnerModule() {
  const { home, stats } = useAffiliateHome();
  const [copied, setCopied] = useState(false);

  /* Nothing to say while it loads, and nothing to invent if the read failed —
     the portal is where a failure gets explained, not a sidebar card. */
  if (!home || home.error) return null;

  const partner = home.partner;

  if (!partner) {
    return (
      <RailCard>
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <Handshake className="size-4" strokeWidth={2} />
          </span>
          <h2 className="text-[13px] font-bold tracking-tight text-ink">Partner programme</h2>
        </div>
        <p className="mt-2 text-[12px] leading-relaxed text-ink-3">
          {home.offers.length === 1
            ? "One offer pays a commission when someone buys through your link. Apply once, and every offer the team opens after this is yours to pick up."
            : home.offers.length > 1
              ? `${home.offers.length} offers pay a commission when someone buys through your link. Apply once, then pick the ones you want to sell.`
              : "Nothing is open to promote this minute. Apply now and you are already approved when the next course or event goes on sale."}
        </p>
        <FastLink href="/refer" className={cn(btn("soft", "sm"), "mt-2.5 w-full")}>
          {home.offers.length ? "See what pays" : "About the programme"}
        </FastLink>
      </RailCard>
    );
  }

  if (partner.status !== "active") {
    const pending = partner.status === "pending";
    return (
      <RailCard>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[13px] font-bold tracking-tight text-ink">Partner programme</h2>
          <span className={cn("pill", pending ? "bg-warning/10 text-warning" : "bg-danger/10 text-danger")}>
            {pending ? "Under review" : "Not active"}
          </span>
        </div>
        <p className="mt-2 text-[12px] leading-relaxed text-ink-3">
          {pending
            ? "Your application is with the team. Your links start earning once it is approved."
            : partner.statusNote || "Your partner account is not active, so links do not earn right now."}
        </p>
        <FastLink href="/refer" className={cn(btn("soft", "sm"), "mt-2.5 w-full")}>
          Open the portal
        </FastLink>
      </RailCard>
    );
  }

  const code = partner.code;

  async function copyCode() {
    const ok = await copyTextToClipboard(code);
    if (!ok) {
      toast("Could not copy the code", "danger");
      return;
    }
    setCopied(true);
    toast("Partner code copied", "success");
    window.setTimeout(() => setCopied(false), 1600);
  }

  return (
    <RailCard>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[13px] font-bold tracking-tight text-ink">Partner programme</h2>
        <span className="pill bg-success/10 text-success">Active</span>
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-card-2 px-2.5 py-2">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold text-ink-3">Your code</p>
          <p className="truncate font-mono text-[13px] font-extrabold tracking-wide text-ink">{code}</p>
        </div>
        <button
          type="button"
          onClick={() => void copyCode()}
          className={cn(btn("soft", "sm"), "shrink-0")}
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>

      <div className="mt-2 grid grid-cols-2 gap-2">
        <AffiliateStat label="Available" value={formatInr(home.balances.availableInr)} />
        <AffiliateStat label="Pending" value={formatInr(home.balances.pendingInr)} />
      </div>

      {/* Both numbers above can sit at zero for two opposite reasons. This is
          the line that tells them apart without opening the portal. Absent
          rather than zeroed when the stats read did not land. */}
      {stats && (
        <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
          {stats.clicksTotal === 0
            ? "No one has opened one of your links yet."
            : `${stats.clicksTotal.toLocaleString("en-IN")} link opens · ${stats.clicks30d.toLocaleString("en-IN")} in the last 30 days.`}
        </p>
      )}

      <FastLink href="/refer" className={cn(btn("soft", "sm"), "mt-2.5 w-full")}>
        Open the portal
      </FastLink>
    </RailCard>
  );
}

export function AffiliateOffersModule() {
  const { home, stats } = useAffiliateHome();
  const partner = home?.partner ?? null;

  const live = (home?.offers ?? []).filter((o) => o.canPromote);
  /* With nothing approved yet, listing what to go and activate is more use
     than an empty list of links. */
  const shown = (live.length ? live : (home?.offers ?? [])).slice(0, 3);

  if (!home || home.error || !partner || partner.status !== "active" || !shown.length) return null;

  const code = partner.code;

  return (
    <RailCard>
      <RailHeader title="Your offers" href="/refer" action="All" />
      <ul className="mt-1 space-y-2">
        {shown.map((offer) => {
          const earn = estimatedEarning(offer);
          const link = offer.canPromote ? offerLink(offer, code) : null;
          return (
            <li key={offer.id} className="rounded-xl bg-card-2 px-2.5 py-2">
              <p className="truncate text-[12.5px] font-semibold text-ink" title={offer.title}>
                {offer.title}
              </p>
              <p className="mt-0.5 text-[11px] text-ink-3">
                {commissionLabel(offer)}
                {earn > 0 ? ` · ${formatInr(earn)} a sale` : ""}
                {stats && offer.canPromote
                  ? ` · ${(stats.byOffer[offer.id] ?? 0).toLocaleString("en-IN")} opens`
                  : ""}
              </p>
              {link ? (
                <div className="mt-1.5 flex gap-1.5">
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await copyTextToClipboard(link);
                      toast(ok ? "Share link copied" : "Could not copy the link", ok ? "success" : "danger");
                    }}
                    className={cn(btn("soft", "sm"), "flex-1")}
                  >
                    <Copy className="size-3.5" /> Link
                  </button>
                  <a
                    href={shareCopy(offer, code).whatsapp}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cn(btn("soft", "sm"), "flex-1")}
                  >
                    <Share2 className="size-3.5" /> Share
                  </a>
                </div>
              ) : (
                <p className="mt-1 text-[11px] font-semibold text-brand">
                  {offer.enrollment?.status === "pending"
                    ? "Application in review"
                    : offer.requiresApplication
                      ? "Apply in the portal"
                      : "Activate in the portal"}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </RailCard>
  );
}

export function AffiliatePayoutStatusModule() {
  const { home } = useAffiliateHome();
  const partner = home?.partner ?? null;

  if (!home || home.error || !partner || partner.status !== "active") return null;

  const hasDestination =
    partner.payoutMethod === "upi" ? Boolean(partner.payoutUpi) : Boolean(partner.payoutBankAcc);
  const available = home.balances.availableInr;
  const latest = home.payouts[0] ?? null;

  return (
    <RailCard>
      <RailHeader title="Payouts" href="/refer?tab=payouts" action="Manage" />
      <div className="mt-1 space-y-2">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[12px] text-ink-3">Available</span>
          <span className="text-[15px] font-extrabold tabular-nums tracking-tight text-ink">
            {formatInr(available)}
          </span>
        </div>

        {!hasDestination ? (
          <p className="text-[11.5px] leading-relaxed text-warning">
            No payout destination yet — add a UPI ID or bank account before your first withdrawal.
          </p>
        ) : available >= AFFILIATE_MIN_PAYOUT_INR ? (
          <p className="text-[11.5px] leading-relaxed text-ink-3">
            Enough to withdraw. The team settles requests by hand.
          </p>
        ) : (
          <p className="text-[11.5px] leading-relaxed text-ink-3">
            {formatInr(AFFILIATE_MIN_PAYOUT_INR)} is the minimum payout.
            {home.balances.pendingInr > 0
              ? ` ${formatInr(home.balances.pendingInr)} is still clearing its refund window.`
              : ""}
          </p>
        )}

        {latest && (
          <div className="rounded-xl bg-card-2 px-2.5 py-2">
            <p className="text-[10px] font-semibold text-ink-3">Last request</p>
            <p className="mt-0.5 text-[12px] font-semibold text-ink">
              {formatInr(latest.amountInr)}
              <span className="ml-1.5 font-medium text-ink-3">
                {latest.status === "paid"
                  ? `paid${latest.netPaidInr === null ? "" : ` · ${formatInr(latest.netPaidInr)} net`}`
                  : latest.status === "rejected"
                    ? "rejected"
                    : latest.status === "processing"
                      ? "being processed"
                      : "awaiting settlement"}
              </span>
            </p>
          </div>
        )}
      </div>
    </RailCard>
  );
}
