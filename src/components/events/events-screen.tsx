"use client";

import { SkeletonGrid } from "@/components/ui/skeleton";
import { useSearchParams } from "next/navigation";

import { useEffect, useMemo, useState } from "react";
import { useUrlChoice, useUrlParam } from "@/lib/url-state";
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
  X,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { EventCard } from "@/components/events/event-card";
import { PromoBanner } from "@/components/feed/promo-banner";
import { openCreateSheet, useStore } from "@/lib/store";
import type { EventItem } from "@/lib/mock";
import { cn } from "@/lib/utils";

type Filter = "all" | "registered" | "hosting" | "community" | "online" | "in-person";

const FILTERS: { id: Filter; label: string; icon: typeof CalendarDays }[] = [
  { id: "all", label: "All", icon: CalendarDays },
  { id: "registered", label: "Going", icon: Ticket },
  { id: "hosting", label: "Hosting", icon: Building2 },
  { id: "community", label: "Community", icon: Users },
  { id: "online", label: "Online", icon: Video },
  { id: "in-person", label: "In person", icon: MapPin },
];

const SUBTITLE: Record<Filter, string> = {
  all: "Summits, expos, meetups and webinars — RSVP in one tap.",
  registered: "Events you’ve marked as going.",
  hosting: "Events you publish and manage.",
  community: "Events hosted inside communities.",
  online: "Webinars and virtual sessions.",
  "in-person": "Meetups, expos and on-ground summits.",
};

function eventTime(e: EventItem): number {
  if (!e.startsAt) return Number.POSITIVE_INFINITY;
  const t = new Date(e.startsAt).getTime();
  return Number.isNaN(t) ? Number.POSITIVE_INFINITY : t;
}

/**
 * Events — Framer/Figma product layout (matches Directory).
 * Events teal accent; equal-height grids; clean search + filters.
 */
/**
 * Opens the host sheet when the page is opened with ?create=1.
 *
 * The composer no longer has an Event chip that builds an event inline — it sends people
 * here — so this link has to actually land on the sheet, or that route looks broken.
 */
function useCreateParam() {
  const params = useSearchParams();
  const wants = params.get("create") === "1";
  useEffect(() => {
    if (wants) openCreateSheet("event");
    // Deliberately keyed on the flag alone: re-firing every render would trap the user
    // inside a sheet they cannot dismiss.
  }, [wants]);
}

