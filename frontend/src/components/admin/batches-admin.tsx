"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, Plus, RefreshCw, Users } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { confirmDialog } from "@/lib/confirm";
import { useUrlParam, writeUrlParam } from "@/lib/url-state";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  deleteBatch,
  deleteTier,
  describeBatchRules,
  fetchBatches,
  fetchMembershipStats,
  fetchTiers,
  monthsLabel,
  recomputeBatch,
  saveBatch,
  saveTier,
  type BatchStat,
  type MemberBatch,
  type MembershipStats,
  type MembershipTier,
} from "@/lib/admin-membership";
import { Kpi, Pill, Table } from "./widgets";

const n = (v: number | undefined) => (v === undefined ? "…" : v.toLocaleString("en-IN"));

/** People → Batches & plans. Batches (cohorts with an access period) and memberships (Diamond,
    Gold, General… with their own period) decide how long a member keeps LMS access. A member's end
    date is the LATER of their batch's end and their membership's end. */
export function BatchesAdmin() {
  const [batches, setBatches] = useState<MemberBatch[]>([]);
  const [tiers, setTiers] = useState<MembershipTier[]>([]);
  const [stats, setStats] = useState<MembershipStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [batchModal, setBatchModal] = useState<MemberBatch | "new" | null>(null);
  const [tierModal, setTierModal] = useState<MembershipTier | "new" | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  // ?action=add-batch (from the command palette) opens the form, then clears itself.
  useUrlParam("action", (v) => {
    if (v === "add-batch") setBatchModal("new");
    if (v) writeUrlParam("action", null);
  });

  const load = useCallback(async () => {
    setLoading(true);
    const [b, t, s] = await Promise.all([fetchBatches(), fetchTiers(), fetchMembershipStats()]);
    setBatches(b);
    setTiers(t);
    setStats(s);
    setLoading(false);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const statOf = useMemo(() => {
    const m = new Map<string, BatchStat>();
    for (const s of stats?.batches ?? []) m.set(s.id, s);
    return m;
  }, [stats]);
  const tierCount = (key: string) => stats?.tiers.find((t) => t.key === key)?.members;

  async function recalc(b: MemberBatch) {
    const members = statOf.get(b.id)?.members ?? 0;
    const ok = await confirmDialog({
      title: `Recalculate ${b.code}?`,
      description: `Works out the LMS end date again for the ${members.toLocaleString("en-IN")} member${members === 1 ? "" : "s"} in this batch from its current rules (later of batch and membership). End dates you set by hand on a member are kept.`,
      confirmLabel: "Recalculate",
      tone: "primary",
    });
    if (!ok) return;
    setBusyId(b.id);
    const r = await recomputeBatch(b.id);
    setBusyId(null);
    if (r.error) return toast(r.error, "danger");
    toast(`${(r.updated ?? 0).toLocaleString("en-IN")} of ${(r.members ?? 0).toLocaleString("en-IN")} end dates updated`, "success");
    if ((r.keptManual ?? 0) > 0) toast(`${r.keptManual} member${r.keptManual === 1 ? " has" : "s have"} a hand-set date and was left alone.`, "info");
    if ((r.skippedPast ?? 0) > 0) toast(`${r.skippedPast} not changed: the new date would already be in the past. Set those by hand if they should expire.`, "info");
    void load();
  }

  async function removeBatch(b: MemberBatch) {
    const ok = await confirmDialog({
      title: `Delete batch ${b.code}?`,
      description: "A batch with members or courses attached cannot be deleted — deactivate it instead.",
      confirmLabel: "Delete batch",
      tone: "danger",
    });
    if (!ok) return;
    setBusyId(b.id);
    const r = await deleteBatch(b.id);
    setBusyId(null);
    if (r.error) return toast(r.error, "danger");
    toast(`Batch ${b.code} deleted`, "success");
    void load();
  }

  async function removeTier(t: MembershipTier) {
    const ok = await confirmDialog({
      title: `Delete ${t.name}?`,
      description: "A membership with members or courses attached cannot be deleted — deactivate it instead.",
      confirmLabel: "Delete membership",
      tone: "danger",
    });
    if (!ok) return;
    setBusyId(t.key);
    const r = await deleteTier(t.key);
    setBusyId(null);
    if (r.error) return toast(r.error, "danger");
    toast(`${t.name} deleted`, "success");
    void load();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-extrabold tracking-tight text-ink">Batches &amp; plans</h2>
          <p className="mt-0.5 max-w-2xl text-xs text-ink-3">
            How long each member keeps LMS access. Give a <b>batch</b> a period (say 3, 6 or 12 months) and a <b>membership</b> its own
            (Diamond 12, Gold 6…). A member with both gets the <b>later</b> end date. Members with neither keep unlimited access.
          </p>
        </div>
        <button type="button" onClick={() => void load()} className={cn(btn("soft", "sm"), "h-9")} disabled={loading}>
          <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> Refresh
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Batches" value={n(batches.length)} tone="brand" />
        <Kpi label="Access ended" value={n(stats?.expired)} tone={(stats?.expired ?? 0) > 0 ? "danger" : "success"} />
        <Kpi label="Ending in 30 days" value={n(stats?.expiring30d)} tone={(stats?.expiring30d ?? 0) > 0 ? "warning" : "success"} />
        <Kpi label="Members with no batch" value={n(stats?.noBatch)} tone="info" />
      </div>

      {/* ---------------------------------------------------------------- memberships */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-extrabold text-ink">Memberships</h3>
            <p className="text-[11px] text-ink-3">Diamond, Gold, General — add your own, or change the months.</p>
          </div>
          <button type="button" onClick={() => setTierModal("new")} className={cn(btn("primary", "sm"), "h-8 font-bold")}>
            <Plus className="size-3.5" /> Add membership
          </button>
        </div>
        <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-soft">
          <Table head={["Membership", "LMS access period", "Rank", "Members", "Status", ""]}>
            {tiers.map((t) => (
              <tr key={t.key}>
                <td className="px-4 py-2.5">
                  <span className="inline-flex items-center gap-2 text-[13px] font-bold text-ink">
                    <span className="size-3 rounded-full border border-line" style={{ background: t.color ?? "transparent" }} />
                    {t.name}
                  </span>
                  <span className="block font-mono text-[10.5px] text-ink-3">{t.key}</span>
                </td>
                <td className="px-3 py-2.5 text-xs text-ink-2">{monthsLabel(t.validityMonths)}</td>
                <td className="px-3 py-2.5 font-mono text-xs text-ink-3">{t.rank}</td>
                <td className="px-3 py-2.5 text-xs font-bold text-ink">{n(tierCount(t.key))}</td>
                <td className="px-3 py-2.5">
                  <Pill tone={t.active ? "success" : "muted"}>{t.active ? "Active" : "Inactive"}</Pill>
                </td>
                <td className="whitespace-nowrap px-3 py-2.5 text-right">
                  <button type="button" className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px]")} onClick={() => setTierModal(t)}>
                    Edit
                  </button>{" "}
                  {t.key !== "general" && (
                    <button
                      type="button"
                      disabled={busyId === t.key}
                      className={cn(btn("ghost", "sm"), "h-7 px-2 text-[11px] text-danger")}
                      onClick={() => void removeTier(t)}
                    >
                      Delete
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        </div>
      </section>

      {/* ---------------------------------------------------------------- batches */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-extrabold text-ink">Batches</h3>
            <p className="text-[11px] text-ink-3">Batches are also created automatically when an import or bulk update names a new one.</p>
          </div>
          <button type="button" onClick={() => setBatchModal("new")} className={cn(btn("primary", "sm"), "h-8 font-bold")}>
            <Plus className="size-3.5" /> Add batch
          </button>
        </div>
        {loading && batches.length === 0 ? (
          <div className="card flex justify-center py-10">
            <Loader2 className="size-6 animate-spin text-brand" />
          </div>
        ) : batches.length === 0 ? (
          <div className="card p-8 text-center text-xs text-ink-3">
            No batches yet. Add one here, or put a Batch column in your import sheet.
          </div>
        ) : (
          <div className="overflow-hidden rounded-2xl border border-line bg-card shadow-soft">
            <Table head={["Batch", "LMS access rule", "Members", "Ended", "Ending ≤30d", "Status", ""]}>
              {batches.map((b) => {
                const s = statOf.get(b.id);
                return (
                  <tr key={b.id}>
                    <td className="px-4 py-2.5">
                      <span className="text-[13px] font-bold text-ink">{b.code}</span>
                      {b.name && <span className="block text-[11px] text-ink-3">{b.name}</span>}
                    </td>
                    <td className="px-3 py-2.5 text-xs text-ink-2">{describeBatchRules(b)}</td>
                    <td className="px-3 py-2.5 text-xs font-bold text-ink">{n(s?.members ?? 0)}</td>
                    <td className={cn("px-3 py-2.5 text-xs font-bold", (s?.expired ?? 0) > 0 ? "text-danger" : "text-ink-3")}>{n(s?.expired ?? 0)}</td>
                    <td className={cn("px-3 py-2.5 text-xs font-bold", (s?.expiring30d ?? 0) > 0 ? "text-warning" : "text-ink-3")}>{n(s?.expiring30d ?? 0)}</td>
                    <td className="px-3 py-2.5">
                      <Pill tone={b.active ? "success" : "muted"}>{b.active ? "Active" : "Inactive"}</Pill>
                    </td>
                    <td className="whitespace-nowrap px-3 py-2.5 text-right">
                      <a
                        className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px]")}
                        href={`/admin/people?section=members&batch=${b.id}`}
                        title="Show this batch's members"
                      >
                        <Users className="size-3" /> Members
                      </a>{" "}
                      <button type="button" className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px]")} onClick={() => setBatchModal(b)}>
                        Edit
                      </button>{" "}
                      <button
                        type="button"
                        disabled={busyId === b.id || (s?.members ?? 0) === 0}
                        className={cn(btn("soft", "sm"), "h-7 px-2 text-[11px] disabled:opacity-40")}
                        onClick={() => void recalc(b)}
                        title="Work every member's end date out again from the current rules"
                      >
                        {busyId === b.id ? <Loader2 className="size-3 animate-spin" /> : "Recalculate"}
                      </button>{" "}
                      <button
                        type="button"
                        disabled={busyId === b.id}
                        className={cn(btn("ghost", "sm"), "h-7 px-2 text-[11px] text-danger")}
                        onClick={() => void removeBatch(b)}
                      >
                        Delete
                      </button>
                    </td>
                  </tr>
                );
              })}
            </Table>
          </div>
        )}
      </section>

      {batchModal && (
        <BatchModal
          batch={batchModal === "new" ? null : batchModal}
          memberCount={batchModal === "new" ? 0 : statOf.get(batchModal.id)?.members ?? 0}
          onClose={() => setBatchModal(null)}
          onSaved={(saved) => {
            setBatchModal(null);
            void load();
            if (saved) void recalc(saved);
          }}
        />
      )}
      {tierModal && (
        <TierModal
          tier={tierModal === "new" ? null : tierModal}
          onClose={() => setTierModal(null)}
          onSaved={() => {
            setTierModal(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

/* ------------------------------------------------------------------------- batch modal */

function BatchModal({
  batch,
  memberCount,
  onClose,
  onSaved,
}: {
  batch: MemberBatch | null;
  memberCount: number;
  onClose: () => void;
  /** Passed the batch back when its access rules changed and members may need new end dates. */
  onSaved: (rulesChanged: MemberBatch | null) => void;
}) {
  const [code, setCode] = useState(batch?.code ?? "");
  const [name, setName] = useState(batch?.name ?? "");
  const [startsOn, setStartsOn] = useState(batch?.startsOn ?? "");
  const [months, setMonths] = useState(batch?.validityMonths ? String(batch.validityMonths) : "");
  const [endsOn, setEndsOn] = useState(batch?.endsOn ?? "");
  const [active, setActive] = useState(batch?.active ?? true);
  const [notes, setNotes] = useState(batch?.notes ?? "");
  const [saving, setSaving] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim()) return toast("Batch code is required", "danger");
    setSaving(true);
    const r = await saveBatch(batch?.id ?? null, {
      code: code.trim(),
      name: name.trim(),
      startsOn,
      endsOn,
      validityMonths: months.trim() || null,
      active,
      notes: notes.trim(),
    });
    setSaving(false);
    if (r.error) return toast(r.error, "danger");
    toast(batch ? `Batch ${code.trim()} saved` : `Batch ${code.trim()} created`, "success");
    const rulesChanged =
      !!batch &&
      memberCount > 0 &&
      (startsOn !== (batch.startsOn ?? "") || endsOn !== (batch.endsOn ?? "") || (months.trim() || "") !== (batch.validityMonths ? String(batch.validityMonths) : ""));
    onSaved(rulesChanged ? { ...batch, code: code.trim() } : null);
  }

  return (
    <Modal open onClose={onClose} title={batch ? `Edit batch ${batch.code}` : "Add batch"} sub="A cohort of members who share an LMS access period" size="md">
      <form onSubmit={submit} className="space-y-3.5">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Batch code *">
            <input className="input w-full font-bold" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. Batch 14" autoFocus required />
          </Field>
          <Field label="Name (optional)">
            <input className="input w-full" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. October 2026 cohort" />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Starts on (optional)">
            <input type="date" className="input w-full" value={startsOn} onChange={(e) => setStartsOn(e.target.value)} />
          </Field>
          <Field label="LMS access period, in months">
            <input type="number" min={1} max={120} className="input w-full" value={months} onChange={(e) => setMonths(e.target.value)} placeholder="blank = no limit" />
          </Field>
        </div>
        <Field label="Or: everyone's access ends on a fixed date">
          <input type="date" className="input w-full" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
          <p className="mt-1 text-[11px] text-ink-3">
            A fixed date wins over months. Months count from the start date, or from the day each member is added when there is no start date.
          </p>
        </Field>
        <Field label="Notes (optional)">
          <input className="input w-full" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </Field>
        <label className="flex items-center gap-2 text-xs text-ink-2">
          <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} /> Active (offered when adding members and in course audiences)
        </label>
        {batch && memberCount > 0 && (
          <p className="rounded-xl bg-warning/10 px-3 py-2 text-[11px] text-ink-2">
            {memberCount.toLocaleString("en-IN")} member{memberCount === 1 ? " is" : "s are"} in this batch. If you change its access rule you will be asked whether to recalculate their end dates — nothing changes for them until you say yes.
          </p>
        )}
        <div className="flex justify-end gap-2 border-t border-line pt-3">
          <button type="button" onClick={onClose} className={btn("ghost", "md")}>
            Cancel
          </button>
          <button type="submit" disabled={saving} className={cn(btn("primary", "md"), "font-bold")}>
            {saving && <Loader2 className="size-4 animate-spin" />} Save batch
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* ------------------------------------------------------------------------- membership modal */

function TierModal({ tier, onClose, onSaved }: { tier: MembershipTier | null; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(tier?.name ?? "");
  const [months, setMonths] = useState(tier?.validityMonths ? String(tier.validityMonths) : "");
  const [rank, setRank] = useState(String(tier?.rank ?? 50));
  const [color, setColor] = useState(tier?.color ?? "#64748b");
  const [active, setActive] = useState(tier?.active ?? true);
  const [saving, setSaving] = useState(false);
  const isGeneral = tier?.key === "general";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return toast("Give the membership a name", "danger");
    const r = Number(rank);
    if (!Number.isFinite(r)) return toast("Rank must be a number", "danger");
    setSaving(true);
    const res = await saveTier(tier?.key ?? null, {
      name: name.trim(),
      validityMonths: months.trim() || null,
      rank: r,
      color,
      active,
    });
    setSaving(false);
    if (res.error) return toast(res.error, "danger");
    toast(tier ? `${name.trim()} saved` : `${name.trim()} added`, "success");
    if (tier) toast("Existing members keep the end dates they already have. Use Recalculate on a batch, or a bulk update, to apply a new period.", "info");
    onSaved();
  }

  return (
    <Modal open onClose={onClose} title={tier ? `Edit ${tier.name}` : "Add membership"} sub="A level like Diamond or Gold that sets how long LMS access lasts" size="sm">
      <form onSubmit={submit} className="space-y-3.5">
        <Field label="Name *">
          <input className="input w-full font-bold" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Platinum" autoFocus required />
        </Field>
        <Field label="LMS access period, in months">
          <input type="number" min={1} max={120} className="input w-full" value={months} onChange={(e) => setMonths(e.target.value)} placeholder="blank = no limit" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Rank (higher = more premium)">
            <input type="number" className="input w-full" value={rank} onChange={(e) => setRank(e.target.value)} />
          </Field>
          <Field label="Colour">
            <input type="color" className="h-10 w-full rounded-lg border border-line bg-card" value={color} onChange={(e) => setColor(e.target.value)} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-xs text-ink-2">
          <input type="checkbox" checked={active} disabled={isGeneral} onChange={(e) => setActive(e.target.checked)} /> Active
          {isGeneral && <span className="text-ink-3">(General is the default and always stays active)</span>}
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
