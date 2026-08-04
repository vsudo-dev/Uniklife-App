"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import {
  Bell,
  Building2,
  CalendarDays,
  CalendarPlus,
  ClipboardList,
  Compass,
  CornerDownLeft,
  GraduationCap,
  History,
  Home,
  Loader2,
  MessageSquare,
  Mic,
  Package,
  PenLine,
  Search,
  Settings,
  Sparkles,
  Store,
  SunMoon,
  TrendingUp,
  Users,
  UserRound,
  Vote,
  X,
} from "lucide-react";
import { Chip } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { lockBodyScroll, onKeyWhileOpen } from "@/lib/dom";
import {
  liveSearch,
  SEARCH_GROUP,
  SEARCH_KIND_GATE,
  type SearchHit,
  type SearchKind,
} from "@/lib/search";
import {
  addRecentSearch,
  clearRecentSearches,
  closePalette,
  openComposer,
  toast,
  useStore,
} from "@/lib/store";
import { flipTheme } from "@/lib/theme";
import { useSurfaces } from "@/lib/surfaces";
import { cn } from "@/lib/utils";
import { useNav } from "./nav-progress";

type Item = {
  key: string;
  label: string;
  sub?: string;
  group: string;
  icon: LucideIcon;
  cls: string;
  imageUrl?: string;
  run: () => void;
};

/* Minimal SpeechRecognition shape — Web Speech API is non-standard. */
type SpeechRec = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

const ENTITY_GROUPS = ["People", "Businesses", "Products", "Communities", "Events", "Learning"];
const CATEGORIES = ["All", ...ENTITY_GROUPS];

const KIND_ICON: Record<
  SearchKind,
  { icon: LucideIcon; cls: string; group: string }
> = {
  person: { icon: UserRound, cls: "bg-brand/10 text-brand", group: "People" },
  business: { icon: Building2, cls: "bg-analytics/10 text-analytics", group: "Businesses" },
  product: { icon: Package, cls: "bg-market/10 text-market", group: "Products" },
  community: { icon: Users, cls: "bg-community/10 text-community", group: "Communities" },
  event: { icon: CalendarDays, cls: "bg-events/10 text-events", group: "Events" },
  course: { icon: GraduationCap, cls: "bg-learn/10 text-learn", group: "Learning" },
  post: { icon: PenLine, cls: "bg-brand/10 text-brand", group: "Posts" },
};

