"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BadgeCheck,
  Loader2,
  MapPin,
  MessageCircle,
  MessagesSquare,
  Plus,
  RefreshCw,
  Search,
  Users,
  X,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { JoinButton } from "@/components/actions/buttons";
import { CommunityCard, CommunityRow } from "@/components/communities/community-card";
import {
  districtStateCode,
  resolveDistrict,
  STATE_CODES,
  STATE_LABEL,
  type StateCode,
} from "@/lib/districts";
import { communityPathSlug } from "@/lib/entities";
import { openComposer, useStore } from "@/lib/store";
import { refetchNow } from "@/lib/supabase/live";
import type { Community } from "@/lib/mock";
import { cn } from "@/lib/utils";

/*
  Communities is a gazetteer, not a feed of groups.

  Nearly everything in here is an official district community — one per district
  of Telangana and Andhra Pradesh today, every district in India eventually. The
  old page rendered them as gradient cover cards, three across, each repeating
  the same "1 members · Business" line: at 59 entries that is a wall of identical
  tiles, and at 700 it is unusable. Cover art cannot differentiate places, and a
  grid cannot be scanned alphabetically.

  So this reads like an index of places, which is what it is:
    · the member's own district first, because that is the one they came for
    · a search field pinned to the top, because typing beats scrolling past 700
    · districts grouped under their state, alphabetical inside, collapsible —
      the shape of the registry itself, and one line per state once the list
      covers all of India
    · a state colour on each row, so "which state is this" needs no reading
  Cards survive only for topic communities, where a cover and a blurb actually
  carry information.
*/

/** Two states today, so two hues — the stripe encodes data, not decoration. */
const STATE_STYLE: Record<StateCode, { bar: string; text: string; soft: string }> = {
  TG: { bar: "bg-brand", text: "text-brand", soft: "bg-brand/10" },
  AP: { bar: "bg-events", text: "text-events", soft: "bg-events/10" },
};

type Segment = "all" | "joined" | "open";

function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (!words.length) return "–";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}

/**
 * A community's home state.
 *
 * The stored column wins — it is what the creator picked, or what migration
 * 0114 backfilled. Resolution from the district name is the fallback for rows
 * created before the column existed.
 */
function stateOf(c: Community): StateCode | null {
  if (c.state) {
    const hit = STATE_CODES.find((code) => STATE_LABEL[code] === c.state);
    if (hit) return hit;
  }
  return districtStateCode(c.district || c.name);
}

function isDistrict(c: Community): boolean {
  return (c.type || "").toLowerCase() === "district" || !!c.district;
}

/**
 * An *official* district community — one of the ~700 place communities the
 * platform runs. This is the only set collapsed into the single card at the top,
 * and it is deliberately the same test the card's own lookup uses: whatever this
 * hides from the list, that card shows.
 *
 * `verified` has to be part of it. A member creating a community picks a state
 * and district too (they are stored on the row), so testing `isDistrict` alone
 * would hide a member's brand-new community from the list while the card — which
 * only ever shows a verified community — would never show it either. It would
 * simply vanish from the page.
 */
function isOfficialDistrict(c: Community): boolean {
  return c.verified === true && isDistrict(c);
}