export function EventsScreen() {
  // Lands the composer's Event chip on the host sheet.
  useCreateParam();
  const events = useStore((s) => s.events);
  const registered = useStore((s) => s.registered);
  const live = useStore((s) => s.live);
  const authUser = useStore((s) => s.authUser);
  const [q, setQ] = useState("");
  /* Free text, so it is read with useUrlParam rather than useUrlChoice — there
     is no known list of valid searches to validate against. */
  const writeQueryUrl = useUrlParam("q", (value) => setQ(value ?? ""));
  const [filter, setFilter] = useState<Filter>("all");
  /* "Going", "Hosting", "Online" — each is a view worth linking to, and the
     search box goes with it so a shared link reproduces the whole list rather
     than the tab it happened to start on. */
  const writeFilterUrl = useUrlChoice(
    "filter",
    FILTERS.map((item) => item.id),
    "all",
    (id) => setFilter(id as Filter),
  );

  function selectFilter(id: Filter) {
    setFilter(id);
    writeFilterUrl(id);
  }

  function changeQuery(value: string) {
    setQ(value);
    writeQueryUrl(value);
  }

  const registeredCount = events.filter((e) => registered[e.id]).length;
  const hostingCount = events.filter(
    (e) => authUser?.id && e.hostId === authUser.id,
  ).length;
  const communityCount = events.filter((e) => !!e.communityId).length;
  const onlineCount = events.filter((e) => e.mode === "Online").length;
  const inPersonCount = events.filter((e) => e.mode === "In-person").length;

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return events
      .filter((e) => {
        if (filter === "registered" && !registered[e.id]) return false;
        if (filter === "hosting" && !(authUser?.id && e.hostId === authUser.id)) return false;
        if (filter === "community" && !e.communityId) return false;
        if (filter === "online" && e.mode !== "Online") return false;
        if (filter === "in-person" && e.mode !== "In-person") return false;
        if (!query) return true;
        return (
          (e.title || "").toLowerCase().includes(query) ||
          (e.host || "").toLowerCase().includes(query) ||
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
        return (a.title || "").localeCompare(b.title || "");
      });
  }, [events, registered, filter, q, authUser?.id]);

  /** Spotlight only on default browse with 2+ events */
  const featured =
    filter === "all" && !q.trim() && filtered.length >= 2 ? filtered[0] : null;
  const grid = featured ? filtered.slice(1) : filtered;

  const cities = useMemo(
    () =>
      [...new Set(events.map((e) => e.city).filter(Boolean) as string[])].slice(0, 8),
    [events],
  );

  const hasFilters = filter !== "all" || q.trim().length > 0;

  function clearAll() {
    changeQuery("");
    selectFilter("all");
  }

  const sectionTitle =
    filter === "registered"
      ? "Your registrations"
      : filter === "hosting"
        ? "Events you host"
        : filter === "online"
          ? "Online events"
          : filter === "in-person"
            ? "In-person events"
            : featured
              ? "More upcoming"
              : "Upcoming";

  return (
    <div className="ub-events mx-auto max-w-5xl space-y-5">
      <PromoBanner placement="events" />
      {/* ── Header ─────────────────────────────────────────────── */}
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-events/12 text-events sm:size-10 sm:rounded-2xl">
            <CalendarDays className="size-5" strokeWidth={2.1} />
          </span>
          <div className="min-w-0">
            <h1 className="text-[1.35rem] font-extrabold tracking-tight text-ink sm:text-[1.5rem]">
              Events
            </h1>
            <p className="mt-0.5 text-[12.5px] leading-snug text-ink-3">{SUBTITLE[filter]}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => openCreateSheet("event")}
          className={cn(btn("events", "sm"), "w-full shrink-0 sm:w-auto")}
        >
          <CalendarPlus className="size-3.5" />
          Host an event
        </button>
      </header>

      {/* ── Search + filters ───────────────────────────────────── */}
      <section className="space-y-3 rounded-2xl border border-line bg-card p-3.5 shadow-soft sm:p-4">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-ink-3"
            aria-hidden
          />
          <input
            value={q}
            onChange={(e) => changeQuery(e.target.value)}
            placeholder="Search events, hosts, cities…"
            aria-label="Search events"
            className={cn(
              "w-full rounded-xl border border-line bg-bg py-2.5 pr-10 pl-10",
              "text-[14px] font-medium text-ink outline-none transition",
              "placeholder:text-ink-3",
              "focus:border-events/40 focus:ring-4 focus:ring-events/10",
            )}
          />
          {q ? (
            <button
              type="button"
              onClick={() => changeQuery("")}
              className="absolute top-1/2 right-2.5 flex size-7 -translate-y-1/2 items-center justify-center rounded-lg text-ink-3 transition hover:bg-card-2 hover:text-ink"
              aria-label="Clear search"
            >
              <X className="size-3.5" />
            </button>
          ) : null}
        </div>

        <div className="scroll-rail flex gap-1.5" role="tablist" aria-label="Event filters">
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
                    : f.id === "community"
                      ? communityCount
                      : f.id === "online"
                        ? onlineCount
                        : f.id === "in-person"
                          ? inPersonCount
                          : undefined;
            return (
              <button
                key={f.id}
                type="button"
                role="tab"
                aria-selected={on}
                onClick={() => selectFilter(f.id)}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12px] font-bold transition",
                  on
                    ? "border-line-strong bg-card-2 text-ink shadow-sm"
                    : "border-line bg-bg text-ink-2 hover:border-line-strong hover:bg-card-2 hover:text-ink",
                )}
              >
                <Icon className="size-3.5 shrink-0" strokeWidth={2} />
                <span>{f.label}</span>
                {typeof count === "number" ? (
                  <span className={cn("tabular-nums", on ? "text-white/90" : "text-ink-3")}>
                    {count}
                  </span>
                ) : null}
              </button>
            );
          })}
          {hasFilters ? (
            <button
              type="button"
              onClick={clearAll}
              className="ml-auto inline-flex h-8 shrink-0 items-center gap-1 rounded-full px-2.5 text-[12px] font-bold text-ink-3 transition hover:text-ink"
            >
              <X className="size-3" /> Clear
            </button>
          ) : null}
        </div>

        {/* Cities — searchable chips */}
        {filter === "all" && cities.length > 0 && !q ? (
          <div className="scroll-rail flex items-center gap-1.5 border-t border-line/70 pt-3">
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-bold text-ink-3">
              <MapPin className="size-3 text-events" /> Cities
            </span>
            {cities.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => changeQuery(c)}
                className="inline-flex h-7 shrink-0 items-center rounded-full border border-line bg-bg px-2.5 text-[11px] font-bold text-ink-2 transition hover:border-events/30 hover:text-events"
              >
                {c}
              </button>
            ))}
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/70 pt-3">
            <p className="text-[12px] font-semibold text-ink-2">
              <span className="tabular-nums text-ink">{filtered.length}</span>
              {" · "}
              event{filtered.length === 1 ? "" : "s"}
              {live ? (
                <span className="ml-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-success">
                  <span className="size-1.5 rounded-full bg-success" /> Live
                </span>
              ) : null}
            </p>
            {hostingCount > 0 && filter !== "hosting" ? (
              <button
                type="button"
                onClick={() => selectFilter("hosting")}
                className="text-[11px] font-bold text-events hover:underline"
              >
                Hosting · {hostingCount} →
              </button>
            ) : (
              <p className="text-[11px] font-medium text-ink-3">RSVPs sync in realtime</p>
            )}
          </div>
        )}
      </section>

      {/* ── Featured ───────────────────────────────────────────── */}
      {featured ? (
        <section className="space-y-2.5" aria-label="Featured event">
          <p className="px-0.5 text-[11px] font-bold tracking-[0.06em] text-ink-3 uppercase">
            Up next
          </p>
          <EventCard event={featured} variant="featured" />
        </section>
      ) : null}

      {/* ── Grid ───────────────────────────────────────────────── */}
      <section className="space-y-3" aria-label={sectionTitle}>
        {(grid.length > 0 || filtered.length === 0 || (!live && events.length === 0)) && (
          <div className="flex min-w-0 items-end justify-between gap-3 px-0.5">
            <div className="min-w-0">
              <h2 className="text-[15px] font-extrabold tracking-tight text-ink sm:text-[16px]">
                {sectionTitle}
              </h2>
              <p className="mt-0.5 text-[12px] leading-snug text-ink-3">
                {events.length === 0
                  ? "Host the first event for your industry"
                  : `${filtered.length} result${filtered.length === 1 ? "" : "s"}`}
              </p>
            </div>
          </div>
        )}

        {!live && events.length === 0 ? (
          <SkeletonGrid className="lg:grid-cols-3" />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Ticket}
            title={events.length === 0 ? "No events yet" : "No events match"}
            description={
              events.length === 0
                ? "Be the first to host a meetup, webinar or expo for your network."
                : "Try another filter or clear your search."
            }
            action={
              events.length === 0 ? (
                <button type="button" className={btn("events", "sm")} onClick={() => openCreateSheet("event")}>
                  <CalendarPlus className="size-3.5" />
                  Host an event
                </button>
              ) : (
                <button type="button" className={btn("outline", "sm")} onClick={clearAll}>
                  Clear filters
                </button>
              )
            }
          />
        ) : grid.length > 0 ? (
          <div className="grid auto-rows-fr grid-cols-1 gap-3.5 sm:grid-cols-2">
            {grid.map((e, i) => (
              <EventCard key={e.id || `${e.title}-${i}`} event={e} index={i} />
            ))}
          </div>
        ) : null}
      </section>

      {/* ── Host CTA ───────────────────────────────────────────── */}
      {events.length > 0 ? (
        <div className="flex flex-col gap-3 rounded-2xl border border-events/20 bg-events/[0.04] p-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-events/12 text-events">
              <Users className="size-4" strokeWidth={2} />
            </span>
            <div className="min-w-0">
              <p className="text-[13px] font-extrabold text-ink">Host for your network</p>
              <p className="mt-0.5 text-[12px] leading-snug text-ink-2">
                Publish a meetup, webinar or expo — RSVPs sync live.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => openCreateSheet("event")}
            className={cn(btn("events", "sm"), "w-full shrink-0 sm:w-auto")}
          >
            <CalendarPlus className="size-3.5" />
            Create event
          </button>
        </div>
      ) : null}
    </div>
  );
}