export function CommandPalette() {
  const open = useStore((s) => s.paletteOpen);
  const recent = useStore((s) => s.recentSearches);
  const authUser = useStore((s) => s.authUser);
  const storeBusinesses = useStore((s) => s.businesses);
  const storeProducts = useStore((s) => s.products);
  const storeCommunities = useStore((s) => s.communities);
  const storeEvents = useStore((s) => s.events);
  const storeSuggestions = useStore((s) => s.suggestions);
  const storeCourses = useStore((s) => s.courses);
  const router = useRouter();
  const { go: navGo } = useNav();
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("All");
  const [listening, setListening] = useState(false);
  const [remoteHits, setRemoteHits] = useState<SearchHit[]>([]);
  /* Sections an admin switched off must not be reachable through search. */
  const surfaces = useSurfaces();
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const recRef = useRef<SpeechRec | null>(null);
  const searchGen = useRef(0);

  useEffect(() => {
    if (!open) {
      try {
        recRef.current?.abort();
      } catch {
        /* ignore */
      }
      recRef.current = null;
      setListening(false);
      setRemoteHits([]);
      setSearching(false);
      setSearchError(null);
      return;
    }
    setQuery("");
    setCat("All");
    const focusT = window.setTimeout(() => inputRef.current?.focus(), 30);
    const unlock = lockBodyScroll();
    const offKey = onKeyWhileOpen((e) => {
      if (e.key === "Escape") closePalette();
    });
    return () => {
      window.clearTimeout(focusT);
      unlock();
      offKey();
      try {
        recRef.current?.abort();
      } catch {
        /* ignore */
      }
      recRef.current = null;
      setListening(false);
    };
  }, [open]);

  const go = (href: string) => () => {
    closePalette();
    if (href.startsWith("/")) navGo(href);
    else router.push(href);
  };
  const create = (type: Parameters<typeof openComposer>[0]) => () => {
    closePalette();
    openComposer(type);
  };

  const commands = useMemo<Item[]>(
    () => [
      { key: "c-update", label: "New post", sub: "Share a business update", group: "Create", icon: PenLine, cls: "bg-brand/10 text-brand", run: create("update") },
      ...(surfaces.requirements ? [{ key: "c-rfq", label: "New requirement (RFQ)", sub: "Get quotes from suppliers", group: "Create", icon: ClipboardList, cls: "bg-market/10 text-market", run: create("requirement") }] : []),
      ...(surfaces.productCreate ? [{ key: "c-product", label: "New product", sub: "Add to your catalogue", group: "Create", icon: Package, cls: "bg-market/10 text-market", run: create("product") }] : []),
      { key: "c-event", label: "New event", sub: "Host a meetup or webinar", group: "Create", icon: CalendarPlus, cls: "bg-events/10 text-events", run: create("event") },
      { key: "c-poll", label: "New poll", sub: "Take the market's pulse", group: "Create", icon: Vote, cls: "bg-analytics/10 text-analytics", run: create("poll") },
      { key: "c-community", label: "New community", sub: "Start a trusted group", group: "Create", icon: Users, cls: "bg-community/10 text-community", run: create("community") },

      { key: "n-home", label: "Home", group: "Go to", icon: Home, cls: "bg-brand/10 text-brand", run: go("/home") },
      { key: "n-explore", label: "Explore", group: "Go to", icon: Compass, cls: "bg-analytics/10 text-analytics", run: go("/explore") },
      { key: "n-market", label: "Marketplace", group: "Go to", icon: Store, cls: "bg-market/10 text-market", run: go("/marketplace") },
      { key: "n-messages", label: "Messages", group: "Go to", icon: MessageSquare, cls: "bg-msg/10 text-msg", run: go("/messages") },
      { key: "n-notif", label: "Notifications", group: "Go to", icon: Bell, cls: "bg-events/10 text-events", run: go("/notifications") },
      { key: "n-comm", label: "Communities", group: "Go to", icon: Users, cls: "bg-community/10 text-community", run: go("/communities") },
      { key: "n-events", label: "Events", group: "Go to", icon: CalendarDays, cls: "bg-events/10 text-events", run: go("/events") },
      ...(surfaces.learning ? [{ key: "n-learn", label: "Learning", group: "Go to", icon: GraduationCap, cls: "bg-learn/10 text-learn", run: go("/learning") }] : []),
      { key: "n-dir", label: "Business Directory", group: "Go to", icon: Building2, cls: "bg-brand/10 text-brand", run: go("/directory") },
      { key: "n-ai", label: "Unik AI", group: "Go to", icon: Sparkles, cls: "bg-ai/10 text-ai", run: go("/ai") },
      { key: "n-profile", label: "Profile", group: "Go to", icon: UserRound, cls: "bg-brand/10 text-brand", run: go("/profile") },
      { key: "n-settings", label: "Settings", group: "Go to", icon: Settings, cls: "bg-ink-2/10 text-ink-2", run: go("/settings") },

      {
        key: "a-theme",
        label: "Toggle theme",
        sub: "Switch light / dark",
        group: "Actions",
        icon: SunMoon,
        cls: "bg-ink-2/10 text-ink-2",
        run: () => {
          closePalette();
          flipTheme();
        },
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [router, navGo, surfaces.requirements, surfaces.productCreate, surfaces.learning],
  );

  const q = query.trim().toLowerCase();

  // Live Supabase search (debounced) — only content RLS allows
  useEffect(() => {
    if (!open) return;
    if (q.length < 2) {
      setRemoteHits([]);
      setSearching(false);
      setSearchError(null);
      return;
    }
    const gen = ++searchGen.current;
    setSearching(true);
    setSearchError(null);
    const t = window.setTimeout(() => {
      void liveSearch(query, { selfId: authUser?.id, limitPerKind: 10 }).then((res) => {
        if (gen !== searchGen.current) return;
        setRemoteHits(res.hits);
        setSearching(false);
        setSearchError(res.error ?? null);
      });
    }, 220);
    return () => {
      window.clearTimeout(t);
    };
  }, [q, query, open, authUser?.id]);

  /** Instant local hits from already-hydrated store (while remote loads). */
  const localEntityHits = useMemo((): SearchHit[] => {
    if (q.length < 2) return [];
    const hits: SearchHit[] = [];
    for (const p of storeSuggestions) {
      const hay = `${p.name} ${p.role} ${p.company} ${p.city}`.toLowerCase();
      if (!hay.includes(q)) continue;
      hits.push({
        id: `local-p-${p.name}`,
        kind: "person",
        title: p.name,
        subtitle: [p.role, p.company, p.city].filter(Boolean).join(" · "),
        href: p.handle
          ? `/profile/${encodeURIComponent(p.handle)}`
          : p.id
            ? `/profile/${encodeURIComponent(p.id)}`
            : "/explore",
        imageUrl: p.avatarUrl,
        score: 20,
      });
    }
    for (const b of storeBusinesses) {
      const hay = `${b.name} ${b.category} ${b.city} ${b.blurb}`.toLowerCase();
      if (!hay.includes(q)) continue;
      const slug = b.slug || b.id;
      hits.push({
        id: b.id,
        kind: "business",
        title: b.name,
        subtitle: [b.category, b.city].filter(Boolean).join(" · "),
        href: `/business/${encodeURIComponent(slug)}`,
        imageUrl: b.logoUrl,
        score: 25,
      });
    }
    for (const p of storeProducts) {
      const hay = `${p.title} ${p.seller} ${p.city}`.toLowerCase();
      if (!hay.includes(q)) continue;
      hits.push({
        id: p.id,
        kind: "product",
        title: p.title,
        subtitle: [p.price, p.seller, p.city].filter(Boolean).join(" · "),
        href: `/product/${encodeURIComponent(p.id)}`,
        score: 22,
      });
    }
    for (const c of storeCommunities) {
      const hay = `${c.name} ${c.category} ${c.location ?? ""} ${c.blurb ?? ""}`.toLowerCase();
      if (!hay.includes(q)) continue;
      const slug = c.slug || c.id;
      hits.push({
        id: c.id,
        kind: "community",
        title: c.name,
        subtitle: [c.category, c.location, c.members ? `${c.members} members` : null]
          .filter(Boolean)
          .join(" · "),
        href: `/community/${encodeURIComponent(slug)}`,
        score: 22,
      });
    }
    for (const e of storeEvents) {
      const hay = `${e.title} ${e.host} ${e.city ?? ""}`.toLowerCase();
      if (!hay.includes(q)) continue;
      hits.push({
        id: e.id,
        kind: "event",
        title: e.title,
        subtitle: [e.host, e.mode, e.city].filter(Boolean).join(" · "),
        href: `/event/${encodeURIComponent(e.slug || e.id)}`,
        score: 20,
      });
    }
    for (const c of storeCourses) {
      const hay = `${c.title} ${c.mentor}`.toLowerCase();
      if (!hay.includes(q)) continue;
      hits.push({
        id: c.id,
        kind: "course",
        title: c.title,
        subtitle: [c.mentor, c.level].filter(Boolean).join(" · "),
        href: `/course/${encodeURIComponent(c.id)}`,
        score: 18,
      });
    }
    return hits;
  }, [
    q,
    storeSuggestions,
    storeBusinesses,
    storeProducts,
    storeCommunities,
    storeEvents,
    storeCourses,
  ]);

  /** Prefer remote hits; fill gaps from store while loading or offline. */
  const entityHits = useMemo(() => {
    const merged =
      remoteHits.length > 0
        ? (() => {
            const ids = new Set(remoteHits.map((h) => `${h.kind}:${h.id}`));
            const extra = localEntityHits.filter((h) => !ids.has(`${h.kind}:${h.id}`));
            return [...remoteHits, ...extra].sort((a, b) => b.score - a.score);
          })()
        : localEntityHits;
    /* Search is a side door into every section, so a switched-off one has to be
       filtered here as well as in the nav — otherwise the palette still opens
       a product page for a marketplace that no longer shows products. */
    return merged.filter((h) => {
      const gate = SEARCH_KIND_GATE[h.kind];
      return !gate || surfaces[gate];
    });
  }, [remoteHits, localEntityHits, surfaces]);

  /** Trending chips from real catalogue (cities / categories), not fake keywords. */
  const trendingChips = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const b of storeBusinesses) {
      for (const term of [b.city, b.category].filter(Boolean) as string[]) {
        const t = term.trim();
        if (!t || seen.has(t.toLowerCase())) continue;
        seen.add(t.toLowerCase());
        out.push(t);
        if (out.length >= 6) return out;
      }
    }
    return out;
  }, [storeBusinesses]);

  const match = (it: Item) =>
    it.label.toLowerCase().includes(q) ||
    (it.sub ?? "").toLowerCase().includes(q) ||
    it.group.toLowerCase().includes(q);

  const commandHits = q ? commands.filter(match) : [];

  const entityItems: Item[] = entityHits.map((h) => {
    const meta = KIND_ICON[h.kind];
    return {
      key: `e-${h.kind}-${h.id}`,
      label: h.title,
      sub: h.subtitle,
      group: SEARCH_GROUP[h.kind],
      icon: meta.icon,
      cls: meta.cls,
      imageUrl: h.imageUrl,
      run: go(h.href),
    };
  });

  const rawResults = q ? [...commandHits, ...entityItems] : [];
  const entityCount = entityItems.length;
  const results = cat === "All" ? rawResults : rawResults.filter((r) => r.group === cat);

  const grouped = results.reduce<Record<string, Item[]>>((acc, r) => {
    (acc[r.group] ??= []).push(r);
    return acc;
  }, {});
  const order = ["Create", "Go to", "Actions", ...ENTITY_GROUPS];
  const groups = Object.keys(grouped).sort((a, b) => order.indexOf(a) - order.indexOf(b));

  function voice() {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const w = window as any;
    const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SR) {
      toast("Voice search isn't supported in this browser", "info");
      return;
    }
    try {
      recRef.current?.abort();
    } catch {
      /* ignore */
    }
    const rec = new SR() as SpeechRec;
    rec.lang = "en-IN";
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => {
      const transcript = e.results?.[0]?.[0]?.transcript;
      if (transcript) setQuery(transcript);
    };
    rec.onend = () => {
      setListening(false);
      if (recRef.current === rec) recRef.current = null;
    };
    rec.onerror = () => {
      setListening(false);
      if (recRef.current === rec) recRef.current = null;
    };
    recRef.current = rec;
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
      recRef.current = null;
      toast("Could not start voice search", "info");
    }
  }

  function select(run: () => void) {
    if (q) addRecentSearch(query);
    run();
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[80]">
      <button
        type="button"
        aria-label="Close"
        onClick={closePalette}
        className="animate-overlay absolute inset-0 bg-overlay backdrop-blur-sm"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        className="animate-drop absolute inset-x-0 top-0 mx-auto max-h-[88dvh] w-full max-w-2xl overflow-hidden border-x border-b border-line bg-card shadow-lift sm:top-14 sm:rounded-2xl sm:border"
      >
        <div className="flex items-center gap-2.5 border-b border-line px-3 py-3 sm:px-4 sm:py-3.5">
          {searching ? (
            <Loader2 className="size-[18px] shrink-0 animate-spin text-brand" aria-hidden />
          ) : (
            <Search className="size-[18px] shrink-0 text-ink-3" aria-hidden />
          )}
          <input
            ref={inputRef}
            className="min-w-0 flex-1 bg-transparent text-[15px] leading-snug text-ink outline-none placeholder:text-ink-3"
            placeholder="Search people, businesses, products…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            aria-label="Search"
            aria-busy={searching}
          />
          <button
            type="button"
            onClick={voice}
            aria-label="Voice search"
            aria-pressed={listening}
            className={cn(
              "icon-btn-sm size-8 shrink-0",
              listening ? "animate-pulse bg-danger/10 text-danger" : "",
            )}
          >
            <Mic className="size-4" />
          </button>
          <button type="button" onClick={closePalette} aria-label="Close" className="icon-btn-sm size-8 shrink-0">
            <X className="size-4" />
          </button>
        </div>

        {q && (
          <div className="scroll-rail flex gap-1 border-b border-line px-2 py-2">
            {CATEGORIES.map((c) => {
              const count =
                c === "All"
                  ? results.length
                  : results.filter((r) => r.group === c).length;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCat(c)}
                  className={cn("seg-tab", cat === c ? "seg-tab-active" : "seg-tab-idle")}
                >
                  {c}
                  {q.length >= 2 && count > 0 ? (
                    <span className="ml-1 tabular-nums opacity-70">{count}</span>
                  ) : null}
                </button>
              );
            })}
          </div>
        )}

        <div className="max-h-[68dvh] overflow-y-auto p-2 scrollbar-thin">
          {!q && (
            <>
              {recent.length > 0 && (
                <div className="mb-1">
                  <div className="flex items-center justify-between px-3 pt-2 pb-1">
                    <p className="section-label !pb-0">Recent</p>
                    <button
                      type="button"
                      onClick={clearRecentSearches}
                      className="text-[11px] font-semibold text-ink-3 transition hover:text-ink"
                    >
                      Clear
                    </button>
                  </div>
                  {recent.map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setQuery(r)}
                      className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-card-2"
                    >
                      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-card-2 text-ink-3">
                        <History className="size-4" />
                      </span>
                      <span className="flex-1 truncate text-[13px]">{r}</span>
                    </button>
                  ))}
                </div>
              )}
              {trendingChips.length > 0 && (
                <>
                  <p className="section-label px-3 pt-2">From the directory</p>
                  <div className="flex flex-wrap gap-1.5 px-2 pb-2">
                    {trendingChips.map((t) => (
                      <button key={t} type="button" onClick={() => setQuery(t)}>
                        <Chip className="border border-line bg-card-2 font-semibold text-ink-2 transition hover:border-brand/30 hover:text-ink">
                          <TrendingUp className="size-3" /> {t}
                        </Chip>
                      </button>
                    ))}
                  </div>
                </>
              )}
              <p className="section-label px-3 pt-2">Quick actions</p>
              {commands.filter((c) => c.group === "Create").map((r) => (
                <ResultRow key={r.key} r={r} onSelect={select} />
              ))}
            </>
          )}

          {q && q.length >= 2 && (
            <div className="mb-2 rounded-2xl border border-line/80 bg-card-2/40 px-3 py-2.5">
              <p className="text-[12px] text-ink-2">
                {searching ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="size-3.5 animate-spin text-brand" />
                    Searching live data…
                  </span>
                ) : searchError ? (
                  <span className="text-danger">{searchError}</span>
                ) : (
                  <>
                    <span className="font-semibold text-ink tabular-nums">{entityCount}</span>
                    {" result"}
                    {entityCount === 1 ? "" : "s"}
                    {" you can open · live from Unikbiz"}
                  </>
                )}
              </p>
            </div>
          )}

          {q && results.length === 0 && !searching && (
            <p className="px-3 py-10 text-center text-sm text-ink-3">
              No matches for “{query}”. Try a name, city, or product.
            </p>
          )}
          {q &&
            groups.map((group) => (
              <div key={group} className="mb-1">
                <p className="section-label px-3 pt-2">{group}</p>
                {grouped[group].map((r) => (
                  <ResultRow key={r.key} r={r} onSelect={select} />
                ))}
              </div>
            ))}
        </div>
      </div>
    </div>
  );
}

function ResultRow({ r, onSelect }: { r: Item; onSelect: (run: () => void) => void }) {
  const Icon = r.icon;
  return (
    <button
      type="button"
      onClick={() => onSelect(r.run)}
      className="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-card-2"
    >
      {r.imageUrl && (r.group === "People" || r.group === "Businesses") ? (
        <Avatar name={r.label} src={r.imageUrl} size={36} shape={r.group === "Businesses" ? "squircle" : "circle"} />
      ) : (
        <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-xl", r.cls)}>
          <Icon className="size-4" />
        </span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[13px] font-semibold">{r.label}</span>
        {r.sub && <span className="block truncate text-[11px] text-ink-3">{r.sub}</span>}
      </span>
      <CornerDownLeft className="size-3.5 shrink-0 text-ink-3 opacity-0 transition group-hover:opacity-100" />
    </button>
  );
}
