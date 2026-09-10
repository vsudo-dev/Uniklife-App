"use client";

/**
 * The event composer — the only place an event is created or edited.
 *
 * Events are admin/staff only, enforced in RLS (0183). This screen is the
 * courtesy; the policy is the control. A member who reaches this component by
 * some other route still cannot save.
 *
 * The form is ordered the way an organiser thinks: what it is, when it happens,
 * where, what it costs, who works the door — then publish. Publish is last and
 * deliberate, because an event that appears before its tickets exist is an
 * event people cannot register for.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Calendar,
  Check,
  Clock,
  Loader2,
  MapPin,
  Plus,
  RotateCw,
  Ticket,
  Trash2,
  X,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "@/lib/store";
import { confirmDialog } from "@/lib/confirm";
import {
  MAX_OCCURRENCES,
  addOccurrence,
  cancelOccurrence,
  createEvent,
  deleteTicketType,
  expandRecurrence,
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

/* ── Small form primitives, local so the file reads top to bottom ─────────── */

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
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

function Section({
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

/** `datetime-local` wants `YYYY-MM-DDTHH:mm`, and hates a `Z`. */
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
});

export function EventComposer({
  eventId,
  initial,
  onSaved,
  onClose,
}: {
  /** Absent = creating. Present = editing, and the sittings panel appears. */
  eventId?: string;
  initial?: Partial<AdminEventInput>;
  onSaved?: (id: string) => void;
  onClose?: () => void;
}) {
  const editing = Boolean(eventId);

  const [form, setForm] = useState<AdminEventInput>({
    title: initial?.title ?? "",
    description: initial?.description ?? "",
    hostName: initial?.hostName ?? "",
    mode: (initial?.mode as EventMode) ?? "offline",
    coverUrl: initial?.coverUrl ?? "",
    city: initial?.city ?? "",
    venue: initial?.venue ?? "",
    address: initial?.address ?? "",
    locationLat: initial?.locationLat ?? null,
    locationLng: initial?.locationLng ?? null,
    onlineUrl: initial?.onlineUrl ?? "",
    startsAt: initial?.startsAt ?? "",
    endsAt: initial?.endsAt ?? "",
    registrationOpensAt: initial?.registrationOpensAt ?? "",
    registrationClosesAt: initial?.registrationClosesAt ?? "",
    isPublished: initial?.isPublished ?? false,
    category: initial?.category ?? "",
  });

  const [repeats, setRepeats] = useState(false);
  const [recurrence, setRecurrence] = useState<Recurrence>({
    frequency: "weekly",
    interval: 1,
    count: 4,
  });

  const [tickets, setTickets] = useState<DraftTicket[]>([
    { ...blankTicket(0), name: "General entry" },
  ]);

  const [occurrences, setOccurrences] = useState<AdminOccurrence[]>([]);
  const [overview, setOverview] = useState<EventOverview | null>(null);
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof AdminEventInput>(k: K, v: AdminEventInput[K]) =>
    setForm((f) => ({ ...f, [k]: v }));

  /* Editing: load what already exists. */
  const reload = useCallback(async () => {
    if (!eventId) return;
    const [occ, tt, ov] = await Promise.all([
      fetchOccurrences(eventId),
      fetchTicketTypes(eventId),
      fetchEventOverview(eventId),
    ]);
    setOccurrences(occ);
    setOverview(ov);
    if (tt.length) {
      setTickets(tt.map((t) => ({ ...t, rupees: String(paiseToRupees(t.priceAmount)) })));
    }
  }, [eventId]);

  useEffect(() => {
    void reload();
  }, [reload]);

  /* A live preview of the dates about to be created. Nobody should have to
     imagine what "every 2 weeks, 6 times" produces. */
  const preview = useMemo(() => {
    if (!form.startsAt || editing) return [];
    return expandRecurrence(form.startsAt, repeats ? recurrence : null);
  }, [form.startsAt, repeats, recurrence, editing]);

  const online = form.mode === "online" || form.mode === "hybrid";
  const physical = form.mode === "offline" || form.mode === "hybrid";

  function validate(): string | null {
    if (!form.title.trim()) return "Give the event a title.";
    if (!form.hostName.trim()) return "Who is hosting?";
    if (!form.startsAt) return "Set a start date and time.";
    if (online && !form.onlineUrl?.trim())
      return "An online event needs a joining link.";
    if (physical && !form.venue?.trim() && !form.address?.trim())
      return "A physical event needs a venue or an address.";
    if (!tickets.some((t) => t.name.trim()))
      return "Add at least one ticket — a free one is fine.";
    if (
      form.endsAt &&
      new Date(form.endsAt).getTime() <= new Date(form.startsAt).getTime()
    )
      return "The end time has to be after the start time.";
    return null;
  }

  async function onSubmit(publish: boolean) {
    const problem = validate();
    if (problem) {
      toast(problem, "danger");
      return;
    }
    setSaving(true);

    const payload: AdminEventInput = {
      ...form,
      isPublished: publish,
      startsAt: fromLocalInput(form.startsAt) ?? form.startsAt,
      endsAt: fromLocalInput(form.endsAt ?? "") ?? null,
      registrationOpensAt: fromLocalInput(form.registrationOpensAt ?? "") ?? null,
      registrationClosesAt: fromLocalInput(form.registrationClosesAt ?? "") ?? null,
    };

    const cleanTickets = tickets
      .filter((t) => t.name.trim())
      .map((t, i) => ({
        name: t.name.trim(),
        description: t.description,
        priceAmount: rupeesToPaise(t.rupees),
        quantityTotal: t.quantityTotal,
        maxPerOrder: t.maxPerOrder,
        salesEnd: t.salesEnd,
        sortOrder: i,
        active: t.active,
      }));

    if (editing && eventId) {
      const { error } = await updateEvent(eventId, payload);
      if (!error) {
        for (const t of tickets.filter((x) => x.name.trim())) {
          await saveTicketType(eventId, {
            id: t.id,
            name: t.name.trim(),
            description: t.description,
            priceAmount: rupeesToPaise(t.rupees),
            quantityTotal: t.quantityTotal,
            maxPerOrder: t.maxPerOrder,
            salesEnd: t.salesEnd,
            sortOrder: t.sortOrder,
            active: t.active,
          });
        }
      }
      setSaving(false);
      if (error) return toast(error, "danger");
      toast(publish ? "Event updated and live" : "Changes saved", "success");
      await reload();
      onSaved?.(eventId);
      return;
    }

    const { id, error } = await createEvent(
      payload,
      repeats ? recurrence : null,
      cleanTickets,
    );
    setSaving(false);
    if (error) return toast(error, "danger");
    toast(publish ? "Event published" : "Saved as a draft", "success");
    if (id) onSaved?.(id);
  }

  return (
    <div className="space-y-4">
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-black text-ink">
            {editing ? "Edit event" : "New event"}
          </h2>
          <p className="text-xs text-ink-3">
            Only admins and staff can post events. Members register and are issued a
            ticket.
          </p>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            className="grid size-9 shrink-0 place-items-center rounded-xl border border-line bg-card-2 text-ink-3 hover:text-ink"
            aria-label="Close"
          >
            <X className="size-4" />
          </button>
        )}
      </header>

      {/* Editing shows the numbers first — an organiser opening this screen
          usually wants to know how it is selling, not to retype the title. */}
      {editing && overview?.ok && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[
            { label: "Registered", value: String(overview.seatsSold) },
            { label: "Tickets issued", value: String(overview.ticketsIssued) },
            { label: "Checked in", value: String(overview.checkedIn) },
            { label: "Revenue", value: formatPaise(overview.revenuePaise) },
          ].map((s) => (
            <div key={s.label} className="rounded-xl border border-line bg-card-2 p-3">
              <p className="text-[10px] font-bold uppercase tracking-wide text-ink-3">
                {s.label}
              </p>
              <p className="mt-0.5 text-lg font-black tabular-nums text-ink">{s.value}</p>
            </div>
          ))}
        </div>
      )}

      <Section icon={Calendar} title="What it is">
        <Field label="Title">
          <input
            className={inputCls}
            value={form.title}
            onChange={(e) => set("title", e.target.value)}
            placeholder="Hyderabad Founders Meetup"
          />
        </Field>
        <Field label="Host">
          <input
            className={inputCls}
            value={form.hostName}
            onChange={(e) => set("hostName", e.target.value)}
            placeholder="Who is running it"
          />
        </Field>
        <Field label="Description">
          <textarea
            className={cn(inputCls, "min-h-[110px] resize-y")}
            value={form.description}
            onChange={(e) => set("description", e.target.value)}
            placeholder="What happens, who it is for, what to bring."
          />
        </Field>
        <Field label="Banner image URL" hint="Shown on the event page and on every ticket.">
          <input
            className={inputCls}
            value={form.coverUrl ?? ""}
            onChange={(e) => set("coverUrl", e.target.value)}
            placeholder="https://storage.unikbiz.com/…"
          />
        </Field>
      </Section>

      <Section
        icon={Clock}
        title="When it happens"
        desc={editing ? "Existing sittings are managed below." : undefined}
      >
        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Starts">
            <input
              type="datetime-local"
              className={inputCls}
              value={toLocalInput(form.startsAt) || form.startsAt}
              onChange={(e) => set("startsAt", e.target.value)}
            />
          </Field>
          <Field label="Ends" hint="Optional.">
            <input
              type="datetime-local"
              className={inputCls}
              value={toLocalInput(form.endsAt ?? "") || (form.endsAt ?? "")}
              onChange={(e) => set("endsAt", e.target.value)}
            />
          </Field>
        </div>

        <div className="grid gap-3.5 sm:grid-cols-2">
          <Field label="Registration opens" hint="Leave blank to open immediately.">
            <input
              type="datetime-local"
              className={inputCls}
              value={toLocalInput(form.registrationOpensAt ?? "")}
              onChange={(e) => set("registrationOpensAt", e.target.value)}
            />
          </Field>
          <Field label="Registration closes" hint="Leave blank to stay open until it starts.">
            <input
              type="datetime-local"
              className={inputCls}
              value={toLocalInput(form.registrationClosesAt ?? "")}
              onChange={(e) => set("registrationClosesAt", e.target.value)}
            />
          </Field>
        </div>

        {!editing && (
          <div className="rounded-xl border border-line bg-card-2 p-3">
            <label className="flex cursor-pointer items-center gap-2.5">
              <input
                type="checkbox"
                checked={repeats}
                onChange={(e) => setRepeats(e.target.checked)}
                className="size-4 accent-[var(--color-events)]"
              />
              <span className="flex items-center gap-1.5 text-xs font-bold text-ink">
                <RotateCw className="size-3.5 text-events" /> This event repeats
              </span>
            </label>

            {repeats && (
              <div className="mt-3 space-y-3">
                <div className="grid gap-2.5 sm:grid-cols-3">
                  <Field label="Every">
                    <input
                      type="number"
                      min={1}
                      max={12}
                      className={inputCls}
                      value={recurrence.interval}
                      onChange={(e) =>
                        setRecurrence((r) => ({
                          ...r,
                          interval: Math.max(1, Number(e.target.value) || 1),
                        }))
                      }
                    />
                  </Field>
                  <Field label="Period">
                    <select
                      className={inputCls}
                      value={recurrence.frequency}
                      onChange={(e) =>
                        setRecurrence((r) => ({
                          ...r,
                          frequency: e.target.value as Recurrence["frequency"],
                        }))
                      }
                    >
                      <option value="weekly">week(s)</option>
                      <option value="monthly">month(s)</option>
                    </select>
                  </Field>
                  <Field label="Sittings" hint={`Up to ${MAX_OCCURRENCES}.`}>
                    <input
                      type="number"
                      min={1}
                      max={MAX_OCCURRENCES}
                      className={inputCls}
                      value={recurrence.count}
                      onChange={(e) =>
                        setRecurrence((r) => ({
                          ...r,
                          count: Math.min(
                            MAX_OCCURRENCES,
                            Math.max(1, Number(e.target.value) || 1),
                          ),
                        }))
                      }
                    />
                  </Field>
                </div>

                {preview.length > 1 && (
                  <div>
                    <p className="mb-1.5 text-[11px] font-bold text-ink-3">
                      This creates {preview.length} sittings, each registered for
                      separately:
                    </p>
                    <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                      {preview.map((iso) => (
                        <span
                          key={iso}
                          className="rounded-lg bg-card px-2 py-1 text-[11px] font-semibold text-ink-2"
                        >
                          {whenLabel(iso)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Section>

      <Section icon={MapPin} title="Where it happens">
        <Field label="Format">
          <div className="flex gap-1.5">
            {(
              [
                { id: "offline", label: "In person" },
                { id: "online", label: "Online" },
                { id: "hybrid", label: "Both" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => set("mode", m.id)}
                className={cn(
                  "flex-1 rounded-xl border px-3 py-2 text-xs font-bold transition",
                  form.mode === m.id
                    ? "border-events bg-events/10 text-events"
                    : "border-line bg-card-2 text-ink-3 hover:text-ink",
                )}
              >
                {m.label}
              </button>
            ))}
          </div>
        </Field>

        {online && (
          <Field
            label="Joining link"
            hint="Zoom, Meet, or anything else. Shown to people holding a ticket."
          >
            <input
              className={inputCls}
              value={form.onlineUrl ?? ""}
              onChange={(e) => set("onlineUrl", e.target.value)}
              placeholder="https://zoom.us/j/…"
            />
          </Field>
        )}

        {physical && (
          <>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Venue">
                <input
                  className={inputCls}
                  value={form.venue ?? ""}
                  onChange={(e) => set("venue", e.target.value)}
                  placeholder="T-Hub, Madhapur"
                />
              </Field>
              <Field label="City">
                <input
                  className={inputCls}
                  value={form.city ?? ""}
                  onChange={(e) => set("city", e.target.value)}
                  placeholder="Hyderabad"
                />
              </Field>
            </div>
            <Field label="Full address">
              <textarea
                className={cn(inputCls, "min-h-[70px] resize-y")}
                value={form.address ?? ""}
                onChange={(e) => set("address", e.target.value)}
              />
            </Field>
            <div className="grid gap-3.5 sm:grid-cols-2">
              <Field label="Latitude" hint="Optional — drops a pin on the map.">
                <input
                  type="number"
                  step="any"
                  className={inputCls}
                  value={form.locationLat ?? ""}
                  onChange={(e) =>
                    set("locationLat", e.target.value === "" ? null : Number(e.target.value))
                  }
                  placeholder="17.4435"
                />
              </Field>
              <Field label="Longitude">
                <input
                  type="number"
                  step="any"
                  className={inputCls}
                  value={form.locationLng ?? ""}
                  onChange={(e) =>
                    set("locationLng", e.target.value === "" ? null : Number(e.target.value))
                  }
                  placeholder="78.3772"
                />
              </Field>
            </div>
          </>
        )}
      </Section>

      <Section
        icon={Ticket}
        title="Tickets"
        desc="Leave the price at 0 for a free ticket. Free and paid can sit side by side."
      >
        <div className="space-y-2.5">
          {tickets.map((t, i) => (
            <div key={t.id ?? i} className="rounded-xl border border-line bg-card-2 p-3">
              <div className="grid gap-2.5 sm:grid-cols-[1fr_7rem_7rem]">
                <Field label="Name">
                  <input
                    className={inputCls}
                    value={t.name}
                    onChange={(e) =>
                      setTickets((ts) =>
                        ts.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                      )
                    }
                    placeholder="General entry"
                  />
                </Field>
                <Field label="Price (₹)">
                  <input
                    type="number"
                    min={0}
                    step="1"
                    className={inputCls}
                    value={t.rupees}
                    onChange={(e) =>
                      setTickets((ts) =>
                        ts.map((x, j) => (j === i ? { ...x, rupees: e.target.value } : x)),
                      )
                    }
                  />
                </Field>
                <Field label="Seats" hint="Blank = unlimited">
                  <input
                    type="number"
                    min={0}
                    className={inputCls}
                    value={t.quantityTotal ?? ""}
                    onChange={(e) =>
                      setTickets((ts) =>
                        ts.map((x, j) =>
                          j === i
                            ? {
                                ...x,
                                quantityTotal:
                                  e.target.value === "" ? null : Number(e.target.value),
                              }
                            : x,
                        ),
                      )
                    }
                  />
                </Field>
              </div>

              <div className="mt-2 flex items-center justify-between">
                <span className="text-[11px] font-bold text-ink-3">
                  {rupeesToPaise(t.rupees) === 0
                    ? "Free ticket"
                    : formatPaise(rupeesToPaise(t.rupees))}
                  {" · max "}
                  {t.maxPerOrder} per person
                </span>
                {tickets.length > 1 && (
                  <button
                    type="button"
                    onClick={async () => {
                      if (t.id) {
                        const ok = await confirmDialog({
                          title: "Remove this ticket type?",
                          description:
                            "Tickets already issued keep working. Nobody new can pick this one.",
                          confirmLabel: "Remove",
                          tone: "danger",
                        });
                        if (!ok) return;
                        await deleteTicketType(t.id);
                      }
                      setTickets((ts) => ts.filter((_, j) => j !== i));
                    }}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-danger hover:underline"
                  >
                    <Trash2 className="size-3" /> Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        <button
          type="button"
          onClick={() => setTickets((ts) => [...ts, blankTicket(ts.length)])}
          className={cn(btn("soft", "sm"), "w-full")}
        >
          <Plus className="size-3.5" /> Add another ticket type
        </button>
      </Section>

      {/* Editing only: the sittings that already exist, and what is booked on
          them. Moving a date with people on it is allowed and recorded. */}
      {editing && occurrences.length > 0 && (
        <Section
          icon={RotateCw}
          title="Sittings"
          desc="Each is registered for separately. Moving one that already has people on it is recorded."
        >
          <div className="space-y-2">
            {occurrences.map((o) => (
              <div
                key={o.id}
                className={cn(
                  "rounded-xl border p-3",
                  o.status === "cancelled"
                    ? "border-danger/25 bg-danger/5"
                    : "border-line bg-card-2",
                )}
              >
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
                          const ok = await confirmDialog({
                            title: "Move a sitting people have booked?",
                            description: `${o.orderCount} order(s) are on this date. They keep their tickets, and the new time shows on them — but nobody is told automatically.`,
                            confirmLabel: "Move it",
                            tone: "danger",
                          });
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
                    {o.status !== "cancelled" && (
                      <button
                        type="button"
                        onClick={async () => {
                          const ok = await confirmDialog({
                            title: "Cancel this sitting?",
                            description: o.orderCount
                              ? `${o.orderCount} order(s) will see their ticket marked as cancelled. Refunds are handled separately.`
                              : "Nobody has booked it, so this is safe.",
                            confirmLabel: "Cancel sitting",
                            tone: "danger",
                          });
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
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          <button
            type="button"
            onClick={async () => {
              if (!eventId || !form.startsAt) return;
              const iso = fromLocalInput(form.startsAt);
              if (!iso) return;
              const { error } = await addOccurrence(eventId, iso);
              if (error) toast(error, "danger");
              else {
                toast("Sitting added", "success");
                await reload();
              }
            }}
            className={cn(btn("soft", "sm"), "w-full")}
          >
            <Plus className="size-3.5" /> Add a sitting at the date above
          </button>
        </Section>
      )}

      {/* Publish, last and on purpose. */}
      <div className="sticky bottom-0 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-card/95 p-3 backdrop-blur">
        <p className="text-[11px] text-ink-3">
          {form.isPublished
            ? "Live — members can see and register."
            : "Draft — nobody can see or register yet."}
        </p>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => void onSubmit(false)}
            className={cn(btn("soft", "sm"), saving && "opacity-60")}
          >
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
            Save draft
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void onSubmit(true)}
            className={cn(btn("primary", "sm"), saving && "opacity-60")}
          >
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
            {editing ? "Save & publish" : "Publish event"}
          </button>
        </div>
      </div>
    </div>
  );
}
