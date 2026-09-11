/**
 * Creating and editing events, from the admin portal.
 *
 * Events are admin/staff only — enforced by RLS in
 * `0183_events_ticketing.sql`, not by hiding buttons. Everything here will fail
 * with a policy error for anyone else, which is the intended behaviour: the
 * button being absent is a courtesy, the policy is the control.
 *
 * Recurrence is hybrid. `events.recurrence_rule` records what the author asked
 * for, in RFC 5545 form, so the intent survives. `event_occurrences` rows are
 * the truth, because a paid order has to point at a real row — you cannot
 * foreign-key a ticket to a computed date. See docs/EVENTS_RESEARCH.md §2.
 */
import { supabase } from "@/lib/supabase/client";
import { parseEventGallery, serializeEventGallery } from "@/lib/event-gallery";
import type { EventGalleryItem, EventOrgPartner } from "@/lib/mock";
import { OPEN_AUDIENCE, readAudience, writeAudience, type Audience } from "@/lib/uniklife";
import { parseOrgPartners, serializeOrgPartners } from "@/lib/events";

export type EventMode = "offline" | "online" | "hybrid";

export type AdminEventInput = {
  title: string;
  description: string;
  hostName: string;
  mode: EventMode;
  coverUrl?: string | null;
  city?: string | null;
  venue?: string | null;
  address?: string | null;
  locationLat?: number | null;
  locationLng?: number | null;
  onlineUrl?: string | null;
  startsAt: string;
  endsAt?: string | null;
  registrationOpensAt?: string | null;
  registrationClosesAt?: string | null;
  isPublished: boolean;
  category?: string | null;
  /** Who may see and register. Defaults to everyone. */
  audience: Audience;
  /**
   * The community this event belongs to, when it belongs to one.
   *
   * Null means a platform event — the common case for staff-made events, and
   * the reason this is optional rather than required.
   */
  communityId?: string | null;
  /** Photos and videos shown on the event page. */
  gallery?: EventGalleryItem[];
  /** Square mark for the host line and the list thumbnail. */
  logoUrl?: string | null;
  /** Shown on the page only when non-empty. Edited here, nowhere else. */
  sponsors?: EventOrgPartner[];
  partners?: EventOrgPartner[];
};

export type AdminOccurrence = {
  id: string;
  seq: number;
  startsAt: string;
  endsAt: string | null;
  status: "scheduled" | "cancelled" | "moved";
  movedFrom: string | null;
  note: string | null;
  /** Live orders on this sitting. Editing its date is a reschedule, not a tweak. */
  orderCount?: number;
};

export type AdminTicketType = {
  id: string;
  name: string;
  description: string | null;
  /** Integer paise. Zero is a free ticket, not a special case. */
  priceAmount: number;
  quantityTotal: number | null;
  maxPerOrder: number;
  salesEnd: string | null;
  sortOrder: number;
  active: boolean;
  /**
   * A Razorpay payment link, pasted by an admin. One link is shared by every
   * buyer, so its webhook cannot say which order was paid — which is why
   * `markOrderPaid` exists. See supabase/functions/events-payment-webhook.
   */
  paymentLinkUrl: string | null;
  /** Chosen per ticket, snapshot onto the order at purchase. */
  gstRate: number;
  /** Indian ticket prices are normally tax-inclusive; that is the default. */
  gstInclusive: boolean;
};

/** The rates a GST-registered organiser can actually pick. */
export const GST_RATES = [0, 5, 12, 18, 28] as const;

/**
 * The tax inside (or on top of) a price, in paise. Mirrors
 * `event_gst_component` in 0185 exactly — if one changes, change both, because
 * a one-paisa disagreement between the preview and the receipt is a support
 * ticket.
 */
export function gstComponent(amount: number, rate: number, inclusive: boolean): number {
  if (!rate || rate <= 0 || amount <= 0) return 0;
  return inclusive
    ? amount - Math.round(amount / (1 + rate / 100))
    : Math.round((amount * rate) / 100);
}

