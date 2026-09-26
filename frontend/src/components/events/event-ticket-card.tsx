"use client";

/**
 * The ticket itself — what a registered member sees and the door scans.
 *
 * The QR carries the opaque token and nothing else; the name beside it is
 * rendered from the database. A screenshot of the code is a screenshot of a
 * pointer, not of a person.
 */

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { CheckCircle2, Clock, ExternalLink, Loader2, MapPin } from "@/components/ui/icons";
import { cn } from "@/lib/utils";
import type { MyTicket } from "@/lib/event-tickets";

export function ticketWhenLabel(iso: string | null): string {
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

export function TicketQr({ token, size = 168 }: { token: string; size?: number }) {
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
      <div style={{ width: size, height: size }} className="grid place-items-center rounded-xl bg-white">
        <Loader2 className="size-5 animate-spin text-ink-3" />
      </div>
    );
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="Ticket QR code" style={{ width: size, height: size }} className="rounded-xl bg-white" />;
}

export function TicketCard({ ticket, compact }: { ticket: MyTicket; compact?: boolean }) {
  const used = ticket.state === "checked_in";
  const dead = ticket.state === "void" || ticket.occurrenceStatus === "cancelled";

  return (
    <div className={cn("overflow-hidden rounded-2xl border border-line bg-card", dead && "opacity-60")}>
      {!compact ? (
        <div className="space-y-1 p-4">
          <h4 className="text-[15px] font-extrabold text-ink">{ticket.eventTitle}</h4>
          <p className="flex items-center gap-1.5 text-xs text-ink-3">
            <Clock className="size-3" /> {ticketWhenLabel(ticket.startsAt)}
          </p>
          {ticket.mode === "online"
            ? ticket.onlineUrl && (
                <a
                  href={ticket.onlineUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-events hover:underline"
                >
                  <ExternalLink className="size-3" /> Join link
                </a>
              )
            : (ticket.venue || ticket.address) && (
                <p className="flex items-center gap-1.5 text-xs text-ink-3">
                  <MapPin className="size-3" /> {ticket.venue || ticket.address}
                </p>
              )}
          {ticket.occurrenceStatus === "moved" && (
            <p className="mt-2 rounded-lg bg-warning/10 px-2.5 py-1.5 text-[11px] font-bold text-warning">
              This sitting was rescheduled — check the time above.
            </p>
          )}
          {ticket.occurrenceStatus === "cancelled" && (
            <p className="mt-2 rounded-lg bg-danger/10 px-2.5 py-1.5 text-[11px] font-bold text-danger">
              This sitting was cancelled.
            </p>
          )}
        </div>
      ) : null}

      {!compact ? (
        <div className="flex items-center px-0">
          <span className="-ml-2.5 size-5 rounded-full bg-bg" />
          <span className="flex-1 border-b border-dashed border-line" />
          <span className="-mr-2.5 size-5 rounded-full bg-bg" />
        </div>
      ) : null}

      <div className={cn("flex items-center gap-4 p-4", !compact && "pt-2")}>
        <div className="relative shrink-0 rounded-xl border border-line bg-white p-1.5">
          <TicketQr token={ticket.qrToken} size={compact ? 120 : 168} />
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
        <div className="min-w-0 space-y-0.5">
          <p className="truncate text-sm font-extrabold text-ink">{ticket.attendeeName || "Member"}</p>
          {ticket.attendeeBusiness && <p className="truncate text-xs text-ink-3">{ticket.attendeeBusiness}</p>}
          {ticket.attendeeMobile && <p className="truncate text-xs text-ink-3">{ticket.attendeeMobile}</p>}
          <div className="pt-2">
            <p className="text-[9px] font-black tracking-wider text-ink-3 uppercase">Ticket</p>
            <p className="text-sm font-black tracking-wide text-ink select-all">{ticket.ticketCode}</p>
          </div>
          <p className="pt-1 text-[11px] text-ink-3">Show this at the door.</p>
        </div>
      </div>
    </div>
  );
}
