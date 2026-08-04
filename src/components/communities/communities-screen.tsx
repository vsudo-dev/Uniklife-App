"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ChevronDown, Loader2, MapPin, Plus, RefreshCw, Search, X } from "lucide-react";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { JoinButton } from "@/components/actions/buttons";
import { CommunityCard } from "@/components/communities/community-card";
import { OfficialBadge } from "@/components/communities/official-badge";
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

export function CommunitiesScreen() {
  const communities = useStore((s) => s.communities);
  const joinedMap = useStore((s) => s.joined);
  const live = useStore((s) => s.live);
  // The profile stores a city, not a district — "Secunderabad" has to find
  // Hyderabad, so the city goes through the district aliases first.
  const myCity = useStore((s) => s.userProfile.city);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState<Segment>("all");
  const [stateFilter, setStateFilter] = useState<StateCode | "all">("all");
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
    const pool = communities.filter(isDistrict);
    const key = (c: Community) => (c.district || c.name).trim().toLowerCase();

    return (
      pool.find((c) => (c.district || "").trim().toLowerCase() === want) ??
      pool.find((c) => c.name.trim().toLowerCase() === want) ??
      pool.find((c) => ref.aliases.includes(key(c))) ??
      pool.find((c) => ref.aliases.some((a) => a.length > 3 && key(c).includes(a))) ??
      null
    );
  }, [communities, myCity]);

  const districts = useMemo(() => communities.filter(isDistrict), [communities]);
  const groups = useMemo(() => communities.filter((c) => !isDistrict(c)), [communities]);

  const stateCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const c of districts) {
      const s = stateOf(c);
      if (s) counts[s] = (counts[s] ?? 0) + 1;
    }
    return counts;
  }, [districts]);

  const joinedCount = useMemo(
    () => communities.filter(isJoined).length,
    // joinedMap identity changes on every join, which is exactly when this
    // should recount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [communities, joinedMap],
  );

  /** Search matches the name, its district and its location — all the words a member might type. */
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return districts
      .filter((c) => {
        if (segment === "joined" && !isJoined(c)) return false;
        if (segment === "open" && isJoined(c)) return false;
        if (stateFilter !== "all" && stateOf(c) !== stateFilter) return false;
        if (!q) return true;
        return (
          c.name.toLowerCase().includes(q) ||
          (c.district || "").toLowerCase().includes(q) ||
          (c.location || "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [districts, query, segment, stateFilter, joinedMap]);

  /**
   * State sections, districts alphabetical inside — the way the registry is
   * written down and the way people think about it ("which districts are in
   * Telangana?"). Two states today; when the list reaches every state in India
   * a collapsed section is one line instead of twenty-five.
   */
  const sections = useMemo(() => {
    const byState = new Map<string, Community[]>();
    for (const c of filtered) {
      const s = stateOf(c);
      const key = s ?? "other";
      const bucket = byState.get(key);
      if (bucket) bucket.push(c);
      else byState.set(key, [c]);
    }
    const order = [...STATE_CODES.map(String), "other"];
    return order
      .filter((k) => byState.has(k))
      .map((k) => ({
        key: k,
        label: k === "other" ? "Other communities" : STATE_LABEL[k as StateCode],
        code: k === "other" ? null : (k as StateCode),
        items: (byState.get(k) ?? []).sort((a, b) => a.name.localeCompare(b.name)),
      }));
  }, [filtered]);

  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const filtering = !!query.trim() || segment !== "all" || stateFilter !== "all";
  const loading = refreshing && communities.length === 0;

  const subtitle = (() => {
    if (!communities.length) return live ? "No communities yet — create the first one." : "Loading…";
    const parts: string[] = [`${communities.length} communities`];
    const tg = stateCounts.TG ?? 0;
    const ap = stateCounts.AP ?? 0;
    if (tg || ap) {
      parts.push(
        [tg ? `${tg} in ${STATE_LABEL.TG}` : "", ap ? `${ap} in ${STATE_LABEL.AP}` : ""]
          .filter(Boolean)
          .join(", "),
      );
    }
    if (joinedCount) parts.push(`${joinedCount} joined`);
    return parts.join(" · ");
  })();

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="page-title text-xl">Communities</h1>
          <p className="page-sub">{subtitle}</p>
        </div>
        <div className="flex shrink-0 gap-2">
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
            onClick={() => openComposer("community")}
            className={btn("community", "sm")}
          >
            <Plus className="size-3.5" /> Create
          </button>
        </div>
      </header>

      {/* Your district — one row, one action, above everything else. */}
      {mine ? <MyDistrictCard community={mine} joined={isJoined(mine)} /> : null}

      {/* Search and filters stay reachable while the list scrolls: with hundreds
          of districts, having to scroll back up to retype is the whole problem. */}
      <div className="sticky top-[calc(var(--topbar-h,3.5rem)+0.5rem)] z-20 -mx-1 rounded-2xl border border-line bg-card/95 px-3 py-2.5 backdrop-blur-md md:top-2">
        <div className="flex items-center gap-2">
          <Search className="size-4 shrink-0 text-ink-3" aria-hidden />
          <label htmlFor="community-search" className="sr-only">
            Search communities
          </label>
          <input
            id="community-search"
            ref={searchRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={`Search ${districts.length || ""} districts and groups`.replace("  ", " ")}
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

          {Object.keys(stateCounts).length > 1 ? (
            <>
              <span className="mx-0.5 h-4 w-px shrink-0 bg-line" aria-hidden />
              <FilterChip active={stateFilter === "all"} onClick={() => setStateFilter("all")}>
                All states
              </FilterChip>
              {(Object.keys(stateCounts) as StateCode[]).sort().map((s) => (
                <FilterChip
                  key={s}
                  active={stateFilter === s}
                  onClick={() => setStateFilter(stateFilter === s ? "all" : s)}
                >
                  <span className={cn("size-1.5 rounded-full", STATE_STYLE[s].bar)} aria-hidden />
                  {STATE_LABEL[s]} <Count n={stateCounts[s]} />
                </FilterChip>
              ))}
            </>
          ) : null}
        </div>
      </div>

      {loading ? (
        <ul className="card divide-y divide-line" aria-label="Loading communities">
          {Array.from({ length: 8 }).map((_, i) => (
            <li key={i} className="flex items-center gap-3 px-3 py-2.5">
              <span className="size-9 animate-pulse rounded-[11px] bg-card-2" />
              <span className="h-3 w-32 animate-pulse rounded bg-card-2" />
              <span className="ml-auto h-7 w-16 animate-pulse rounded-lg bg-card-2" />
            </li>
          ))}
        </ul>
      ) : (
        <>
          {/* Topic communities keep their cards — a cover and a blurb say
              something about a group, unlike a place name. */}
          {groups.length > 0 && !filtering ? (
            <section>
              <h2 className="mb-2 text-[11px] font-bold tracking-[0.14em] text-ink-3 uppercase">
                Groups &amp; topics
              </h2>
              <div className="grid gap-3 sm:grid-cols-2">
                {groups.map((c) => (
                  <CommunityCard key={c.id} community={c} action={<JoinButton id={c.id} full />} />
                ))}
              </div>
            </section>
          ) : null}

          <section className="relative">
            <div className="mb-2 flex items-baseline justify-between gap-3">
              <h2 className="text-[11px] font-bold tracking-[0.14em] text-ink-3 uppercase">
                {filtering ? "Results" : "All districts"}
              </h2>
              <span className="text-[11px] tabular-nums text-ink-3">
                {filtered.length} {filtered.length === 1 ? "community" : "communities"}
              </span>
            </div>

            {filtered.length === 0 ? (
              <EmptyState
                icon={MapPin}
                title={query.trim() ? `No community matches “${query.trim()}”` : "Nothing here yet"}
                description={
                  query.trim()
                    ? "Check the spelling, or search the district next to yours."
                    : segment === "joined"
                      ? "You haven't joined a community yet. Start with your own district."
                      : "You've joined every community here."
                }
                action={
                  filtering ? (
                    <button
                      type="button"
                      className={btn("soft", "sm")}
                      onClick={() => {
                        setQuery("");
                        setSegment("all");
                        setStateFilter("all");
                      }}
                    >
                      Clear filters
                    </button>
                  ) : undefined
                }
              />
            ) : (
              <div className="space-y-3">
                {sections.map((section) => {
                  // A search result stays open — hiding what someone just found
                  // behind a collapsed header is the wrong kind of tidy.
                  const isOpen = !!query.trim() || !collapsed[section.key];
                  const style = section.code ? STATE_STYLE[section.code] : null;
                  return (
                    <section key={section.key}>
                      <h3>
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsed((c) => ({ ...c, [section.key]: !c[section.key] }))
                          }
                          aria-expanded={isOpen}
                          className="group flex w-full items-center gap-2 rounded-lg px-1 py-1.5 text-left transition hover:bg-card-2/50"
                        >
                          <span
                            className={cn("size-2 shrink-0 rounded-full", style?.bar ?? "bg-ink-3/40")}
                            aria-hidden
                          />
                          <span className="text-[13px] font-bold tracking-tight text-ink">
                            {section.label}
                          </span>
                          <span className="text-[12px] tabular-nums text-ink-3">
                            ({section.items.length})
                          </span>
                          <span className="h-px flex-1 bg-line" aria-hidden />
                          <ChevronDown
                            className={cn(
                              "size-4 shrink-0 text-ink-3 transition-transform",
                              !isOpen && "-rotate-90",
                            )}
                            aria-hidden
                          />
                        </button>
                      </h3>
                      {isOpen ? (
                        <ul className="card mt-1 divide-y divide-line overflow-hidden">
                          {section.items.map((c) => (
                            <DistrictRow key={c.id} community={c} />
                          ))}
                        </ul>
                      ) : null}
                    </section>
                  );
                })}
              </div>
            )}
          </section>
        </>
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
      aria-label="Your district"
      className="card relative overflow-hidden pl-3.5"
    >
      <span
        className={cn("absolute inset-y-0 left-0 w-1", style?.bar ?? "bg-community")}
        aria-hidden
      />
      <div className="flex items-center gap-3 p-3">
        <span
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-[13px] text-[13px] font-black tracking-tight",
            style?.soft ?? "bg-community/10",
            style?.text ?? "text-community",
          )}
          aria-hidden
        >
          {initials(community.name)}
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold tracking-[0.14em] text-ink-3 uppercase">
            Your district
          </p>
          <Link
            href={href}
            className="flex items-center gap-1 text-[15px] font-bold tracking-tight text-ink transition hover:text-brand"
          >
            <span className="truncate">{community.name}</span>
            <OfficialBadge verified={community.verified} className="size-3.5 shrink-0" />
          </Link>
          <p className="mt-0.5 truncate text-[11.5px] text-ink-3">
            {[
              state ? STATE_LABEL[state] : community.location,
              `${community.members} ${community.members === "1" ? "member" : "members"}`,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>
        {joined ? (
          <Link href={href} className={cn(btn("community", "sm"), "shrink-0")}>
            Open
          </Link>
        ) : (
          <div className="shrink-0">
            <JoinButton id={community.id} />
          </div>
        )}
      </div>
    </section>
  );
}

/** One district. Dense by design — this row repeats hundreds of times. */
function DistrictRow({ community }: { community: Community }) {
  const state = stateOf(community);
  const style = state ? STATE_STYLE[state] : null;
  const href = `/community/${communityPathSlug(community)}`;
  const single = community.members === "1";
  return (
    <li className="group relative flex items-center gap-3 py-2 pr-3 pl-3.5 transition-colors hover:bg-card-2/60">
      <span
        className={cn("absolute inset-y-0 left-0 w-[3px]", style?.bar ?? "bg-line")}
        aria-hidden
      />
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-[11px] text-[11px] font-black tracking-tight",
          style?.soft ?? "bg-card-2",
          style?.text ?? "text-ink-3",
        )}
        aria-hidden
      >
        {initials(community.name)}
      </span>
      <div className="min-w-0 flex-1">
        <Link
          href={href}
          className="flex items-center gap-1 text-[13.5px] font-semibold tracking-tight text-ink transition group-hover:text-brand"
        >
          <span className="truncate">{community.name}</span>
          <OfficialBadge verified={community.verified} className="size-3 shrink-0" />
        </Link>
        <p className="truncate text-[11.5px] text-ink-3">
          {state ? STATE_LABEL[state] : community.location || community.category} ·{" "}
          <span className="tabular-nums">{community.members}</span> {single ? "member" : "members"}
        </p>
      </div>
      <div className="shrink-0">
        <JoinButton id={community.id} />
      </div>
    </li>
  );
}
