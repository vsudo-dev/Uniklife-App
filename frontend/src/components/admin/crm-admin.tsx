"use client";

/**
 * CRM — a pipeline with leads in it.
 *
 * Replaces four columns that mapped over `[]` beneath KPIs hardcoded to "0",
 * two of which carried "+8%" and "+2%" trend arrows — fabricated movement on
 * numbers nothing had ever measured.
 *
 * Win rate is the one to be careful with: it is null, and shows "—", until at
 * least one lead has actually closed. A pipeline of ten open leads has an
 * unknown win rate, and printing "0%" would be the same invention this screen
 * exists to remove.
 */

import { useCallback, useEffect, useState } from "react";
import {
  BadgeCheck,
  Clock,
  Download,
  IndianRupee,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
  TrendingUp,
  Users,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { EmptyState } from "@/components/ui/empty-state";
import { confirmDialog } from "@/lib/confirm";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { downloadCsv } from "@/lib/admin-overview";
import { Kpi, Panel, Pill, SectionHead } from "./widgets";
import { useStaffAccess } from "./staff-access";
import {
  addActivity,
  crmStats,
  deleteLead,
  LEAD_STAGES,
  leadsCsv,
  listLeads,
  moveLead,
  saveLead,
  STAGE_LABEL,
  type CrmStats,
  type Lead,
  type LeadStage,
} from "@/lib/admin-crm";

/** The columns shown as a board. Won and lost are outcomes, not a queue. */
const BOARD: LeadStage[] = ["new", "qualified", "proposal", "won"];

function rupees(paise: number): string {
  if (!paise) return "₹0";
  const r = paise / 100;
  if (r >= 1e7) return `₹${(r / 1e7).toFixed(1)}Cr`;
  if (r >= 1e5) return `₹${(r / 1e5).toFixed(1)}L`;
  if (r >= 1000) return `₹${(r / 1000).toFixed(1)}k`;
  return `₹${r.toFixed(0)}`;
}

export function CrmAdmin() {
  const { can } = useStaffAccess();
  const mayWrite = can("crm.write");

  const [leads, setLeads] = useState<Lead[]>([]);
  const [stats, setStats] = useState<CrmStats | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState<Lead | "new" | null>(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const rows = await listLeads({ search });
      setLeads(rows);
      setStats(crmStats(rows));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load leads");
    } finally {
      setBusy(false);
    }
  }, [search]);

  useEffect(() => {
    void load();
  }, [load]);

  async function move(lead: Lead, stage: LeadStage) {
    try {
      await moveLead(lead.id, stage);
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not move the lead", "danger");
    }
  }

  async function remove(lead: Lead) {
    const ok = await confirmDialog({
      title: `Delete ${lead.name}?`,
      description: "The lead and its activity history go with it. This cannot be undone.",
      confirmLabel: "Delete lead",
      tone: "danger",
    });
    if (!ok) return;
    try {
      await deleteLead(lead.id);
      toast("Lead deleted", "success");
      await load();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not delete", "danger");
    }
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="CRM"
        sub="Leads, where each one has got to, and what is due"
        actions={
          <div className="flex flex-wrap gap-2">
            <button onClick={() => void load()} className={btn("soft", "sm")} disabled={busy}>
              <RefreshCw className={cn("size-3.5", busy && "animate-spin")} /> Refresh
            </button>
            <button
              onClick={() => downloadCsv(`crm-leads-${leads.length}.csv`, leadsCsv(leads))}
              className={btn("soft", "sm")}
              disabled={!leads.length}
            >
              <Download className="size-3.5" /> Export
            </button>
            {mayWrite && (
              <button onClick={() => setEditing("new")} className={btn("primary", "sm")}>
                <Plus className="size-3.5" /> New lead
              </button>
            )}
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Open leads" value={stats ? String(stats.openLeads) : "—"} icon={Users} tone="brand" />
        <Kpi label="Won" value={stats ? String(stats.won) : "—"} icon={BadgeCheck} tone="success" />
        <Kpi
          label="Win rate"
          value={stats?.winRate == null ? "—" : `${Math.round(stats.winRate * 100)}%`}
          icon={TrendingUp}
          tone="info"
        />
        <Kpi label="Follow-ups due" value={stats ? String(stats.followUpsDue) : "—"} icon={Clock} tone="warning" />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search name, company or email…"
          className="input h-9 w-full sm:w-72"
        />
        {stats && stats.pipelinePaise > 0 && (
          <Pill tone="info">
            <IndianRupee className="mr-0.5 inline size-3" />
            {rupees(stats.pipelinePaise)} in open pipeline
          </Pill>
        )}
      </div>

      {error ? (
        <EmptyState icon={Users} title="Could not load leads" description={error} />
      ) : busy ? (
        <div className="py-16 text-center text-sm text-ink-3">
          <Loader2 className="mx-auto mb-2 size-5 animate-spin" /> Loading leads…
        </div>
      ) : !leads.length ? (
        <EmptyState
          icon={Users}
          title="No leads yet"
          description={
            mayWrite
              ? "Add the first one, or import them from wherever they live today."
              : "Nothing in the pipeline."
          }
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-4">
          {BOARD.map((stage) => {
            const col = leads.filter((l) => l.stage === stage);
            return (
              <Panel key={stage} title={STAGE_LABEL[stage]} sub={`${col.length} lead(s)`}>
                <div className="space-y-2">
                  {!col.length && <p className="py-3 text-center text-[11px] text-ink-3">Empty</p>}
                  {col.map((l) => (
                    <div key={l.id} className="rounded-xl bg-card-2 p-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          onClick={() => setEditing(l)}
                          className="min-w-0 flex-1 text-left"
                        >
                          <p className="truncate text-[13px] font-semibold">{l.name}</p>
                          <p className="truncate text-[11px] text-ink-3">
                            {[l.company, l.city].filter(Boolean).join(" · ") || "—"}
                          </p>
                        </button>
                        {l.valuePaise > 0 && (
                          <span className="shrink-0 text-[11px] font-bold text-ink-2">
                            {rupees(l.valuePaise)}
                          </span>
                        )}
                      </div>
                      {mayWrite && (
                        <div className="mt-2 flex flex-wrap items-center gap-1">
                          <select
                            value={l.stage}
                            onChange={(e) => void move(l, e.target.value as LeadStage)}
                            className="input h-7 flex-1 text-[11px]"
                            aria-label={`Stage for ${l.name}`}
                          >
                            {LEAD_STAGES.map((sgt) => (
                              <option key={sgt} value={sgt}>{STAGE_LABEL[sgt]}</option>
                            ))}
                          </select>
                          <button
                            onClick={() => void remove(l)}
                            aria-label={`Delete ${l.name}`}
                            className={btn("soft", "sm")}
                          >
                            <Trash2 className="size-3 text-danger" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      {leads.some((l) => l.stage === "lost") && (
        <p className="text-[11px] text-ink-3">
          {leads.filter((l) => l.stage === "lost").length} lost lead(s) are not shown on the board — set a
          filter or export to see them.
        </p>
      )}

      {editing && (
        <LeadModal
          lead={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

function LeadModal({
  lead,
  onClose,
  onSaved,
}: {
  lead: Lead | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    name: lead?.name ?? "",
    company: lead?.company ?? "",
    email: lead?.email ?? "",
    phone: lead?.phone ?? "",
    city: lead?.city ?? "",
    source: lead?.source ?? "",
    stage: lead?.stage ?? ("new" as LeadStage),
    rupees: lead ? String(lead.valuePaise / 100) : "",
    notes: lead?.notes ?? "",
  });
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    if (!form.name.trim() || busy) return;
    setBusy(true);
    try {
      const value = Math.round(Number(form.rupees || 0) * 100);
      const saved = await saveLead({
        id: lead?.id,
        name: form.name,
        company: form.company,
        email: form.email,
        phone: form.phone,
        city: form.city,
        source: form.source,
        stage: form.stage,
        valuePaise: Number.isFinite(value) && value > 0 ? value : 0,
        notes: form.notes,
      });
      if (note.trim()) await addActivity(saved.id, "note", note);
      toast(lead ? "Lead updated" : "Lead added", "success");
      onSaved();
    } catch (e) {
      toast(e instanceof Error ? e.message : "Could not save", "danger");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title={lead ? `Edit ${lead.name}` : "New lead"} size="lg">
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name">
            <input value={form.name} onChange={(e) => set("name", e.target.value)} className="input h-10 w-full" />
          </Field>
          <Field label="Business">
            <input value={form.company} onChange={(e) => set("company", e.target.value)} className="input h-10 w-full" />
          </Field>
          <Field label="Email">
            <input value={form.email} onChange={(e) => set("email", e.target.value)} className="input h-10 w-full" />
          </Field>
          <Field label="Phone">
            <input value={form.phone} onChange={(e) => set("phone", e.target.value)} className="input h-10 w-full" />
          </Field>
          <Field label="City">
            <input value={form.city} onChange={(e) => set("city", e.target.value)} className="input h-10 w-full" />
          </Field>
          <Field label="Where they came from">
            <input
              value={form.source}
              onChange={(e) => set("source", e.target.value)}
              placeholder="Event, referral, walk-in…"
              className="input h-10 w-full"
            />
          </Field>
          <Field label="Stage">
            <select
              value={form.stage}
              onChange={(e) => set("stage", e.target.value)}
              className="input h-10 w-full"
            >
              {LEAD_STAGES.map((s) => (
                <option key={s} value={s}>{STAGE_LABEL[s]}</option>
              ))}
            </select>
          </Field>
          <Field label="Value (₹)" hint="What this is worth if it closes. Optional.">
            <input
              value={form.rupees}
              onChange={(e) => set("rupees", e.target.value.replace(/[^\d.]/g, ""))}
              inputMode="decimal"
              className="input h-10 w-full"
            />
          </Field>
        </div>
        <Field label="Notes">
          <textarea value={form.notes} onChange={(e) => set("notes", e.target.value)} rows={3} className="input w-full" />
        </Field>
        <Field label="Log an activity" hint="Added to the lead's history. Optional.">
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Called — asked to follow up next week"
            className="input h-10 w-full"
          />
        </Field>
        <div className="flex justify-end gap-2">
          <button onClick={onClose} className={btn("soft", "sm")}>Cancel</button>
          <button onClick={() => void save()} className={btn("primary", "sm")} disabled={busy || !form.name.trim()}>
            {busy && <Loader2 className="size-3.5 animate-spin" />} {lead ? "Save" : "Add lead"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
