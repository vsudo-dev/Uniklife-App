"use client";

/**
 * Manage one event — the organiser's side, laid out the way Luma lays it out.
 *
 *   Overview   how it is doing, and the three things an organiser does most:
 *              open the page, share the link, publish.
 *   Details    what, when, where, who can see it, the pictures.
 *   Tickets    ticket types, sittings.
 *   Guests     who is coming, add people, reconcile payments.
 *
 * Creating a new event shows only Details, because that is all a new event
 * has. It is created with one free "General entry" ticket so it can be
 * registered for the moment it is published — an organiser who wants paid
 * tiers changes that on the Tickets tab, which appears once the event exists.
 *
 * Events are staff-authored (0183). This screen is the courtesy; the policy is
 * the control.
 */

import { shareUrl } from "@/lib/site";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase/client";
import {
  Calendar,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  ImagePlus,
  Loader2,
  MapPin,
  Plus,
  RotateCw,
  Ticket,
  Trash2,
  Users,
  X,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Tabs } from "@/components/ui/tabs";
import { Pill } from "./widgets";
import { cn } from "@/lib/utils";
import { deleteEvent, toast } from "@/lib/store";
import { AudiencePicker } from "@/components/admin/audience-picker";
import { EventMediaEditor } from "@/components/events/event-media-editor";
import { EventGuests } from "@/components/admin/event-guests";
import { PhotoSlot } from "@/components/media/photo-slot";
import { OPEN_AUDIENCE, describeAudience } from "@/lib/uniklife";
import { handleRichPaste } from "@/lib/rich-paste";
import type { EventGalleryItem, EventOrgPartner } from "@/lib/mock";
import { confirmDialog } from "@/lib/confirm";
import { uploadCmsImage } from "@/lib/cms";
import { cropToWebp } from "@/lib/image-compress";
import { eventPath } from "@/lib/events";
import {
  GST_RATES,
  MAX_OCCURRENCES,
  gstComponent,
  addOccurrence,
  cancelOccurrence,
  createEvent,
  deleteTicketType,
  expandRecurrence,
  fetchAdminEvent,
  fetchEventOverview,
  fetchOccurrences,
  fetchTicketTypes,
  formatPaise,
  paiseToRupees,
  rescheduleOccurrence,
  rupeesToPaise,
  saveTicketType,
  updateEvent,
  type AdminEventInput,
  type AdminOccurrence,
  type AdminTicketType,
  type EventMode,
  type EventOverview,
  type Recurrence,
} from "@/lib/events-admin";

/* ── Primitives ─────────────────────────────────────────────────────────── */

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs font-bold text-ink">{label}</span>
      {children}
      {hint && <span className="block text-[11px] leading-snug text-ink-3">{hint}</span>}
    </label>
  );
}

const inputCls =
  "w-full rounded-xl border border-line bg-card-2 px-3 py-2 text-sm text-ink placeholder:text-ink-3 focus:border-events focus:outline-none";

function Block({
  icon: Icon,
  title,
  desc,
  children,
}: {
  icon: typeof Calendar;
  title: string;
  desc?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-line bg-card p-4 sm:p-5">
      <header className="mb-4 flex items-start gap-2.5">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-events/10 text-events">
          <Icon className="size-4" />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-black text-ink">{title}</h3>
          {desc && <p className="text-[11px] leading-snug text-ink-3">{desc}</p>}
        </div>
      </header>
      <div className="space-y-3.5">{children}</div>
    </section>
  );
}

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function fromLocalInput(v: string): string | null {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function whenLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

type DraftTicket = Omit<AdminTicketType, "id"> & { id?: string; rupees: string };

const blankTicket = (sort: number): DraftTicket => ({
  name: "",
  description: null,
  priceAmount: 0,
  rupees: "0",
  quantityTotal: null,
  maxPerOrder: 5,
  salesEnd: null,
  sortOrder: sort,
  active: true,
  paymentLinkUrl: null,
  gstRate: 18,
  gstInclusive: true,
});

/* One banner, one ratio: 16:9 everywhere (web hero + cards, mobile event page
   + featured card). Uploads are center-cropped to 16:9 and saved as WebP, so
   the stored file is exactly what every surface shows. */
const BANNER = { ideal: "1920 × 1080", outW: 1920, outH: 1080, minWidth: 1200, minHeight: 630, ratio: "16:9", maxMb: 4 };

async function readImageSize(file: File): Promise<{ w: number; h: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ w: img.naturalWidth, h: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ w: 0, h: 0 });
    };
    img.src = url;
  });
}

