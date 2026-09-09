"use client";

import { useEffect, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "@/components/ui/icons";
import { PhotoSlot } from "@/components/media/photo-slot";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import type { EventGalleryItem, EventItem, EventOrgPartner } from "@/lib/mock";
import { updateEvent } from "@/lib/store";
import { cn } from "@/lib/utils";

const CATEGORIES = ["Meetup", "Conference", "Webinar", "Expo", "Networking", "Workshop", "Other"];
const SPONSOR_TIERS = ["Title", "Gold", "Silver", "Bronze", "Community", "Other"];

type FormState = {
  title: string;
  date: string;
  time: string;
  mode: "Online" | "In-person";
  city: string;
  venue: string;
  price: string;
  capacity: string;
  category: string;
  about: string;
  timezone: string;
  coverUrl: string;
  logoUrl: string;
  gallery: EventGalleryItem[];
  sponsors: EventOrgPartner[];
  partners: EventOrgPartner[];
};

function toForm(event: EventItem): FormState {
  let date = "";
  let time = event.time || "";
  if (event.startsAt) {
    const d = new Date(event.startsAt);
    if (!Number.isNaN(d.getTime())) {
      date = d.toISOString().slice(0, 10);
      // Keep human time string if present; else from startsAt
      if (!time || !time.includes(":")) {
        time = d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false });
      }
    }
  }
  // Normalize time input to HH:MM when possible
  const hm = time.match(/(\d{1,2}):(\d{2})/);
  const timeValue = hm
    ? `${String(Number(hm[1])).padStart(2, "0")}:${hm[2]}`
    : "";

  return {
    title: event.title || "",
    date,
    time: timeValue,
    mode: event.mode === "Online" ? "Online" : "In-person",
    city: event.city || "",
    venue: event.venue || "",
    price: event.price || "Free",
    capacity: event.capacity || "",
    category: event.category || "Meetup",
    about: event.about || "",
    timezone: event.timezone || "IST",
    coverUrl: event.coverUrl || "",
    logoUrl: event.logoUrl || "",
    gallery: [...(event.gallery || [])],
    sponsors: [...(event.sponsors || [])],
    partners: [...(event.partners || [])],
  };
}

