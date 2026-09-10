/**
 * Event tickets, from the attendee's side and the door's side.
 *
 * Every write here goes through an RPC rather than a table. A ticket is the
 * thing being sold, so the client is never allowed to mint one: `event_tickets`
 * is readable by its owner and the event's scanners, and writable by nobody.
 *
 * See supabase/migrations/0183_events_ticketing.sql and 0184_event_ordering.sql,
 * and docs/EVENTS_RESEARCH.md for why the QR is an opaque token.
 */
import { supabase } from "@/lib/supabase";

export type TicketState = "valid" | "checked_in" | "void";
export type OccurrenceStatus = "scheduled" | "cancelled" | "moved";

export type EventTicket = {
  ticketId: string;
  /** Human-quotable, for when a QR will not scan and staff must look it up. */
  ticketCode: string;
  /**
   * The entire QR payload: 128 bits of randomness, nothing else. The attendee's
   * name, mobile and business are printed *beside* the code from the fields
   * below — never encoded into it, because a QR gets screenshotted and shared.
   */
  qrToken: string;
  state: TicketState;
  checkedInAt: string | null;
  attendeeName: string | null;
  attendeeMobile: string | null;
  attendeeBusiness: string | null;
  eventId: string;
  eventTitle: string;
  coverUrl: string | null;
  venue: string | null;
  address: string | null;
  onlineUrl: string | null;
  mode: string | null;
  startsAt: string | null;
  endsAt: string | null;
  occurrenceStatus: OccurrenceStatus;
};

type TicketRow = Record<string, unknown>;
const s = (v: unknown): string => (typeof v === "string" ? v : "");
const sn = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

function toTicket(r: TicketRow): EventTicket {
  return {
    ticketId: s(r.ticket_id),
    ticketCode: s(r.ticket_code),
    qrToken: s(r.qr_token),
    state: (s(r.state) || "valid") as TicketState,
    checkedInAt: sn(r.checked_in_at),
    attendeeName: sn(r.attendee_name),
    attendeeMobile: sn(r.attendee_mobile),
    attendeeBusiness: sn(r.attendee_business),
    eventId: s(r.event_id),
    eventTitle: s(r.event_title),
    coverUrl: sn(r.cover_url),
    venue: sn(r.venue),
    address: sn(r.address),
    onlineUrl: sn(r.online_url),
    mode: sn(r.mode),
    startsAt: sn(r.starts_at),
    endsAt: sn(r.ends_at),
    occurrenceStatus: (s(r.occurrence_status) || "scheduled") as OccurrenceStatus,
  };
}

/** Every ticket this member holds, newest sitting first. */
export async function fetchMyTickets(eventId?: string): Promise<EventTicket[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("my_event_tickets", {
    p_event: eventId ?? null,
  });
  if (error || !Array.isArray(data)) return [];
  return (data as TicketRow[]).map(toTicket);
}

export type RegisterResult =
  | { ok: true; orderId: string; state: "confirmed" | "held"; amountTotal: number; quantity: number; holdExpiresAt?: string }
  | { ok: false; reason: string; max?: number; remaining?: number };

/**
 * Register for one sitting.
 *
 * A free ticket comes back `confirmed` with its tickets already issued. A paid
 * one comes back `held` with an expiry, and the payment step confirms it. That
 * is the only place free and paid differ anywhere in the system.
 */
export async function registerForOccurrence(args: {
  occurrenceId: string;
  ticketTypeId: string;
  quantity?: number;
}): Promise<RegisterResult> {
  if (!supabase) return { ok: false, reason: "offline" };
  const { data, error } = await supabase.rpc("event_register", {
    p_occurrence: args.occurrenceId,
    p_ticket_type: args.ticketTypeId,
    p_quantity: args.quantity ?? 1,
  });
  if (error) return { ok: false, reason: error.message };
  const r = (data ?? {}) as Record<string, unknown>;
  if (!r.ok) {
    return {
      ok: false,
      reason: s(r.reason) || "failed",
      max: typeof r.max === "number" ? r.max : undefined,
      remaining: typeof r.remaining === "number" ? r.remaining : undefined,
    };
  }
  return {
    ok: true,
    orderId: s(r.order_id),
    state: s(r.state) === "held" ? "held" : "confirmed",
    amountTotal: typeof r.amount_total === "number" ? r.amount_total : 0,
    quantity: typeof r.quantity === "number" ? r.quantity : 1,
    holdExpiresAt: sn(r.hold_expires_at) ?? undefined,
  };
}

