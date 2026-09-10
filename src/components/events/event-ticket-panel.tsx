"use client";

/**
 * Registering for an event, and the ticket you get back.
 *
 * The flow has exactly one branch, and it is the price:
 *
 *   free  → the order confirms and the ticket exists before the button stops
 *           spinning.
 *   paid  → the order is HELD for thirty minutes and the buyer is sent to the
 *           payment link. Nothing is issued yet, because nothing has been paid.
 *
 * A held order is not a ticket and this screen never pretends otherwise. The
 * admin reconciles the payment in Razorpay and marks it paid, at which point
 * the ticket appears here. Saying "you're registered!" before the money lands
 * is how people turn up at a door with nothing to scan.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import {
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  Loader2,
  MapPin,
  Ticket,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast, useStore } from "@/lib/store";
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

function whenLabel(iso: string | null): string {
  if (!iso) return "Date to be announced";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Date to be announced";
  return d.toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** The QR, rendered from the opaque token and nothing else. */
function TicketQr({ token }: { token: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void QRCode.toDataURL(token, {
      width: 320,
      margin: 1,
      // Always pure black on pure white regardless of theme — a code on a
      // tinted surface is the commonest reason a venue scanner tries twice.
      color: { dark: "#000000", light: "#FFFFFF" },
      errorCorrectionLevel: "M",
    })
      .then((url) => {
        if (alive) setSrc(url);
      })
      .catch(() => {
        if (alive) setSrc(null);
      });
    return () => {
      alive = false;
    };
  }, [token]);

  if (!src) {
    return (
      <div className="grid size-[168px] place-items-center rounded-xl bg-white">
        <Loader2 className="size-5 animate-spin text-ink-3" />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="Ticket QR code" className="size-[168px] rounded-xl bg-white" />;
}

function TicketCard({ ticket }: { ticket: MyTicket }) {
  const used = ticket.state === "checked_in";
  const dead = ticket.state === "void" || ticket.occurrenceStatus === "cancelled";

  return (
    <div className={cn("overflow-hidden rounded-2xl border border-line bg-card", dead && "opacity-60")}>
      {ticket.coverUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={ticket.coverUrl} alt="" className="aspect-[16/9] w-full object-cover" />
      )}

      <div className="space-y-1 p-4">
        <h4 className="text-base font-black text-ink">{ticket.eventTitle}</h4>
        <p className="flex items-center gap-1.5 text-xs text-ink-3">
          <Clock className="size-3" /> {whenLabel(ticket.startsAt)}
        </p>
        {ticket.mode === "online" ? (
          ticket.onlineUrl && (
            <a
              href={ticket.onlineUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-events hover:underline"
            >
              <ExternalLink className="size-3" /> Join link
            </a>
          )
        ) : (
          (ticket.venue || ticket.address) && (
            <p className="flex items-center gap-1.5 text-xs text-ink-3">
              <MapPin className="size-3" /> {ticket.venue || ticket.address}
            </p>
          )
        )}

        {ticket.occurrenceStatus === "moved" && (
          <p className="mt-2 rounded-lg bg-warning/10 px-2.5 py-1.5 text-[11px] font-bold text-warning">
            This sitting was rescheduled — check the time above.
          </p>
        )}
        {ticket.occurrenceStatus === "cancelled" && (
          <p className="mt-2 rounded-lg bg-danger/10 px-2.5 py-1.5 text-[11px] font-bold text-danger">
            This event was cancelled.
          </p>
        )}
      </div>

      {/* The perforation, and the stub. */}
      <div className="flex items-center px-0">
        <span className="-ml-2.5 size-5 rounded-full bg-bg" />
        <span className="flex-1 border-b border-dashed border-line" />
        <span className="-mr-2.5 size-5 rounded-full bg-bg" />
      </div>

      <div className="flex items-center gap-4 p-4 pt-2">
        <div className="relative shrink-0 rounded-xl border border-line bg-white p-1.5">
          <TicketQr token={ticket.qrToken} />
          {(used || dead) && (
            <span className="absolute inset-0 grid place-items-center rounded-xl bg-white/80">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ink px-3 py-1.5 text-[11px] font-black text-white">
                {used ? (
                  <>
                    <CheckCircle2 className="size-3.5" /> Checked in
                  </>
                ) : (
                  "Not valid"
                )}
              </span>
            </span>
          )}
        </div>

        {/* Rendered from the database, never encoded in the QR beside it. */}
        <div className="min-w-0 space-y-0.5">
          <p className="truncate text-sm font-black text-ink">{ticket.attendeeName || "Member"}</p>
          {ticket.attendeeBusiness && (
            <p className="truncate text-xs text-ink-3">{ticket.attendeeBusiness}</p>
          )}
          {ticket.attendeeMobile && (
            <p className="truncate text-xs text-ink-3">{ticket.attendeeMobile}</p>
          )}
          <div className="pt-2">
            <p className="text-[9px] font-black uppercase tracking-wider text-ink-3">Ticket</p>
            <p className="select-all text-sm font-black tracking-wide text-ink">
              {ticket.ticketCode}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export function EventTicketPanel({ eventId }: { eventId: string }) {
  const authUser = useStore((s) => s.authUser);

  const [occurrences, setOccurrences] = useState<PublicOccurrence[]>([]);
  const [types, setTypes] = useState<PublicTicketType[]>([]);
  const [tickets, setTickets] = useState<MyTicket[]>([]);
  const [occId, setOccId] = useState<string>("");
  const [typeId, setTypeId] = useState<string>("");
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [held, setHeld] = useState<{
    orderId: string;
    amount: number;
    gst: number;
    link: string | null;
    expires: string | null;
  } | null>(null);

  const load = useCallback(async () => {
    const [sale, mine] = await Promise.all([
      fetchEventSale(eventId),
      authUser?.id ? fetchMyTickets(eventId) : Promise.resolve([]),
    ]);
    setOccurrences(sale.occurrences);
    setTypes(sale.ticketTypes);
    setTickets(mine);

    // Default to the next sitting that has not happened, not the first ever.
    const next =
      sale.occurrences.find(
        (o) => o.status !== "cancelled" && new Date(o.startsAt).getTime() > Date.now(),
      ) ?? sale.occurrences[0];
    if (next) setOccId((cur) => cur || next.id);
    if (sale.ticketTypes[0]) setTypeId((cur) => cur || sale.ticketTypes[0].id);
  }, [eventId, authUser?.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const type = useMemo(() => types.find((t) => t.id === typeId), [types, typeId]);
  const upcoming = occurrences.filter((o) => o.status !== "cancelled");

  async function onRegister() {
    if (!authUser?.id) return toast("Sign in to register", "danger");
    if (!occId || !typeId) return;
    setBusy(true);
    const res = await registerForOccurrence({
      occurrenceId: occId,
      ticketTypeId: typeId,
      quantity: qty,
    });
    setBusy(false);

    if (!res.ok) {
      toast(registerProblem(res.reason, res), "danger");
      return;
    }

    if (res.state === "confirmed") {
      toast("You're registered — your ticket is below", "success");
      setHeld(null);
      await load();
      return;
    }

    // Paid: a hold, not a ticket. Say so.
    setHeld({
      orderId: res.orderId,
      amount: res.amountTotal,
      gst: res.gstAmount,
      link: res.paymentLinkUrl,
      expires: res.holdExpiresAt,
    });
  }

  if (!types.length) return null;

  return (
    <section className="space-y-4">
      {/* What you already hold comes first — someone returning to this page is
          usually looking for their ticket, not for another one. */}
      {tickets.length > 0 && (
        <div className="space-y-3">
          <h3 className="flex items-center gap-2 text-sm font-black text-ink">
            <Ticket className="size-4 text-events" /> Your ticket
            {tickets.length > 1 ? "s" : ""}
          </h3>
          {tickets.map((t) => (
            <TicketCard key={t.ticketId} ticket={t} />
          ))}
        </div>
      )}

      {held ? (
        <div className="rounded-2xl border border-warning/30 bg-warning/5 p-4">
          <h3 className="text-sm font-black text-ink">Your seat is held — pay to confirm it</h3>
          <p className="mt-1 text-xs leading-relaxed text-ink-2">
            {formatPaise(held.amount)}
            {held.gst > 0 && ` (including ${formatPaise(held.gst)} GST)`}
            {held.expires && ` · held until ${whenLabel(held.expires)}`}
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-ink-3">
            Pay using the link below, then the organiser confirms it and your ticket
            appears on this page. Nothing is issued until the payment is confirmed.
          </p>

          <div className="mt-3 flex flex-wrap gap-2">
            {held.link && (
              <a
                href={held.link}
                target="_blank"
                rel="noreferrer"
                className={btn("primary", "sm")}
              >
                <ExternalLink className="size-3.5" /> Pay {formatPaise(held.amount)}
              </a>
            )}
            <button
              type="button"
              className={btn("soft", "sm")}
              onClick={async () => {
                const { error } = await cancelOrder(held.orderId);
                if (error) return toast(error, "danger");
                setHeld(null);
                toast("Hold released", "success");
                await load();
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl border border-line bg-card p-4">
          <h3 className="text-sm font-black text-ink">Register</h3>

          {upcoming.length > 1 && (
            <label className="mt-3 block space-y-1.5">
              <span className="block text-xs font-bold text-ink">Pick a date</span>
              <select
                className="w-full rounded-xl border border-line bg-card-2 px-3 py-2 text-sm text-ink focus:border-events focus:outline-none"
                value={occId}
                onChange={(e) => setOccId(e.target.value)}
              >
                {upcoming.map((o) => (
                  <option key={o.id} value={o.id}>
                    {whenLabel(o.startsAt)}
                    {o.status === "moved" ? " (rescheduled)" : ""}
                  </option>
                ))}
              </select>
            </label>
          )}

          <div className="mt-3 space-y-2">
            {types.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeId(t.id)}
                className={cn(
                  "flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left transition",
                  typeId === t.id
                    ? "border-events bg-events/5"
                    : "border-line bg-card-2 hover:border-events/40",
                )}
              >
                <span className="min-w-0">
                  <span className="block text-sm font-bold text-ink">{t.name}</span>
                  {t.description && (
                    <span className="block text-[11px] text-ink-3">{t.description}</span>
                  )}
                </span>
                <span className="shrink-0 text-right">
                  <span className="block text-sm font-black text-ink">
                    {formatPaise(t.priceAmount)}
                  </span>
                  {t.priceAmount > 0 && t.gstRate > 0 && (
                    <span className="block text-[10px] text-ink-3">
                      {t.gstInclusive ? "incl." : "plus"} {t.gstRate}% GST
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>

          {type && type.maxPerOrder > 1 && (
            <label className="mt-3 block space-y-1.5">
              <span className="block text-xs font-bold text-ink">How many</span>
              <input
                type="number"
                min={1}
                max={type.maxPerOrder}
                value={qty}
                onChange={(e) =>
                  setQty(Math.max(1, Math.min(type.maxPerOrder, Number(e.target.value) || 1)))
                }
                className="w-24 rounded-xl border border-line bg-card-2 px-3 py-2 text-sm text-ink focus:border-events focus:outline-none"
              />
            </label>
          )}

          <button
            type="button"
            disabled={busy || !occId || !typeId}
            onClick={() => void onRegister()}
            className={cn(btn("primary", "md"), "mt-4 w-full", busy && "opacity-60")}
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : type && type.priceAmount > 0 ? (
              <>Book · {formatPaise(type.priceAmount * qty)}</>
            ) : (
              <>
                <Check className="size-4" /> Register free
              </>
            )}
          </button>
        </div>
      )}
    </section>
  );
}
