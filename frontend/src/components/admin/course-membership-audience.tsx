"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { fetchBatches, fetchTiers, monthsLabel, type MemberBatch, type MembershipTier } from "@/lib/admin-membership";

/** Narrow a course to certain memberships (Diamond, Gold…) and/or batches, on top of the level
    rule. Nothing ticked = no extra limit ("all memberships" / "all batches"). A member must pass
    the level rule AND the membership rule AND the batch rule. */
export function CourseMembershipAudience({
  tiers,
  batches,
  onChange,
}: {
  tiers: string[];
  batches: string[];
  onChange: (next: { tiers: string[]; batches: string[] }) => void;
}) {
  const [allTiers, setAllTiers] = useState<MembershipTier[]>([]);
  const [allBatches, setAllBatches] = useState<MemberBatch[]>([]);
  useEffect(() => {
    void Promise.all([fetchTiers(), fetchBatches()]).then(([t, b]) => {
      setAllTiers(t);
      setAllBatches(b);
    });
  }, []);

  const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const chip = (on: boolean) =>
    cn(
      "rounded-full border px-3 py-1.5 text-[12px] font-semibold transition",
      on ? "border-transparent bg-brand text-white" : "border-line bg-card-2 text-ink-2 hover:text-ink",
    );

  const tierNames = tiers.map((k) => allTiers.find((t) => t.key === k)?.name ?? k);
  const batchNames = batches.map((id) => allBatches.find((b) => b.id === id)?.code ?? "…");

  return (
    <div className="space-y-3">
      <div>
        <p className="mb-1.5 text-[11px] font-semibold text-ink-3">Membership</p>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={chip(tiers.length === 0)} onClick={() => onChange({ tiers: [], batches })}>
            All memberships
          </button>
          {allTiers
            .filter((t) => t.active || tiers.includes(t.key))
            .map((t) => (
              <button key={t.key} type="button" aria-pressed={tiers.includes(t.key)} className={chip(tiers.includes(t.key))} onClick={() => onChange({ tiers: toggle(tiers, t.key), batches })}>
                {t.name} · {monthsLabel(t.validityMonths)}
              </button>
            ))}
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-[11px] font-semibold text-ink-3">Batch</p>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={chip(batches.length === 0)} onClick={() => onChange({ tiers, batches: [] })}>
            All batches
          </button>
          {allBatches
            .filter((b) => b.active || batches.includes(b.id))
            .map((b) => (
              <button key={b.id} type="button" aria-pressed={batches.includes(b.id)} className={chip(batches.includes(b.id))} onClick={() => onChange({ tiers, batches: toggle(batches, b.id) })}>
                {b.code}
              </button>
            ))}
          {allBatches.length === 0 && <span className="text-[11px] text-ink-3">No batches yet — add them under People → Batches &amp; plans.</span>}
        </div>
      </div>
      <p className="text-[11px] text-ink-3">
        Also limited to{" "}
        <b className="text-ink-2">{tiers.length ? tierNames.join(" or ") : "any membership"}</b>
        {" · "}
        <b className="text-ink-2">{batches.length ? batchNames.join(" or ") : "any batch"}</b>. Staff always see every course.
      </p>
    </div>
  );
}
