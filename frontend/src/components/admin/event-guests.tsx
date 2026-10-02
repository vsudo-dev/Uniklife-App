"use client";

/**
 * The guest list — one list, every way a person can be attached to an event.
 *
 * Before this there were two lists on two screens: "People" (RSVPs, with
 * remove) and "Attendees" (ticket orders, with mark-as-paid). The same person
 * could be on both, or on one, and the organiser had to know which table to
 * look in. Here each person is one row, and the row says what is true about
 * them: going with a ticket, checked in, awaiting payment, going by RSVP only,
 * or merely interested. The action beside them is the one that state needs.
 *
 * Adding people is Luma's flow: search a member, or paste a sheet.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { CheckCircle2, Clock, Loader2, RefreshCw, Search, Ticket, UserMinus, Users } from "@/components/ui/icons";
import { Avatar } from "@/components/ui/avatar";
import { btn } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import { fetchEventAttendees as fetchRsvps, removeEventAttendee, type EventAttendee } from "@/lib/events";
import {
  cancelOrder,
  fetchEventAttendees as fetchOrders,
  formatPaise,
  markOrderPaid,
} from "@/lib/events-admin";
import { EventGuestImport } from "@/components/events/event-guest-import";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

type Order = Awaited<ReturnType<typeof fetchOrders>>[number];

type GuestState = "checked_in" | "ticket" | "held" | "going" | "interested";

type Guest = {
  key: string;
  userId: string | null;
  name: string;
  avatarUrl?: string | null;
  meta: string;
  state: GuestState;
  rsvp: EventAttendee | null;
  orders: Order[];
};

const STATE_LABEL: Record<GuestState, string> = {
  checked_in: "Checked in",
  ticket: "Going",
  held: "Awaiting payment",
  going: "Going",
  interested: "Interested",
};

const STATE_TONE: Record<GuestState, string> = {
  checked_in: "bg-success/12 text-success",
  ticket: "bg-events/12 text-events",
  held: "bg-warning/12 text-warning",
  going: "bg-events/12 text-events",
  interested: "bg-card-2 text-ink-2",
};

type FilterId = "all" | "going" | "held" | "checked_in" | "interested";

function mergeGuests(rsvps: EventAttendee[], orders: Order[]): Guest[] {
  const byUser = new Map<string, Guest>();
  const orphanOrders: Guest[] = [];

  for (const r of rsvps) {
    byUser.set(r.userId, {
      key: r.userId,
      userId: r.userId,
      name: r.name,
      avatarUrl: r.avatarUrl,
      meta: [r.company, r.city, r.email].filter(Boolean).join(" · ") || "Member",
      state: r.status === "going" ? "going" : "interested",
      rsvp: r,
      orders: [],
    });
  }

  for (const o of orders) {
    if (o.state === "cancelled" || o.state === "refunded") continue;
    const existing = o.userId ? byUser.get(o.userId) : undefined;
    if (existing) {
      existing.orders.push(o);
    } else if (o.userId) {
      const g: Guest = {
        key: o.userId,
        userId: o.userId,
        name: o.name,
        meta: [o.business, o.mobile].filter(Boolean).join(" · ") || "Member",
        state: "going",
        rsvp: null,
        orders: [o],
      };
      byUser.set(o.userId, g);
    } else {
      orphanOrders.push({
        key: `order:${o.orderId}`,
        userId: null,
        name: o.name,
        meta: [o.business, o.mobile].filter(Boolean).join(" · ") || "Member",
        state: "going",
        rsvp: null,
        orders: [o],
      });
    }
  }

  const all = [...byUser.values(), ...orphanOrders];
  for (const g of all) {
    const confirmed = g.orders.filter((o) => o.state === "confirmed");
    const held = g.orders.filter((o) => o.state === "held");
    if (confirmed.some((o) => o.checkedIn > 0)) g.state = "checked_in";
    else if (confirmed.length) g.state = "ticket";
    else if (held.length) g.state = "held";
    else if (g.rsvp?.status === "going") g.state = "going";
    else if (g.rsvp) g.state = "interested";
    if (!g.meta || g.meta === "Member") {
      const o = g.orders[0];
      if (o) g.meta = [o.business, o.mobile].filter(Boolean).join(" · ") || g.meta;
    }
  }

  const order: Record<GuestState, number> = { held: 0, checked_in: 1, ticket: 2, going: 3, interested: 4 };
  return all.sort((a, b) => order[a.state] - order[b.state] || a.name.localeCompare(b.name));
}

export function EventGuests({ eventId }: { eventId: string }) {
  const [rsvps, setRsvps] = useState<EventAttendee[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterId>("all");
  const [q, setQ] = useState("");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [r, o] = await Promise.all([fetchRsvps(eventId), fetchOrders(eventId)]);
    if (r.error) setError(r.error);
    else setError(null);
    setRsvps(r.attendees);
    setOrders(o);
    setLoading(false);
  }, [eventId]);

  useEffect(() => {
    void load();
  }, [load]);

  const guests = useMemo(() => mergeGuests(rsvps, orders), [rsvps, orders]);
  const counts = useMemo(() => {
    const c = { all: guests.length, going: 0, held: 0, checked_in: 0, interested: 0 };
    for (const g of guests) {
      if (g.state === "checked_in") {
        c.checked_in += 1;
        c.going += 1;
      } else if (g.state === "ticket" || g.state === "going") c.going += 1;
      else if (g.state === "held") c.held += 1;
      else c.interested += 1;
    }
    return c;
  }, [guests]);

  const shown = useMemo(() => {
    const query = q.trim().toLowerCase();
    return guests.filter((g) => {
      if (filter === "going" && !(g.state === "going" || g.state === "ticket" || g.state === "checked_in")) return false;
      if (filter === "held" && g.state !== "held") return false;
      if (filter === "checked_in" && g.state !== "checked_in") return false;
      if (filter === "interested" && g.state !== "interested") return false;
      if (!query) return true;
      return (g.name + " " + g.meta).toLowerCase().includes(query);
    });
  }, [guests, filter, q]);

  async function markPaid(g: Guest) {
    const held = g.orders.find((o) => o.state === "held");
    if (!held) return;
    const ok = await confirmDialog({
      title: "Confirm this payment?",
      description:
        "Only once you can see the money in Razorpay. This issues the tickets immediately and records that you confirmed it.",
      detail: `${g.name} · ${formatPaise(held.amountPaid)}`,
      confirmLabel: "Mark as paid",
    });
    if (!ok) return;
    const ref = window.prompt("Razorpay payment id or reference (optional, but it is what makes this auditable):", "");
    setBusyKey(g.key);
    const { error: err } = await markOrderPaid(held.orderId, ref ?? undefined);
    setBusyKey(null);
    if (err) return toast(err, "danger");
    toast("Tickets issued", "success");
    await load();
  }

  async function releaseHold(g: Guest) {
    const held = g.orders.find((o) => o.state === "held");
    if (!held) return;
    const ok = await confirmDialog({
      title: "Release this hold?",
      description: "The seats go back on sale. Do this when someone registered and never paid.",
      detail: g.name,
      confirmLabel: "Release",
      tone: "danger",
    });
    if (!ok) return;
    setBusyKey(g.key);
    const { error: err } = await cancelOrder(held.orderId);
    setBusyKey(null);
    if (err) return toast(err, "danger");
    toast("Hold released", "info");
    await load();
  }

  async function remove(g: Guest) {
    const confirmed = g.orders.filter((o) => o.state === "confirmed");
    const ok = await confirmDialog({
      title: confirmed.length ? "Cancel their ticket?" : "Remove this guest?",
      description: confirmed.length
        ? "Their ticket stops working and the seat goes back on offer. Refunds, if any, are handled separately."
        : "They lose their place and it leaves their schedule. They can register again if there is room.",
      detail: g.name,
      confirmLabel: confirmed.length ? "Cancel ticket" : "Remove",
      tone: "danger",
      icon: "trash",
    });
    if (!ok) return;
    setBusyKey(g.key);
    let err: string | undefined;
    for (const o of confirmed) {
      const res = await cancelOrder(o.orderId);
      if (res.error) err = res.error;
    }
    if (!err && g.userId && g.rsvp) {
      const res = await removeEventAttendee(eventId, g.userId);
      if (res.error) err = res.error;
    }
    setBusyKey(null);
    if (err) return toast(err, "danger");
    toast(confirmed.length ? "Ticket cancelled" : "Removed", "info");
    await load();
  }

  const FILTERS: { id: FilterId; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    { id: "going", label: "Going", count: counts.going },
    { id: "checked_in", label: "Checked in", count: counts.checked_in },
    { id: "held", label: "Awaiting payment", count: counts.held },
    { id: "interested", label: "Interested", count: counts.interested },
  ];

  return (
    <div className="space-y-4">
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-3" />
              <input
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search guests"
                className="input input-search-sm w-full pl-9"
              />
            </div>
            <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
              {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            </button>
          </div>
          <div className="scroll-rail flex gap-1.5">
            {FILTERS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFilter(f.id)}
                className={cn(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 text-[12px] font-bold transition",
                  filter === f.id ? "border-ink bg-ink text-card" : "border-line bg-card text-ink-2 hover:text-ink",
                )}
              >
                {f.label}
                <span className={cn("tabular-nums", filter === f.id ? "text-card/80" : "text-ink-3")}>{f.count}</span>
              </button>
            ))}
          </div>

          {error ? (
            <div className="rounded-xl border border-danger/25 bg-danger/5 px-3 py-2 text-[12px] text-danger">{error}</div>
          ) : null}

          {loading && guests.length === 0 ? (
            <div className="flex justify-center py-12 text-ink-3">
              <Loader2 className="size-5 animate-spin" />
            </div>
          ) : shown.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-line px-4 py-10 text-center">
              <Users className="mx-auto size-6 text-ink-3" />
              <p className="mt-2 text-[13px] font-semibold text-ink">
                {guests.length === 0 ? "No guests yet" : "No one matches"}
              </p>
              <p className="mt-0.5 text-[12px] text-ink-3">
                {guests.length === 0 ? "Share the event, or add people on the right." : "Try another filter."}
              </p>
            </div>
          ) : (
            <div className="divide-y divide-line overflow-hidden rounded-2xl border border-line bg-card">
              {shown.map((g) => {
                const seats = g.orders.filter((o) => o.state === "confirmed").reduce((n, o) => n + o.quantity, 0);
                const paid = g.orders.filter((o) => o.state === "confirmed").reduce((n, o) => n + o.amountPaid, 0);
                const busy = busyKey === g.key;
                return (
                  <div key={g.key} className="flex items-center gap-3 px-3.5 py-2.5">
                    <Avatar name={g.name} src={g.avatarUrl ?? undefined} size={36} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-bold text-ink">{g.name}</p>
                      <p className="truncate text-[11px] text-ink-3">
                        {g.meta}
                        {seats > 1 ? ` · ${seats} seats` : ""}
                        {paid > 0 ? ` · ${formatPaise(paid)}` : ""}
                      </p>
                    </div>
                    <span
                      className={cn(
                        "inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold",
                        STATE_TONE[g.state],
                      )}
                    >
                      {g.state === "checked_in" ? (
                        <CheckCircle2 className="size-3" />
                      ) : g.state === "held" ? (
                        <Clock className="size-3" />
                      ) : g.state === "ticket" ? (
                        <Ticket className="size-3" />
                      ) : null}
                      {STATE_LABEL[g.state]}
                    </span>
                    <div className="flex shrink-0 items-center gap-1">
                      {g.state === "held" ? (
                        <>
                          <button type="button" disabled={busy} onClick={() => void markPaid(g)} className={btn("primary", "sm")}>
                            {busy ? <Loader2 className="size-3.5 animate-spin" /> : "Mark paid"}
                          </button>
                          <button type="button" disabled={busy} onClick={() => void releaseHold(g)} className={btn("soft", "sm")}>
                            Release
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void remove(g)}
                          title={`Remove ${g.name}`}
                          aria-label={`Remove ${g.name}`}
                          className="grid size-8 place-items-center rounded-full text-ink-3 transition hover:bg-danger/10 hover:text-danger disabled:opacity-40"
                        >
                          {busy ? <Loader2 className="size-4 animate-spin" /> : <UserMinus className="size-4" />}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <aside className="space-y-3">
          <div className="rounded-2xl border border-line bg-card p-4">
            <p className="text-[13px] font-extrabold text-ink">Add guests</p>
            <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-3">
              Search a member, or paste a sheet of emails or handles. They are marked as going; unknown people are
              reported, never invented.
            </p>
            <div className="mt-3">
              <EventGuestImport eventId={eventId} onImported={() => void load()} />
            </div>
          </div>
          <div className="rounded-2xl border border-line bg-card p-4 text-[12px] leading-relaxed text-ink-3">
            <p className="font-bold text-ink">At the door</p>
            <p className="mt-0.5">
              Check people in with the scanner in the Uniklife app — Events → Scan. A checked-in guest turns green here
              as it happens.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