export function EditEventModal({
  open,
  onClose,
  event,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  event: EventItem;
  onSaved?: (e: EventItem) => void;
}) {
  const [form, setForm] = useState<FormState>(() => toForm(event));
  const [saving, setSaving] = useState(false);
  const [galleryLabel, setGalleryLabel] = useState("");

  useEffect(() => {
    if (open) {
      setForm(toForm(event));
      setGalleryLabel("");
    }
  }, [open, event]);

  function set<K extends keyof FormState>(k: K, v: FormState[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  function removeGallery(idx: number) {
    setForm((f) => ({ ...f, gallery: f.gallery.filter((_, i) => i !== idx) }));
  }

  async function save() {
    if (!form.title.trim()) return;
    setSaving(true);
    const ok = await updateEvent(event.id, {
      title: form.title,
      date: form.date || undefined,
      time: form.time || undefined,
      mode: form.mode,
      city: form.city,
      venue: form.venue,
      price: form.price,
      capacity: form.capacity,
      category: form.category,
      about: form.about,
      timezone: form.timezone,
      coverUrl: form.coverUrl,
      logoUrl: form.logoUrl,
      gallery: form.gallery,
      sponsors: form.sponsors,
      partners: form.partners,
    });
    setSaving(false);
    if (ok) {
      onSaved?.({
        ...event,
        title: form.title.trim(),
        mode: form.mode,
        city: form.mode === "Online" ? undefined : form.city,
        venue: form.mode === "Online" ? undefined : form.venue,
        price: form.price,
        capacity: form.capacity,
        category: form.category,
        about: form.about,
        timezone: form.timezone,
        coverUrl: form.coverUrl || undefined,
        logoUrl: form.logoUrl || undefined,
        gallery: form.gallery,
        sponsors: form.sponsors,
        partners: form.partners,
        time: form.time || event.time,
      });
      onClose();
    }
  }

  function addPartner(kind: "sponsors" | "partners") {
    setForm((f) => ({
      ...f,
      [kind]: [
        ...f[kind],
        { name: "", tier: kind === "sponsors" ? "Gold" : undefined, blurb: "" },
      ],
    }));
  }

  function updatePartner(
    kind: "sponsors" | "partners",
    idx: number,
    patch: Partial<EventOrgPartner>,
  ) {
    setForm((f) => ({
      ...f,
      [kind]: f[kind].map((row, i) => (i === idx ? { ...row, ...patch } : row)),
    }));
  }

  function removePartner(kind: "sponsors" | "partners", idx: number) {
    setForm((f) => ({
      ...f,
      [kind]: f[kind].filter((_, i) => i !== idx),
    }));
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Edit event"
      sub="Details, cover, logo and gallery"
      size="lg"
      footer={
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className={btn("outline", "md", "flex-1")}>
            Cancel
          </button>
          <button
            type="button"
            disabled={saving || !form.title.trim()}
            onClick={() => void save()}
            className={btn("primary", "md", "flex-1 disabled:opacity-40")}
          >
            {saving ? (
              <>
                <Loader2 className="size-4 animate-spin" /> Saving…
              </>
            ) : (
              "Save event"
            )}
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <PhotoSlot
            slot="event_logo"
            url={form.logoUrl}
            mode="card"
            size={80}
            onChange={(url) => set("logoUrl", url ?? "")}
          />
          <PhotoSlot
            slot="event_cover"
            url={form.coverUrl}
            mode="card"
            onChange={(url) => set("coverUrl", url ?? "")}
          />
        </div>

        <Field label="Title">
          <input
            className="input"
            value={form.title}
            onChange={(e) => set("title", e.target.value)}
            placeholder="Event name"
          />
        </Field>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Date">
            <input
              type="date"
              className="input"
              value={form.date}
              onChange={(e) => set("date", e.target.value)}
            />
          </Field>
          <Field label="Start time">
            <input
              type="time"
              className="input"
              value={form.time}
              onChange={(e) => set("time", e.target.value)}
            />
          </Field>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Format">
            <div className="inline-flex rounded-full bg-card-2 p-0.5">
              {(["In-person", "Online"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => set("mode", m)}
                  className={cn(
                    "rounded-full px-3 py-1.5 text-[12px] font-bold transition",
                    form.mode === m ? "bg-events text-white shadow-soft" : "text-ink-3",
                  )}
                >
                  {m}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Category">
            <select
              className="input"
              value={form.category}
              onChange={(e) => set("category", e.target.value)}
            >
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {form.mode === "In-person" && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="City">
              <input className="input" value={form.city} onChange={(e) => set("city", e.target.value)} />
            </Field>
            <Field label="Venue">
              <input className="input" value={form.venue} onChange={(e) => set("venue", e.target.value)} />
            </Field>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Price">
            <input
              className="input"
              value={form.price}
              onChange={(e) => set("price", e.target.value)}
              placeholder="Free or ₹999"
            />
          </Field>
          <Field label="Capacity">
            <input
              className="input"
              value={form.capacity}
              onChange={(e) => set("capacity", e.target.value)}
              placeholder="200"
            />
          </Field>
          <Field label="Timezone">
            <input
              className="input"
              value={form.timezone}
              onChange={(e) => set("timezone", e.target.value)}
            />
          </Field>
        </div>

        <Field label="About">
          <textarea
            className="input min-h-24 resize-y"
            value={form.about}
            onChange={(e) => set("about", e.target.value)}
            placeholder="What attendees will experience…"
          />
        </Field>

        {/* Gallery */}
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-[12px] font-bold text-ink-2">Event gallery</p>
              <p className="text-[11px] text-ink-3">
                Photos of what’s included — agenda board, venue, perks (max 12)
              </p>
            </div>
            <span className="text-[11px] font-semibold text-ink-3">{form.gallery.length}/12</span>
          </div>

          {form.gallery.length > 0 && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {form.gallery.map((g, i) => (
                <div
                  key={`${g.url}-${i}`}
                  className="group relative aspect-[4/3] overflow-hidden rounded-xl border border-line bg-card-2"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={g.url} alt={g.label || "Event photo"} className="size-full object-cover" />
                  {g.label && (
                    <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/60 to-transparent px-2 py-1.5 text-[10px] font-semibold text-white">
                      {g.label}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => removeGallery(i)}
                    className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full bg-black/55 text-white opacity-0 transition group-hover:opacity-100 max-sm:opacity-100"
                    aria-label="Remove photo"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {form.gallery.length < 12 && (
            <div className="rounded-xl border border-dashed border-line bg-card-2/40 p-3">
              <input
                className="input mb-2 text-[12px]"
                value={galleryLabel}
                onChange={(e) => setGalleryLabel(e.target.value)}
                placeholder="Optional caption (e.g. Venue hall, Lunch included)"
              />
              <PhotoSlot
                slot="event_gallery"
                url=""
                mode="card"
                onChange={(url) => {
                  if (!url) return;
                  setForm((f) => ({
                    ...f,
                    gallery: [
                      ...f.gallery,
                      { url, label: galleryLabel.trim() || undefined },
                    ].slice(0, 12),
                  }));
                  setGalleryLabel("");
                }}
              />
              <p className="mt-1.5 flex items-center gap-1 text-[11px] text-ink-3">
                <ImagePlus className="size-3" /> Add a photo — crop, then it joins the gallery
              </p>
            </div>
          )}
        </div>

        <PartnerEditor
          title="Sponsors"
          hint="Companies sponsoring this event — you manage the list"
          kind="sponsors"
          rows={form.sponsors}
          onAdd={() => addPartner("sponsors")}
          onChange={(i, p) => updatePartner("sponsors", i, p)}
          onRemove={(i) => removePartner("sponsors", i)}
          showTier
        />

        <PartnerEditor
          title="Partners"
          hint="Media, community or venue partners"
          kind="partners"
          rows={form.partners}
          onAdd={() => addPartner("partners")}
          onChange={(i, p) => updatePartner("partners", i, p)}
          onRemove={(i) => removePartner("partners", i)}
        />
      </div>
    </Modal>
  );
}

function PartnerEditor({
  title,
  hint,
  rows,
  onAdd,
  onChange,
  onRemove,
  showTier,
}: {
  title: string;
  hint: string;
  kind: "sponsors" | "partners";
  rows: EventOrgPartner[];
  onAdd: () => void;
  onChange: (idx: number, patch: Partial<EventOrgPartner>) => void;
  onRemove: (idx: number) => void;
  showTier?: boolean;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-[12px] font-bold text-ink-2">{title}</p>
          <p className="text-[11px] text-ink-3">{hint}</p>
        </div>
        <button type="button" onClick={onAdd} className={btn("soft", "sm")}>
          <ImagePlus className="size-3.5" /> Add
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-line px-3 py-4 text-center text-[12px] text-ink-3">
          No {title.toLowerCase()} yet — add your own (no fixed list).
        </p>
      ) : (
        <div className="space-y-2">
          {rows.map((row, i) => (
            <div
              key={i}
              className="grid gap-2 rounded-xl border border-line bg-card-2/40 p-3 sm:grid-cols-[1fr_1fr_auto]"
            >
              <input
                className="input text-[12px]"
                placeholder="Name"
                value={row.name}
                onChange={(e) => onChange(i, { name: e.target.value })}
              />
              {showTier ? (
                <select
                  className="input text-[12px]"
                  value={row.tier || "Gold"}
                  onChange={(e) => onChange(i, { tier: e.target.value })}
                >
                  {SPONSOR_TIERS.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  className="input text-[12px]"
                  placeholder="Role / blurb"
                  value={row.blurb || ""}
                  onChange={(e) => onChange(i, { blurb: e.target.value })}
                />
              )}
              <button
                type="button"
                className={btn("soft", "sm")}
                onClick={() => onRemove(i)}
                aria-label="Remove"
              >
                <Trash2 className="size-3.5 text-danger" />
              </button>
              <input
                className="input text-[12px] sm:col-span-2"
                placeholder="Short description (optional)"
                value={row.blurb || ""}
                onChange={(e) => onChange(i, { blurb: e.target.value })}
              />
              <input
                className="input text-[12px] sm:col-span-3"
                placeholder="Website (optional)"
                value={row.website || ""}
                onChange={(e) => onChange(i, { website: e.target.value })}
              />
              <div className="sm:col-span-3">
                <PhotoSlot
                  slot="event_logo"
                  url={row.logoUrl}
                  mode="card"
                  size={56}
                  onChange={(url) => onChange(i, { logoUrl: url ?? "" })}
                />
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
