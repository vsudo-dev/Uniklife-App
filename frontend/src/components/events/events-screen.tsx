"use client";

/**
 * /events — the calendar.
 *
 * Two tabs, Upcoming and Past, and a timeline under each: the day on the left,
 * the events of that day on the right, in the order they start. That is the
 * whole page. A search box and three filters sit above it for the rare time
 * they are needed and stay out of the way when they are not.
 *
 * What is gone from the previous version, and why: the "featured" hero (one
 * event three times the size of the next for no reason the reader could see),
 * six filter chips each carrying a count, a row of city chips, and a "Host an
 * event" button that opened a sheet whose save the database refused — events
 * are staff-authored (0183), so only staff see a way to make one, and it takes
 * them to the place that can.
 */

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { CalendarDays, CalendarPlus, Search, Ticket, X } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonCard } from "@/components/ui/skeleton";
import { EventCard } from "@/components/events/event-card";
import { PromoBanner } from "@/components/feed/promo-banner";
import { activeBannersFor } from "@/lib/feed-promo";
import { useUrlChoice, useUrlParam } from "@/lib/url-state";
import { groupEventsByDay, isPastEvent } from "@/lib/event-timeline";
import { checkPermission } from "@/lib/platform-rbac";
import { useStore } from "@/lib/store";
import { useMemberLevel } from "@/lib/use-member-level";
import { audienceAllows } from "@/lib/uniklife";
import type { EventItem } from "@/lib/mock";
import { cn } from "@/lib/utils";

type Tab = "upcoming" | "past";
type Filter = "all" | "going" | "online" | "in-person";

const TABS: { id: Tab; label: string }[] = [
  { id: "upcoming", label: "Upcoming" },
  { id: "past", label: "Past" },
];

const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "going", label: "Going" },
  { id: "online", label: "Online" },
  { id: "in-person", label: "In person" },
];

