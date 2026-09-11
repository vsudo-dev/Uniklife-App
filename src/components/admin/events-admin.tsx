"use client";

import { useCallback, useEffect, useState } from "react";
import { useJustSaved } from "./save-state";
import Link from "next/link";
import {
  Activity,
  BadgeCheck,
  CalendarDays,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  Radio,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Users,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { EventComposer } from "./event-composer";
import { confirmDialog } from "@/lib/confirm";
import {
  eventPath,
  fetchAdminEventsAnalytics,
  setEventAdminStatus,
  subscribeAdminEvents,
  type AdminEventsSnapshot,
} from "@/lib/events";
import { applyEventUpdate, deleteEvent } from "@/lib/store";
import { Kpi, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";

const STATUS_TONE: Record<string, Tone> = {
  active: "success",
  pending: "warning",
  suspended: "danger",
  rejected: "muted",
};

function SparkBars({ data }: { data: { label: string; count: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="flex h-32 items-end gap-1.5 sm:h-40">
      {data.map((d) => {
        const h = Math.max(d.count > 0 ? 10 : 3, Math.round((d.count / max) * 100));
        return (
          <div key={d.label} className="group flex min-w-0 flex-1 flex-col items-center justify-end">
            <span className="mb-1 text-[10px] font-bold tabular-nums text-ink-3 opacity-0 transition group-hover:opacity-100">
              {d.count}
            </span>
            <div
              className="w-full max-w-[22px] rounded-t-md bg-gradient-to-t from-events/80 to-brand/60"
              style={{ height: `${h}%` }}
              title={`${d.label}: ${d.count}`}
            />
            <span className="mt-1 truncate text-[9px] text-ink-3">{d.label.split(" ")[0]}</span>
          </div>
        );
      })}
    </div>
  );
}

export function EventsAdmin() {
  const [data, setData] = useState<AdminEventsSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [live, setLive] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /* null = closed, "" = creating a new one, otherwise the id being edited. */
  const [editing, setEditing] = useState<string | null>(null);
  /* Lights the row you just saved when the composer closes — a receipt made
     of the data itself, which a toast is not. */
  const { markSaved, classFor } = useJustSaved();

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

  async function onDelete(id: string, title: string) {
    const ok = await confirmDialog({
      title: "Delete this event?",
      description:
        "Registrations for this event will be removed. Hosts and the public list will stop showing it.",
      detail: title,
      confirmLabel: "Delete event",
      tone: "danger",
    });
    if (!ok) return;
    setBusyId(id);
    const success = await deleteEvent(id);
    setBusyId(null);
    if (success) await load(true);
  }

  async function onModerate(id: string, title: string, status: "active" | "suspended" | "rejected") {
    const labels = {
      active: "Verify & mark active?",
      suspended: "Suspend for review?",
      rejected: "Reject as fraudulent?",
    };
    const ok = await confirmDialog({
      title: labels[status],
      description:
        status === "active"
          ? "Visible to everyone as a trusted listing."
          : "Hidden from most visitors. Host can still open it.",
      detail: title,
      confirmLabel: status === "active" ? "Verify" : status === "suspended" ? "Suspend" : "Reject",
      tone: status === "active" ? "primary" : "danger",
    });
    if (!ok) return;
    setBusyId(id);
    const res = await setEventAdminStatus(id, status);
    setBusyId(null);
    if (res.error || !res.event) {
      setError(res.error || "Moderation failed");
      return;
    }
    applyEventUpdate(res.event);
    await load(true);
  }

  const totalRegs = data?.totalRegistrations ?? 0;
  const totalEvents = data?.totalEvents ?? 0;

  /* The composer takes the whole panel rather than opening in a modal: an
     event has a dozen fields, several of them long, and a scrolling dialog over
     a scrolling list is how people lose their place. */
  if (editing !== null) {
    return (
      <EventComposer
        eventId={editing || undefined}
        onClose={() => {
          setEditing(null);
          void load(true);
        }}
        onSaved={(id, { created }) => {
          void load(true);
          markSaved(id);
          /* An edit is done — back to the list, where the row is the receipt.
             A new event stays open on itself: it still needs tickets and a
             cover, and hunting for the row you just made would be worse than
             the confusion this fixes. */
          if (!created) setEditing(null);
          else setEditing(id);
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="Events"
        sub="Realtime list · verify / suspend fraud · delete from admin"
        actions={
          <div className="flex items-center gap-2">
            {live && (
              <span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-[10px] font-bold text-success">
                <Radio className="size-2.5" /> Live
              </span>
            )}
            <button
              type="button"
              className={btn("ghost", "sm")}
              onClick={() => void load()}
              disabled={loading}
            >
              {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
              Refresh
            </button>
            <button
              type="button"
              className={btn("primary", "sm")}
              onClick={() => setEditing("")}
            >
              New event
            </button>
          </div>
        }
      />

      {error && (
        <div className="rounded-xl border border-danger/25 bg-danger/5 px-3 py-2 text-[12px] text-danger">
          {error}
          {error.toLowerCase().includes("policy") || error.toLowerCase().includes("permission")
            ? " — sign in as platform admin (unikbizpro@gmail.com)."
            : ""}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Live events" value={String(totalEvents)} icon={CalendarDays} tone="info" />
        <Kpi
          label="Registrations"
          value={String(totalRegs)}
          icon={Users}
          tone="brand"
          delta={
            data?.regsDeltaPct != null
              ? `${data.regsDeltaPct >= 0 ? "+" : ""}${data.regsDeltaPct}% 7d`
              : undefined
          }
          up={data?.regsDeltaPct != null ? data.regsDeltaPct >= 0 : undefined}
        />
        <Kpi label="Online" value={String(data?.onlineEvents ?? 0)} icon={Globe} tone="ai" />
        <Kpi
          label="In person"
          value={String(data?.inPersonEvents ?? 0)}
          icon={MapPin}
          tone="warning"
        />
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Upcoming" value={String(data?.upcomingEvents ?? 0)} icon={Activity} tone="success" />
        <Kpi label="Past / undated" value={String(data?.pastEvents ?? 0)} icon={CalendarDays} tone="muted" />
        <Kpi label="Regs (7d)" value={String(data?.regsLast7 ?? 0)} icon={Users} tone="brand" />
        <Kpi label="Regs (prev 7d)" value={String(data?.regsPrev7 ?? 0)} icon={Users} tone="muted" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Registrations · last 7 days" sub="Realtime RSVP inserts">
          {loading && !data ? (
            <div className="flex justify-center py-10">
              <Loader2 className="size-5 animate-spin text-ink-3" />
            </div>
          ) : data && data.dailyRegs.some((d) => d.count > 0) ? (
            <SparkBars data={data.dailyRegs} />
          ) : (
            <p className="py-10 text-center text-[13px] text-ink-3">
              No registrations in the last week yet.
            </p>
          )}
        </Panel>

        <Panel title="By category" sub="How hosts label events">
          {!data?.byCategory.length ? (
            <p className="py-10 text-center text-[13px] text-ink-3">No categories yet</p>
          ) : (
            <div className="space-y-2.5">
              {data.byCategory.map((c) => {
                const pct = totalEvents ? Math.round((c.count / totalEvents) * 100) : 0;
                return (
                  <div key={c.category}>
                    <div className="flex justify-between text-[12px]">
                      <span className="font-medium text-ink-2">{c.category}</span>
                      <span className="tabular-nums text-ink-3">
                        {c.count} · {pct}%
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-card-2">
                      <div className="h-full rounded-full bg-events" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      </div>

      <Panel title="Top events by registrations" sub="From live RSVP table">
        {!data?.topEvents.length ? (
          <p className="py-8 text-center text-[13px] text-ink-3">No events yet</p>
        ) : (
          <Table head={["#", "Event", "Host", "Mode", "Regs"]}>
            {data.topEvents.map((e, i) => (
              <tr key={e.id}>
                <td className="px-4 py-2.5 text-ink-3">{i + 1}</td>
                <td className="px-4 py-2.5 font-semibold">{e.title}</td>
                <td className="px-4 py-2.5 text-ink-2">{e.host}</td>
                <td className="px-4 py-2.5">
                  <Pill tone={e.mode === "Online" ? "info" : "muted"}>{e.mode}</Pill>
                </td>
                <td className="px-4 py-2.5 font-bold tabular-nums">{e.regs}</td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>

      <Panel
        title="All events"
        sub={
          data?.refreshedAt
            ? `Updated ${new Date(data.refreshedAt).toLocaleTimeString()} · verify · suspend · delete`
            : "Realtime — verify, suspend, or delete any event"
        }
      >
        {loading && !data ? (
          <div className="flex justify-center py-12">
            <Loader2 className="size-5 animate-spin text-ink-3" />
          </div>
        ) : !data?.events.length ? (
          <p className="py-10 text-center text-[13px] text-ink-3">
            No live events. When users host via the app, they appear here in realtime.
          </p>
        ) : (
          <Table head={["Event", "When", "Host", "Regs", "Status", "Media", "Actions"]}>
            {data.events.map((e) => {
              const status = e.adminStatus || "active";
              const mediaBits = [
                e.coverUrl ? "Cover" : null,
                e.logoUrl ? "Logo" : null,
                e.gallery?.length ? `${e.gallery.length} photos` : null,
              ].filter(Boolean);
              return (
                <tr key={e.id} className={classFor(e.id)}>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2.5">
                      {e.logoUrl || e.coverUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={e.logoUrl || e.coverUrl}
                          alt=""
                          className="size-9 rounded-lg object-cover"
                        />
                      ) : (
                        <span className="flex size-9 items-center justify-center rounded-lg bg-events/10 text-[10px] font-bold text-events">
                          {e.day}
                        </span>
                      )}
                      <div className="min-w-0">
                        <p className="truncate font-semibold">{e.title}</p>
                        {e.category && (
                          <p className="text-[11px] text-ink-3">{e.category} · {e.mode}</p>
                        )}
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-2.5 text-[12px] text-ink-2">
                    {e.day !== "—" ? (
                      <>
                        {e.day} {e.month}
                        {e.time ? ` · ${e.time}` : ""}
                      </>
                    ) : (
                      "TBA"
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-ink-2">{e.host}</td>
                  <td className="px-4 py-2.5 font-semibold tabular-nums">{e.attendees}</td>
                  <td className="px-4 py-2.5">
                    <Pill tone={STATUS_TONE[status] || "muted"}>{status}</Pill>
                  </td>
                  <td className="px-4 py-2.5 text-[11px] text-ink-3">
                    {mediaBits.length ? mediaBits.join(" · ") : "—"}
                  </td>
                  <td className="px-4 py-2.5">
                    <div className="flex flex-wrap justify-end gap-1.5">
                      <Link
                        href={eventPath(e)}
                        target="_blank"
                        className={btn("soft", "sm")}
                        title="Open public page · attendees"
                      >
                        <Users className="size-3.5" />
                      </Link>
                      <Link
                        href={eventPath(e)}
                        target="_blank"
                        className={btn("soft", "sm")}
                        title="Open public page"
                      >
                        <ExternalLink className="size-3.5" />
                      </Link>
                      <button
                        type="button"
                        className={btn("soft", "sm")}
                        title="Edit this event, its dates and its tickets"
                        onClick={() => setEditing(e.id)}
                      >
                        Edit
                      </button>
                      {status !== "active" && (
                        <button
                          type="button"
                          className={btn("soft", "sm")}
                          disabled={busyId === e.id}
                          title="Verify"
                          onClick={() => void onModerate(e.id, e.title, "active")}
                        >
                          <BadgeCheck className="size-3.5 text-success" />
                        </button>
                      )}
                      {status !== "suspended" && (
                        <button
                          type="button"
                          className={btn("soft", "sm")}
                          disabled={busyId === e.id}
                          title="Suspend"
                          onClick={() => void onModerate(e.id, e.title, "suspended")}
                        >
                          <ShieldAlert className="size-3.5 text-warning" />
                        </button>
                      )}
                      <button
                        type="button"
                        className={btn("soft", "sm")}
                        disabled={busyId === e.id}
                        title="Delete"
                        onClick={() => void onDelete(e.id, e.title)}
                      >
                        {busyId === e.id ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="size-3.5 text-danger" />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Panel>

      <Panel title="Recent registrations" sub="Latest RSVPs across the platform">
        {!data?.registrations.length ? (
          <p className="py-8 text-center text-[13px] text-ink-3">No registrations yet</p>
        ) : (
          <Table head={["When", "User", "Event"]}>
            {data.registrations.slice(0, 25).map((r, i) => {
              const ev = data.events.find((e) => e.id === r.eventId);
              return (
                <tr key={`${r.eventId}-${r.userId}-${i}`}>
                  <td className="px-4 py-2.5 text-[11px] text-ink-3">
                    {new Date(r.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-2.5 text-[12px]">
                    {r.userName || r.userEmail || r.userId.slice(0, 8)}
                  </td>
                  <td className="px-4 py-2.5 text-[12px] font-medium">
                    {ev?.title || r.eventId.slice(0, 8)}
                  </td>
                </tr>
              );
            })}
          </Table>
        )}
      </Panel>
    </div>
  );
}