export type ScanResult =
  | {
      ok: true;
      ticketCode: string;
      name: string | null;
      mobile: string | null;
      business: string | null;
      checkedInAt: string | null;
    }
  | {
      ok: false;
      reason:
        | "unknown_ticket"
        | "not_authorised"
        | "already_checked_in"
        | "void"
        | "occurrence_cancelled"
        | "not_signed_in"
        | string;
      /** Present on already_checked_in, so the door can say when, and to whom. */
      checkedInAt?: string | null;
      name?: string | null;
      ticketCode?: string | null;
    };

/**
 * Redeem a ticket. This is a single conditional UPDATE server-side, so scanning
 * the same code twice is an ordinary `already_checked_in` result rather than a
 * race — which matters when two doors scan the same person at once.
 */
export async function checkInTicket(qrToken: string): Promise<ScanResult> {
  if (!supabase) return { ok: false, reason: "offline" };
  const { data, error } = await supabase.rpc("event_check_in", { p_qr_token: qrToken });
  if (error) return { ok: false, reason: error.message };
  const r = (data ?? {}) as Record<string, unknown>;
  if (!r.ok) {
    return {
      ok: false,
      reason: s(r.reason) || "failed",
      checkedInAt: sn(r.checked_in_at),
      name: sn(r.name),
      ticketCode: sn(r.ticket_code),
    };
  }
  return {
    ok: true,
    ticketCode: s(r.ticket_code),
    name: sn(r.name),
    mobile: sn(r.mobile),
    business: sn(r.business),
    checkedInAt: sn(r.checked_in_at),
  };
}

/**
 * Look a ticket up without redeeming it — the "validate only" mode, and the
 * fallback when a screen is cracked or a code will not scan.
 */
export async function lookupTicket(code: string): Promise<
  | { ok: true; ticketCode: string; state: TicketState; name: string | null; mobile: string | null; business: string | null; checkedInAt: string | null }
  | { ok: false; reason: string }
> {
  if (!supabase) return { ok: false, reason: "offline" };
  const { data, error } = await supabase.rpc("event_ticket_lookup", { p_code: code });
  if (error) return { ok: false, reason: error.message };
  const r = (data ?? {}) as Record<string, unknown>;
  if (!r.ok) return { ok: false, reason: s(r.reason) || "failed" };
  return {
    ok: true,
    ticketCode: s(r.ticket_code),
    state: (s(r.state) || "valid") as TicketState,
    name: sn(r.name),
    mobile: sn(r.mobile),
    business: sn(r.business),
    checkedInAt: sn(r.checked_in_at),
  };
}

/** Is this member a scanner for this event? Decides whether to offer the door tools. */
export async function isEventScanner(eventId: string): Promise<boolean> {
  if (!supabase) return false;
  const { data, error } = await supabase.rpc("is_event_staff", { p_event: eventId });
  return !error && data === true;
}

/** Counts for the door and the admin overview. */
export async function fetchEventOverview(eventId: string): Promise<{
  ok: boolean;
  ordersConfirmed: number;
  seatsSold: number;
  revenuePaise: number;
  ticketsIssued: number;
  checkedIn: number;
}> {
  const empty = { ok: false, ordersConfirmed: 0, seatsSold: 0, revenuePaise: 0, ticketsIssued: 0, checkedIn: 0 };
  if (!supabase) return empty;
  const { data, error } = await supabase.rpc("event_admin_overview", { p_event: eventId });
  if (error) return empty;
  const r = (data ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" ? v : 0);
  return {
    ok: r.ok === true,
    ordersConfirmed: n(r.orders_confirmed),
    seatsSold: n(r.seats_sold),
    revenuePaise: n(r.revenue_paise),
    ticketsIssued: n(r.tickets_issued),
    checkedIn: n(r.checked_in),
  };
}

/** Paise are the storage unit; rupees are the display unit. */
export function formatPaise(paise: number): string {
  if (!paise) return "Free";
  const rupees = paise / 100;
  return `₹${rupees.toLocaleString("en-IN", {
    minimumFractionDigits: rupees % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}
