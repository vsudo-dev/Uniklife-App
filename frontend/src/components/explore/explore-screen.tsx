"use client";

import { useSurfaces } from "@/lib/surfaces";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { LucideIcon } from "@/components/ui/icons";
import {
  ArrowRight,
  Building2,
  Code,
  Compass,
  Factory,
  HeartPulse,
  Lamp,
  Landmark,
  Loader2,
  Search,
  Shirt,
  ShoppingBasket,
  Sparkles,
  Truck,
  Users,
  X,
} from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/empty-state";
import { BusinessCard } from "@/components/business/business-card";
import { OpenOrJoinButton } from "@/components/actions/buttons";
import { PersonCard } from "@/components/people/person-card";
import { CommunityCard, CommunityRow } from "@/components/communities/community-card";
import { btn } from "@/components/ui/button";
import type { Person } from "@/lib/mock";
import { useStore } from "@/lib/store";
import { refetchNow } from "@/lib/supabase/live";
import { cn } from "@/lib/utils";
import { ScrollChips } from "@/components/ui/scroll-chips";
import { SectionIconTile, type SectionIconId } from "@/components/ui/section-icons";
import { BUSINESS_CATEGORIES, OTHER_CATEGORY, bucketOf } from "@/lib/business-categories";
import { fetchCategoryCounts } from "@/lib/directory-data";

/** Category chrome only — labels/icons. Counts come from live businesses. */
const CATEGORY_META: { label: string; icon: LucideIcon; cls: string; match: RegExp }[] = [
  { label: "Manufacturing", icon: Factory, cls: "bg-brand/10 text-brand", match: /manufact|engineer|precision|cnc|machine/i },
  { label: "Textiles & Apparel", icon: Shirt, cls: "bg-events/10 text-events", match: /textile|apparel|fabric|garment|cotton/i },
  { label: "Food & FMCG", icon: ShoppingBasket, cls: "bg-community/10 text-community", match: /food|fmcg|organic|agro|beverage/i },
  { label: "IT & SaaS", icon: Code, cls: "bg-learn/10 text-learn", match: /it\b|saas|software|tech|digital/i },
  { label: "Logistics", icon: Truck, cls: "bg-analytics/10 text-analytics", match: /logistic|freight|transport|warehouse|shipping/i },
  { label: "Home & Decor", icon: Lamp, cls: "bg-gold/10 text-gold", match: /home|decor|furniture|ceramic|handicraft/i },
  { label: "Healthcare", icon: HeartPulse, cls: "bg-danger/10 text-danger", match: /health|pharma|medical|clinic|hospital/i },
  { label: "Finance", icon: Landmark, cls: "bg-ai/10 text-ai", match: /finance|fintech|banking|insurance|account/i },
];

const DESTINATIONS: {
  href: string;
  label: string;
  hint: string;
  id: SectionIconId;
}[] = [
  { href: "/directory", label: "Directory", hint: "Verified businesses", id: "directory" },
  { href: "/communities", label: "Community", hint: "Meet industry peers", id: "community" },
  { href: "/events", label: "Events", hint: "Meetups & expos", id: "events" },
  { href: "/ai", label: "Unik AI", hint: "Your business assistant", id: "ai" },
  { href: "/learning", label: "Learning", hint: "Courses for growth", id: "learning" },
  { href: "/leaderboard", label: "Leaderboard", hint: "Rank and standing", id: "leaderboard" },
  { href: "/refer", label: "Affiliate", hint: "Share and earn", id: "affiliate" },
];

function formatCount(n: number): string {
  if (n >= 1000) {
    const k = n / 1000;
    return `${k % 1 === 0 ? k : k.toFixed(1)}k`;
  }
  return String(n);
}

function matchesCategory(bizCategory: string, label: string): boolean {
  const meta = CATEGORY_META.find((m) => m.label === label);
  if (meta?.match.test(bizCategory)) return true;
  const lc = bizCategory.toLowerCase();
  const ll = label.toLowerCase();
  return lc === ll || lc.includes(ll) || ll.includes(lc);
}