export function EventsScreen() {
  const allEvents = useStore((s) => s.events);
  const registered = useStore((s) => s.registered);
  const live = useStore((s) => s.live);
  const authUser = useStore((s) => s.authUser);
  const memberLevel = useMemberLevel();
  const feedPromo = useStore((s) => s.feedPromo);
  const promoLevel = useStore((s) => s.userProfile?.uniklifeJourney || null);
  /* The hero above the list is admin artwork from feed_promo, not an event
     row — it can advertise a programme that has no dated event yet. When it
     is showing and the upcoming list is empty, the empty state must not read
     as a contradiction ("Nothing scheduled yet" under a "live" banner). */
  const promoShowing = useMemo(
    () =>
      (["desktop", "mobileWeb"] as const).some(
        (platform) =>
          activeBannersFor(feedPromo, { placement: "events", platform, userLevel: promoLevel })
            .length > 0,
      ),
    [feedPromo, promoLevel],
  );

  /* RLS already hides events outside the member's level; this is the same
     rule applied to whatever the store still holds from before. Hosts and
     staff see their own regardless. */
  const events = useMemo(
    () =>
      allEvents.filter(
        (e) => audienceAllows(e.audience, memberLevel) || (!!authUser?.id && e.hostId === authUser.id),
      ),
    [allEvents, memberLevel, authUser?.id],
  );

  const [tab, setTab] = useState<Tab>("upcoming");
  const writeTabUrl = useUrlChoice("tab", TABS.map((t) => t.id), "upcoming", (id) => setTab(id as Tab));
  const [filter, setFilter] = useState<Filter>("all");
  const writeFilterUrl = useUrlChoice("filter", FILTERS.map((f) => f.id), "all", (id) => setFilter(id as Filter));
  const [q, setQ] = useState("");
  const writeQueryUrl = useUrlParam("q", (value) => setQ(value ?? ""));

  const [canCreate, setCanCreate] = useState(false);
  useEffect(() => {
    let alive = true;
    void checkPermission("events.write", authUser?.id).then((ok) => {
      if (alive) setCanCreate(ok);
    });
    return () => {
      alive = false;
    };
  }, [authUser?.id]);

  function selectTab(id: Tab) {
    setTab(id);
    writeTabUrl(id);
  }
  function selectFilter(id: Filter) {
    setFilter(id);
    writeFilterUrl(id);
  }
  function changeQuery(v: string) {
    setQ(v);
    writeQueryUrl(v);
  }

  const now = Date.now();
  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return events.filter((e: EventItem) => {
      if (isPastEvent(e, now) !== (tab === "past")) return false;
      if (filter === "going" && !registered[e.id]) return false;
      if (filter === "online" && e.mode !== "Online") return false;
      if (filter === "in-person" && e.mode !== "In-person") return false;
      if (!query) return true;
      return [e.title, e.host, e.city, e.venue, e.category].some((v) => (v || "").toLowerCase().includes(query));
    });
  }, [events, tab, filter, q, registered, now]);

  const groups = useMemo(
    () => groupEventsByDay(filtered, { direction: tab === "past" ? "desc" : "asc" }),
    [filtered, tab],
  );

  const loading = !live && events.length === 0;
  const hasNarrowing = filter !== "all" || q.trim().length > 0;

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5">
      <PromoBanner placement="events" />

      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[1.7rem] font-extrabold tracking-tight text-ink sm:text-[2rem]">Events</h1>
        <div className="flex items-center gap-2">
          <div role="tablist" aria-label="Upcoming or past" className="inline-flex rounded-full bg-card-2 p-0.5">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => selectTab(t.id)}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-[12.5px] font-bold transition",
                  tab === t.id ? "bg-card text-ink shadow-soft" : "text-ink-3 hover:text-ink",
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          {canCreate ? (
            <Link href="/admin/events?new=1" className={btn("events", "sm")}>
              <CalendarPlus className="size-3.5" />
              <span className="hidden sm:inline">New event</span>
            </Link>
          ) : null}
        </div>
      </header>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3" aria-hidden />
          <input
            value={q}
            onChange={(e) => changeQuery(e.target.value)}
            placeholder="Search events"
            aria-label="Search events"
            className={cn(
              "w-full rounded-full border border-line bg-card py-2.5 pr-9 pl-10 text-[13.5px] font-medium text-ink outline-none transition",
              "placeholder:text-ink-3 focus:border-events/40 focus:ring-4 focus:ring-events/10",
            )}
          />
          {q ? (
            <button
              type="button"
              onClick={() => changeQuery("")}
              className="absolute top-1/2 right-2 grid size-7 -translate-y-1/2 place-items-center rounded-full text-ink-3 hover:bg-card-2 hover:text-ink"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>
        <div className="scroll-rail flex gap-1.5" role="tablist" aria-label="Filter">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => selectFilter(f.id)}
              className={cn(
                "h-8 shrink-0 rounded-full border px-3 text-[12px] font-bold transition",
                filter === f.id
                  ? "border-events bg-events text-white"
                  : "border-line bg-card text-ink-2 hover:border-line-strong hover:text-ink",
              )}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="space-y-3">
          <SkeletonCard />
          <SkeletonCard />
          <SkeletonCard />
        </div>
      ) : groups.length === 0 ? (
        <EmptyState
          icon={tab === "past" ? CalendarDays : Ticket}
          title={
            hasNarrowing
              ? "Nothing matches"
              : tab === "past"
                ? "No past events yet"
                : promoShowing
                  ? "Dates coming soon"
                  : "Nothing scheduled yet"
          }
          description={
            hasNarrowing
              ? "Try another filter or clear the search."
              : tab === "past"
                ? "Events you can see will appear here once they have happened."
                : promoShowing
                  ? "No other dated events are open for registration yet. When the next session is published for your level, it will show up here."
                  : "When an event is published for your level it will show up here."
          }
          action={
            hasNarrowing ? (
              <button
                type="button"
                className={btn("outline", "sm")}
                onClick={() => {
                  changeQuery("");
                  selectFilter("all");
                }}
              >
                Clear
              </button>
            ) : tab === "upcoming" && promoShowing ? (
              <button type="button" className={btn("outline", "sm")} onClick={() => selectTab("past")}>
                See past events
              </button>
            ) : undefined
          }
        />
      ) : (
        <ol className="space-y-7" aria-label={tab === "past" ? "Past events" : "Upcoming events"}>
          {groups.map((g) => (
            <li key={g.key} className="grid gap-3 sm:grid-cols-[9.5rem_minmax(0,1fr)] sm:gap-5">
              {/* The day. Sticky, so scrolling a long day keeps its date in view. */}
              <div className="relative sm:sticky sm:top-[calc(var(--topbar-h)+1rem)] sm:self-start">
                <p className="text-[14px] font-extrabold tracking-tight text-ink">{g.label}</p>
                {g.sub ? <p className="text-[12px] text-ink-3">{g.sub}</p> : null}
                <span
                  aria-hidden
                  className="absolute -left-[1.15rem] top-1.5 hidden size-2 rounded-full bg-events ring-4 ring-bg sm:block"
                />
              </div>
              <div className="relative space-y-3 sm:border-l sm:border-line sm:pl-5">
                {g.items.map((e) => (
                  <EventCard key={e.id} event={e} variant="row" />
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
