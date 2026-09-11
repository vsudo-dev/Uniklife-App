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
  /** The order this ticket came from — what a holder cancels (0199). */
  orderId: string | null;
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
    orderId: sn(r.order_id),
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

/* ── What is on sale ────────────────────────────────────────────────────── */

export type PublicOccurrence = {
  id: string;
  seq: number;
  startsAt: string;
  endsAt: string | null;
  status: OccurrenceStatus;
};

export type PublicTicketType = {
  id: string;
  name: string;
  description: string | null;
  priceAmount: number;
  gstRate: number;
  gstInclusive: boolean;
  quantityTotal: number | null;
  maxPerOrder: number;
  paymentLinkUrl: string | null;
  salesEnd: string | null;
};

/** The sittings and ticket types a member can pick from. Mirrors the web. */
export async function fetchEventSale(eventId: string): Promise<{
  occurrences: PublicOccurrence[];
  ticketTypes: PublicTicketType[];
}> {
  if (!supabase) return { occurrences: [], ticketTypes: [] };
  const [occRes, ttRes] = await Promise.all([
    supabase
      .from("event_occurrences")
      .select("id, seq, starts_at, ends_at, status")
      .eq("event_id", eventId)
      .order("starts_at", { ascending: true }),
    supabase
      .from("event_ticket_types")
      .select(
        "id, name, description, price_amount, gst_rate, gst_inclusive, quantity_total, max_per_order, payment_link_url, sales_end",
      )
      .eq("event_id", eventId)
      .eq("active", true)
      .order("sort_order", { ascending: true }),
  ]);
  const n0 = (v: unknown): number => (typeof v === "number" ? v : 0);
  const occurrences = (occRes.data ?? []).map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: s(row.id),
      seq: n0(row.seq) || 1,
      startsAt: s(row.starts_at),
      endsAt: sn(row.ends_at),
      status: (s(row.status) || "scheduled") as OccurrenceStatus,
    };
  });
  const ticketTypes = (ttRes.data ?? []).map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: s(row.id),
      name: s(row.name),
      description: sn(row.description),
      priceAmount: n0(row.price_amount),
      gstRate: Number(row.gst_rate ?? 0),
      gstInclusive: row.gst_inclusive !== false,
      quantityTotal: typeof row.quantity_total === "number" ? row.quantity_total : null,
      maxPerOrder: n0(row.max_per_order) || 5,
      paymentLinkUrl: sn(row.payment_link_url),
      salesEnd: sn(row.sales_end),
    };
  });
  return { occurrences, ticketTypes };
}

/** Human wording for every refusal event_register can return. */
export function registerProblem(reason: string, extra?: { remaining?: number; max?: number }): string {
  switch (reason) {
    case "not_signed_in":
      return "Sign in to register.";
    case "sold_out":
      return extra?.remaining ? `Only ${extra.remaining} left — reduce the quantity.` : "This ticket is sold out.";
    case "over_max_per_order":
      return `You can book at most ${extra?.max ?? 5} at a time.`;
    case "registration_closed":
      return "Registration has closed.";
    case "registration_not_open":
      return "Registration has not opened yet.";
    case "sales_ended":
      return "Sales for this ticket have ended.";
    case "occurrence_cancelled":
      return "That date was cancelled.";
    case "event_not_published":
      return "This event is not open for registration.";
    case "ticket_type_inactive":
      return "That ticket is no longer available.";
    default:
      return "Could not complete the registration.";
  }
}

/** Give back a held or free seat. Paid confirmed seats are cancelled by staff. */
export async function cancelOrder(orderId: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Cloud is offline" };
  const { data, error } = await supabase.rpc("event_cancel_order", { p_order: orderId });
  if (error) return { error: error.message };
  const r = (data ?? {}) as Record<string, unknown>;
  return r.ok === true ? {} : { error: s(r.reason) || "Could not cancel" };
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