/**
 * The single canonical browse-category for a business. Every business maps to
 * exactly one bucket — a matching META label, else its own raw category.
 */
function categoryOf(bizCategory: string | null | undefined): string {
  const raw = (bizCategory ?? "").trim();
  const meta = CATEGORY_META.find((m) => m.match.test(raw));
  if (meta) return meta.label;
  const lc = raw.toLowerCase();
  const byLabel = CATEGORY_META.find((m) => {
    const ll = m.label.toLowerCase();
    return lc === ll || lc.includes(ll) || ll.includes(lc);
  });
  if (byLabel) return byLabel.label;
  return raw || "Other";
}

function SectionTitle({
  title,
  sub,
  href,
  action = "See all",
}: {
  title: string;
  sub?: string;
  href?: string;
  action?: string;
}) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3 sm:mb-3.5">
      <div className="min-w-0">
        <h2 className="text-[15px] font-extrabold tracking-tight text-ink sm:text-[16px]">{title}</h2>
        {sub ? <p className="mt-0.5 text-[12px] leading-snug text-ink-3">{sub}</p> : null}
      </div>
      {href ? (
        <Link
          href={href}
          className="inline-flex shrink-0 items-center gap-0.5 rounded-lg px-1.5 py-1 text-[12px] font-bold text-brand transition hover:bg-brand/10"
        >
          {action}
          <ArrowRight className="size-3.5" />
        </Link>
      ) : null}
    </div>
  );
}

