"use client";

/**
 * Admin → Events: the list, and the door into managing one.
 *
 * It used to be an analytics dashboard — eight KPI tiles, a bar chart, a
 * category breakdown, a top-ten and a recent-registrations feed — with the
 * events themselves in a table at the very bottom. Nobody opens Admin → Events
 * to look at a chart; they open it to find an event and do something to it.
 * So the list is the page. Three numbers sit above it because they are the
 * three anyone ever asked about.
 *
 * `?event=<id>` opens Manage for that event (the public page's Manage button
 * links here); `?new=1` opens a blank one.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useJustSaved } from "./save-state";
import {
  BadgeCheck,
  CalendarDays,
  ExternalLink,
  Loader2,
  MapPin,
  MoreHorizontal,
  Plus,
  Radio,
  RefreshCw,
  Search,
  ShieldAlert,
  Trash2,
  Users,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { EventManager } from "./event-manager";
import { confirmDialog } from "@/lib/confirm";
import { useUrlParam } from "@/lib/url-state";
import { groupEventsByDay, isPastEvent } from "@/lib/event-timeline";
import {
  eventPath,
  fetchAdminEventsAnalytics,
  setEventAdminStatus,
  subscribeAdminEvents,
  type AdminEventsSnapshot,
} from "@/lib/events";
import type { EventItem } from "@/lib/mock";
import { applyEventUpdate, deleteEvent } from "@/lib/store";
import { Kpi, Pill, SectionHead, type Tone } from "./widgets";
import { cn } from "@/lib/utils";

const STATUS_TONE: Record<string, Tone> = {
  active: "success",
  pending: "warning",
  suspended: "danger",
  rejected: "muted",
};

type Tab = "upcoming" | "past" | "drafts";

export function EventsAdmin() {
  const [data, setData] = useState<AdminEventsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("upcoming");
  const [q, setQ] = useState("");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const { markSaved, classFor } = useJustSaved();

  /* null = list, "" = new, otherwise the id being managed. Driven by the URL so
     the public page can link straight in. */
  const [editing, setEditing] = useState<string | null>(null);
  const writeEventUrl = useUrlParam("event", (value) => setEditing(value ? value : null));
  const writeNewUrl = useUrlParam("new", (value) => {
    if (value === "1") setEditing("");
  });

  const open = useCallback(
    (id: string | null) => {
      setEditing(id);
      writeEventUrl(id ? id : null);
      writeNewUrl(id === "" ? "1" : null);
    },
    [writeEventUrl, writeNewUrl],
  );

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    const res = await fetchAdminEventsAnalytics();
    if (res.error) setError(res.error);
    else setError(null);
    setData(res.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    let timer: number | undefined;
    const unsub = subscribeAdminEvents(() => {
      setLive(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        void load(true);
        setLive(false);
      }, 350);
    });
    return () => {
      unsub();
      window.clearTimeout(timer);
    };
  }, [load]);

  async function onDelete(e: EventItem) {
    const ok = await confirmDialog({
      title: "Delete this event?",
      description: "Registrations and tickets stop applying. Members will no longer see it.",
      detail: e.title,
      confirmLabel: "Delete event",
      tone: "danger",
      icon: "trash",
    });
    if (!ok) return;
    setBusyId(e.id);
    const success = await deleteEvent(e.id);
    setBusyId(null);
    if (success) await load(true);
  }

  async function onModerate(e: EventItem, status: "active" | "suspended") {
    const ok = await confirmDialog({
      title: status === "active" ? "Mark as verified?" : "Suspend this event?",
      description: status === "active" ? "Listed to members as a trusted event." : "Hidden from members. Staff can still open it.",
      detail: e.title,
      confirmLabel: status === "active" ? "Verify" : "Suspend",
      tone: status === "active" ? "primary" : "danger",
    });
    if (!ok) return;
    setBusyId(e.id);
    const res = await setEventAdminStatus(e.id, status);
    setBusyId(null);
    if (res.error || !res.event) {
      setError(res.error || "Moderation failed");
      return;
    }
    applyEventUpdate(res.event);
    await load(true);
  }

  const events = data?.events ?? [];
  const now = Date.now();
  const counts = useMemo(
    () => ({
      upcoming: events.filter((e) => e.isPublished !== false && !isPastEvent(e, now)).length,
      past: events.filter((e) => e.isPublished !== false && isPastEvent(e, now)).length,
      drafts: events.filter((e) => e.isPublished === false).length,
    }),
    [events, now],
  );

  const shown = useMemo(() => {
    const query = q.trim().toLowerCase();
    return events.filter((e) => {
      if (tab === "drafts") {
        if (e.isPublished !== false) return false;
      } else {
        if (e.isPublished === false) return false;
        if (isPastEvent(e, now) !== (tab === "past")) return false;
      }
      if (!query) return true;
      return [e.title, e.host, e.city, e.venue, e.category].some((v) => (v || "").toLowerCase().includes(query));
    });
  }, [events, tab, q, now]);

  const groups = useMemo(() => groupEventsByDay(shown, { direction: tab === "past" ? "desc" : "asc" }), [shown, tab]);

  if (editing !== null) {
    const summary = editing ? events.find((e) => e.id === editing) : undefined;
    return (
      <EventManager
        eventId={editing || undefined}
        slug={summary?.slug}
        onClose={() => {
          open(null);
          void load(true);
        }}
        onSaved={(id, { created }) => {
          void load(true);
          markSaved(id);
          /* A new event stays open on itself — it still needs publishing, and
             maybe tickets. An edit returns to the tab it was on. */
          if (created) open(id);
        }}
      />
    );
  }

  const TABS: { id: Tab; label: string; count: number }[] = [
    { id: "upcoming", label: "Upcoming", count: counts.upcoming },
    { id: "past", label: "Past", count: counts.past },
    { id: "drafts", label: "Drafts", count: counts.drafts },
  ];

  return (
    <div className="space-y-4" onClick={() => menuFor && setMenuFor(null)}>
      <SectionHead
        title="Events"
        sub="Everything members can register for."
        actions={
          <div className="flex items-center gap-2">
            {live ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-bold text-success">
                <Radio className="size-2.5" /> Live
              </span>
            ) : null}
            <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading} aria-label="Refresh events" title="Refresh events">
              {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            </button>
            <button type="button" className={btn("primary", "sm")} onClick={() => open("")}>
              <Plus className="size-3.5" /> New event
            </button>
          </div>
        }
      />

      {error ? (
        <div className="rounded-xl border border-danger/25 bg-danger/5 px-3 py-2 text-[12px] text-danger">{error}</div>
      ) : null}

      <div className="grid grid-cols-3 gap-3">
        <Kpi label="Upcoming" value={String(counts.upcoming)} icon={CalendarDays} tone="brand" />
        <Kpi
          label="Registrations"
          value={String(data?.totalRegistrations ?? 0)}
          icon={Users}
          tone="success"
          delta={data?.regsDeltaPct != null ? `${data.regsDeltaPct >= 0 ? "+" : ""}${data.regsDeltaPct}% 7d` : undefined}
          up={data?.regsDeltaPct != null ? data.regsDeltaPct >= 0 : undefined}
        />
        <Kpi label="Drafts" value={String(counts.drafts)} icon={ShieldAlert} tone={counts.drafts ? "warning" : "muted"} />
      </div>

      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
        <div role="tablist" className="inline-flex rounded-full bg-card-2 p-0.5">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-[12.5px] font-bold transition",
                tab === t.id ? "bg-card text-ink shadow-soft" : "text-ink-3 hover:text-ink",
              )}
            >
              {t.label}
              <span className={cn("tabular-nums", tab === t.id ? "text-ink-3" : "text-ink-3/70")}>{t.count}</span>
            </button>
          ))}
        </div>
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-3" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search events" className="input input-search-sm w-full pl-9" />
        </div>
      </div>

      {loading && !data ? (
        <div className="flex justify-center py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : groups.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line px-4 py-12 text-center">
          <CalendarDays className="mx-auto size-6 text-ink-3" />
          <p className="mt-2 text-[13px] font-semibold text-ink">
            {tab === "drafts" ? "No drafts" : tab === "past" ? "No past events" : "Nothing upcoming"}
          </p>
          <p className="mt-0.5 text-[12px] text-ink-3">
            {q ? "Nothing matches the search." : tab === "upcoming" ? "Create one and publish it." : ""}
          </p>
        </div>
      ) : (
        <ol className="space-y-6">
          {groups.map((g) => (
            <li key={g.key} className="grid gap-2 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:gap-4">
              <div className="sm:pt-3">
                <p className="text-[13px] font-extrabold text-ink">{g.label}</p>
                {g.sub ? <p className="text-[11.5px] text-ink-3">{g.sub}</p> : null}
              </div>
              <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
                {g.items.map((e) => {
                  const status = e.adminStatus || "active";
                  const going = e.attendeeCount ?? 0;
                  return (
                    <div key={e.id} className={cn("relative flex items-center gap-3 px-3 py-2.5 transition hover:bg-card-2/50", classFor(e.id))}>
                      <button type="button" onClick={() => open(e.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                        {e.coverUrl || e.logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={e.coverUrl || e.logoUrl} alt="" className="size-12 shrink-0 rounded-xl object-cover" />
                        ) : (
                          <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-events/10 text-[11px] font-black text-events">
                            {e.day}
                          </span>
                        )}
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[13.5px] font-bold text-ink">{e.title}</span>
                          <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 text-[11.5px] text-ink-3">
                            <span>{e.time || "Time TBA"}</span>
                            <span className="inline-flex min-w-0 items-center gap-1">
                              <MapPin className="size-3" />
                              <span className="truncate">{e.mode === "Online" ? "Online" : [e.venue, e.city].filter(Boolean).join(", ") || "In person"}</span>
                            </span>
                            <span className="truncate">By {e.host}</span>
                          </span>
                        </span>
                      </button>
                      <span className="hidden shrink-0 items-center gap-1 text-[12px] font-semibold text-ink-2 sm:inline-flex">
                        <Users className="size-3.5 text-events" /> {going.toLocaleString("en-IN")}
                      </span>
                      {status !== "active" ? <Pill tone={STATUS_TONE[status] || "muted"}>{status}</Pill> : null}
                      {e.isPublished === false ? <Pill tone="warning">Draft</Pill> : null}
                      <button type="button" onClick={() => open(e.id)} className={btn("soft", "sm")}>
                        Manage
                      </button>
                      <div className="relative">
                        <button
                          type="button"
                          onClick={(ev) => {
                            ev.stopPropagation();
                            setMenuFor(menuFor === e.id ? null : e.id);
                          }}
                          className="grid size-8 place-items-center rounded-full text-ink-3 hover:bg-card-2 hover:text-ink"
                          aria-label="More"
                        >
                          {busyId === e.id ? <Loader2 className="size-4 animate-spin" /> : <MoreHorizontal className="size-4" />}
                        </button>
                        {menuFor === e.id ? (
                          <div className="absolute top-9 right-0 z-20 w-44 overflow-hidden rounded-xl border border-line bg-card py-1 shadow-lift" onClick={(ev) => ev.stopPropagation()}>
                            <Link href={eventPath(e)} target="_blank" className="flex items-center gap-2 px-3 py-2 text-[12.5px] font-semibold text-ink hover:bg-card-2">
                              <ExternalLink className="size-3.5" /> View page
                            </Link>
                            {status !== "active" ? (
                              <button type="button" onClick={() => void onModerate(e, "active")} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] font-semibold text-ink hover:bg-card-2">
                                <BadgeCheck className="size-3.5 text-success" /> Verify
                              </button>
                            ) : null}
                            {status !== "suspended" ? (
                              <button type="button" onClick={() => void onModerate(e, "suspended")} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] font-semibold text-ink hover:bg-card-2">
                                <ShieldAlert className="size-3.5 text-warning" /> Suspend
                              </button>
                            ) : null}
                            <button type="button" onClick={() => void onDelete(e)} className="flex w-full items-center gap-2 px-3 py-2 text-left text-[12.5px] font-semibold text-danger hover:bg-danger/10">
                              <Trash2 className="size-3.5" /> Delete
                            </button>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
