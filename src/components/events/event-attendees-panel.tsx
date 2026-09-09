"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Heart, Loader2, RefreshCw, Ticket, UserMinus, Users } from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import {
  fetchEventAttendees,
  removeEventAttendee,
  type EventAttendee,
} from "@/lib/events";
import { cn } from "@/lib/utils";

export function EventAttendeesPanel({
  eventId,
  canManage,
}: {
  eventId: string;
  canManage: boolean;
}) {
  const [rows, setRows] = useState<EventAttendee[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | "going" | "interested">("all");
  /** userId currently being removed, so only that row shows a spinner. */
  const [removing, setRemoving] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!canManage) {
      setRows([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    const res = await fetchEventAttendees(eventId);
    if (res.error) setError(res.error);
    else setError(null);
    setRows(res.attendees);
    setLoading(false);
  }, [eventId, canManage]);

  useEffect(() => {
    void load();
  }, [load]);

  /**
   * Remove someone from the event.
   *
   * Confirmed first, because this acts on another person and the organiser cannot
   * undo it — only the attendee can register again. The row is dropped from local
   * state on success rather than refetching the whole roster, so the list does not
   * flash. removeEventAttendee reports a zero-row delete as an error, so a
   * permission failure shows up instead of looking like it worked.
   */
  const remove = useCallback(
    async (attendee: EventAttendee) => {
      const ok = await confirmDialog({
        title: "Remove this attendee?",
        detail: attendee.name,
        description:
          "They lose their place and it leaves their schedule. They can register again if there is room.",
        confirmLabel: "Remove",
        tone: "danger",
        icon: "trash",
      });
      if (!ok) return;
      setRemoving(attendee.userId);
      const res = await removeEventAttendee(eventId, attendee.userId);
      setRemoving(null);
      if (res.error) {
        setError(res.error);
        return;
      }
      setError(null);
      setRows((current) => current.filter((r) => r.userId !== attendee.userId));
    },
    [eventId],
  );

  const going = useMemo(() => rows.filter((r) => r.status === "going"), [rows]);
  const interested = useMemo(
    () => rows.filter((r) => r.status === "interested"),
    [rows],
  );
  const shown =
    filter === "going" ? going : filter === "interested" ? interested : rows;

  if (!canManage) {
    return (
      <div className="card p-8 text-center text-[13px] text-ink-3">
        Only the event organiser and platform admins can see who is interested or going.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-extrabold">People</h3>
          <p className="text-[12px] text-ink-3">
            Live RSVPs — interested &amp; attending
          </p>
        </div>
        <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
          {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
          Refresh
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat
          icon={<Users className="size-4" />}
          label="Total"
          value={rows.length}
          active={filter === "all"}
          onClick={() => setFilter("all")}
        />
        <Stat
          icon={<Ticket className="size-4 text-events" />}
          label="Going"
          value={going.length}
          active={filter === "going"}
          onClick={() => setFilter("going")}
        />
        <Stat
          icon={<Heart className="size-4 text-brand" />}
          label="Interested"
          value={interested.length}
          active={filter === "interested"}
          onClick={() => setFilter("interested")}
        />
      </div>

      {error && (
        <div className="rounded-xl border border-danger/25 bg-danger/5 px-3 py-2 text-[12px] text-danger">
          {error}
        </div>
      )}

      {loading && rows.length === 0 ? (
        <div className="flex justify-center py-12 text-ink-3">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : shown.length === 0 ? (
        <div className="card p-8 text-center text-[13px] text-ink-3">
          {filter === "all"
            ? "No one has RSVP’d yet. Share the event to get interest."
            : filter === "going"
              ? "No confirmed attendees yet."
              : "No interested people yet."}
        </div>
      ) : (
        <div className="card divide-y divide-line overflow-hidden">
          {shown.map((a) => (
            <div key={a.userId} className="flex items-center gap-3 px-4 py-3">
              <Avatar name={a.name} src={a.avatarUrl} size={40} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13px] font-bold">{a.name}</p>
                <p className="truncate text-[11px] text-ink-3">
                  {[a.company, a.city, a.email].filter(Boolean).join(" · ") || "Member"}
                </p>
              </div>
              <span
                className={cn(
                  "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold",
                  a.status === "going"
                    ? "bg-events/12 text-events"
                    : "bg-brand/10 text-brand",
                )}
              >
                {a.status === "going" ? (
                  <>
                    <Ticket className="size-3" /> Going
                  </>
                ) : (
                  <>
                    <Heart className="size-3" /> Interested
                  </>
                )}
              </span>
              {/* The organiser could see this list but do nothing with it. */}
              <button
                type="button"
                onClick={() => void remove(a)}
                disabled={removing !== null}
                title={`Remove ${a.name} from this event`}
                aria-label={`Remove ${a.name} from this event`}
                className="grid size-8 shrink-0 place-items-center rounded-full text-danger transition hover:bg-danger/10 disabled:opacity-40"
              >
                {removing === a.userId ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <UserMinus className="size-4" />
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Stat({
  icon,
  label,
  value,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "card flex items-center gap-3 p-3.5 text-left transition",
        active && "ring-1 ring-events/40 bg-events/5",
      )}
    >
      <span className="flex size-9 items-center justify-center rounded-xl bg-card-2">{icon}</span>
      <div>
        <p className="text-[18px] font-extrabold tabular-nums">{value}</p>
        <p className="text-[11px] font-semibold text-ink-3">{label}</p>
      </div>
    </button>
  );
}