export function CommunitiesScreen() {
  const communities = useStore((s) => s.communities);
  const joinedMap = useStore((s) => s.joined);
  // The profile stores a city, not a district — "Secunderabad" has to find
  // Hyderabad, so the city goes through the district aliases first.
  const myCity = useStore((s) => s.userProfile.city);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState<Segment>("all");
  const searchRef = useRef<HTMLInputElement>(null);

  // Always re-pull on mount so refresh / navigation shows Supabase communities.
  useEffect(() => {
    let active = true;
    setRefreshing(true);
    void refetchNow().finally(() => {
      if (active) setRefreshing(false);
    });
    return () => {
      active = false;
    };
  }, []);

  async function refresh() {
    setRefreshing(true);
    await refetchNow();
    setRefreshing(false);
  }

  const isJoined = (c: Community) => !!joinedMap[c.id] || !!c.joined;

  /**
   * The member's own district community — the reason most people open this page.
   *
   * Only official district communities are eligible, and exact matches beat
   * loose ones. Without both rules a member in Hyderabad was shown "Hyderabad
   * Hub" — a topic group that merely contains the word — as their district.
   */
  const mine = useMemo(() => {
    const ref = resolveDistrict(myCity);
    if (!ref) return null;
    const want = ref.name.toLowerCase();
    // The Official slot is only ever a genuine platform-run district community.
    // A member-made community could carry a district too, so requiring `verified`
    // keeps an unofficial group from ever taking the official slot — the trust
    // badge and the auto-join both hang off `verified`, and only staff can set it.
    const pool = communities.filter(isOfficialDistrict);
    const key = (c: Community) => (c.district || c.name).trim().toLowerCase();

    return (
      pool.find((c) => (c.district || "").trim().toLowerCase() === want) ??
      pool.find((c) => c.name.trim().toLowerCase() === want) ??
      pool.find((c) => ref.aliases.includes(key(c))) ??
      pool.find((c) => ref.aliases.some((a) => a.length > 3 && key(c).includes(a))) ??
      null
    );
  }, [communities, myCity]);

  /**
   * The list below the card — literally everything the card does not show.
   * Only the official district directory is collapsed up there; a member-made
   * group (even one that named a district when it was created) and a platform-run
   * topic community both belong here. Because this is the exact complement of
   * `isOfficialDistrict`, no community can fall between the two sections.
   * Showing all ~700 districts to everyone was the noise nobody asked to scroll.
   */
  const groups = useMemo(
    () => communities.filter((c) => !isOfficialDistrict(c)),
    [communities],
  );

  const joinedCount = useMemo(
    () => groups.filter(isJoined).length,
    // joinedMap identity changes on every join, which is exactly when this
    // should recount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groups, joinedMap],
  );
  const joinedGroups = useMemo(
    () =>
      groups
        .filter(isJoined)
        .sort((a, b) => {
          if (!!a.activity !== !!b.activity) return a.activity ? -1 : 1;
          return a.name.localeCompare(b.name);
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [groups, joinedMap],
  );

  /** Search over the member-made groups by name, blurb and location. */
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return groups
      .filter((c) => {
        if (segment === "joined" && !isJoined(c)) return false;
        if (segment === "open" && isJoined(c)) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          (c.blurb || "").toLowerCase().includes(q) ||
          (c.location || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (isJoined(a) !== isJoined(b)) return isJoined(a) ? -1 : 1;
        if (!!a.activity !== !!b.activity) return a.activity ? -1 : 1;
        return a.name.localeCompare(b.name);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groups, query, segment, joinedMap]);

  const filtering = !!query.trim() || segment !== "all";
  const loading = refreshing && communities.length === 0;

  return (
    <div className="space-y-5">
      <header className="relative overflow-hidden rounded-2xl border border-community/20 bg-gradient-to-br from-community/10 via-card to-brand/5 p-4 sm:p-5">
        <div
          className="pointer-events-none absolute -right-12 -bottom-16 size-44 rounded-full border border-community/10"
          aria-hidden
        />
        <div className="relative flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 max-w-xl">
            <p className="text-[10px] font-bold tracking-[0.16em] text-community uppercase">
              Business communities
            </p>
            <h1 className="page-title mt-1 text-2xl">Find your business circle</h1>
            <p className="mt-1.5 max-w-lg text-[13px] leading-relaxed text-ink-2">
              Meet nearby owners, exchange practical advice, and discover opportunities with people who understand your market.
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11.5px] font-semibold text-ink-2">
              <span className="inline-flex items-center gap-1.5">
                <Users className="size-3.5 text-community" />
                {communities.length ? `${communities.length} communities` : "Loading communities…"}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="size-3.5 text-community" /> Local district groups
              </span>
              {joinedCount ? (
                <span className="inline-flex items-center gap-1.5">
                  <MessageCircle className="size-3.5 text-community" /> {joinedCount} joined
                </span>
              ) : null}
            </div>
          </div>
          <div className="flex shrink-0 flex-wrap justify-end gap-2">
          <button
            type="button"
            className={btn("ghost", "sm")}
            onClick={() => void refresh()}
            disabled={refreshing}
            aria-label="Refresh communities"
          >
            {refreshing ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : (
              <RefreshCw className="size-3.5" />
            )}
            <span className="hidden sm:inline">Refresh</span>
          </button>
          <button
            type="button"
            onClick={() => openComposer("question")}
            className={btn("community", "sm")}
          >
            <MessagesSquare className="size-3.5" />
            <span>Ask a question</span>
          </button>
          <button
            type="button"
            onClick={() => openComposer("community")}
            className={btn("soft", "sm")}
          >
            <Plus className="size-3.5" />
            <span className="hidden sm:inline">Start a club</span>
            <span className="sm:hidden">New club</span>
          </button>
          </div>
        </div>
      </header>

      {/* Official — exactly one community, the member’s own, given the top
          slot. The national district directory is intentionally not listed:
          a member opens this page for their district and the groups other
          members made, not to scroll every district in India. */}
      <section aria-label="Your official community">
        <h2 className="mb-2 text-[11px] font-bold tracking-[0.14em] text-ink-3 uppercase">
          Your district
        </h2>
        {mine ? (
          <MyDistrictCard community={mine} joined={isJoined(mine)} />
        ) : (
          <div className="card p-4 text-[13px] leading-relaxed text-ink-3">
            Add your city in your profile and we’ll place you in your
            district’s official community.
          </div>
        )}
      </section>

      {joinedGroups.length ? (
        <section aria-labelledby="your-circles-title">
          <div className="mb-2 flex items-end justify-between gap-3">
            <div>
              <h2 id="your-circles-title" className="text-[11px] font-bold tracking-[0.14em] text-ink-3 uppercase">
                Continue conversations
              </h2>
              <p className="mt-0.5 text-[12px] text-ink-3">Your clubs, with active ones first</p>
            </div>
            {joinedGroups.length > 3 ? (
              <button
                type="button"
                className="text-[12px] font-semibold text-community hover:underline"
                onClick={() => setSegment("joined")}
              >
                View all {joinedGroups.length}
              </button>
            ) : null}
          </div>
          <div className="card divide-y divide-line overflow-hidden">
            {joinedGroups.slice(0, 3).map((community) => (
              <CommunityRow
                key={community.id}
                community={community}
                showActivity
                action={
                  <Link
                    href={`/community/${communityPathSlug(community)}`}
                    className={btn("community", "sm")}
                  >
                    Open <ArrowRight className="size-3.5" />
                  </Link>
                }
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* The line the member asked for — the platform’s community above, the
          ones members made below. */}
      <div className="h-px bg-line" role="separator" aria-hidden />

      {/* Search + segment, scoped to member-made groups. */}
      <div className="sticky top-[calc(var(--topbar-h,3.5rem)+0.5rem)] z-20 -mx-1 rounded-2xl border border-line bg-card/95 px-3 py-2.5 backdrop-blur-md md:top-2">
        <div className="flex items-center gap-2">
          <Search className="size-4 shrink-0 text-ink-3" aria-hidden />
          <label htmlFor="community-search" className="sr-only">
            Search community groups
          </label>
          <input
            id="community-search"
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search community groups"
            className="min-w-0 flex-1 bg-transparent text-[13.5px] outline-none placeholder:text-ink-3"
            autoComplete="off"
            spellCheck={false}
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                searchRef.current?.focus();
              }}
              className="shrink-0 rounded-full p-1 text-ink-3 transition hover:bg-card-2 hover:text-ink"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>

        <div className="scroll-rail mt-2 flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <FilterChip active={segment === "all"} onClick={() => setSegment("all")}>
            All
          </FilterChip>
          <FilterChip active={segment === "joined"} onClick={() => setSegment("joined")}>
            Joined <Count n={joinedCount} />
          </FilterChip>
          <FilterChip active={segment === "open"} onClick={() => setSegment("open")}>
            Not joined
          </FilterChip>
        </div>
      </div>

      {loading ? (
        <div className="grid gap-3 sm:grid-cols-2" aria-label="Loading communities">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="card h-40 animate-pulse bg-card-2/40" />
          ))}
        </div>
      ) : (
        <section>
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h2 className="text-[11px] font-bold tracking-[0.14em] text-ink-3 uppercase">
              {filtering ? "Results" : "Community groups"}
            </h2>
            <span className="text-[11px] tabular-nums text-ink-3">
              {filtered.length} {filtered.length === 1 ? "group" : "groups"}
            </span>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={Users}
              title={query.trim() ? `No group matches “${query.trim()}”` : segment === "joined" ? "You haven’t joined a group yet" : "No community groups yet"}
              description={
                query.trim()
                  ? "Try a different word, or start a group of your own."
                  : "Member-made groups show up here. Start the first one for your industry or city."
              }
              action={
                filtering ? (
                  <button
                    type="button"
                    className={btn("soft", "sm")}
                    onClick={() => {
                      setQuery("");
                      setSegment("all");
                    }}
                  >
                    Clear filters
                  </button>
                ) : (
                  <button type="button" className={btn("primary", "sm")} onClick={() => openComposer("community")}>
                    <Plus className="size-3.5" /> Create a community
                  </button>
                )
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {filtered.map((c) => (
                <CommunityCard
                  key={c.id}
                  community={c}
                  joined={isJoined(c)}
                  action={
                    isJoined(c) ? (
                      <Link
                        href={`/community/${communityPathSlug(c)}`}
                        className={btn("soft", "sm", "w-full")}
                      >
                        Open community <ArrowRight className="size-3.5" />
                      </Link>
                    ) : (
                      <JoinButton id={c.id} full label="Join community" />
                    )
                  }
                />
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}

/* ------------------------------- pieces ---------------------------------- */

function Count({ n }: { n: number }) {
  return <span className="tabular-nums opacity-60">{n}</span>;
}

function FilterChip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={cn(
        "inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-colors",
        "focus-visible:ring-2 focus-visible:ring-brand/40 focus-visible:outline-none",
        active
          ? "bg-ink text-card"
          : "bg-card-2 text-ink-2 hover:bg-card-2/70 hover:text-ink",
      )}
    >
      {children}
    </button>
  );
}

/** The member's own district, given the weight it deserves. */
function MyDistrictCard({ community, joined }: { community: Community; joined: boolean }) {
  const state = stateOf(community);
  const style = state ? STATE_STYLE[state] : null;
  const href = `/community/${communityPathSlug(community)}`;
  return (
    <section
      aria-label="Your district's official community"
      className="card relative overflow-hidden pl-3.5 ring-1 ring-brand/10"
    >
      <span
        className={cn("absolute inset-y-0 left-0 w-1", style?.bar ?? "bg-community")}
        aria-hidden
      />
      <div className="flex items-center gap-3.5 p-3.5">
        {/* Solid state colour, not a pale wash — the tile is the card's anchor
            and has to hold its own next to the name. */}
        <span
          className={cn(
            "flex size-12 shrink-0 items-center justify-center rounded-[14px] text-[15px] font-black tracking-tight text-white",
            style?.bar ?? "bg-community",
          )}
          aria-hidden
        >
          {initials(community.name)}
        </span>
        <div className="min-w-0 flex-1">
          {/* Each fact once: the section heading above says "Your district", so
              the card only has to prove it is the platform's own — one Official
              pill, and no second verified tick beside the name repeating it. */}
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <Link
              href={href}
              className="min-w-0 truncate text-[16px] font-bold tracking-tight text-ink transition hover:text-brand"
            >
              {community.name}
            </Link>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand/10 px-2 py-0.5 text-[10px] font-bold tracking-[0.08em] text-brand uppercase">
              <BadgeCheck className="size-3.5" strokeWidth={2.4} />
              Official
            </span>
          </div>
          <p className="mt-0.5 truncate text-[12px] text-ink-3">
            {[
              state ? STATE_LABEL[state] : community.location,
              `${community.members} ${community.members === "1" ? "member" : "members"}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <p className="mt-1 hidden text-[12px] leading-relaxed text-ink-2 sm:block">
            Meet nearby owners and hear what’s happening in{" "}
            {community.district || community.name}.
          </p>
        </div>
        {joined ? (
          <Link
            href={href}
            className={cn(btn("community", "md"), "shrink-0")}
            aria-label={`Open ${community.name}`}
          >
            <span className="hidden sm:inline">Open community</span>
            <span className="sm:hidden">Open</span>
            <ArrowRight className="size-3.5" />
          </Link>
        ) : (
          <div className="shrink-0">
            <JoinButton id={community.id} label="Join" />
          </div>
        )}
      </div>
    </section>
  );
}
