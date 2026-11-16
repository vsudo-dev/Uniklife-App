"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { supabase } from "@/lib/supabase/client";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import {
  bulkUpdateMembers,
  describeBatchRules,
  fetchBatches,
  fetchTiers,
  istDay,
  monthsLabel,
  validityState,
  type MemberBatch,
  type MemberPatch,
  type MembershipTier,
} from "@/lib/admin-membership";
import { Panel, Pill } from "./widgets";

type Mem = { batchId: string | null; tier: string; validUntil: string | null; source: string | null; note: string | null };

const SOURCE_LABEL: Record<string, string> = {
  batch: "from the batch",
  tier: "from the membership",
  "batch+tier": "from batch and membership (the later one)",
  manual: "set by hand",
  import: "from an import",
};

type DateMode = "keep" | "recompute" | "date" | "months" | "clear";

/** One member's batch, membership and LMS access end. Changes go through the same audited
    bulk path as the Users screen, for a single id. */
export function MemberMembershipPanel({ userId, onChanged }: { userId?: string; onChanged?: () => void }) {
  const [batches, setBatches] = useState<MemberBatch[]>([]);
  const [tiers, setTiers] = useState<MembershipTier[]>([]);
  const [mem, setMem] = useState<Mem | null>(null);
  const [loading, setLoading] = useState(true);
  const [batch, setBatch] = useState("");
  const [tier, setTier] = useState("general");
  const [mode, setMode] = useState<DateMode>("keep");
  const [date, setDate] = useState("");
  const [months, setMonths] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!userId || !supabase) {
      setLoading(false);
      return;
    }
    setLoading(true);
    const [b, t, r] = await Promise.all([
      fetchBatches(),
      fetchTiers(),
      supabase
        .from("member_memberships")
        .select("batch_id, membership_tier, lms_valid_until, validity_source, validity_note")
        .eq("user_id", userId)
        .maybeSingle(),
    ]);
    setBatches(b);
    setTiers(t);
    const row = r.data as { batch_id: string | null; membership_tier: string; lms_valid_until: string | null; validity_source: string | null; validity_note: string | null } | null;
    const m: Mem = {
      batchId: row?.batch_id ?? null,
      tier: row?.membership_tier ?? "general",
      validUntil: row?.lms_valid_until ?? null,
      source: row?.validity_source ?? null,
      note: row?.validity_note ?? null,
    };
    setMem(m);
    setBatch(m.batchId ?? "");
    setTier(m.tier);
    setMode("keep");
    setDate("");
    setMonths("");
    setLoading(false);
  }, [userId]);
  useEffect(() => {
    void load();
  }, [load]);

  if (!userId) return null;

  const batchRow = batches.find((b) => b.id === mem?.batchId);
  const tierRow = tiers.find((t) => t.key === mem?.tier);
  const st = validityState(mem?.validUntil);

  async function save() {
    if (!mem || !userId) return;
    const patch: MemberPatch = {};
    if (batch !== (mem.batchId ?? "")) patch.batch = batch || null;
    if (tier !== mem.tier) patch.membershipTier = tier;
    if (mode === "date") {
      if (!date) return toast("Pick the end date", "danger");
      patch.validUntil = date;
    } else if (mode === "months") {
      const m = Number(months);
      if (!Number.isInteger(m) || m < 1 || m > 120) return toast("Months must be a whole number from 1 to 120", "danger");
      patch.validityMonths = m;
    } else if (mode === "clear") patch.clearValidity = true;
    else if (mode === "recompute") patch.recompute = true;
    if (Object.keys(patch).length === 0) return toast("Nothing to change", "info");
    setBusy(true);
    const r = await bulkUpdateMembers([userId], patch, { recomputeValidity: true });
    setBusy(false);
    if (r.error) return toast(r.error, "danger");
    toast("Membership saved", "success");
    if (r.validitySkippedPast > 0) toast("That period has already ended, so no end date was set. Set one by hand if access should stop.", "info");
    await load();
    onChanged?.();
  }

  return (
    <Panel
      title="Batch, membership & LMS access"
      sub="How long this member keeps lessons. The later of their batch and membership end dates applies."
      action={
        loading ? undefined : (
          <Pill tone={st === "expired" ? "danger" : st === "soon" ? "warning" : st === "none" ? "muted" : "success"}>
            {st === "none" ? "No time limit" : st === "expired" ? `Ended ${istDay(mem?.validUntil)}` : `Until ${istDay(mem?.validUntil)}`}
          </Pill>
        )
      }
    >
      {loading || !mem ? (
        <div className="flex justify-center py-6">
          <Loader2 className="size-5 animate-spin text-brand" />
        </div>
      ) : (
        <div className="space-y-3.5">
          <div className="grid gap-2 text-xs text-ink-2 sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-semibold text-ink-3">Batch</p>
              <p className="font-bold text-ink">{batchRow?.code ?? "No batch"}</p>
              {batchRow && <p className="text-[11px] text-ink-3">{describeBatchRules(batchRow)}</p>}
            </div>
            <div>
              <p className="text-[11px] font-semibold text-ink-3">Membership</p>
              <p className="font-bold text-ink">{tierRow?.name ?? mem.tier}</p>
              <p className="text-[11px] text-ink-3">{monthsLabel(tierRow?.validityMonths)}</p>
            </div>
            <div>
              <p className="text-[11px] font-semibold text-ink-3">LMS access</p>
              <p className="font-bold text-ink">{mem.validUntil ? istDay(mem.validUntil) : "No time limit"}</p>
              {mem.source && <p className="text-[11px] text-ink-3">{SOURCE_LABEL[mem.source] ?? mem.source}</p>}
            </div>
          </div>
          {mem.note && <p className="text-[11px] text-ink-3">{mem.note}</p>}

          <div className="grid gap-3 border-t border-line pt-3 sm:grid-cols-2">
            <label className="text-[11px] font-semibold text-ink-3">
              Batch
              <select className="input mt-1 h-9 w-full text-xs text-ink" value={batch} onChange={(e) => setBatch(e.target.value)}>
                <option value="">No batch</option>
                {batches
                  .filter((b) => b.active || b.id === mem.batchId)
                  .map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} · {describeBatchRules(b)}
                    </option>
                  ))}
              </select>
            </label>
            <label className="text-[11px] font-semibold text-ink-3">
              Membership
              <select className="input mt-1 h-9 w-full text-xs text-ink" value={tier} onChange={(e) => setTier(e.target.value)}>
                {tiers
                  .filter((t) => t.active || t.key === mem.tier)
                  .map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.name} ({monthsLabel(t.validityMonths)})
                    </option>
                  ))}
              </select>
            </label>
            <label className="text-[11px] font-semibold text-ink-3 sm:col-span-2">
              LMS access end
              <select className="input mt-1 h-9 w-full text-xs text-ink" value={mode} onChange={(e) => setMode(e.target.value as DateMode)}>
                <option value="keep">Leave as it is{batch !== (mem.batchId ?? "") || tier !== mem.tier ? " (recalculated if the batch / membership changed)" : ""}</option>
                <option value="recompute">Recalculate from batch + membership</option>
                <option value="date">Set an end date…</option>
                <option value="months">Set months of access from today…</option>
                <option value="clear">Remove the time limit</option>
              </select>
            </label>
            {mode === "date" && <input type="date" className="input h-9 text-xs" value={date} onChange={(e) => setDate(e.target.value)} />}
            {mode === "months" && (
              <input type="number" min={1} max={120} className="input h-9 text-xs" value={months} onChange={(e) => setMonths(e.target.value)} placeholder="Months, e.g. 6" />
            )}
          </div>
          <button type="button" disabled={busy} onClick={() => void save()} className={cn(btn("primary", "sm"), "disabled:opacity-50")}>
            {busy && <Loader2 className="size-3.5 animate-spin" />} Save membership
          </button>
        </div>
      )}
    </Panel>
  );
}
