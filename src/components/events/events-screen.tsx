"use client";

import { useMemo, useState } from "react";
import {
  Building2,
  CalendarDays,
  CalendarPlus,
  Loader2,
  MapPin,
  Search,
  Ticket,
  Users,
  Video,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import { EventCard } from "@/components/events/event-card";
import { openComposer, useStore } from "@/lib/store";
import type { EventItem } from "@/lib/mock";
import { cn } from "@/lib/utils";

type Filter = "all" | "registered" | "hosting" | "online" | "in-person";

const FILTERS: { id: Filter; label: string; icon: typeof CalendarDays }[] = [
  { id: "all", label: "All", icon: CalendarDays },
  { id: "registered", label: "Going", icon: Ticket },
  { id: "hosting", label: "Hosting", icon: Building2 },
  { id: "online", label: "Online", icon: Video },
  { id: "in-person", label: "In person", icon: MapPin },
];

function eventTime(e: EventItem): number {
  if (!e.startsAt) return Number.POSITIVE_INFINITY;
  const t = new Date(e.startsAt).getTime();
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

/**
 * Events page — clean product layout.
 * Consistent ink colors, left-aligned text, single accent (events pink).
 */
export function EventsScreen() {
  const events = useStore((s) => s.events);
  const registered = useStore((s) => s.registered);
  const live = useStore((s) => s.live);
  const authUser = useStore((s) => s.authUser);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");

  const registeredCount = events.filter((e) => registered[e.id]).length;
  const hostingCount = events.filter(
    (e) => authUser?.id && e.hostId === authUser.id,
  ).length;
  const onlineCount = events.filter((e) => e.mode === "Online").length;
  const inPersonCount = events.filter((e) => e.mode === "In-person").length;

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return events
      .filter((e) => {
        if (filter === "registered" && !registered[e.id]) return false;
        if (filter === "hosting" && !(authUser?.id && e.hostId === authUser.id)) return false;
        if (filter === "online" && e.mode !== "Online") return false;
        if (filter === "in-person" && e.mode !== "In-person") return false;
        if (!query) return true;
        return (
          e.title.toLowerCase().includes(query) ||
          e.host.toLowerCase().includes(query) ||
          (e.city || "").toLowerCase().includes(query) ||
          (e.category || "").toLowerCase().includes(query) ||
          (e.venue || "").toLowerCase().includes(query)
        );
      })
      .slice()
      .sort((a, b) => {
        const ta = eventTime(a);
        const tb = eventTime(b);
        if (ta !== tb) return ta - tb;
        return a.title.localeCompare(b.title);
      });
  }, [events, registered, filter, q, authUser?.id]);

  const featured =
    filter === "all" && !q.trim() && filtered.length > 0 ? filtered[0] : null;
  const grid = featured ? filtered.slice(1) : filtered;

  const cities = useMemo(
    () =>
      [...new Set(events.map((e) => e.city).filter(Boolean) as string[])].slice(0, 6),
    [events],
  );

  const sectionTitle =
    filter === "registered"
      ? "Your registrations"
      : filter === "hosting"
        ? "Events you host"
        : filter === "online"
          ? "Online events"
          : filter === "in-person"
            ? "In-person events"
            : "Upcoming";

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 text-left sm:space-y-6">
      {/* Hero */}
      <header className="relative overflow-hidden rounded-[20px] border border-line bg-card p-4 shadow-soft sm:p-5">
        <div
          className="pointer-events-none absolute -top-16 -right-12 size-40 rounded-full bg-events/10 blur-3xl"
          aria-hidden
        />
        <div
          className="pointer-events-none absolute -bottom-20 -left-10 size-36 rounded-full bg-events/5 blur-3xl"
          aria-hidden
        />

        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0 flex-1">
            <div className="mb-2.5 flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-card-2 px-2.5 py-1 text-[11px] font-semibold text-ink-2">
                {live ? (
                  <>
                    <span className="size-1.5 rounded-full bg-success" />
                    Live
                  </>
                ) : (
                  <>
                    <Loader2 className="size-3 animate-spin text-events" />
                    Connecting
                  </>
                )}
              </span>
            </div>

            <div className="flex items-start gap-3">
              <span className="flex size-11 shrink-0 items-center justify-center rounded-[12px] bg-gradient-to-br from-events to-brand text-white shadow-soft sm:size-12">
                <CalendarDays className="size-5 sm:size-[22px]" strokeWidth={2.1} />
              </span>
              <div className="min-w-0 flex-1 pt-0.5">
                <h1 className="text-[1.35rem] font-extrabold leading-tight tracking-tight text-ink sm:text-[1.5rem]">
                  Events
                </h1>
                <p className="mt-1 max-w-md text-[13px] leading-relaxed text-ink-3">
                  Summits, expos, meetups and webinars — register in one tap.
                </p>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={() => openComposer("event")}
            className={cn(btn("events", "sm"), "w-full shrink-0 sm:mt-1 sm:w-auto")}
          >
            <CalendarPlus className="size-3.5" />
            Host an event
          </button>
        </div>

        {/* Stats — equal columns, left-aligned labels */}
        <div className="relative mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <StatChip label="Events" value={events.length} />
          <StatChip label="Going" value={registeredCount} />
          <StatChip label="Online" value={onlineCount} />
          <StatChip label="In person" value={inPersonCount} />
        </div>
      </header>

      {/* Search + filters */}
      <div className="space-y-2.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3"
            aria-hidden
          />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search events, hosts, cities…"
            className="input input-search-sm w-full min-h-10 rounded-[12px] text-[13px]"
            aria-label="Search events"
          />
        </div>

        <div
          className="flex gap-1.5 overflow-x-auto pb-0.5 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          role="tablist"
          aria-label="Event filters"
        >
          {FILTERS.map((f) => {
            const Icon = f.icon;
            const on = filter === f.id;
            const count =
              f.id === "all"
                ? events.length
                : f.id === "registered"
                  ? registeredCount
                  : f.id === "hosting"
                    ? hostingCount
                    : undefined;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => setFilter(f.id)}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold leading-none transition",
                  on
                    ? "bg-events text-white"
                    : "bg-card text-ink-2 ring-1 ring-line hover:bg-card-2 hover:text-ink",
                )}
              >
                <Icon className="size-3.5 shrink-0" strokeWidth={2} />
                <span>{f.label}</span>
                {typeof count === "number" ? (
                  <span
                    className={cn(
                      "tabular-nums",
                      on ? "text-white/90" : "text-ink-3",
                    )}
                  >
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>

      {/* Featured */}
      {featured ? (
        <section className="space-y-2" aria-label="Featured event">
          <p className="px-0.5 text-[11px] font-bold tracking-[0.06em] text-ink-3 uppercase">
            Up next
          </p>
          <EventCard event={featured} variant="featured" />
        </section>
      ) : null}

      {/* Grid */}
      <section className="space-y-3" aria-label={sectionTitle}>
        <div className="flex min-w-0 items-start justify-between gap-3 px-0.5">
          <div className="min-w-0 flex-1 text-left">
            <h2 className="text-[15px] font-bold leading-tight tracking-tight text-ink">
              {sectionTitle}
            </h2>
            <p className="mt-0.5 text-[12px] leading-snug text-ink-3">
              {events.length === 0
                ? "Host the first event for your industry"
                : registeredCount > 0
                  ? `${registeredCount} registered · ${events.length} live`
                  : `${filtered.length} match${filtered.length === 1 ? "" : "es"}`}
            </p>
          </div>
          {hostingCount > 0 && filter !== "hosting" ? (
            <button
              type="button"
              onClick={() => setFilter("hosting")}
              className="shrink-0 pt-0.5 text-[12px] font-semibold leading-none text-events hover:underline"
            >
              Hosting · {hostingCount}
            </button>
          ) : null}
        </div>

        {!live && events.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 rounded-[16px] border border-line bg-card py-14 text-center">
            <Loader2 className="size-6 animate-spin text-events" />
            <p className="text-sm font-medium text-ink-2">Loading events…</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="flex flex-col items-center gap-3 rounded-[16px] border border-dashed border-line bg-card px-4 py-12 text-center">
            <span className="flex size-12 items-center justify-center rounded-[14px] bg-events/10 text-events">
              <Ticket className="size-5" strokeWidth={1.85} />
            </span>
            <div className="max-w-sm">
              <p className="text-sm font-bold text-ink">No events match</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-ink-3">
                {events.length === 0
                  ? "Be the first to host a meetup, webinar or expo for your network."
                  : "Try another filter or clear your search."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => openComposer("event")}
              className={btn("events", "sm")}
            >
              <CalendarPlus className="size-3.5" />
              Host an event
            </button>
          </div>
        ) : grid.length > 0 ? (
          <div className="grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2">
            {grid.map((e, i) => (
              <EventCard key={e.id} event={e} index={i} />
            ))}
          </div>
        ) : null}
      </section>

      {filter === "all" && cities.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-3">
          <MapPin className="size-3 shrink-0 text-events" />
          <span className="font-medium text-ink-3">Cities</span>
          {cities.map((c) => (
            <span
              key={c}
              className="rounded-full bg-card-2 px-2 py-0.5 font-medium text-ink-2"
            >
              {c}
            </span>
          ))}
        </div>
      ) : null}

      {/* Host CTA */}
      <div className="flex flex-col gap-3 rounded-[16px] border border-line bg-card p-4 shadow-soft sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-start gap-3 text-left">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-events/10 text-events">
            <Users className="size-4" strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <p className="text-[13px] font-bold leading-snug text-ink">
              Host for your network
            </p>
            <p className="mt-0.5 text-[12px] leading-relaxed text-ink-3">
              Publish a meetup, webinar or expo — RSVPs sync in realtime.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => openComposer("event")}
          className={cn(btn("events", "sm"), "w-full shrink-0 sm:w-auto")}
        >
          <CalendarPlus className="size-3.5" />
          Create event
        </button>
      </div>
    </div>
  );
}

function StatChip({ label, value }: { label: string; value: number }) {
  return (
    <div className="min-w-0 rounded-[12px] border border-line bg-card-2/60 px-3 py-2.5 text-left">
      <p className="truncate text-[10px] font-medium leading-none text-ink-3">{label}</p>
      <p className="mt-1.5 text-[16px] font-extrabold leading-none tabular-nums tracking-tight text-ink">
        {value}
      </p>
    </div>
  );
}