const EMPTY: AdminEventInput = {
  title: "",
  description: "",
  hostName: "",
  mode: "offline",
  coverUrl: "",
  city: "",
  venue: "",
  address: "",
  locationLat: null,
  locationLng: null,
  onlineUrl: "",
  startsAt: "",
  endsAt: "",
  registrationOpensAt: "",
  registrationClosesAt: "",
  isPublished: false,
  category: "",
  audience: OPEN_AUDIENCE,
  communityId: null,
  gallery: [],
  logoUrl: "",
  sponsors: [],
  partners: [],
};

/* ── The screen ─────────────────────────────────────────────────────────── */

export function EventManager({
  eventId,
  slug,
  onSaved,
  onClose,
}: {
  /** Absent = creating. */
  eventId?: string;
  /** Known when opened from the list; lets Overview link to the real URL. */
  slug?: string;
  onSaved?: (id: string, meta: { created: boolean }) => void;
  onClose?: () => void;
}) {
  const editing = Boolean(eventId);
  const [form, setForm] = useState<AdminEventInput>(EMPTY);
  const [loadedSlug, setLoadedSlug] = useState<string | undefined>(slug);
  const [communities, setCommunities] = useState<{ id: string; name: string }[]>([]);
  const [repeats, setRepeats] = useState(false);
  const [recurrence, setRecurrence] = useState<Recurrence>({ frequency: "weekly", interval: 1, count: 4 });
  const [tickets, setTickets] = useState<DraftTicket[]>([{ ...blankTicket(0), name: "General entry" }]);
  const [occurrences, setOccurrences] = useState<AdminOccurrence[]>([]);
  const [overview, setOverview] = useState<EventOverview | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [loading, setLoading] = useState(editing);

  const set = <K extends keyof AdminEventInput>(k: K, v: AdminEventInput[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase
      .from("communities")
      .select("id, name")
      .is("deleted_at", null)
      .order("name")
      .limit(500)
      .then(({ data }: { data: { id?: string; name?: string }[] | null }) => {
        if (!alive || !data) return;
        setCommunities(data.map((r) => ({ id: String(r.id ?? ""), name: String(r.name ?? "") })).filter((r) => r.id));
      });
    return () => {
      alive = false;
    };
  }, []);

  const reload = useCallback(async () => {
    if (!eventId) return;
    const [row, occ, tt, ov] = await Promise.all([
      fetchAdminEvent(eventId),
      fetchOccurrences(eventId),
      fetchTicketTypes(eventId),
      fetchEventOverview(eventId),
    ]);
    if (row) {
      setForm({
        ...row,
        startsAt: toLocalInput(row.startsAt) || "",
        endsAt: toLocalInput(row.endsAt ?? "") || "",
        registrationOpensAt: toLocalInput(row.registrationOpensAt ?? "") || "",
        registrationClosesAt: toLocalInput(row.registrationClosesAt ?? "") || "",
      });
    }
    setOccurrences(occ);
    setOverview(ov);
    if (tt.length) setTickets(tt.map((t) => ({ ...t, rupees: String(paiseToRupees(t.priceAmount)) })));
    if (!loadedSlug && supabase) {
      const { data } = await supabase.from("events").select("slug").eq("id", eventId).maybeSingle();
      if (data?.slug) setLoadedSlug(String(data.slug));
    }
    setLoading(false);
  }, [eventId, loadedSlug]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const preview = useMemo(() => {
    if (!form.startsAt || editing) return [];
    return expandRecurrence(form.startsAt, repeats ? recurrence : null);
  }, [form.startsAt, repeats, recurrence, editing]);

  const online = form.mode === "online" || form.mode === "hybrid";
  const physical = form.mode === "offline" || form.mode === "hybrid";

  function validateDetails(): string | null {
    if (!form.title.trim()) return "Give the event a title.";
    if (!form.hostName.trim()) return "Who is hosting?";
    if (!form.startsAt) return "Set a start date and time.";
    if (online && !form.onlineUrl?.trim()) return "An online event needs a joining link.";
    if (physical && !form.venue?.trim() && !form.address?.trim()) return "A physical event needs a venue or an address.";
    if (form.endsAt && new Date(form.endsAt).getTime() <= new Date(form.startsAt).getTime())
      return "The end time has to be after the start time.";
    return null;
  }

  function validateTickets(): string | null {
    if (!tickets.some((t) => t.name.trim())) return "Keep at least one ticket — a free one is fine.";
    const unpayable = tickets.find((t) => t.name.trim() && rupeesToPaise(t.rupees) > 0 && !t.paymentLinkUrl?.trim());
    if (unpayable) return `"${unpayable.name}" costs money but has no payment link — buyers would have no way to pay.`;
    return null;
  }

  function payload(overrides: Partial<AdminEventInput> = {}): AdminEventInput {
    return {
      ...form,
      ...overrides,
      startsAt: fromLocalInput(form.startsAt) ?? form.startsAt,
      endsAt: fromLocalInput(form.endsAt ?? "") ?? null,
      registrationOpensAt: fromLocalInput(form.registrationOpensAt ?? "") ?? null,
      registrationClosesAt: fromLocalInput(form.registrationClosesAt ?? "") ?? null,
    };
  }

  async function saveDetails() {
    const problem = validateDetails();
    if (problem) return toast(problem, "danger");
    setSaving(true);
    if (editing && eventId) {
      const { error } = await updateEvent(eventId, payload());
      setSaving(false);
      if (error) return toast(error, "danger");
      toast("Saved", "success");
      await reload();
      onSaved?.(eventId, { created: false });
      return;
    }
    const { id, error } = await createEvent(payload({ isPublished: false }), repeats ? recurrence : null, [
      {
        name: "General entry",
        description: null,
        priceAmount: 0,
        quantityTotal: null,
        maxPerOrder: 5,
        salesEnd: null,
        sortOrder: 0,
        active: true,
        paymentLinkUrl: null,
        gstRate: 0,
        gstInclusive: true,
      },
    ]);
    setSaving(false);
    if (error) return toast(error, "danger");
    toast("Event created as a draft — publish it from Overview when it is ready", "success");
    if (id) onSaved?.(id, { created: true });
  }

  async function saveTickets() {
    if (!eventId) return;
    const problem = validateTickets();
    if (problem) return toast(problem, "danger");
    setSaving(true);
    let err: string | undefined;
    for (const [i, t] of tickets.filter((x) => x.name.trim()).entries()) {
      const res = await saveTicketType(eventId, {
        id: t.id,
        name: t.name.trim(),
        description: t.description,
        priceAmount: rupeesToPaise(t.rupees),
        quantityTotal: t.quantityTotal,
        maxPerOrder: t.maxPerOrder,
        salesEnd: t.salesEnd,
        sortOrder: i,
        active: t.active,
        paymentLinkUrl: t.paymentLinkUrl,
        gstRate: t.gstRate,
        gstInclusive: t.gstInclusive,
      });
      if (res.error) err = res.error;
    }
    setSaving(false);
    if (err) return toast(err, "danger");
    toast("Tickets saved", "success");
    await reload();
  }

  async function setPublished(next: boolean) {
    if (!eventId) return;
    if (next) {
      const problem = validateDetails();
      if (problem) return toast(`Before publishing: ${problem}`, "danger");
    }
    setSaving(true);
    const { error } = await updateEvent(eventId, { isPublished: next });
    setSaving(false);
    if (error) return toast(error, "danger");
    set("isPublished", next);
    toast(next ? "Published — members can see it now" : "Unpublished — hidden from members", next ? "success" : "info");
    onSaved?.(eventId, { created: false });
  }

  async function remove() {
    if (!eventId) return;
    const ok = await confirmDialog({
      title: "Delete this event?",
      description: "Registrations and tickets stop applying. Members will no longer see it.",
      detail: form.title,
      confirmLabel: "Delete event",
      tone: "danger",
      icon: "trash",
    });
    if (!ok) return;
    setSaving(true);
    const success = await deleteEvent(eventId);
    setSaving(false);
    if (success) onClose?.();
  }

  const publicHref = eventPath({ id: eventId ?? "", slug: loadedSlug, title: form.title });
  const publicUrl = eventId ? shareUrl(publicHref) : "";

  /* ── Tabs ─────────────────────────────────────────────────────────────── */

  const overviewTab = (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 rounded-2xl border border-line bg-card p-4 sm:flex-row sm:items-start sm:p-5">
        {/* Matches the 16:9 the field below asks for, so the admin list is
            an honest preview of what a member sees. */}
        <div className="relative aspect-[16/9] w-full shrink-0 overflow-hidden rounded-xl bg-card-2 sm:w-48">
          {form.coverUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={form.coverUrl} alt="" className="size-full object-cover" />
          ) : (
            <span className="grid size-full place-items-center text-ink-3">
              <ImagePlus className="size-6" />
            </span>
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={form.isPublished ? "success" : "warning"}>{form.isPublished ? "Published" : "Draft"}</Pill>
            <Pill tone="muted">{describeAudience(form.audience)}</Pill>
          </div>
          <h3 className="text-[18px] font-extrabold leading-tight tracking-tight text-ink">{form.title || "Untitled event"}</h3>
          <p className="flex items-center gap-1.5 text-[12.5px] text-ink-2">
            <Clock className="size-3.5 text-events" />
            {form.startsAt ? whenLabel(fromLocalInput(form.startsAt) ?? form.startsAt) : "No date yet"}
          </p>
          <p className="flex items-center gap-1.5 text-[12.5px] text-ink-2">
            <MapPin className="size-3.5 text-events" />
            {online && !physical ? "Online" : [form.venue, form.city].filter(Boolean).join(", ") || "No venue yet"}
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => void setPublished(!form.isPublished)}
              className={btn(form.isPublished ? "soft" : "primary", "sm")}
            >
              {form.isPublished ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              {form.isPublished ? "Unpublish" : "Publish"}
            </button>
            <Link href={publicHref} target="_blank" className={btn("soft", "sm")}>
              <ExternalLink className="size-3.5" /> View page
            </Link>
            <button
              type="button"
              className={btn("soft", "sm")}
              onClick={async () => {
                if (!publicUrl) return;
                await navigator.clipboard.writeText(publicUrl);
                toast("Link copied", "success");
              }}
            >
              <Copy className="size-3.5" /> Copy link
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { label: "Registered", value: String(overview?.seatsSold ?? 0) },
          { label: "Tickets issued", value: String(overview?.ticketsIssued ?? 0) },
          { label: "Checked in", value: String(overview?.checkedIn ?? 0) },
          { label: "Revenue", value: formatPaise(overview?.revenuePaise ?? 0) },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-line bg-card p-3">
            <p className="text-[10px] font-bold tracking-wide text-ink-3 uppercase">{s.label}</p>
            <p className="mt-0.5 text-lg font-black tabular-nums text-ink">{s.value}</p>
          </div>
        ))}
      </div>

      {!form.isPublished ? (
        <p className="rounded-xl border border-warning/30 bg-warning/5 px-3.5 py-2.5 text-[12.5px] text-ink-2">
          This event is a draft. Members cannot see it and nobody can register until you publish it.
        </p>
      ) : null}

      <div className="flex justify-end">
        <button type="button" disabled={saving} onClick={() => void remove()} className={btn("ghost", "sm", "text-danger")}>
          <Trash2 className="size-3.5" /> Delete event
        </button>
      </div>
    </div>
  );

  const detailsTab = (
    <div className="space-y-4">
      <Block icon={Calendar} title="What it is">
        <Field label="Title">
          <input className={inputCls} value={form.title} onChange={(e) => set("title", e.target.value)} placeholder="Hyderabad Founders Meetup" />
        </Field>
        <div className="grid gap-3.5 sm:grid-cols-[1fr_auto]">
          <Field label="Host" hint="The name shown under the title.">
            <input className={inputCls} value={form.hostName} onChange={(e) => set("hostName", e.target.value)} placeholder="Who is running it" />
          </Field>
          <Field label="Host logo" hint="Optional.">
            <PhotoSlot slot="event_logo" url={form.logoUrl ?? ""} mode="card" size={64} onChange={(url) => set("logoUrl", url ?? "")} />
          </Field>
        </div>
        <Field
          label="Description"
          hint="Paste from Word, Docs or a PDF and the headings, bold and bullets are kept. **bold**, _italic_, # Heading and - lists all render on the event page."
        >
          <textarea
            className={cn(inputCls, "min-h-[160px] resize-y")}
            value={form.description}
            onChange={(e) => set("description", e.target.value)}
            onPaste={(e) => handleRichPaste(e, (next) => set("description", next))}
            placeholder={`What happens, who it is for, what to bring.

## Agenda
- 6:00 Doors
- 6:30 Talks`}
          />
        </Field>
        <Field label="Category" hint="Optional — Meetup, Workshop, Webinar…">
          <input className={inputCls} value={form.category ?? ""} onChange={(e) => set("category", e.target.value)} />
        </Field>
        <Field label="Who can see it">
          <AudiencePicker value={form.audience} onChange={(next) => set("audience", next)} noun="event" />
        </Field>
        <Field label="Community" hint="Optional. Puts the event on that community's page and in its members' feed.">
          <select className={inputCls} value={form.communityId ?? ""} onChange={(e) => set("communityId", e.target.value || null)}>
            <option value="">No community — platform event</option>
            {communities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
      </Block>

      <Block icon={Clock} title="When">
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Starts">
            <input type="datetime-local" className={inputCls} value={form.startsAt} onChange={(e) => set("startsAt", e.target.value)} />
          </Field>
          <Field label="Ends" hint="Optional.">
            <input type="datetime-local" className={inputCls} value={form.endsAt ?? ""} onChange={(e) => set("endsAt", e.target.value)} />
          </Field>
        </div>
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Registration opens" hint="Blank = immediately.">
            <input type="datetime-local" className={inputCls} value={form.registrationOpensAt ?? ""} onChange={(e) => set("registrationOpensAt", e.target.value)} />
          </Field>
          <Field label="Registration closes" hint="Blank = when it starts.">
            <input type="datetime-local" className={inputCls} value={form.registrationClosesAt ?? ""} onChange={(e) => set("registrationClosesAt", e.target.value)} />
          </Field>
        </div>
        {!editing ? (
          <div className="rounded-xl border border-line bg-card-2 p-3">
            <label className="flex cursor-pointer items-center gap-2.5">
              <input type="checkbox" checked={repeats} onChange={(e) => setRepeats(e.target.checked)} className="size-4 accent-[var(--color-events)]" />
              <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
                <RotateCw className="size-3.5 text-events" /> This event repeats
              </span>
            </label>
            {repeats ? (
              <div className="mt-3 space-y-3">
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <Field label="Every">
                    <input type="number" min={1} max={12} className={inputCls} value={recurrence.interval} onChange={(e) => setRecurrence((r) => ({ ...r, interval: Math.max(1, Number(e.target.value) || 1) }))} />
                  </Field>
                  <Field label="Period">
                    <select className={inputCls} value={recurrence.frequency} onChange={(e) => setRecurrence((r) => ({ ...r, frequency: e.target.value as Recurrence["frequency"] }))}>
                      <option value="weekly">week(s)</option>
                      <option value="monthly">month(s)</option>
                    </select>
                  </Field>
                  <Field label="Sittings" hint={`Up to ${MAX_OCCURRENCES}.`}>
                    <input type="number" min={1} max={MAX_OCCURRENCES} className={inputCls} value={recurrence.count} onChange={(e) => setRecurrence((r) => ({ ...r, count: Math.min(MAX_OCCURRENCES, Math.max(1, Number(e.target.value) || 1)) }))} />
                  </Field>
                </div>
                {preview.length > 1 ? (
                  <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                    {preview.map((iso) => (
                      <span key={iso} className="rounded-lg bg-card px-2 py-1 text-[11px] font-semibold text-ink-2">
                        {whenLabel(iso)}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </Block>

      <Block icon={MapPin} title="Where">
        <Field label="Format">
          <div className="flex gap-1.5">
            {([{ id: "offline", label: "In person" }, { id: "online", label: "Online" }, { id: "hybrid", label: "Both" }] as { id: EventMode; label: string }[]).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => set("mode", m.id)}
                className={cn(
                  "flex-1 rounded-xl border px-3 py-2 text-xs font-bold transition",
                  form.mode === m.id ? "border-events bg-events/10 text-events" : "border-line bg-card-2 text-ink-3 hover:text-ink",
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </Field>
        {online ? (
          <Field label="Joining link" hint="Zoom, Meet, anything. Shown on the ticket after registering.">
            <input className={inputCls} value={form.onlineUrl ?? ""} onChange={(e) => set("onlineUrl", e.target.value)} placeholder="https://zoom.us/j/…" />
          </Field>
        ) : null}
        {physical ? (
          <>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Venue">
                <input className={inputCls} value={form.venue ?? ""} onChange={(e) => set("venue", e.target.value)} placeholder="T-Hub, Madhapur" />
              </Field>
              <Field label="City">
                <input className={inputCls} value={form.city ?? ""} onChange={(e) => set("city", e.target.value)} placeholder="Hyderabad" />
              </Field>
            </div>
            <Field label="Full address">
              <textarea className={cn(inputCls, "min-h-[64px] resize-y")} value={form.address ?? ""} onChange={(e) => set("address", e.target.value)} />
            </Field>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Latitude" hint="Optional — drops a pin.">
                <input type="number" step="any" className={inputCls} value={form.locationLat ?? ""} onChange={(e) => set("locationLat", e.target.value === "" ? null : Number(e.target.value))} />
              </Field>
              <Field label="Longitude">
                <input type="number" step="any" className={inputCls} value={form.locationLng ?? ""} onChange={(e) => set("locationLng", e.target.value === "" ? null : Number(e.target.value))} />
              </Field>
            </div>
          </>
        ) : null}
      </Block>

      <Block icon={ImagePlus} title="Pictures" desc="The banner is the event's face everywhere; photos and videos show people what the room is like.">
        <Field label="Banner" hint={`${BANNER.ideal} (${BANNER.ratio}) works best. At least ${BANNER.minWidth}×${BANNER.minHeight}. Other shapes are center-cropped to ${BANNER.ratio} and saved as WebP — the preview below is exactly what the event page shows.`}>
          <div className="space-y-2">
            {form.coverUrl ? (
              <div className="relative overflow-hidden rounded-xl border border-line">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={form.coverUrl} alt="Event banner" className="aspect-[16/9] w-full object-cover" />
                <button type="button" onClick={() => set("coverUrl", "")} className="absolute top-2 right-2 grid size-8 place-items-center rounded-lg bg-black/60 text-white backdrop-blur" aria-label="Remove banner">
                  <X className="size-4" />
                </button>
              </div>
            ) : (
              <label className={cn("flex aspect-[16/9] w-full cursor-pointer flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-line bg-card-2 text-center transition hover:border-events/50", uploading && "pointer-events-none opacity-60")}>
                {uploading ? <Loader2 className="size-5 animate-spin text-ink-3" /> : (
                  <>
                    <Plus className="size-5 text-ink-3" />
                    <span className="text-xs font-bold text-ink">Upload a banner</span>
                    <span className="text-[11px] text-ink-3">{BANNER.ideal} · 16:9 · saved as WebP</span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    e.target.value = "";
                    if (!file) return;
                    const { w, h } = await readImageSize(file);
                    if (w && (w < BANNER.minWidth || h < BANNER.minHeight)) {
                      toast(`That image is ${w}×${h}. It needs to be at least ${BANNER.minWidth}×${BANNER.minHeight}.`, "danger");
                      return;
                    }
                    setUploading(true);
                    const cropped = await cropToWebp(file, BANNER.outW, BANNER.outH, 0.85);
                    const { url, error } = await uploadCmsImage(cropped ?? file);
                    setUploading(false);
                    if (error || !url) return toast(error || "Upload failed", "danger");
                    set("coverUrl", url);
                  }}
                />
              </label>
            )}
            <input className={cn(inputCls, "text-xs")} value={form.coverUrl ?? ""} onChange={(e) => set("coverUrl", e.target.value)} placeholder="…or paste an image URL" />
          </div>
        </Field>
        <EventMediaEditor items={form.gallery ?? []} onChange={(gallery: EventGalleryItem[]) => set("gallery", gallery)} />
      </Block>

      <Block icon={Users} title="Sponsors & partners" desc="Optional. Shown on the page only when there are some.">
        <PartnerEditor title="Sponsors" rows={form.sponsors ?? []} onChange={(rows) => set("sponsors", rows)} showTier />
        <PartnerEditor title="Partners" rows={form.partners ?? []} onChange={(rows) => set("partners", rows)} />
      </Block>

      <div className="sticky bottom-3 z-10 flex justify-end">
        <button type="button" disabled={saving} onClick={() => void saveDetails()} className={btn("primary", "md", "shadow-lift")}>
          {saving ? <Loader2 className="size-4 animate-spin" /> : <Check className="size-4" />}
          {editing ? "Save changes" : "Create event"}
        </button>
      </div>
    </div>
  );

  const ticketsTab = (
    <div className="space-y-4">
      <Block icon={Ticket} title="Tickets" desc="Price 0 is a free ticket. Free and paid can sit side by side.">
        <div className="space-y-2.5">
          {tickets.map((t, i) => (
            <div key={t.id ?? i} className="rounded-xl border border-line bg-card-2 p-3">
              <div className="grid gap-2.5 sm:grid-cols-[1fr_7rem_7rem]">
                <Field label="Name">
                  <input className={inputCls} value={t.name} onChange={(e) => setTickets((ts) => ts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} placeholder="General entry" />
                </Field>
                <Field label="Price (₹)">
                  <input type="number" min={0} step="1" className={inputCls} value={t.rupees} onChange={(e) => setTickets((ts) => ts.map((x, j) => (j === i ? { ...x, rupees: e.target.value } : x)))} />
                </Field>
                <Field label="Seats" hint="Blank = unlimited">
                  <input type="number" min={0} className={inputCls} value={t.quantityTotal ?? ""} onChange={(e) => setTickets((ts) => ts.map((x, j) => (j === i ? { ...x, quantityTotal: e.target.value === "" ? null : Number(e.target.value) } : x)))} />
                </Field>
              </div>
              {rupeesToPaise(t.rupees) > 0 ? (
                <div className="mt-2.5 space-y-2.5 border-t border-line pt-2.5">
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <Field label="GST rate">
                      <select className={inputCls} value={t.gstRate} onChange={(e) => setTickets((ts) => ts.map((x, j) => (j === i ? { ...x, gstRate: Number(e.target.value) } : x)))}>
                        {GST_RATES.map((r) => (
                          <option key={r} value={r}>{r === 0 ? "No GST" : `${r}%`}</option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Price is">
                      <select className={inputCls} value={t.gstInclusive ? "inc" : "exc"} onChange={(e) => setTickets((ts) => ts.map((x, j) => (j === i ? { ...x, gstInclusive: e.target.value === "inc" } : x)))}>
                        <option value="inc">GST included</option>
                        <option value="exc">plus GST</option>
                      </select>
                    </Field>
                  </div>
                  {t.gstRate > 0 ? (
                    <p className="rounded-lg bg-card px-2.5 py-2 text-[11px] leading-relaxed text-ink-2">
                      {(() => {
                        const net = rupeesToPaise(t.rupees);
                        const gross = t.gstInclusive ? net : net + gstComponent(net, t.gstRate, false);
                        const tax = gstComponent(gross, t.gstRate, true);
                        return (
                          <>Buyer pays <strong className="text-ink">{formatPaise(gross)}</strong>, of which {formatPaise(tax)} is GST at {t.gstRate}%.</>
                        );
                      })()}
                    </p>
                  ) : null}
                  <Field label="Razorpay payment link" hint="One link is shared by every buyer, so confirm each payment from Guests once you see it in Razorpay.">
                    <input className={inputCls} value={t.paymentLinkUrl ?? ""} onChange={(e) => setTickets((ts) => ts.map((x, j) => (j === i ? { ...x, paymentLinkUrl: e.target.value } : x)))} placeholder="https://rzp.io/l/…" />
                  </Field>
                </div>
              ) : null}
              <div className="mt-2 flex items-center justify-between">
                <span className="text-[11px] font-bold text-ink-3">
                  {rupeesToPaise(t.rupees) === 0 ? "Free ticket" : formatPaise(rupeesToPaise(t.rupees))} · max {t.maxPerOrder} per person
                </span>
                {tickets.length > 1 ? (
                  <button
                    type="button"
                    onClick={async () => {
                      if (t.id) {
                        const ok = await confirmDialog({ title: "Remove this ticket type?", description: "Tickets already issued keep working. Nobody new can pick this one.", confirmLabel: "Remove", tone: "danger" });
                        if (!ok) return;
                        await deleteTicketType(t.id);
                      }
                      setTickets((ts) => ts.filter((_, j) => j !== i));
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-danger hover:underline"
                  >
                    <Trash2 className="size-3" /> Remove
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap justify-between gap-2">
          <button type="button" onClick={() => setTickets((ts) => [...ts, blankTicket(ts.length)])} className={btn("soft", "sm")}>
            <Plus className="size-3.5" /> Add a ticket type
          </button>
          <button type="button" disabled={saving} onClick={() => void saveTickets()} className={btn("primary", "sm")}>
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} Save tickets
          </button>
        </div>
      </Block>

      <Block icon={RotateCw} title="Dates" desc="Each sitting is registered for separately. Moving one with people on it is recorded.">
        {occurrences.length === 0 ? <p className="text-[12.5px] text-ink-3">No sittings yet.</p> : null}
        <div className="space-y-2">
          {occurrences.map((o) => (
            <div key={o.id} className={cn("rounded-xl border p-3", o.status === "cancelled" ? "border-danger/25 bg-danger/5" : "border-line bg-card-2")}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-black text-ink">{whenLabel(o.startsAt)}</p>
                  <p className="text-[11px] text-ink-3">
                    {o.orderCount ? `${o.orderCount} booked` : "Nobody booked yet"}
                    {o.status === "cancelled" && " · cancelled"}
                    {o.movedFrom && ` · moved from ${whenLabel(o.movedFrom)}`}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="datetime-local"
                    defaultValue={toLocalInput(o.startsAt)}
                    onBlur={async (e) => {
                      const iso = fromLocalInput(e.target.value);
                      if (!iso || iso === o.startsAt) return;
                      if (o.orderCount) {
                        const ok = await confirmDialog({ title: "Move a sitting people have booked?", description: `${o.orderCount} order(s) are on this date. They keep their tickets and see the new time — but nobody is told automatically.`, confirmLabel: "Move it", tone: "danger" });
                        if (!ok) {
                          e.target.value = toLocalInput(o.startsAt);
                          return;
                        }
                      }
                      const { error } = await rescheduleOccurrence(o.id, iso);
                      if (error) toast(error, "danger");
                      else {
                        toast("Sitting moved", "success");
                        await reload();
                      }
                    }}
                    className="rounded-lg border border-line bg-card px-2 py-1 text-[11px] text-ink"
                  />
                  {o.status !== "cancelled" ? (
                    <button
                      type="button"
                      onClick={async () => {
                        const ok = await confirmDialog({ title: "Cancel this sitting?", description: o.orderCount ? `${o.orderCount} order(s) will see their ticket marked as cancelled.` : "Nobody has booked it, so this is safe.", confirmLabel: "Cancel sitting", tone: "danger" });
                        if (!ok) return;
                        const { error } = await cancelOccurrence(o.id);
                        if (error) toast(error, "danger");
                        else {
                          toast("Sitting cancelled", "success");
                          await reload();
                        }
                      }}
                      className="rounded-lg border border-line bg-card px-2 py-1 text-[11px] font-bold text-ink-3 hover:text-danger"
                    >
                      Cancel
                    </button>
                  ) : null}
                </div>
              </div>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={async () => {
            if (!eventId || !form.startsAt) return toast("Set a start time on Details first", "info");
            const iso = fromLocalInput(form.startsAt);
            if (!iso) return;
            const { error } = await addOccurrence(eventId, iso);
            if (error) toast(error, "danger");
            else {
              toast("Sitting added", "success");
              await reload();
            }
          }}
          className={btn("soft", "sm")}
        >
          <Plus className="size-3.5" /> Add a sitting at the start time
        </button>
      </Block>
    </div>
  );

  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate text-lg font-black text-ink">{editing ? form.title || "Event" : "New event"}</h2>
          <p className="text-xs text-ink-3">
            {editing ? "Manage this event." : "Fill in the details. It is created as a draft with a free ticket; publish it from Overview."}
          </p>
        </div>
        {onClose ? (
          <button type="button" onClick={onClose} className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-card-2 text-ink-3 hover:text-ink" aria-label="Back to events">
            <X className="size-4" />
          </button>
        ) : null}
      </header>

      {loading ? (
        <div className="flex justify-center py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : !editing ? (
        detailsTab
      ) : (
        <Tabs
          urlKey="tab"
          defaultId="overview"
          items={[
            { id: "overview", label: "Overview", content: overviewTab },
            { id: "details", label: "Details", content: detailsTab },
            { id: "tickets", label: "Tickets & dates", content: ticketsTab },
            { id: "guests", label: "Guests", badge: overview?.seatsSold || undefined, content: eventId ? <EventGuests eventId={eventId} /> : null },
          ]}
        />
      )}
    </div>
  );
}

/* ── Sponsors / partners ────────────────────────────────────────────────── */

const SPONSOR_TIERS = ["Title", "Gold", "Silver", "Bronze", "Community", "Other"];

function PartnerEditor({
  title,
  rows,
  onChange,
  showTier,
}: {
  title: string;
  rows: EventOrgPartner[];
  onChange: (rows: EventOrgPartner[]) => void;
  showTier?: boolean;
}) {
  const update = (i: number, patch: Partial<EventOrgPartner>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-[12px] font-bold text-ink-2">{title}</p>
        <button type="button" onClick={() => onChange([...rows, { name: "", tier: showTier ? "Gold" : undefined }])} className={btn("soft", "sm")}>
          <Plus className="size-3.5" /> Add
        </button>
      </div>
      {rows.length === 0 ? null : (
        <div className="space-y-2">
          {rows.map((row, i) => (
            <div key={i} className="grid gap-2 rounded-xl border border-line bg-card-2 p-2.5 sm:grid-cols-[auto_1fr_8rem_1fr_auto] sm:items-center">
              <PhotoSlot slot="event_logo" url={row.logoUrl} mode="card" size={40} onChange={(url) => update(i, { logoUrl: url ?? "" })} />
              <input className={cn(inputCls, "text-[12px]")} placeholder="Name" value={row.name} onChange={(e) => update(i, { name: e.target.value })} />
              {showTier ? (
                <select className={cn(inputCls, "text-[12px]")} value={row.tier || "Gold"} onChange={(e) => update(i, { tier: e.target.value })}>
                  {SPONSOR_TIERS.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              ) : (
                <input className={cn(inputCls, "text-[12px]")} placeholder="Role" value={row.tier || ""} onChange={(e) => update(i, { tier: e.target.value })} />
              )}
              <input className={cn(inputCls, "text-[12px]")} placeholder="Website (optional)" value={row.website || ""} onChange={(e) => update(i, { website: e.target.value })} />
              <button type="button" className="grid size-8 place-items-center rounded-full text-danger hover:bg-danger/10" onClick={() => onChange(rows.filter((_, j) => j !== i))} aria-label="Remove">
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