export type Recurrence = {
  frequency: "weekly" | "monthly";
  /** Every N weeks/months. */
  interval: number;
  /** How many sittings in total, including the first. */
  count: number;
};

const s = (v: unknown): string => (typeof v === "string" ? v : "");
const sn = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const nn = (v: unknown): number | null => (typeof v === "number" ? v : null);

/* ── Money ────────────────────────────────────────────────────────────────
   Stored as integer paise so revenue can be summed and compared. Rupees exist
   only for display and for what an admin types. */

export function rupeesToPaise(rupees: string | number): number {
  const n = typeof rupees === "number" ? rupees : Number.parseFloat(rupees || "0");
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.round(n * 100);
}

export function paiseToRupees(paise: number): number {
  return Math.round(paise) / 100;
}

export function formatPaise(paise: number): string {
  if (!paise) return "Free";
  const r = paiseToRupees(paise);
  return `₹${r.toLocaleString("en-IN", {
    minimumFractionDigits: r % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
}

/* ── Recurrence ───────────────────────────────────────────────────────────── */

/**
 * Expand a recurrence into concrete sittings.
 *
 * Deliberately capped: Luma, which also carries registrations, gave up on
 * recurrence entirely and clones up to 30 events; Cal.com caps at 32. An
 * unbounded series is a promise to materialise rows forever, and every one of
 * them can be registered against.
 *
 * India has no DST, so adding weeks and months to a local time is safe here.
 * That would not hold for a timezone that observes it.
 */
export const MAX_OCCURRENCES = 30;

export function expandRecurrence(startsAt: string, r: Recurrence | null): string[] {
  const first = new Date(startsAt);
  if (Number.isNaN(first.getTime())) return [];
  if (!r) return [first.toISOString()];

  const count = Math.max(1, Math.min(r.count, MAX_OCCURRENCES));
  const interval = Math.max(1, r.interval);
  const out: string[] = [];

  for (let i = 0; i < count; i += 1) {
    const d = new Date(first);
    if (r.frequency === "weekly") {
      d.setDate(d.getDate() + i * interval * 7);
    } else {
      // setMonth clamps: the 31st in a 30-day month becomes the 30th rather
      // than rolling into the next month, which is what people expect from
      // "monthly on the 31st".
      const day = d.getDate();
      d.setDate(1);
      d.setMonth(d.getMonth() + i * interval);
      const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      d.setDate(Math.min(day, last));
    }
    out.push(d.toISOString());
  }
  return out;
}

/** The intent, in the standard form, so it survives even though rows are truth. */
export function toRRule(r: Recurrence | null): string | null {
  if (!r) return null;
  const freq = r.frequency === "weekly" ? "WEEKLY" : "MONTHLY";
  return `FREQ=${freq};INTERVAL=${Math.max(1, r.interval)};COUNT=${Math.min(r.count, MAX_OCCURRENCES)}`;
}

function slugify(title: string): string {
  const base = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60);
  return `${base || "event"}-${Math.random().toString(36).slice(2, 7)}`;
}

/* ── Create ───────────────────────────────────────────────────────────────── */

export async function createEvent(
  input: AdminEventInput,
  recurrence: Recurrence | null,
  ticketTypes: Omit<AdminTicketType, "id">[],
): Promise<{ id?: string; error?: string }> {
  if (!supabase) return { error: "Offline" };

  const { data: auth } = await supabase.auth.getUser();
  const uid = auth.user?.id;
  if (!uid) return { error: "Sign in first" };

  const { data: ev, error } = await supabase
    .from("events")
    .insert({
      title: input.title.trim(),
      slug: slugify(input.title),
      description: input.description,
      host_id: uid,
      host_name: input.hostName.trim(),
      mode: input.mode,
      cover_url: input.coverUrl || null,
      city: input.city || null,
      community_id: input.communityId || null,
      venue: input.venue || null,
      address: input.address || null,
      location_lat: input.locationLat ?? null,
      location_lng: input.locationLng ?? null,
      online_url: input.onlineUrl || null,
      starts_at: input.startsAt,
      ends_at: input.endsAt || null,
      registration_opens_at: input.registrationOpensAt || null,
      registration_closes_at: input.registrationClosesAt || null,
      recurrence_rule: toRRule(recurrence),
      is_published: input.isPublished,
      category: input.category || null,
      ...writeAudience(input.audience ?? OPEN_AUDIENCE),
      admin_status: "active",
      created_by: uid,
      gallery: serializeEventGallery(input.gallery),
      logo_url: input.logoUrl || null,
      sponsors: serializeOrgPartners(input.sponsors),
      partners: serializeOrgPartners(input.partners),
    })
    .select("id")
    .single();

  if (error || !ev) return { error: error?.message ?? "Could not create the event" };
  const eventId = String(ev.id);

  // The sittings. One row each, because orders point at these.
  const starts = expandRecurrence(input.startsAt, recurrence);
  const spanMs =
    input.endsAt && input.startsAt
      ? new Date(input.endsAt).getTime() - new Date(input.startsAt).getTime()
      : 0;

  const occRows = starts.map((iso, i) => ({
    event_id: eventId,
    seq: i + 1,
    starts_at: iso,
    ends_at: spanMs > 0 ? new Date(new Date(iso).getTime() + spanMs).toISOString() : null,
  }));

  const { error: occErr } = await supabase.from("event_occurrences").insert(occRows);
  if (occErr) return { id: eventId, error: `Event saved, but its dates failed: ${occErr.message}` };

  if (ticketTypes.length) {
    const { error: ttErr } = await supabase.from("event_ticket_types").insert(
      ticketTypes.map((t, i) => ({
        event_id: eventId,
        name: t.name,
        description: t.description,
        price_amount: t.priceAmount,
        quantity_total: t.quantityTotal,
        max_per_order: t.maxPerOrder,
        sales_end: t.salesEnd,
        sort_order: t.sortOrder || i,
        active: t.active,
        payment_link_url: t.paymentLinkUrl || null,
        gst_rate: t.gstRate ?? 18,
        gst_inclusive: t.gstInclusive !== false,
      })),
    );
    if (ttErr) return { id: eventId, error: `Event saved, but tickets failed: ${ttErr.message}` };
  }

  return { id: eventId };
}

/* ── Edit ─────────────────────────────────────────────────────────────────── */

export async function updateEvent(
  id: string,
  patch: Partial<AdminEventInput>,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const row: Record<string, unknown> = {};
  if (patch.audience) Object.assign(row, writeAudience(patch.audience));
  const map: Record<Exclude<keyof AdminEventInput, "audience">, string> = {
    title: "title",
    description: "description",
    hostName: "host_name",
    mode: "mode",
    coverUrl: "cover_url",
    city: "city",
    communityId: "community_id",
    venue: "venue",
    address: "address",
    locationLat: "location_lat",
    locationLng: "location_lng",
    onlineUrl: "online_url",
    startsAt: "starts_at",
    endsAt: "ends_at",
    registrationOpensAt: "registration_opens_at",
    registrationClosesAt: "registration_closes_at",
    isPublished: "is_published",
    category: "category",
    gallery: "gallery",
    logoUrl: "logo_url",
    sponsors: "sponsors",
    partners: "partners",
  };
  for (const [k, v] of Object.entries(patch)) {
    if (k === "audience") continue; // handled above — one field, two columns
    if (v === undefined) continue;
    const col = map[k as Exclude<keyof AdminEventInput, "audience">];
    if (!col) continue;
    if (k === "gallery") {
      row[col] = serializeEventGallery(v as EventGalleryItem[]);
      continue;
    }
    if (k === "sponsors" || k === "partners") {
      row[col] = serializeOrgPartners(v as EventOrgPartner[]);
      continue;
    }
    row[col] = v === "" ? null : v;
  }
  if (!Object.keys(row).length) return {};
  const { error } = await supabase.from("events").update(row).eq("id", id);
  return error ? { error: error.message } : {};
}

/* ── Read one, for the editor ─────────────────────────────────────────────── */

/**
 * The event as the composer's form shape.
 *
 * The composer previously started from a blank form when editing, and saving
 * wrote that blank form back over the row — so opening an event and pressing
 * save cleared its venue, its dates and its category. It also meant an event
 * restricted to SIP would quietly reopen to everyone the next time anyone
 * touched it, which is how a members-only event ends up on the public page.
 */
export async function fetchAdminEvent(
  eventId: string,
): Promise<AdminEventInput | null> {
  if (!supabase || !eventId) return null;
  const { data, error } = await supabase
    .from("events")
    .select("*")
    .eq("id", eventId)
    .maybeSingle();
  if (error || !data) return null;
  const r = data as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" ? v : "");
  const num = (v: unknown) => (typeof v === "number" ? v : null);
  return {
    title: str(r.title),
    description: str(r.description),
    hostName: str(r.host_name),
    mode: (str(r.mode) || "offline") as EventMode,
    coverUrl: str(r.cover_url) || null,
    city: str(r.city) || null,
    venue: str(r.venue) || null,
    address: str(r.address) || null,
    locationLat: num(r.location_lat),
    locationLng: num(r.location_lng),
    onlineUrl: str(r.online_url) || null,
    startsAt: str(r.starts_at),
    endsAt: str(r.ends_at) || null,
    registrationOpensAt: str(r.registration_opens_at) || null,
    registrationClosesAt: str(r.registration_closes_at) || null,
    isPublished: r.is_published === true,
    category: str(r.category) || null,
    audience: readAudience(r),
    communityId: str(r.community_id) || null,
    gallery: parseEventGallery(r.gallery),
    logoUrl: str(r.logo_url) || null,
    sponsors: parseOrgPartners(r.sponsors),
    partners: parseOrgPartners(r.partners),
  };
}

/* ── Sittings ─────────────────────────────────────────────────────────────── */

export async function fetchOccurrences(eventId: string): Promise<AdminOccurrence[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("event_occurrences")
    .select("id, seq, starts_at, ends_at, status, moved_from, note")
    .eq("event_id", eventId)
    .order("starts_at", { ascending: true });
  if (error || !data) return [];

  // Which sittings already have people booked on them. An admin about to move a
  // date should be able to see that before they do it, not after.
  const { data: orders } = await supabase
    .from("event_orders")
    .select("occurrence_id, state")
    .eq("event_id", eventId)
    .in("state", ["confirmed", "held"]);

  const counts = new Map<string, number>();
  for (const o of orders ?? []) {
    const k = s((o as Record<string, unknown>).occurrence_id);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }

  return data.map((r) => {
    const row = r as Record<string, unknown>;
    const id = s(row.id);
    return {
      id,
      seq: typeof row.seq === "number" ? row.seq : 1,
      startsAt: s(row.starts_at),
      endsAt: sn(row.ends_at),
      status: (s(row.status) || "scheduled") as AdminOccurrence["status"],
      movedFrom: sn(row.moved_from),
      note: sn(row.note),
      orderCount: counts.get(id) ?? 0,
    };
  });
}

export async function addOccurrence(
  eventId: string,
  startsAt: string,
  endsAt?: string | null,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { data: existing } = await supabase
    .from("event_occurrences")
    .select("seq")
    .eq("event_id", eventId)
    .order("seq", { ascending: false })
    .limit(1);
  const nextSeq = ((existing?.[0] as { seq?: number } | undefined)?.seq ?? 0) + 1;
  const { error } = await supabase.from("event_occurrences").insert({
    event_id: eventId,
    seq: nextSeq,
    starts_at: startsAt,
    ends_at: endsAt || null,
  });
  return error ? { error: error.message } : {};
}

/**
 * Move a sitting. Allowed, including when people hold tickets for it — the
 * database records `moved_from`/`moved_at`/`moved_by` via a trigger so the fact
 * survives, and the ticket screen shows a "this was rescheduled" notice.
 */
export async function rescheduleOccurrence(
  occurrenceId: string,
  startsAt: string,
  endsAt?: string | null,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { error } = await supabase
    .from("event_occurrences")
    .update({ starts_at: startsAt, ends_at: endsAt || null })
    .eq("id", occurrenceId);
  return error ? { error: error.message } : {};
}

export async function cancelOccurrence(
  occurrenceId: string,
  note?: string,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { error } = await supabase
    .from("event_occurrences")
    .update({ status: "cancelled", note: note ?? null })
    .eq("id", occurrenceId);
  return error ? { error: error.message } : {};
}

/* ── Ticket types ─────────────────────────────────────────────────────────── */

export async function fetchTicketTypes(eventId: string): Promise<AdminTicketType[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("event_ticket_types")
    .select(
      "id, name, description, price_amount, quantity_total, max_per_order, sales_end, sort_order, active, payment_link_url, gst_rate, gst_inclusive",
    )
    .eq("event_id", eventId)
    .order("sort_order", { ascending: true });
  if (error || !data) return [];
  return data.map((r) => {
    const row = r as Record<string, unknown>;
    return {
      id: s(row.id),
      name: s(row.name),
      description: sn(row.description),
      priceAmount: typeof row.price_amount === "number" ? row.price_amount : 0,
      quantityTotal: nn(row.quantity_total),
      maxPerOrder: typeof row.max_per_order === "number" ? row.max_per_order : 5,
      salesEnd: sn(row.sales_end),
      sortOrder: typeof row.sort_order === "number" ? row.sort_order : 0,
      active: row.active !== false,
      paymentLinkUrl: sn(row.payment_link_url),
      gstRate: typeof row.gst_rate === "number" ? row.gst_rate : Number(row.gst_rate ?? 18),
      gstInclusive: row.gst_inclusive !== false,
    };
  });
}

export async function saveTicketType(
  eventId: string,
  t: Partial<AdminTicketType> & { name: string },
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const row = {
    event_id: eventId,
    name: t.name,
    description: t.description ?? null,
    price_amount: t.priceAmount ?? 0,
    quantity_total: t.quantityTotal ?? null,
    max_per_order: t.maxPerOrder ?? 5,
    sales_end: t.salesEnd ?? null,
    sort_order: t.sortOrder ?? 0,
    active: t.active !== false,
    payment_link_url: t.paymentLinkUrl || null,
    gst_rate: t.gstRate ?? 18,
    gst_inclusive: t.gstInclusive !== false,
  };
  const { error } = t.id
    ? await supabase.from("event_ticket_types").update(row).eq("id", t.id)
    : await supabase.from("event_ticket_types").insert(row);
  return error ? { error: error.message } : {};
}

export async function deleteTicketType(id: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { error } = await supabase.from("event_ticket_types").delete().eq("id", id);
  return error ? { error: error.message } : {};
}

/* ── Who scans ────────────────────────────────────────────────────────────── */

export type EventStaffMember = { userId: string; name: string; role: string };

export async function fetchEventStaff(eventId: string): Promise<EventStaffMember[]> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("event_staff")
    .select("user_id, role")
    .eq("event_id", eventId);
  if (error || !data?.length) return [];

  const ids = data.map((r) => s((r as Record<string, unknown>).user_id));
  const { data: people } = await supabase.from("profiles").select("id, name").in("id", ids);
  const names = new Map(
    (people ?? []).map((p) => [s((p as Record<string, unknown>).id), s((p as Record<string, unknown>).name)]),
  );

  return data.map((r) => {
    const row = r as Record<string, unknown>;
    const uid = s(row.user_id);
    return { userId: uid, name: names.get(uid) || "Member", role: s(row.role) || "scanner" };
  });
}

export async function addEventStaff(
  eventId: string,
  userId: string,
  role: "scanner" | "manager" = "scanner",
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { error } = await supabase
    .from("event_staff")
    .upsert({ event_id: eventId, user_id: userId, role }, { onConflict: "event_id,user_id" });
  return error ? { error: error.message } : {};
}

export async function removeEventStaff(eventId: string, userId: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { error } = await supabase
    .from("event_staff")
    .delete()
    .eq("event_id", eventId)
    .eq("user_id", userId);
  return error ? { error: error.message } : {};
}

/* ── Overview ─────────────────────────────────────────────────────────────── */

export type EventOverview = {
  ok: boolean;
  ordersConfirmed: number;
  ordersHeld: number;
  seatsSold: number;
  revenuePaise: number;
  ticketsIssued: number;
  checkedIn: number;
};

export async function fetchEventOverview(eventId: string): Promise<EventOverview> {
  const empty: EventOverview = {
    ok: false, ordersConfirmed: 0, ordersHeld: 0, seatsSold: 0,
    revenuePaise: 0, ticketsIssued: 0, checkedIn: 0,
  };
  if (!supabase) return empty;
  const { data, error } = await supabase.rpc("event_admin_overview", { p_event: eventId });
  if (error) return empty;
  const r = (data ?? {}) as Record<string, unknown>;
  const n = (v: unknown) => (typeof v === "number" ? v : 0);
  return {
    ok: r.ok === true,
    ordersConfirmed: n(r.orders_confirmed),
    ordersHeld: n(r.orders_held),
    seatsSold: n(r.seats_sold),
    revenuePaise: n(r.revenue_paise),
    ticketsIssued: n(r.tickets_issued),
    checkedIn: n(r.checked_in),
  };
}

/** The attendee list an organiser actually needs at a door or in a spreadsheet. */
export async function fetchEventAttendees(eventId: string): Promise<
  {
    orderId: string;
    /** The buyer — so the guest list can lay this order beside their RSVP. */
    userId: string;
    name: string;
    mobile: string | null;
    business: string | null;
    quantity: number;
    amountPaid: number;
    state: string;
    createdAt: string;
    checkedIn: number;
  }[]
> {
  if (!supabase) return [];
  const { data, error } = await supabase
    .from("event_orders")
    .select("id, user_id, attendee_name, attendee_mobile, attendee_business, quantity, amount_total, state, created_at")
    .eq("event_id", eventId)
    .order("created_at", { ascending: false });
  if (error || !data) return [];

  const { data: tickets } = await supabase
    .from("event_tickets")
    .select("order_id, state")
    .eq("event_id", eventId);
  const checked = new Map<string, number>();
  for (const t of tickets ?? []) {
    const row = t as Record<string, unknown>;
    if (s(row.state) === "checked_in") {
      const k = s(row.order_id);
      checked.set(k, (checked.get(k) ?? 0) + 1);
    }
  }

  return data.map((r) => {
    const row = r as Record<string, unknown>;
    const id = s(row.id);
    return {
      orderId: id,
      userId: s(row.user_id),
      name: s(row.attendee_name) || "Member",
      mobile: sn(row.attendee_mobile),
      business: sn(row.attendee_business),
      quantity: typeof row.quantity === "number" ? row.quantity : 1,
      amountPaid: typeof row.amount_total === "number" ? row.amount_total : 0,
      state: s(row.state),
      createdAt: s(row.created_at),
      checkedIn: checked.get(id) ?? 0,
    };
  });
}

/* ── Money that arrived outside the app ────────────────────────────────────
   With a hand-pasted payment link, Razorpay cannot tell us which order was
   paid — one link serves every buyer. So an admin reconciles: they see the
   payment in Razorpay and tick the order off here. The database records who
   did it and against what reference, because this is the one action where a
   human asserts that money exists. */

export async function markOrderPaid(
  orderId: string,
  reference?: string,
): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { data, error } = await supabase.rpc("event_mark_order_paid", {
    p_order: orderId,
    p_reference: reference ?? null,
  });
  if (error) return { error: error.message };
  const r = (data ?? {}) as Record<string, unknown>;
  return r.ok === true ? {} : { error: s(r.reason) || "Could not confirm" };
}

export async function cancelOrder(orderId: string): Promise<{ error?: string }> {
  if (!supabase) return { error: "Offline" };
  const { data, error } = await supabase.rpc("event_cancel_order", { p_order: orderId });
  if (error) return { error: error.message };
  const r = (data ?? {}) as Record<string, unknown>;
  return r.ok === true ? {} : { error: s(r.reason) || "Could not cancel" };
}
