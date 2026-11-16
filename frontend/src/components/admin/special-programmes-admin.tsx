"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, Download, Loader2, Plus, RefreshCw, Search, Upload } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { confirmDialog } from "@/lib/confirm";
import { parseCsv, toCsv } from "@/lib/csv";
import { downloadCsv } from "@/lib/admin-overview";
import { useUrlParam, writeUrlParam } from "@/lib/url-state";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { istDay, monthsLabel } from "@/lib/admin-membership";
import {
  addGroupMembers,
  deleteAccessGroup,
  fetchAccessGroups,
  fetchGroupMembers,
  GROUP_IMPORT_FIELDS,
  guessGroupMapping,
  importGroupMembers,
  removeGroupMembers,
  saveAccessGroup,
  setGroupValidity,
  type AccessGroup,
  type AccessGroupMember,
  type GroupDate,
  type ImportResult,
  type ImportRow,
  type ImportStatus,
} from "@/lib/special-programmes";
import { Kpi, Pill, Table } from "./widgets";

const n = (v: number | undefined) => (v === undefined ? "…" : v.toLocaleString("en-IN"));

/** "Ends in 12 days" / "Expired" / "No limit" chip for one member's end date. */
export function ValidityChip({ iso }: { iso: string | null }) {
  if (!iso) return <Pill tone="muted">No limit</Pill>;
  const ms = new Date(iso).getTime() - Date.now();
  if (ms < 0) return <Pill tone="danger">Expired {istDay(iso)}</Pill>;
  const days = Math.ceil(ms / 864e5);
  return <Pill tone={days <= 30 ? "warning" : "success"}>{days <= 60 ? `Ends in ${days} day${days === 1 ? "" : "s"}` : `Till ${istDay(iso)}`}</Pill>;
}

/** People → Special programmes. Groups of hand-picked members, each with their own end date,
    that a course can be limited to. The selected programme is in the URL (?programme=<id>). */
