"use client";

/**
 * Registration — the one card on the event page that decides whether you are
 * going.
 *
 * There used to be two: an RSVP button ("Going") in the sidebar and a ticket
 * panel ("Register free") under it. They wrote to different tables and neither
 * knew about the other, so a person could be counted as going with no ticket,
 * or hold a ticket and not be counted. 0198 makes a confirmed ticket also set
 * the RSVP; this card makes sure there is only one thing to press.
 *
 * The rule: if the event sells tickets (it has ticket types), the ticket flow
 * IS registration. If it does not — an older event with no ticket types — the
 * RSVP is. The member never sees the distinction, only "Register".
 *
 * Copy follows Luma because Luma's copy is right: "Welcome! To join the event,
 * please register below." and, once done, "You're in."
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Check, CheckCircle2, ExternalLink, Heart, HeartFilled, Loader2, Ticket } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { TicketCard, ticketWhenLabel } from "@/components/events/event-ticket-card";
import {
  cancelOrder,
  fetchEventSale,
  fetchMyTickets,
  formatPaise,
  registerForOccurrence,
  registerProblem,
  type MyTicket,
  type PublicOccurrence,
  type PublicTicketType,
} from "@/lib/event-tickets";
import { getEventCountdown } from "@/lib/events";
import type { EventItem } from "@/lib/mock";
import { confirmDialog } from "@/lib/confirm";
import { markEventGoingLocal, setEventRsvp, toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

type Held = { orderId: string; amount: number; gst: number; link: string | null; expires: string | null };

export function EventRegisterCard({ event, className }: { event: EventItem; className?: string }) {
  const authUser = useStore((s) => s.authUser);
  const going = useStore((s) => !!s.registered[event.id]);
  const interested = useStore((s) => !!s.eventInterested[event.id]);

  const [loaded, setLoaded] = useState(false);
  const [occurrences, setOccurrences] = useState<PublicOccurrence[]>([]);
  const [types, setTypes] = useState<PublicTicketType[]>([]);
  const [tickets, setTickets] = useState<MyTicket[]>([]);
  const [occId, setOccId] = useState("");
  const [typeId, setTypeId] = useState("");
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [held, setHeld] = useState<Held | null>(null);
  const [showTicket, setShowTicket] = useState(false);

  const load = useCallback(async () => {
    const [sale, mine] = await Promise.all([
      fetchEventSale(event.id),
      authUser?.id ? fetchMyTickets(event.id) : Promise.resolve([] as MyTicket[]),
    ]);
    setOccurrences(sale.occurrences);
    setTypes(sale.ticketTypes);
    setTickets(mine.filter((t) => t.state !== "void" && t.occurrenceStatus !== "cancelled"));
    const next =
      sale.occurrences.find((o) => o.status !== "cancelled" && new Date(o.startsAt).getTime() > Date.now()) ??
      sale.occurrences.find((o) => o.status !== "cancelled");
    if (next) setOccId((cur) => cur || next.id);
    if (sale.ticketTypes[0]) setTypeId((cur) => cur || sale.ticketTypes[0].id);
    setLoaded(true);
  }, [event.id, authUser?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const type = useMemo(() => types.find((t) => t.id === typeId), [types, typeId]);
  const openDates = occurrences.filter((o) => o.status !== "cancelled");
  const ticketed = types.length > 0 && openDates.length > 0;
  const ended = getEventCountdown(event.startsAt).status === "ended";
  const hasTicket = tickets.length > 0;

  async function registerWithTicket() {
    if (!authUser?.id) return toast("Sign in to register", "danger");
    if (!occId || !typeId) return;
    /* Paid tickets go through the online checkout (/enrol/event/<ticket type>),
       which confirms the ticket when the gateway confirms the payment. */
    if (type && type.priceAmount > 0) {
      window.location.assign(
        `/enrol/event/${encodeURIComponent(typeId)}?qty=${qty}&occurrence=${encodeURIComponent(occId)}`,
      );
      return;
    }
    setBusy(true);
    const res = await registerForOccurrence({ occurrenceId: occId, ticketTypeId: typeId, quantity: qty });
    setBusy(false);
    if (!res.ok) return toast(registerProblem(res.reason, res), "danger");
    if (res.state === "confirmed") {
      markEventGoingLocal(event.id, true);
      toast("You're in — your ticket is ready", "success");
      setHeld(null);
      setShowTicket(true);
      await load();
      return;
    }
    setHeld({ orderId: res.orderId, amount: res.amountTotal, gst: res.gstAmount, link: res.paymentLinkUrl, expires: res.holdExpiresAt });
  }

  async function cancelTicket() {
    const withOrder = tickets.find((t) => t.orderId);
    if (!withOrder?.orderId) {
      toast("Contact the host to cancel this registration", "info");
      return;
    }
    const ok = await confirmDialog({
      title: "Cancel your registration?",
      description: "Your ticket stops working and your place goes back to the room. You can register again if there is space.",
      detail: event.title,
      confirmLabel: "Cancel registration",
      tone: "danger",
    });
    if (!ok) return;
    setBusy(true);
    const { error } = await cancelOrder(withOrder.orderId);
    setBusy(false);
    if (error) return toast(error, "danger");
    markEventGoingLocal(event.id, false);
    toast("Registration cancelled", "info");
    await load();
  }

  async function cancelRsvp() {
    const ok = await confirmDialog({
      title: "Cancel your registration?",
      description: "This event leaves your schedule. You can register again any time.",
      detail: event.title,
      confirmLabel: "Cancel registration",
      tone: "danger",
    });
    if (!ok) return;
    await setEventRsvp(event.id, null);
  }

  /* ── Frame ─────────────────────────────────────────────────────────────── */

  const frame = (children: React.ReactNode, tone: "default" | "in" | "muted" = "default") => (
    <section
      className={cn(
        "overflow-hidden rounded-[20px] border bg-card shadow-soft",
        tone === "in" ? "border-events/30" : "border-line",
        className,
      )}
      aria-label="Registration"
    >
      <header className="border-b border-line px-4 py-2.5">
        <p className="text-[12px] font-bold text-ink-2">Registration</p>
      </header>
      <div className="p-4">{children}</div>
    </section>
  );

  if (!loaded) {
    return frame(
      <div className="flex items-center gap-2 text-[13px] text-ink-3">
        <Loader2 className="size-4 animate-spin" /> Checking availability…
      </div>,
    );
  }

  /* ── You're in ─────────────────────────────────────────────────────────── */

  if (hasTicket || (!ticketed && going)) {
    const first = tickets[0];
    return frame(
      <div className="space-y-3">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-events/12 text-events">
            <CheckCircle2 className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-[16px] font-extrabold tracking-tight text-ink">You&rsquo;re in</p>
            <p className="mt-0.5 text-[12.5px] leading-relaxed text-ink-3">
              {first
                ? `${ticketWhenLabel(first.startsAt)}. Show the QR at the door.`
                : "Your place is saved. See you there."}
            </p>
          </div>
        </div>

        {first ? (
          <>
            <button
              type="button"
              onClick={() => setShowTicket((v) => !v)}
              className={btn("events", "md", "w-full")}
            >
              <Ticket className="size-4" />
              {showTicket ? "Hide ticket" : tickets.length > 1 ? `Show ${tickets.length} tickets` : "Show ticket"}
            </button>
            {showTicket ? (
              <div className="space-y-2">
                {tickets.map((t) => (
                  <TicketCard key={t.ticketId} ticket={t} compact />
                ))}
              </div>
            ) : null}
          </>
        ) : null}

        {!ended ? (
          <p className="text-[12px] text-ink-3">
            No longer able to attend?{" "}
            <button
              type="button"
              disabled={busy}
              onClick={() => void (first ? cancelTicket() : cancelRsvp())}
              className="font-bold text-ink-2 underline-offset-2 hover:text-danger hover:underline disabled:opacity-50"
            >
              Cancel your registration
            </button>
            .
          </p>
        ) : null}
      </div>,
      "in",
    );
  }

  /* ── Closed ────────────────────────────────────────────────────────────── */

  if (ended) {
    return frame(
      <p className="text-[13px] leading-relaxed text-ink-3">This event has ended. Registration is closed.</p>,
      "muted",
    );
  }

  /* ── Held: pay to confirm ──────────────────────────────────────────────── */

  if (held) {
    return frame(
      <div className="space-y-3">
        <div>
          <p className="text-[15px] font-extrabold text-ink">Your seat is held</p>
          <p className="mt-1 text-[12.5px] leading-relaxed text-ink-2">
            {formatPaise(held.amount)}
            {held.gst > 0 && ` (including ${formatPaise(held.gst)} GST)`}
            {held.expires && ` · held until ${ticketWhenLabel(held.expires)}`}
          </p>
          <p className="mt-1.5 text-[11.5px] leading-relaxed text-ink-3">
            Pay with the link, then the host confirms it and your ticket appears here. Nothing is issued until the
            payment is confirmed.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {held.link ? (
            <a href={held.link} target="_blank" rel="noreferrer" className={btn("events", "md", "flex-1")}>
              <ExternalLink className="size-4" /> Pay {formatPaise(held.amount)}
            </a>
          ) : null}
          <button
            type="button"
            className={btn("soft", "md")}
            onClick={async () => {
              const { error } = await cancelOrder(held.orderId);
              if (error) return toast(error, "danger");
              setHeld(null);
              toast("Hold released", "info");
              await load();
            }}
          >
            Cancel
          </button>
        </div>
      </div>,
    );
  }

  /* ── Register ──────────────────────────────────────────────────────────── */

  const priceLabel = type ? (type.priceAmount > 0 ? formatPaise(type.priceAmount * qty) : "Free") : "Free";

  return frame(
    <div className="space-y-3">
      <p className="text-[13px] leading-relaxed text-ink-2">
        Welcome! To join the event, please register below.
      </p>

      {ticketed && openDates.length > 1 ? (
        <label className="block space-y-1.5">
          <span className="block text-[11.5px] font-bold text-ink-3">Date</span>
          <select
            className="w-full rounded-xl border border-line bg-card-2 px-3 py-2 text-sm text-ink focus:border-events focus:outline-none"
            value={occId}
            onChange={(e) => setOccId(e.target.value)}
          >
            {openDates.map((o) => (
              <option key={o.id} value={o.id}>
                {ticketWhenLabel(o.startsAt)}
                {o.status === "moved" ? " (rescheduled)" : ""}
              </option>
            ))}
          </select>
        </label>
      ) : null}

      {ticketed && types.length > 1 ? (
        <div className="space-y-1.5">
          <span className="block text-[11.5px] font-bold text-ink-3">Ticket</span>
          {types.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTypeId(t.id)}
              className={cn(
                "flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition",
                typeId === t.id ? "border-events bg-events/5" : "border-line bg-card-2 hover:border-events/40",
              )}
            >
              <span className="min-w-0">
                <span className="block text-[13.5px] font-bold text-ink">{t.name}</span>
                {t.description ? <span className="block text-[11px] text-ink-3">{t.description}</span> : null}
              </span>
              <span className="shrink-0 text-right">
                <span className="block text-[13.5px] font-extrabold text-ink">{formatPaise(t.priceAmount)}</span>
                {t.priceAmount > 0 && t.gstRate > 0 ? (
                  <span className="block text-[10px] text-ink-3">
                    {t.gstInclusive ? "incl." : "plus"} {t.gstRate}% GST
                  </span>
                ) : null}
              </span>
            </button>
          ))}
        </div>
      ) : ticketed && type && type.priceAmount > 0 ? (
        <p className="flex items-center justify-between rounded-xl bg-card-2 px-3 py-2 text-[13px]">
          <span className="font-semibold text-ink">{type.name}</span>
          <span className="font-extrabold text-ink">
            {formatPaise(type.priceAmount)}
            {type.gstRate > 0 ? (
              <span className="ml-1 text-[10px] font-semibold text-ink-3">
                {type.gstInclusive ? "incl." : "plus"} GST
              </span>
            ) : null}
          </span>
        </p>
      ) : null}

      {ticketed && type && type.maxPerOrder > 1 ? (
        <label className="flex items-center justify-between gap-3">
          <span className="text-[11.5px] font-bold text-ink-3">How many</span>
          <input
            type="number"
            min={1}
            max={type.maxPerOrder}
            value={qty}
            onChange={(e) => setQty(Math.max(1, Math.min(type.maxPerOrder, Number(e.target.value) || 1)))}
            className="w-20 rounded-xl border border-line bg-card-2 px-3 py-1.5 text-sm text-ink focus:border-events focus:outline-none"
          />
        </label>
      ) : null}

      {ticketed ? (
        <button
          type="button"
          disabled={busy || !occId || !typeId}
          onClick={() => void registerWithTicket()}
          className={btn("events", "md", "w-full")}
        >
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
          {type && type.priceAmount > 0 ? `Register · ${priceLabel}` : "Register"}
        </button>
      ) : (
        <div className="space-y-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void setEventRsvp(event.id, "going")}
            className={btn("events", "md", "w-full")}
          >
            <Check className="size-4" /> Register
          </button>
          <button
            type="button"
            onClick={() => void setEventRsvp(event.id, interested ? null : "interested")}
            className={btn("ghost", "sm", "w-full")}
          >
            {interested ? <HeartFilled className="size-3.5 text-events" /> : <Heart className="size-3.5" />}
            {interested ? "Interested — tap to remove" : "Interested"}
          </button>
        </div>
      )}
    </div>,
  );
}
