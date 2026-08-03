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
import {
  ArrowUpRight,
  CalendarPlus,
  Check,
  ClipboardList,
  Copy,
  Gift,
  Plus,
  Share2,
  Sparkles,
  Store,
  Trophy,
  Users,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Verified } from "@/components/ui/badge";
import { ConnectButton } from "@/components/actions/buttons";
import { EventCard } from "@/components/events/event-card";
import { PersonCard } from "@/components/people/person-card";
import { OfficialBadge } from "@/components/communities/official-badge";
import { btn } from "@/components/ui/button";
import { fetchCommunityPeers, type CommunityPeer } from "@/lib/community-people";
import { profilePath } from "@/lib/profiles";
import { formatIndianBudget } from "@/lib/marketplace-rfq";
import { communityPathSlug } from "@/lib/entities";
import { districtStateCode, resolveDistrict } from "@/lib/districts";
import { POINT_GUIDE } from "@/lib/leaderboard";
import { absoluteInviteUrl, ensureMyReferralCode } from "@/lib/referrals";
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
  const rfqs = useStore((s) => s.rfqs);
  const products = useStore((s) => s.products);
  const myBusinessId = useStore((s) => s.userBusiness.id);
  const myCategory = useStore((s) => s.userBusiness.category);

  const brief = useMemo(() => {
    const myTitles = products
      .filter((p) => myBusinessId && p.businessId === myBusinessId)
      .map((p) => p.title.toLowerCase());
    const terms = [...myTitles, myCategory?.toLowerCase() ?? ""]
      .join(" ")
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 3);

    if (!terms.length) {
      return "Add your products and business category — Unik AI then matches live buyer requirements to what you actually sell.";
    }
    const matches = rfqs.filter((r) => {
      const hay = `${r.title} ${r.category ?? ""}`.toLowerCase();
      return terms.some((t) => hay.includes(t));
    });
    if (!matches.length) {
      return rfqs.length
        ? `No open requirement matches your catalogue yet — ${rfqs.length} other${rfqs.length === 1 ? " is" : "s are"} live in the marketplace.`
        : "No open requirements in the marketplace right now. Unik AI will surface them here as buyers post.";
    }
    return `${matches.length} open requirement${matches.length === 1 ? "" : "s"} match your catalogue — "${matches[0].title.slice(0, 60)}" is the closest fit.`;
  }, [products, myBusinessId, myCategory, rfqs]);

  return (
    <RailCard className="relative overflow-hidden border-ai/15 bg-gradient-to-br from-ai/[0.07] via-card to-brand/[0.04]">
      <div
        className="pointer-events-none absolute -top-10 -right-8 size-28 rounded-full bg-ai/10 blur-2xl"
        aria-hidden
      />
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

export function OpenRfqsModule() {
  const rfqs = useStore((s) => s.rfqs);
  return (
    <RailCard>
      <RailHeader title="Open requirements" href="/marketplace" />
      {rfqs.length > 0 ? (
        <ul className="-mx-2 flex flex-col">
          {rfqs.slice(0, 3).map((r) => (
            <li key={r.id}>
              <FastLink
                href={`/rfq/${encodeURIComponent(r.id)}`}
                className="group block rounded-xl px-2 py-2 transition hover:bg-card-2/70"
              >
                <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-ink group-hover:text-brand">
                  {r.title}
                </span>
                <span className="mt-1 block text-[11.5px] text-ink-3">
                  {r.budget ? `${formatIndianBudget(r.budget)} · ` : ""}
                  {r.quotes} quote{r.quotes === 1 ? "" : "s"} · {r.closes}
                </span>
              </FastLink>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyLine text="New trade leads will appear here." />
      )}
    </RailCard>
  );
}

export function EventsUpcomingModule() {
  const events = useStore((s) => s.events);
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
        <EmptyLine text="Events from your network show up here." />
      )}
    </RailCard>
  );
}

export function PeopleModule() {
  const authUser = useStore((s) => s.authUser);
  const meName = useStore((s) => s.userProfile.name);
  const suggestions = useStore((s) =>
    s.suggestions.filter((p) => {
      if (authUser?.id && p.id === authUser.id) return false;
      const n = (p.name || "").trim().toLowerCase();
      if (meName && n === meName.trim().toLowerCase()) return false;
      if (authUser?.name && n === authUser.name.trim().toLowerCase()) return false;
      return true;
    }),
  );
  return (
    <RailCard>
      <RailHeader title="People to know" href="/explore" />
      {suggestions.length > 0 ? (
        <div className="mt-1 space-y-3">
          {suggestions.slice(0, 3).map((p) => (
            <PersonCard key={p.name} person={p} variant="row" />
          ))}
        </div>
      ) : (
        <EmptyLine text="Suggested connections appear as you grow." />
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
      title="Start a community"
      body="Bring your trade, town or supply chain together in one place."
      label="Create community"
      onClick={() => openComposer("community")}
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

/* ─── Marketplace ──────────────────────────────────────────────────────── */

export function RfqsMineModule() {
  const rfqs = useStore((s) => s.rfqs);
  const myCity = useStore((s) => s.userProfile.city);
  const myCompany = useStore((s) => s.userBusiness.name);

  /* The store's RFQ rows carry no buyer id, so "mine" is matched on the
     business identity shown on them. Shown only when it finds something —
     better to omit the card than to claim an empty pipeline. */
  const mine = useMemo(() => {
    const city = (myCity || "").trim().toLowerCase();
    const company = (myCompany || "").trim().toLowerCase();
    if (!city && !company) return [];
    return rfqs.filter((r) => {
      const hay = `${r.title} ${r.city ?? ""}`.toLowerCase();
      return (company && hay.includes(company)) || (city && (r.city || "").toLowerCase() === city);
    });
  }, [rfqs, myCity, myCompany]);

  if (!mine.length) return null;

  return (
    <RailCard>
      <RailHeader title="Requirements near you" href="/marketplace" />
      <ul className="-mx-2 mt-0.5 flex flex-col">
        {mine.slice(0, 3).map((r) => (
          <li key={r.id}>
            <FastLink
              href="/marketplace"
              className="group block rounded-xl px-2 py-2 transition hover:bg-card-2/70"
            >
              <span className="line-clamp-2 text-[13px] font-semibold leading-snug text-ink group-hover:text-brand">
                {r.title}
              </span>
              <span className="mt-1 block text-[11.5px] text-ink-3">
                {r.city ? `${r.city} · ` : ""}
                <span className="tabular-nums">{r.quotes}</span> quote{r.quotes === 1 ? "" : "s"}
              </span>
            </FastLink>
          </li>
        ))}
      </ul>
    </RailCard>
  );
}

export function MarketPostModule() {
  return (
    <CtaCard
      icon={ClipboardList}
      tint="bg-market/12 text-market"
      title="Post a requirement"
      body="Describe what you need. Verified suppliers quote you back."
      label="Post requirement"
      onClick={() => openCreateSheet("requirement")}
    />
  );
}

export function SuppliersModule() {
  const products = useStore((s) => s.products);
  const picks = products.slice(0, 3);
  return (
    <RailCard>
      <RailHeader title="Fresh in the market" href="/marketplace" />
      {picks.length ? (
        <ul className="-mx-1.5 mt-0.5 flex flex-col">
          {picks.map((p) => (
            <li key={p.id}>
              <FastLink
                href={`/product/${p.slug || p.id}`}
                className="group flex items-center gap-2.5 rounded-xl px-1.5 py-1.5 transition hover:bg-card-2/70"
              >
                {/**
                 * Neutral, because these tiles are decoration.
                 *
                 * They were per-product gradients — one green, one teal, one
                 * purple — which put the verification colour on a plain
                 * product thumbnail. Green has to mean "checked" the instant
                 * it is seen, and it cannot if it also means "this row has an
                 * icon". The product name and price carry the row.
                 */}
                <span
                  className="flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-card-2 text-ink-3 ring-1 ring-line"
                  aria-hidden
                >
                  <Store className="size-4" strokeWidth={2} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12.5px] font-semibold text-ink group-hover:text-brand">
                    {p.title}
                  </span>
                  <span className="block truncate text-[11px] text-ink-3">
                    {[p.price, p.city].filter(Boolean).join(" · ")}
                  </span>
                </span>
              </FastLink>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyLine text="Listings from verified sellers appear here." />
      )}
    </RailCard>
  );
}

/* ─── Leaderboard ──────────────────────────────────────────────────────── */

export function StandingModule() {
  const profile = useStore((s) => s.userProfile);
  const business = useStore((s) => s.userBusiness);
  const reviews = useStore((s) => s.dealReviews);
  const posts = useStore((s) => s.posts);
  const authId = useStore((s) => s.authUser?.id);

  const myPosts = posts.filter((p) => p.authorId && p.authorId === authId).length;

  const rows: { label: string; value: string }[] = [
    { label: "Trust score", value: profile.trust != null ? String(profile.trust) : "—" },
    { label: "Reviews", value: String(reviews.length) },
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

/* ─── Refer ────────────────────────────────────────────────────────────── */

export function InviteLinkModule() {
  const authUser = useStore((s) => s.authUser);
  const name = useStore((s) => s.userProfile.name);
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let alive = true;
    if (!authUser?.id) return;
    void ensureMyReferralCode(authUser.id, name).then((c) => {
      if (alive) setCode(c);
    });
    return () => {
      alive = false;
    };
  }, [authUser?.id, name]);

  const url = code ? absoluteInviteUrl(code) : "";

  async function copy() {
    if (!url) return;
    const ok = await copyTextToClipboard(url);
    if (!ok) {
      toast("Could not copy the link", "danger");
      return;
    }
    setCopied(true);
    toast("Invite link copied", "success");
    window.setTimeout(() => setCopied(false), 1600);
  }

  async function share() {
    if (!url) return;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({ title: "Join me on Unikbiz", url });
        return;
      } catch {
        /* dismissed — fall through to copy */
      }
    }
    await copy();
  }

  return (
    <RailCard className="border-gold/20 bg-gradient-to-br from-gold/[0.07] via-card to-card">
      <div className="flex items-center gap-2.5">
        <span className="flex size-8 items-center justify-center rounded-xl bg-gold/15 text-gold">
          <Gift className="size-4" strokeWidth={2} />
        </span>
        <h2 className="text-[13px] font-bold tracking-tight text-ink">Your invite link</h2>
      </div>
      <p className="mt-2.5 truncate rounded-xl bg-card-2/80 px-2.5 py-2 font-mono text-[11px] text-ink-2">
        {code ? url.replace(/^https?:\/\//, "") : "Preparing your link…"}
      </p>
      <div className="mt-2 flex gap-1.5">
        <button
          type="button"
          onClick={() => void copy()}
          disabled={!code}
          className={cn(btn("soft", "sm"), "flex-1")}
        >
          {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
          {copied ? "Copied" : "Copy"}
        </button>
        <button
          type="button"
          onClick={() => void share()}
          disabled={!code}
          className={cn(btn("market", "sm"), "flex-1")}
        >
          <Share2 className="size-3.5" /> Share
        </button>
      </div>
    </RailCard>
  );
}

export function InviteProgressModule() {
  return (
    <RailCard>
      <RailHeader title="How rewards work" href="/refer" action="Details" />
      <ol className="mt-1 space-y-2.5">
        {[
          { step: "Share your link", body: "Anyone who signs up through it is credited to you." },
          { step: "They activate", body: "Rewards unlock once the business is set up and verified." },
          { step: "You both earn", body: "Milestones and rewards land on your Invite & Earn page." },
        ].map((s, i) => (
          <li key={s.step} className="flex gap-2.5">
            <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand/10 text-[10px] font-black tabular-nums text-brand">
              {i + 1}
            </span>
            <span className="min-w-0">
              <span className="block text-[12.5px] font-semibold text-ink">{s.step}</span>
              <span className="block text-[11.5px] leading-relaxed text-ink-3">{s.body}</span>
            </span>
          </li>
        ))}
      </ol>
    </RailCard>
  );
}