export function ExploreScreen() {
  /* Communities is held back behind surface.communities (opt-in): while off,
     Explore shows no community tile, stat, section or search match. */
  const { communities: communitiesOn, learning: learningOn } = useSurfaces();
  const storeCommunities = useStore((s) => s.communities);
  const communities = useMemo(
    () => (communitiesOn ? storeCommunities : []),
    [communitiesOn, storeCommunities],
  );
  const businesses = useStore((s) => s.businesses);
  const suggestions = useStore((s) => s.suggestions);
  const authUser = useStore((s) => s.authUser);
  const live = useStore((s) => s.live);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [peopleHits, setPeopleHits] = useState<Person[]>([]);
  const [searchingPeople, setSearchingPeople] = useState(false);
  const [liveBizNames, setLiveBizNames] = useState<string[]>([]);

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

  const q = query.trim().toLowerCase();
  const isSearching = q.length >= 2 || !!category;

  useEffect(() => {
    if (!q || q.length < 2) {
      setPeopleHits([]);
      setLiveBizNames([]);
      setSearchingPeople(false);
      return;
    }
    let active = true;
    setSearchingPeople(true);
    const t = window.setTimeout(() => {
      void import("@/lib/search").then(({ liveSearch }) =>
        liveSearch(query, { selfId: authUser?.id, limitPerKind: 16 }).then((res) => {
          if (!active) return;
          const people = res.byKind.person.map(
            (h) =>
              ({
                name: h.title,
                role: h.subtitle.split("·")[0]?.trim() || "",
                company: h.subtitle.split("·")[1]?.trim() || "",
                city: h.subtitle.split("·")[2]?.trim() || "",
                avatarUrl: h.imageUrl,
              }) satisfies Person,
          );
          setPeopleHits(people);
          setLiveBizNames(res.byKind.business.map((h) => h.title.toLowerCase()));
          setSearchingPeople(false);
        }),
      );
    }, 260);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [q, query, authUser?.id]);

  /* "Browse by industry" — the Directory's own 18 industries, with their own
     icons, and real counts from the database (0266). It used to count the
     ~60 businesses the page had loaded ("61 businesses across industries")
     and knew only 8 industries, so every other category got the same generic
     building icon. Each tile opens that industry in the Directory, where the
     list is paged from the server. */
  const [industries, setIndustries] = useState<
    { key: string; label: string; icon: LucideIcon; color: string; count: number }[] | null
  >(null);
  useEffect(() => {
    let alive = true;
    fetchCategoryCounts(null)
      .then((rows) => {
        if (!alive) return;
        const byKey = new Map<string, number>();
        for (const r of rows) {
          const k = bucketOf(r.name).key;
          byKey.set(k, (byKey.get(k) ?? 0) + r.count);
        }
        const all = [...BUSINESS_CATEGORIES, OTHER_CATEGORY];
        setIndustries(
          all
            .filter((c) => (byKey.get(c.key) ?? 0) > 0)
            .map((c) => ({ key: c.key, label: c.label, icon: c.icon, color: c.color, count: byKey.get(c.key) ?? 0 }))
            // "Other" always last, whatever its size.
            .sort((a, b) => Number(a.key === OTHER_CATEGORY.key) - Number(b.key === OTHER_CATEGORY.key) || b.count - a.count),
        );
      })
      .catch(() => {
        if (alive) setIndustries([]);
      });
    return () => {
      alive = false;
    };
  }, []);
  const industryTotal = useMemo(() => (industries ?? []).reduce((n, c) => n + c.count, 0), [industries]);

  /* The stats strip used to count what the page had loaded ("60 Businesses ·
     12 People"). Real totals: businesses from the industry counts above,
     members from public_community_stats (0267, rounded down to the hundred). */
  const [memberTotal, setMemberTotal] = useState<number | null>(null);
  useEffect(() => {
    let alive = true;
    void import("@/lib/supabase/client").then(({ supabase }) =>
      supabase?.rpc("public_community_stats").then(({ data }) => {
        const m = (data as { members?: number } | null)?.members;
        if (alive && typeof m === "number") setMemberTotal(m);
      }),
    );
    return () => {
      alive = false;
    };
  }, []);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of businesses) {
      const label = categoryOf(b.category);
      counts.set(label, (counts.get(label) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([label, count]) => {
        const meta = CATEGORY_META.find((m) => m.label === label);
        return {
          label,
          count,
          icon: meta?.icon ?? Building2,
          cls: meta?.cls ?? "bg-card-2 text-ink-2",
        };
      })
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  }, [businesses]);

  const quickChips = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const b of businesses) {
      for (const term of [b.city, b.category]) {
        const t = term?.trim();
        if (!t || seen.has(t.toLowerCase())) continue;
        seen.add(t.toLowerCase());
        out.push(t);
        if (out.length >= 6) return out;
      }
    }
    return out;
  }, [businesses]);

  const shownBusinesses = useMemo(() => {
    if (category) {
      return businesses.filter((b) => categoryOf(b.category) === category);
    }
    if (!q) return businesses.slice(0, 6);
    const local = businesses.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.blurb.toLowerCase().includes(q),
    );
    if (liveBizNames.length) {
      return [...local].sort((a, b) => {
        const aHit = liveBizNames.includes(a.name.toLowerCase()) ? 1 : 0;
        const bHit = liveBizNames.includes(b.name.toLowerCase()) ? 1 : 0;
        return bHit - aHit;
      });
    }
    return local;
  }, [category, q, businesses, liveBizNames]);

  const shownCommunities = useMemo(() => {
    if (category) {
      return communities.filter(
        (c) =>
          matchesCategory(c.category, category) ||
          c.category.toLowerCase().includes(category.toLowerCase()),
      );
    }
    if (!q) return communities.slice(0, 6);
    return communities.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        (c.location?.toLowerCase().includes(q) ?? false) ||
        (c.blurb?.toLowerCase().includes(q) ?? false),
    );
  }, [category, q, communities]);

  const shownPeople = useMemo(() => {
    if (q.length >= 2) {
      if (peopleHits.length) return peopleHits;
      return suggestions.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.role.toLowerCase().includes(q) ||
          p.company.toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q),
      );
    }
    return suggestions.slice(0, 8);
  }, [q, suggestions, peopleHits]);

  const loading = refreshing && businesses.length === 0 && communities.length === 0 && !live;

  function clearAll() {
    setQuery("");
    setCategory(null);
  }

  return (
    <div className="ub-explore mx-auto max-w-5xl space-y-5 sm:space-y-6">
      {/* ── Header ──────────────────────────────────────────────── */}
      <header className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
        <div className="flex items-start gap-2.5 sm:items-center">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand sm:size-10 sm:rounded-2xl">
            <Compass className="size-5" />
          </span>
          <div className="min-w-0">
            <h1 className="text-[1.35rem] font-extrabold tracking-tight text-ink sm:text-[1.55rem]">
              Explore
            </h1>
            <p className="mt-0.5 text-[12.5px] leading-snug text-ink-3 sm:text-[13px]">
              {communitiesOn
                ? "Discover businesses, communities and people in your network."
                : "Discover businesses and people in your network."}
            </p>
          </div>
        </div>
        {live ? (
          <p className="hidden items-center gap-1.5 text-[11px] font-bold text-success sm:inline-flex">
            <span className="size-1.5 rounded-full bg-success" /> Live network
          </p>
        ) : null}
      </header>

      {/* ── Search ──────────────────────────────────────────────── */}
      <section className="space-y-3 rounded-2xl border border-line bg-card p-3.5 shadow-soft sm:p-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3"
            aria-hidden
          />
          <input
            className={cn(
              "w-full rounded-xl border border-line bg-bg py-2.5 pr-10 pl-10",
              "text-[14px] font-medium text-ink outline-none transition",
              "placeholder:text-ink-3",
              "focus:border-brand/40 focus:ring-4 focus:ring-brand/10",
            )}
            placeholder="Search businesses, people, cities…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setCategory(null);
            }}
            aria-label="Search explore"
          />
          {query || category ? (
            <button
              type="button"
              onClick={clearAll}
              className="absolute top-1/2 right-2.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-ink-3 transition hover:bg-card-2 hover:text-ink"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>

        {quickChips.length > 0 && !category ? (
          <ScrollChips activeKey={query} className="-mx-0.5 gap-1.5 px-0.5">
            {quickChips.map((chip) => (
              <button
                key={chip}
                type="button"
                aria-pressed={query === chip}
                onClick={() => {
                  setQuery(chip);
                  setCategory(null);
                }}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center rounded-full border px-3 text-[12px] font-bold transition",
                  query === chip
                    ? "border-brand bg-brand text-white shadow-sm"
                    : "border-line bg-bg text-ink-2 hover:border-line-strong hover:bg-card-2 hover:text-ink",
                )}
              >
                {chip}
              </button>
            ))}
          </ScrollChips>
        ) : null}

        {/* Live stats strip */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line/70 pt-3">
          <StatPill label="Businesses" value={industries ? industryTotal : businesses.length} />
          {communitiesOn && <StatPill label="Communities" value={communities.length} />}
          <StatPill label="Members" value={memberTotal ?? suggestions.length} />
          {isSearching ? (
            <button
              type="button"
              onClick={clearAll}
              className="ml-auto inline-flex h-7 items-center gap-1 rounded-full px-2 text-[11px] font-bold text-ink-3 transition hover:text-ink"
            >
              <X className="size-3" /> Clear filters
            </button>
          ) : null}
        </div>
      </section>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-20 text-ink-3">
          <Loader2 className="size-5 animate-spin" /> Loading network…
        </div>
      ) : (
        <>
          {/* ── Destinations — hide while actively filtering ───── */}
          {!isSearching ? (
            <section aria-label="Quick destinations">
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
                {DESTINATIONS.filter(
                  (d) => (d.id !== "community" || communitiesOn) && (d.id !== "learning" || learningOn),
                ).map((d) => (
                  <Link
                    key={d.href}
                    href={d.href}
                    className="group flex items-center gap-3 rounded-2xl border border-line bg-card p-3 shadow-soft transition hover:border-line-strong hover:shadow-lift sm:flex-col sm:items-start sm:p-3.5"
                  >
                    {/* The disc keeps its colour on hover rather than inverting:
                        the colour IS the identifier, so changing it on hover
                        makes the thing you are pointing at look like a
                        different thing. */}
                    <SectionIconTile
                      id={d.id}
                      size={38}
                      rounded="squircle"
                      className="transition group-hover:scale-105"
                    />
                    <span className="min-w-0">
                      <span className="block text-[13px] font-extrabold tracking-tight text-ink">
                        {d.label}
                      </span>
                      <span className="block truncate text-[11px] font-medium text-ink-3">
                        {d.hint}
                      </span>
                    </span>
                  </Link>
                ))}
              </div>
            </section>
          ) : null}

          {/* ── Industries ─────────────────────────────────────── */}
          {industries === null || industries.length > 0 ? (
            <section>
              <SectionTitle
                title="Browse by industry"
                sub={
                  industries === null
                    ? "Loading…"
                    : `${industryTotal.toLocaleString("en-IN")} businesses across ${industries.length} industries`
                }
                href="/directory"
              />

              {/* Mobile: horizontal snap rail · Tablet+: dense grid */}
              <div className="scroll-rail -mx-1 flex gap-2 px-1 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-2.5 sm:overflow-visible sm:px-0 md:grid-cols-4">
                {industries === null
                  ? Array.from({ length: 8 }, (_, i) => (
                      <div key={i} className="h-[62px] w-40 shrink-0 animate-pulse rounded-2xl bg-card-2 sm:w-auto" />
                    ))
                  : industries.map((c) => {
                      const Icon = c.icon;
                      return (
                        <Link
                          key={c.key}
                          href={`/directory?category=${encodeURIComponent(c.key)}`}
                          className="flex shrink-0 items-center gap-2.5 rounded-2xl border border-line bg-card p-3 text-left transition hover:border-line-strong hover:shadow-soft sm:w-auto"
                        >
                          <span
                            className="flex size-9 shrink-0 items-center justify-center rounded-xl"
                            style={{ backgroundColor: `${c.color}1a`, color: c.color }}
                          >
                            <Icon className="size-[18px]" />
                          </span>
                          <span className="min-w-0">
                            <span className="block whitespace-nowrap text-[12.5px] font-extrabold leading-tight text-ink sm:whitespace-normal">
                              {c.label}
                            </span>
                            <span className="text-[11px] font-medium text-ink-3">
                              {c.count.toLocaleString("en-IN")} business{c.count === 1 ? "" : "es"}
                            </span>
                          </span>
                        </Link>
                      );
                    })}
              </div>
            </section>
          ) : null}

          {/* ── Businesses ─────────────────────────────────────── */}
          <section>
            <SectionTitle
              title={isSearching ? "Matching businesses" : "Businesses to watch"}
              sub={
                isSearching
                  ? `${shownBusinesses.length} result${shownBusinesses.length === 1 ? "" : "s"}`
                  : live
                    ? "Verified, responsive and growing"
                    : "Loading…"
              }
              href={isSearching ? undefined : "/directory"}
            />
            {shownBusinesses.length === 0 ? (
              <EmptyState
                icon={Building2}
                title={isSearching ? "No businesses match" : "No businesses yet"}
                description={
                  isSearching
                    ? "Try another category, city or keyword."
                    : live
                      ? "Businesses will show here once they join."
                      : "Connecting…"
                }
                action={
                  isSearching ? (
                    <button type="button" className={btn("outline", "sm")} onClick={clearAll}>
                      Clear filters
                    </button>
                  ) : undefined
                }
              />
            ) : (
              <div className="grid auto-rows-fr gap-3 sm:grid-cols-2 sm:gap-3.5">
                {shownBusinesses.map((b) => (
                  <BusinessCard key={b.id || b.slug || b.name} business={b} />
                ))}
              </div>
            )}
          </section>

          {/* ── Communities ────────────────────────────────────── */}
          {communitiesOn && (
          <section>
            <SectionTitle
              title={isSearching ? "Matching communities" : "Communities for you"}
              sub={
                isSearching
                  ? `${shownCommunities.length} match${shownCommunities.length === 1 ? "" : "es"}`
                  : "Knowledge, networking and trade"
              }
              href="/communities"
            />
            {shownCommunities.length === 0 ? (
              <EmptyState
                icon={Users}
                title={isSearching ? "No communities match" : "No communities yet"}
                description={
                  isSearching
                    ? "Try another search."
                    : live
                      ? "Create or join a community from Communities."
                      : "Loading communities…"
                }
              />
            ) : (
              <>
                {/* Mobile: compact rows · md+: visual cards */}
                <div className="card divide-y divide-line md:hidden">
                  {shownCommunities.map((c) => (
                    <CommunityRow
                      key={c.id}
                      community={c}
                      action={<OpenOrJoinButton id={c.id} />}
                    />
                  ))}
                </div>
                <div className="hidden auto-rows-fr gap-3 md:grid md:grid-cols-2 lg:grid-cols-3">
                  {shownCommunities.map((c) => (
                    <CommunityCard
                      key={c.id}
                      community={c}
                      action={<OpenOrJoinButton id={c.id} />}
                    />
                  ))}
                </div>
              </>
            )}
          </section>
          )}

          {/* ── People ─────────────────────────────────────────── */}
          <section>
            <SectionTitle
              title={isSearching ? "Matching people" : "People to connect"}
              sub={
                isSearching
                  ? `${shownPeople.length} match${shownPeople.length === 1 ? "" : "es"}`
                  : "Operators, founders and partners near your trade"
              }
            />
            {searchingPeople && q.length >= 2 ? (
              <div className="flex items-center justify-center gap-2 rounded-2xl border border-dashed border-line py-10 text-[13px] text-ink-3">
                <Loader2 className="size-4 animate-spin" /> Searching people…
              </div>
            ) : shownPeople.length === 0 ? (
              <EmptyState
                icon={Sparkles}
                title={isSearching ? "No people match" : "No people to suggest yet"}
                description={
                  isSearching
                    ? "Try another name, company or city."
                    : live
                      ? "Profiles appear as members join the network."
                      : "Loading people…"
                }
              />
            ) : (
              <>
                {/* Mobile: horizontal snap · sm+: grid */}
                <div className="scroll-rail -mx-1 flex gap-2.5 px-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-3 sm:overflow-visible sm:px-0 md:grid-cols-3 lg:grid-cols-4">
                  {shownPeople.map((p) => (
                    <div
                      key={`${p.name}-${p.company}-${p.city}-${p.id ?? ""}`}
                      /* h-full lets the card fill the row/track height, which is
                         what puts every Connect button on the same line. */
                      className="h-full w-[11.5rem] shrink-0 sm:w-auto"
                    >
                      <PersonCard person={p} />
                    </div>
                  ))}
                </div>
              </>
            )}
          </section>

          {!live && businesses.length === 0 && communities.length === 0 ? (
            <EmptyState
              icon={Building2}
              title="Waiting for live data"
              description="Businesses, communities, and people from the live network."
            />
          ) : null}
        </>
      )}
    </div>
  );
}

function StatPill({ label, value }: { label: string; value: number }) {
  return (
    <p className="inline-flex items-baseline gap-1 text-[12px] font-semibold text-ink-2">
      <span className="tabular-nums text-ink">{formatCount(value)}</span>
      <span className="text-ink-3">{label}</span>
    </p>
  );
}