export function SpecialProgrammesAdmin() {
  const [groups, setGroups] = useState<AccessGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState<string | null>(null);
  const [modal, setModal] = useState<AccessGroup | "new" | null>(null);

  useUrlParam("programme", (v) => setOpenId(v));
  const selectProgramme = (id: string | null) => {
    setOpenId(id);
    writeUrlParam("programme", id);
  };

  const load = useCallback(async () => {
    setLoading(true);
    const r = await fetchAccessGroups();
    if (r.error) toast(r.error, "danger");
    setGroups(r.groups);
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const open = groups.find((g) => g.id === openId) ?? null;

  async function remove(g: AccessGroup) {
    const ok = await confirmDialog({
      title: `Delete ${g.name}?`,
      description: "A programme with members or courses cannot be deleted — deactivate it instead.",
      confirmLabel: "Delete programme",
      tone: "danger",
    });
    if (!ok) return;
    const r = await deleteAccessGroup(g.id);
    if (r.error) return toast(r.error, "danger");
    toast(`${g.name} deleted`, "success");
    void load();
  }

  const totals = useMemo(
    () => ({
      members: groups.reduce((a, g) => a + g.members, 0),
      expired: groups.reduce((a, g) => a + g.expired, 0),
      soon: groups.reduce((a, g) => a + g.expiring30d, 0),
    }),
    [groups],
  );

  return (
    <div className="space-y-5">
      {open ? (
        <ProgrammeDetail group={open} onBack={() => selectProgramme(null)} onEdit={() => setModal(open)} onChanged={() => void load()} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-extrabold tracking-tight text-ink">Special programmes</h2>
              <p className="mt-0.5 max-w-2xl text-xs text-ink-3">
                Courses for selected people only. Add people to a programme with their own <b>valid till</b> date, then pick the programme in a
                course&apos;s settings. Nobody else sees that course. A programme&apos;s end date ends only its own courses — a member&apos;s batch and
                other LMS access are untouched.
              </p>
            </div>
            <div className="flex gap-2">
              <button type="button" onClick={() => void load()} className={cn(btn("soft", "sm"), "h-9")} disabled={loading}>
                <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> Refresh
              </button>
              <button type="button" onClick={() => setModal("new")} className={cn(btn("primary", "sm"), "h-9 font-bold")}>
                <Plus className="size-3.5" /> New programme
              </button>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi label="Programmes" value={n(groups.length)} tone="brand" />
            <Kpi label="Places (all programmes)" value={n(totals.members)} tone="info" />
            <Kpi label="Ending in 30 days" value={n(totals.soon)} tone={totals.soon > 0 ? "warning" : "success"} />
            <Kpi label="Ended" value={n(totals.expired)} tone={totals.expired > 0 ? "danger" : "success"} />
          </div>

          {loading && groups.length === 0 ? (
            <div className="card flex justify-center py-10">
              <Loader2 className="size-6 animate-spin text-brand" />
            </div>
          ) : groups.length === 0 ? (
            <div className="card p-8 text-center text-xs text-ink-3">No special programmes yet. Create one, add people, then choose it in a course.</div>
          ) : (
            <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-soft">
              <Table head={["Programme", "Members", "Active", "Ending ≤30d", "Courses", "Status", ""]}>
                {groups.map((g) => (
                  <tr key={g.id} className="cursor-pointer hover:bg-card-2" onClick={() => selectProgramme(g.id)}>
                    <td className="px-4 py-2.5">
                      <span className="text-[13px] font-bold text-ink">{g.name}</span>
                      <span className="block text-[11px] text-ink-3">
                        New members: {g.defaultValidUntil ? `till ${istDay(`${g.defaultValidUntil}T12:00:00+05:30`)}` : g.defaultValidMonths ? monthsLabel(g.defaultValidMonths) : "no limit"}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-xs font-bold text-ink">{n(g.members)}</td>
                    <td className="px-3 py-2.5 text-xs font-bold text-ink">{n(g.activeMembers)}</td>
                    <td className={cn("px-3 py-2.5 text-xs font-bold", g.expiring30d > 0 ? "text-warning" : "text-ink-3")}>{n(g.expiring30d)}</td>
                    <td className="px-3 py-2.5 text-xs text-ink-2">
                      {g.courses.length ? g.courses.map((c) => c.title).join(", ") : <span className="text-ink-3">None yet</span>}
                    </td>
                    <td className="px-3 py-2.5">
                      <Pill tone={g.active ? "success" : "muted"}>{g.active ? "Active" : "Inactive"}</Pill>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                      <button type="button" className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px]")} onClick={() => setModal(g)}>
                        Edit
                      </button>{" "}
                      <button type="button" className={cn(btn("ghost", "sm"), "h-7 px-2 text-[11px] text-danger")} onClick={() => void remove(g)}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </Table>
            </div>
          )}
        </>
      )}

      {modal && (
        <GroupModal
          group={modal === "new" ? null : modal}
          onClose={() => setModal(null)}
          onSaved={(id) => {
            setModal(null);
            void load();
            if (modal === "new" && id) selectProgramme(id);
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------- create / edit */

function GroupModal({ group, onClose, onSaved }: { group: AccessGroup | null; onClose: () => void; onSaved: (id?: string) => void }) {
  const [name, setName] = useState(group?.name ?? "");
  const [description, setDescription] = useState(group?.description ?? "");
  const [until, setUntil] = useState(group?.defaultValidUntil ?? "");
  const [months, setMonths] = useState(group?.defaultValidMonths ? String(group.defaultValidMonths) : "");
  const [active, setActive] = useState(group?.active ?? true);
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return toast("Give the programme a name", "danger");
    setSaving(true);
    const r = await saveAccessGroup(group?.id ?? null, {
      name: name.trim(),
      description: description.trim(),
      defaultValidUntil: until,
      defaultValidMonths: months.trim() || null,
      active,
    });
    setSaving(false);
    if (r.error) return toast(r.error, "danger");
    toast(group ? `${name.trim()} saved` : `${name.trim()} created`, "success");
    onSaved(r.id);
  }

  return (
    <Modal open onClose={onClose} title={group ? `Edit ${group.name}` : "New special programme"} sub="Only its members will see the courses you limit to it" size="md">
      <form onSubmit={submit} className="space-y-3.5">
        <Field label="Name *">
          <input className="input w-full font-bold" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Mentor Circle 2027" autoFocus required />
        </Field>
        <Field label="Description (optional)">
          <input className="input w-full" value={description} onChange={(e) => setDescription(e.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Default valid till (new members)">
            <input type="date" className="input w-full" value={until} onChange={(e) => setUntil(e.target.value)} />
          </Field>
          <Field label="Or default months from the day added">
            <input type="number" min={1} max={120} className="input w-full" value={months} onChange={(e) => setMonths(e.target.value)} placeholder="blank = no limit" />
          </Field>
        </div>
        <p className="text-[11px] text-ink-3">
          Used only when someone is added without a date. A fixed date wins over months. Changing it never moves the dates members already have.
        </p>
        <label className="flex items-center gap-2 text-xs text-ink-2">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active — an inactive programme gives nobody access
        </label>
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <button type="button" onClick={onClose} className={btn("ghost", "md")}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={cn(btn("primary", "md"), "font-bold")}>
            {saving && <Loader2 className="size-4 animate-spin" />} Save
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------------- date picker */

type DateMode = "default" | "date" | "months" | "clear";

/** The one date control used everywhere: programme default (or keep, for existing members), a
    date, N months, or no limit. */
export function GroupDateInput({ value, onChange, keepLabel }: { value: { mode: DateMode; date: string; months: string }; onChange: (v: { mode: DateMode; date: string; months: string }) => void; keepLabel: string }) {
  return (
    <div className="space-y-2">
      <select className="input w-full" value={value.mode} onChange={(e) => onChange({ ...value, mode: e.target.value as DateMode })}>
        <option value="default">{keepLabel}</option>
        <option value="date">Valid till a date…</option>
        <option value="months">For a number of months from today…</option>
        <option value="clear">No end date</option>
      </select>
      {value.mode === "date" && <input type="date" className="input w-full" value={value.date} onChange={(e) => onChange({ ...value, date: e.target.value })} />}
      {value.mode === "months" && (
        <input type="number" min={1} max={120} className="input w-full" value={value.months} onChange={(e) => onChange({ ...value, months: e.target.value })} placeholder="e.g. 6" />
      )}
    </div>
  );
}

export function toGroupDate(v: { mode: DateMode; date: string; months: string }): GroupDate | { error: string } {
  if (v.mode === "date") return v.date ? { validUntil: v.date } : { error: "Pick the date" };
  if (v.mode === "months") {
    const m = Number(v.months);
    return Number.isInteger(m) && m >= 1 && m <= 120 ? { validityMonths: m } : { error: "Months must be a whole number from 1 to 120" };
  }
  if (v.mode === "clear") return { clearValidity: true };
  return {};
}
const emptyDate = { mode: "default" as DateMode, date: "", months: "" };

/* ------------------------------------------------------------------------- detail */

function ProgrammeDetail({ group, onBack, onEdit, onChanged }: { group: AccessGroup; onBack: () => void; onEdit: () => void; onChanged: () => void }) {
  const [members, setMembers] = useState<AccessGroupMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState(false);
  const [importing, setImporting] = useState(false);
  const [dateFor, setDateFor] = useState<string[] | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const r = await fetchGroupMembers(group.id);
    if (r.error) toast(r.error, "danger");
    setMembers(r.members);
    setSel(new Set());
    setLoading(false);
  }, [group.id]);
  useEffect(() => {
    void load();
  }, [load]);

  const shown = useMemo(() => {
    const k = q.trim().toLowerCase();
    if (!k) return members;
    return members.filter((m) => [m.name, m.email, m.phone].some((x) => (x ?? "").toLowerCase().includes(k)));
  }, [members, q]);

  async function remove(ids: string[]) {
    const ok = await confirmDialog({
      title: `Remove ${ids.length} member${ids.length === 1 ? "" : "s"} from ${group.name}?`,
      description: "They lose access to this programme's courses straight away. Their other courses, batch and membership are not touched.",
      confirmLabel: "Remove",
      tone: "danger",
    });
    if (!ok) return;
    const r = await removeGroupMembers(group.id, ids);
    if (r.error) return toast(r.error, "danger");
    toast(`${r.removed ?? 0} removed`, "success");
    void load();
    onChanged();
  }

  const allShownSelected = shown.length > 0 && shown.every((m) => sel.has(m.userId));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button type="button" onClick={onBack} className="mb-1 inline-flex items-center gap-1 text-[11px] font-semibold text-ink-3 hover:text-ink">
            <ArrowLeft className="size-3" /> All programmes
          </button>
          <h2 className="text-xl font-extrabold tracking-tight text-ink">
            {group.name} {!group.active && <Pill tone="muted">Inactive</Pill>}
          </h2>
          <p className="mt-0.5 text-xs text-ink-3">
            {group.courses.length ? <>Courses: {group.courses.map((c) => c.title).join(", ")}</> : "No course is limited to this programme yet — pick it in a course's settings."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onEdit} className={cn(btn("soft", "sm"), "h-9")}>
            Edit programme
          </button>
          <button type="button" onClick={() => setImporting(true)} className={cn(btn("soft", "sm"), "h-9")}>
            <Upload className="size-3.5" /> Import CSV
          </button>
          <button type="button" onClick={() => setAdding(true)} className={cn(btn("primary", "sm"), "h-9 font-bold")}>
            <Plus className="size-3.5" /> Add members
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Members" value={n(members.length)} tone="brand" />
        <Kpi label="Active" value={n(members.filter((m) => !m.validUntil || new Date(m.validUntil).getTime() >= Date.now()).length)} tone="success" />
        <Kpi label="Ending in 30 days" value={n(group.expiring30d)} tone={group.expiring30d > 0 ? "warning" : "success"} />
        <Kpi label="Ended" value={n(group.expired)} tone={group.expired > 0 ? "danger" : "success"} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-3" />
          <input className="input w-full pl-8" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email or mobile" />
        </div>
        {sel.size > 0 && (
          <>
            <span className="text-xs font-bold text-brand">{sel.size} selected</span>
            <button type="button" className={cn(btn("soft", "sm"), "h-8 text-xs")} onClick={() => setDateFor([...sel])}>
              Change valid till
            </button>
            <button type="button" className={cn(btn("ghost", "sm"), "h-8 text-xs text-danger")} onClick={() => void remove([...sel])}>
              Remove
            </button>
          </>
        )}
      </div>

      {loading && members.length === 0 ? (
        <div className="card flex justify-center py-10">
          <Loader2 className="size-6 animate-spin text-brand" />
        </div>
      ) : shown.length === 0 ? (
        <div className="card p-8 text-center text-xs text-ink-3">{members.length ? "No one matches that search." : "No members yet. Add people or import a CSV."}</div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-soft">
          <Table
            head={[
              <input
                key="all"
                type="checkbox"
                aria-label="Select all shown"
                checked={allShownSelected}
                onChange={() => setSel(allShownSelected ? new Set() : new Set(shown.map((m) => m.userId)))}
              />,
              "Member",
              "Valid till",
              "Added",
              "",
            ]}
          >
            {shown.map((m) => (
              <tr key={m.userId}>
                <td className="px-4 py-2.5">
                  <input
                    type="checkbox"
                    aria-label={`Select ${m.name ?? m.email ?? ""}`}
                    checked={sel.has(m.userId)}
                    onChange={() => {
                      const s = new Set(sel);
                      if (s.has(m.userId)) s.delete(m.userId);
                      else s.add(m.userId);
                      setSel(s);
                    }}
                  />
                </td>
                <td className="px-3 py-2.5">
                  <a href={`/admin/people?section=members&q=${encodeURIComponent(m.email ?? m.name ?? "")}`} className="text-[13px] font-bold text-ink hover:underline">
                    {m.name || "—"}
                  </a>
                  <span className="block text-[11px] text-ink-3">{[m.email, m.phone].filter(Boolean).join(" · ")}</span>
                </td>
                <td className="px-3 py-2.5">
                  <ValidityChip iso={m.validUntil} />
                </td>
                <td className="px-3 py-2.5 text-[11px] text-ink-3">
                  {m.addedAt ? istDay(m.addedAt) : "—"} · {m.source}
                  {m.addedByName ? ` · ${m.addedByName}` : ""}
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right">
                  <button type="button" className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px]")} onClick={() => setDateFor([m.userId])}>
                    Edit date
                  </button>{" "}
                  <button type="button" className={cn(btn("ghost", "sm"), "h-7 px-2 text-[11px] text-danger")} onClick={() => void remove([m.userId])}>
                    Remove
                  </button>
                </td>
              </tr>
            ))}
          </Table>
        </div>
      )}

      {adding && (
        <AddMembersModal
          group={group}
          existing={new Set(members.map((m) => m.userId))}
          onClose={() => setAdding(false)}
          onDone={() => {
            setAdding(false);
            void load();
            onChanged();
          }}
        />
      )}
      {importing && (
        <ImportModal
          group={group}
          onClose={() => setImporting(false)}
          onDone={() => {
            void load();
            onChanged();
          }}
        />
      )}
      {dateFor && (
        <EditDateModal
          group={group}
          ids={dateFor}
          onClose={() => setDateFor(null)}
          onDone={() => {
            setDateFor(null);
            void load();
            onChanged();
          }}
        />
      )}
    </div>
  );
}

function EditDateModal({ group, ids, onClose, onDone }: { group: AccessGroup; ids: string[]; onClose: () => void; onDone: () => void }) {
  const [date, setDate] = useState({ ...emptyDate, mode: "date" as DateMode });
  const [busy, setBusy] = useState(false);
  async function save() {
    const d = toGroupDate(date);
    if ("error" in d) return toast(d.error, "danger");
    setBusy(true);
    const r = await setGroupValidity(group.id, ids, d);
    setBusy(false);
    if (r.error) return toast(r.error, "danger");
    toast(`${r.updated ?? 0} date${r.updated === 1 ? "" : "s"} changed`, "success");
    onDone();
  }
  return (
    <Modal open onClose={onClose} title={`Valid till — ${ids.length} member${ids.length === 1 ? "" : "s"}`} sub={group.name} size="sm">
      <div className="space-y-3">
        <GroupDateInput value={date} onChange={setDate} keepLabel="Keep their current dates" />
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <button type="button" onClick={onClose} className={btn("ghost", "md")}>
            Cancel
          </button>
          <button type="button" disabled={busy || date.mode === "default"} onClick={() => void save()} className={cn(btn("primary", "md"), "font-bold")}>
            {busy && <Loader2 className="size-4 animate-spin" />} Save
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------------- add by search */

type Hit = { id: string; name: string | null; email: string | null; phone: string | null };

function AddMembersModal({ group, existing, onClose, onDone }: { group: AccessGroup; existing: Set<string>; onClose: () => void; onDone: () => void }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [picked, setPicked] = useState<Map<string, Hit>>(new Map());
  const [date, setDate] = useState(emptyDate);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const k = q.trim();
    if (k.length < 2) {
      setHits([]);
      return;
    }
    const t = setTimeout(async () => {
      const { supabase } = await import("@/lib/supabase/client");
      if (!supabase) return;
      const safe = k.replace(/[%,()*]/g, " ").trim();
      const digits = safe.replace(/\D/g, "");
      const ors = [`name.ilike.%${safe}%`, `email.ilike.%${safe}%`];
      if (digits.length >= 4) ors.push(`phone.ilike.%${digits.slice(-10)}%`);
      const { data } = await supabase.from("profiles").select("id, name, email, phone").or(ors.join(",")).limit(20);
      setHits(((data ?? []) as Hit[]).map((h) => ({ id: String(h.id), name: h.name, email: h.email, phone: h.phone })));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  async function save() {
    if (!picked.size) return toast("Pick at least one member", "danger");
    const d = toGroupDate(date);
    if ("error" in d) return toast(d.error, "danger");
    setBusy(true);
    const r = await addGroupMembers(group.id, [...picked.keys()], d);
    setBusy(false);
    if (r.error) return toast(r.error, "danger");
    toast(`${r.added ?? 0} added${r.updated ? `, ${r.updated} date${r.updated === 1 ? "" : "s"} changed` : ""}`, "success");
    onDone();
  }

  return (
    <Modal open onClose={onClose} title={`Add members to ${group.name}`} sub="Search existing members by name, email or mobile" size="md">
      <div className="space-y-3">
        <input className="input w-full" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type at least 2 characters" autoFocus />
        {hits.length > 0 && (
          <ul className="max-h-56 divide-y divide-line overflow-y-auto rounded-xl border border-line">
            {hits.map((h) => {
              const on = picked.has(h.id);
              const inAlready = existing.has(h.id);
              return (
                <li key={h.id}>
                  <button
                    type="button"
                    className={cn("flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs hover:bg-card-2", on && "bg-brand/5")}
                    onClick={() => {
                      const m = new Map(picked);
                      if (on) m.delete(h.id);
                      else m.set(h.id, h);
                      setPicked(m);
                    }}
                  >
                    <span>
                      <b className="text-ink">{h.name || "—"}</b>
                      <span className="block text-[11px] text-ink-3">{[h.email, h.phone].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="text-[11px] font-semibold text-ink-3">{on ? "Selected" : inAlready ? "Already in — date can change" : "Add"}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {picked.size > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {[...picked.values()].map((h) => (
              <span key={h.id} className="rounded-full bg-brand/10 px-2 py-0.5 text-[11px] font-semibold text-brand">
                {h.name || h.email}
              </span>
            ))}
          </div>
        )}
        <Field label="Valid till">
          <GroupDateInput value={date} onChange={setDate} keepLabel="Programme default (people already in keep their date)" />
        </Field>
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <button type="button" onClick={onClose} className={btn("ghost", "md")}>
            Cancel
          </button>
          <button type="button" disabled={busy || picked.size === 0} onClick={() => void save()} className={cn(btn("primary", "md"), "font-bold")}>
            {busy && <Loader2 className="size-4 animate-spin" />} Add {picked.size || ""}
          </button>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------------- CSV import */

const STATUS_LABEL: Record<ImportStatus, string> = {
  add: "Will be added",
  already: "Already in",
  not_found: "Not found",
  conflict: "Conflict",
  invalid: "Invalid",
  duplicate: "Duplicate row",
};
const STATUS_TONE: Record<ImportStatus, "success" | "info" | "warning" | "danger" | "muted"> = {
  add: "success",
  already: "info",
  not_found: "warning",
  conflict: "danger",
  invalid: "danger",
  duplicate: "muted",
};

function ImportModal({ group, onClose, onDone }: { group: AccessGroup; onClose: () => void; onDone: () => void }) {
  const [header, setHeader] = useState<string[]>([]);
  const [rows, setRows] = useState<string[][]>([]);
  const [map, setMap] = useState<Record<keyof ImportRow, number> | null>(null);
  const [createGroups, setCreateGroups] = useState(false);
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [filter, setFilter] = useState<ImportStatus | "all">("all");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<ImportResult | null>(null);

  async function onFile(f: File | undefined) {
    if (!f) return;
    const t = parseCsv(await f.text());
    setHeader(t.header);
    setRows(t.rows);
    setMap(guessGroupMapping(t.header));
    setPreview(null);
    setDone(null);
  }

  const payload = (): ImportRow[] =>
    rows.map((r) => {
      const o: ImportRow = {};
      for (const f of GROUP_IMPORT_FIELDS) {
        const i = map?.[f.key] ?? -1;
        if (i >= 0) o[f.key] = (r[i] ?? "").trim();
      }
      return o;
    });

  async function run(dryRun: boolean) {
    if (!map) return;
    if (map.email < 0 && map.phone < 0) return toast("Map an Email or a Mobile column", "danger");
    setBusy(true);
    const r = await importGroupMembers(payload(), { groupId: group.id, dryRun, createGroups });
    setBusy(false);
    if (r.error || !r.data) return toast(r.error ?? "Import failed", "danger");
    if (dryRun) {
      setPreview(r.data);
      setFilter("all");
    } else {
      setDone(r.data);
      toast(`${r.data.added ?? 0} added, ${r.data.updated ?? 0} dates changed`, "success");
      onDone();
    }
  }

  const result = done ?? preview;
  const list = (result?.rows ?? []).filter((o) => filter === "all" || o.status === filter);

  /* Headers are the importer's own aliases, so guessGroupMapping maps every
     column without touching the selects. Example rows show both match keys,
     a dated and an undated row, and the optional programme column. */
  function downloadTemplate() {
    downloadCsv(
      "special-programme-import-template.csv",
      toCsv(
        ["email", "mobile", "name", "valid till", "programme"],
        [
          ["member@example.com", "9876543210", "Example Member", "2027-03-31", group.name],
          ["", "+91 98765 43211", "Mobile Only Member", "", group.name],
        ],
      ),
    );
  }

  function downloadNotFound() {
    const nf = (result?.rows ?? []).filter((o) => o.status === "not_found" || o.status === "conflict" || o.status === "invalid");
    downloadCsv(
      `${group.name.replace(/[^a-z0-9]+/gi, "-")}-not-added.csv`,
      toCsv(["row", "email", "mobile", "name", "programme", "status", "reason"], nf.map((o) => [o.row, o.email, o.phone, o.name, o.group, STATUS_LABEL[o.status], o.reason ?? ""])),
    );
  }

  return (
    <Modal open onClose={onClose} title={`Import into ${group.name}`} sub="Matches existing members by email, then mobile. Never creates accounts." size="lg">
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <input type="file" accept=".csv,text/csv,.tsv,.txt" onChange={(e) => void onFile(e.target.files?.[0])} className="text-xs" />
          <button type="button" onClick={downloadTemplate} className={btn("ghost", "sm")}>
            <Download className="size-3.5" /> Download template
          </button>
        </div>
        <p className="text-[11px] text-ink-3">
          Columns: <b>email</b> and/or <b>mobile</b> (required), <b>name</b> (shown only to check), <b>valid till</b> (2027-03-31, 31/03/2027, 31-03-2027 or 31 Mar
          2027), and optionally <b>programme</b> to put rows into other programmes. A blank valid-till gives new members the programme default and keeps an
          existing member&apos;s date.
        </p>

        {map && !done && (
          <div className="grid gap-2 sm:grid-cols-3">
            {GROUP_IMPORT_FIELDS.map((f) => (
              <Field key={f.key} label={f.label}>
                <select className="input w-full" value={map[f.key]} onChange={(e) => { setMap({ ...map, [f.key]: Number(e.target.value) }); setPreview(null); }}>
                  <option value={-1}>— not in file —</option>
                  {header.map((h, i) => (
                    <option key={i} value={i}>
                      {h || `Column ${i + 1}`}
                    </option>
                  ))}
                </select>
              </Field>
            ))}
          </div>
        )}
        {map && map.group >= 0 && !done && (
          <label className="flex items-center gap-2 text-xs text-ink-2">
            <input type="checkbox" checked={createGroups} onChange={(e) => { setCreateGroups(e.target.checked); setPreview(null); }} /> Create programmes that do not exist yet
          </label>
        )}

        {result && (
          <div className="space-y-2">
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => setFilter("all")} className={cn("rounded-full border px-2.5 py-1 text-[11px] font-semibold", filter === "all" ? "border-brand text-brand" : "border-line text-ink-2")}>
                All {result.rows.length}
              </button>
              {(Object.keys(STATUS_LABEL) as ImportStatus[]).map((s) =>
                result.counts[s] ? (
                  <button key={s} type="button" onClick={() => setFilter(s)} className={cn("rounded-full border px-2.5 py-1 text-[11px] font-semibold", filter === s ? "border-brand text-brand" : "border-line text-ink-2")}>
                    {STATUS_LABEL[s]} {result.counts[s]}
                  </button>
                ) : null,
              )}
            </div>
            {result.counts.date_changes > 0 && <p className="text-[11px] text-ink-2">{result.counts.date_changes} member(s) already in will get a new valid-till date.</p>}
            {(result.new_groups?.length ?? 0) > 0 && !done && <p className="text-[11px] text-ink-2">New programmes to create: {result.new_groups!.join(", ")}</p>}
            {done && <p className="text-xs font-bold text-success">Done: {done.added ?? 0} added, {done.updated ?? 0} dates changed{done.created_groups?.length ? `, created ${done.created_groups.join(", ")}` : ""}.</p>}
            <div className="max-h-72 overflow-y-auto rounded-xl border border-line">
              <table className="w-full text-left text-[11px]">
                <thead className="sticky top-0 bg-card-2 text-ink-3">
                  <tr>
                    <th className="px-2 py-1.5">Row</th>
                    <th className="px-2 py-1.5">In file</th>
                    <th className="px-2 py-1.5">Matched</th>
                    <th className="px-2 py-1.5">Valid till</th>
                    <th className="px-2 py-1.5">Result</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {list.slice(0, 500).map((o) => (
                    <tr key={o.row}>
                      <td className="px-2 py-1.5 font-mono text-ink-3">{o.row}</td>
                      <td className="px-2 py-1.5">
                        <b className="text-ink">{o.name || "—"}</b>
                        <span className="block text-ink-3">{[o.email, o.phone].filter(Boolean).join(" · ")}</span>
                        {o.group && o.group !== group.name && <span className="block text-ink-3">→ {o.group}{o.new_group ? " (new)" : ""}</span>}
                      </td>
                      <td className="px-2 py-1.5 text-ink-2">{o.matched_name ? `${o.matched_name} (${o.matched_by})` : "—"}</td>
                      <td className="px-2 py-1.5 text-ink-2">
                        {o.status === "already"
                          ? o.date_change
                            ? `${o.current_valid_until ? istDay(o.current_valid_until) : "No limit"} → ${istDay(o.valid_until ?? null)}`
                            : `Keeps ${o.current_valid_until ? istDay(o.current_valid_until) : "no limit"}`
                          : o.valid_until
                            ? istDay(o.valid_until)
                            : o.status === "add"
                              ? "Programme default"
                              : "—"}
                      </td>
                      <td className="px-2 py-1.5">
                        <Pill tone={STATUS_TONE[o.status]}>{STATUS_LABEL[o.status]}</Pill>
                        {o.reason && <span className="block text-ink-3">{o.reason}</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {list.length > 500 && <p className="p-2 text-[11px] text-ink-3">Showing the first 500 of {list.length}.</p>}
            </div>
          </div>
        )}

        <div className="flex flex-wrap justify-between gap-2 border-t border-line pt-3">
          <div>
            {result && result.counts.not_found + result.counts.conflict + result.counts.invalid > 0 && (
              <button type="button" onClick={downloadNotFound} className={cn(btn("soft", "md"), "text-xs")}>
                <Download className="size-3.5" /> Download rows not added
              </button>
            )}
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className={btn("ghost", "md")}>
              {done ? "Close" : "Cancel"}
            </button>
            {!done && (
              <button type="button" disabled={busy || !rows.length} onClick={() => void run(true)} className={btn("soft", "md")}>
                {busy && !preview && <Loader2 className="size-4 animate-spin" />} Preview
              </button>
            )}
            {!done && preview && (
              <button
                type="button"
                disabled={busy || preview.counts.add + preview.counts.date_changes === 0}
                onClick={() => void run(false)}
                className={cn(btn("primary", "md"), "font-bold")}
              >
                {busy && <Loader2 className="size-4 animate-spin" />} Confirm: add {preview.counts.add}
                {preview.counts.date_changes ? `, change ${preview.counts.date_changes} dates` : ""}
              </button>
            )}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ------------------------------------------------------------------------- from the Users screen */

/** Users screen → bulk bar → "Add to special programme…". Works for "select all N matching". */
export function AddToProgrammeModal({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const [groups, setGroups] = useState<AccessGroup[]>([]);
  const [groupId, setGroupId] = useState("");
  const [date, setDate] = useState(emptyDate);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<[number, number] | null>(null);

  useEffect(() => {
    void fetchAccessGroups().then((r) => setGroups(r.groups.filter((g) => g.active)));
  }, []);

  async function save() {
    if (!groupId) return toast("Pick a programme", "danger");
    const d = toGroupDate(date);
    if ("error" in d) return toast(d.error, "danger");
    setBusy(true);
    let added = 0;
    let updated = 0;
    for (let i = 0; i < ids.length; i += 5000) {
      const r = await addGroupMembers(groupId, ids.slice(i, i + 5000), d, "bulk");
      if (r.error) {
        setBusy(false);
        return toast(i > 0 ? `${r.error} — ${i.toLocaleString("en-IN")} were processed before it stopped. It is safe to run it again.` : r.error, "danger");
      }
      added += r.added ?? 0;
      updated += r.updated ?? 0;
      setProgress([Math.min(i + 5000, ids.length), ids.length]);
    }
    setBusy(false);
    toast(`${added.toLocaleString("en-IN")} added${updated ? `, ${updated} dates changed` : ""}`, "success");
    onDone();
  }

  return (
    <Modal open onClose={onClose} title="Add to special programme" sub={`${ids.length.toLocaleString("en-IN")} selected member${ids.length === 1 ? "" : "s"}`} size="sm">
      <div className="space-y-3">
        <Field label="Programme">
          <select className="input w-full" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">Choose…</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name} ({g.members.toLocaleString("en-IN")})
              </option>
            ))}
          </select>
        </Field>
        {groups.length === 0 && <p className="text-[11px] text-ink-3">No programmes yet — create one under People → Special programmes.</p>}
        <Field label="Valid till">
          <GroupDateInput value={date} onChange={setDate} keepLabel="Programme default (people already in keep their date)" />
        </Field>
        <p className="text-[11px] text-ink-3">Their batch, membership and other LMS access are not changed.</p>
        {progress && (
          <p className="text-[11px] text-ink-2">
            {progress[0].toLocaleString("en-IN")} of {progress[1].toLocaleString("en-IN")}…
          </p>
        )}
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <button type="button" onClick={onClose} className={btn("ghost", "md")}>
            Cancel
          </button>
          <button type="button" disabled={busy || !groupId} onClick={() => void save()} className={cn(btn("primary", "md"), "font-bold")}>
            {busy && <Loader2 className="size-4 animate-spin" />} Add
          </button>
        </div>
      </div>
    </Modal>
  );
}
