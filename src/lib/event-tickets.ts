/**
 * Event tickets on the web — the member's side.
 *
 * Mirrors `mobile/lib/event-tickets.ts`. Every write is an RPC, never a table
 * write: a ticket is the thing being sold, so the browser is not allowed to
 * mint one. `event_tickets` is readable by its owner and the event's scanners,
 * and writable by nobody.
 */
import { supabase } from "@/lib/supabase/client";

export type TicketState = "valid" | "checked_in" | "void";
export type OccurrenceStatus = "scheduled" | "cancelled" | "moved";

const s = (v: unknown): string => (typeof v === "string" ? v : "");
const sn = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const n0 = (v: unknown): number => (typeof v === "number" ? v : 0);

export function formatPaise(paise: number): string {
  if (!paise) return "Free";
  const r = paise / 100;
  return `₹${r.toLocaleString("en-IN", {
    minimumFractionDigits: r % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

/* ── What is on sale ──────────────────────────────────────────────────────── */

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

/* ── Registering ──────────────────────────────────────────────────────────── */

export type RegisterResult =
  | {
      ok: true;
      orderId: string;
      state: "confirmed" | "held";
      amountTotal: number;
      gstAmount: number;
      quantity: number;
      paymentLinkUrl: string | null;
      holdExpiresAt: string | null;
    }
  | { ok: false; reason: string; remaining?: number; max?: number };

/** Human wording for every refusal the RPC can return. */
export function registerProblem(reason: string, extra?: { remaining?: number; max?: number }): string {
  switch (reason) {
    case "not_signed_in":
      return "Sign in to register.";
    case "sold_out":
      return extra?.remaining
        ? `Only ${extra.remaining} left — reduce the quantity.`
        : "This ticket is sold out.";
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
  if (r.ok !== true) {
    return {
      ok: false,
      reason: s(r.reason) || "failed",
      remaining: typeof r.remaining === "number" ? r.remaining : undefined,
      max: typeof r.max === "number" ? r.max : undefined,
    };
  }
  return {
    ok: true,
    orderId: s(r.order_id),
    state: s(r.state) === "held" ? "held" : "confirmed",
    amountTotal: n0(r.amount_total),
    gstAmount: n0(r.gst_amount),
    quantity: n0(r.quantity) || 1,
    paymentLinkUrl: sn(r.payment_link_url),
    holdExpiresAt: sn(r.hold_expires_at),
  };
}

/** Abandon a hold you decided against, so the seats go back immediately. */
export async function cancelOrder(orderId: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { data, error } = await supabase.rpc("event_cancel_order", { p_order: orderId });
  if (error) return { error: error.message };
  const r = (data ?? {}) as Record<string, unknown>;
  return r.ok === true ? {} : { error: s(r.reason) || "Could not cancel" };
}

/* ── The member's tickets ─────────────────────────────────────────────────── */

export type MyTicket = {
  ticketId: string;
  /** Present once my_event_tickets returns it (0199); lets the holder cancel. */
  orderId: string | null;
  ticketCode: string;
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

export async function fetchMyTickets(eventId?: string): Promise<MyTicket[]> {
  if (!supabase) return [];
  const { data, error } = await supabase.rpc("my_event_tickets", { p_event: eventId ?? null });
  if (error || !Array.isArray(data)) return [];
  return (data as Record<string, unknown>[]).map((r) => ({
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
  }));
}
