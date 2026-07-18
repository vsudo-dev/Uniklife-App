"use client";

import { useEffect, useMemo, useState } from "react";
import type { LucideIcon } from "lucide-react";
import {
  Code,
  Factory,
  HeartPulse,
  Lamp,
  Landmark,
  Loader2,
  Search,
  Shirt,
  ShoppingBasket,
  Truck,
  Building2,
} from "lucide-react";
import { Chip } from "@/components/ui/badge";
import { SectionHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { BusinessCard } from "@/components/market/market-cards";
import { OpenOrJoinButton } from "@/components/actions/buttons";
import { PersonCard } from "@/components/people/person-card";
import { CommunityRow } from "@/components/communities/community-card";
import type { Person } from "@/lib/mock";
import { useStore } from "@/lib/store";
import { refetchNow } from "@/lib/supabase/live";
import { cn } from "@/lib/utils";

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
 * exactly one bucket — a matching META label, else its own raw category — so
 * the category counts ALWAYS sum to the total (no business is dropped or
 * double-counted). Previously businesses whose category matched none of the
 * fixed 8 metas (e.g. "Trade") vanished from the browse while still counting
 * in the total, so "2 businesses" could show only "1" across the cards.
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

export function ExploreScreen() {
  const communities = useStore((s) => s.communities);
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

  // Pull latest Supabase slices on mount (same pattern as communities / mobile explore).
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

  // Live multi-entity search — people + businesses the user can access under RLS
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

  /** Real category chips — every business bucketed once, so counts sum to the
      total. Known categories keep their icon/colour; anything else gets a
      neutral fallback rather than disappearing. */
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

  /** Quick search chips from live cities/categories — no invented hashtag stats. */
  const quickChips = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const b of businesses) {
      for (const term of [b.city, b.category]) {
        const t = term?.trim();
        if (!t || seen.has(t.toLowerCase())) continue;
        seen.add(t.toLowerCase());
        out.push(t);
        if (out.length >= 4) return out;
      }
    }
    return out;
  }, [businesses]);

  const shownBusinesses = useMemo(() => {
    if (category) {
      // Same bucketing as the count, so the list matches the card's number.
      return businesses.filter((b) => categoryOf(b.category) === category);
    }
    if (!q) return businesses.slice(0, 4);
    const local = businesses.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.category.toLowerCase().includes(q) ||
        b.city.toLowerCase().includes(q) ||
        b.blurb.toLowerCase().includes(q),
    );
    // Prefer businesses that also match live search hits when available
    if (liveBizNames.length) {
      const ranked = [...local].sort((a, b) => {
        const aHit = liveBizNames.includes(a.name.toLowerCase()) ? 1 : 0;
        const bHit = liveBizNames.includes(b.name.toLowerCase()) ? 1 : 0;
        return bHit - aHit;
      });
      return ranked;
    }
    return local;
  }, [category, q, businesses, liveBizNames]);

  const shownCommunities = useMemo(() => {
    if (category) {
      return communities.filter(
        (c) => matchesCategory(c.category, category) || c.category.toLowerCase().includes(category.toLowerCase()),
      );
    }
    if (!q) return communities.slice(0, 4);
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
      // Prefer live search hits (include DPs); fall back to store suggestions
      if (peopleHits.length) return peopleHits;
      return suggestions.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.role.toLowerCase().includes(q) ||
          p.company.toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q),
      );
    }
    return suggestions.slice(0, 9);
  }, [q, suggestions, peopleHits]);

  const loading = refreshing && businesses.length === 0 && communities.length === 0 && !live;

  return (
    <div className="space-y-7">
      {/* One search. Everything. */}
      <div className="card relative overflow-hidden bg-gradient-to-br from-analytics/12 via-transparent to-brand/10 p-5 sm:p-6">
        <div className="absolute -top-10 -right-10 size-32 rounded-full bg-brand/10 blur-3xl" aria-hidden />
        <div className="relative">
          <h1 className="page-title text-xl sm:text-2xl">Discover opportunities</h1>
          <p className="page-sub">
            Businesses, products, people, events, courses — one search.
          </p>
          <div className="relative mt-4">
            <Search
              className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3"
              aria-hidden
            />
            <input
              className="input input-search bg-card shadow-soft"
              placeholder="Try “brass components Rajkot” or “GST consultant”"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setCategory(null);
              }}
              aria-label="Search"
            />
          </div>
          {quickChips.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-1.5">
              {quickChips.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => {
                    setQuery(chip);
                    setCategory(null);
                  }}
                >
                  <Chip className="border border-line bg-card font-semibold text-ink-2 transition hover:border-brand/30 hover:text-ink">
                    {chip}
                  </Chip>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" /> Loading…
        </div>
      ) : (
        <>
          {categories.length > 0 && (
            <section>
              <SectionHeader
                title="Browse categories"
                sub={
                  category
                    ? `Filtered by ${category}`
                    : `${businesses.length} business${businesses.length === 1 ? "" : "es"} on Unikbiz`
                }
              />
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {categories.map((c) => {
                  const Icon = c.icon;
                  const on = category === c.label;
                  return (
                    <button
                      key={c.label}
                      type="button"
                      onClick={() => {
                        setCategory(on ? null : c.label);
                        setQuery("");
                      }}
                      className={cn(
                        "card card-hover flex flex-col items-start gap-2.5 p-3.5 text-left",
                        on && "ring-2 ring-brand/40",
                      )}
                    >
                      <span className={cn("flex size-9 items-center justify-center rounded-xl", c.cls)}>
                        <Icon className="size-4.5" />
                      </span>
                      <span>
                        <span className="block text-[13px] leading-tight font-bold">{c.label}</span>
                        <span className="text-[11px] text-ink-3">
                          {formatCount(c.count)} business{c.count === 1 ? "" : "es"}
                        </span>
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section>
            <SectionHeader
              title={q || category ? "Matching businesses" : "Businesses to watch"}
              sub={
                q || category
                  ? `${shownBusinesses.length} result${shownBusinesses.length === 1 ? "" : "s"}`
                  : live
                    ? "Verified, responsive and growing"
                    : "Loading…"
              }
              href={q || category ? undefined : "/directory"}
            />
            {shownBusinesses.length === 0 ? (
              <EmptyState
                title={q || category ? "No businesses match" : "No businesses yet"}
                description={
                  q || category
                    ? "Try another category or city."
                    : live
                      ? "Businesses will show here once they exist."
                      : "Connecting…"
                }
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {shownBusinesses.map((b) => (
                  <BusinessCard key={b.id} business={b} />
                ))}
              </div>
            )}
          </section>

          <section>
            <SectionHeader
              title="Communities for you"
              sub={
                q || category
                  ? `${shownCommunities.length} match${shownCommunities.length === 1 ? "" : "es"}`
                  : "Knowledge, networking and trade"
              }
              href="/communities"
            />
            {shownCommunities.length === 0 ? (
              <EmptyState
                title={q || category ? "No communities match" : "No communities yet"}
                description={
                  q || category
                    ? "Try another search."
                    : live
                      ? "Create or join a community from the Communities page."
                      : "Loading communities…"
                }
              />
            ) : (
              <div className="card divide-y divide-line">
                {shownCommunities.map((c) => (
                  <CommunityRow key={c.id} community={c} action={<OpenOrJoinButton id={c.id} />} />
                ))}
              </div>
            )}
          </section>

          <section>
            <SectionHeader
              title="People to connect"
              sub={
                q || category
                  ? `${shownPeople.length} match${shownPeople.length === 1 ? "" : "es"}`
                  : "Quality over quantity — relevant, verified operators"
              }
            />
            {searchingPeople && q.length >= 2 ? (
              <p className="py-6 text-center text-[13px] text-ink-3">Searching people…</p>
            ) : shownPeople.length === 0 ? (
              <EmptyState
                title={q || category ? "No people match" : "No people to suggest yet"}
                description={
                  q || category
                    ? "Try another name, company or city."
                    : live
                      ? "Profiles from the network will appear here as members join."
                      : "Loading people…"
                }
              />
            ) : (
              <div className="grid gap-3 sm:grid-cols-3">
                {shownPeople.map((p) => (
                  <PersonCard key={`${p.name}-${p.company}-${p.city}`} person={p} />
                ))}
              </div>
            )}
          </section>

          {!live && businesses.length === 0 && communities.length === 0 && (
            <EmptyState
              icon={Building2}
              title="Waiting for live data"
              description="Businesses, communities, and people from the live network."
            />
          )}
        </>
      )}
    </div>
  );
}
