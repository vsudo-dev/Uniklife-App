"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { fetchBatches, fetchTiers, monthsLabel, type MemberBatch, type MembershipTier } from "@/lib/admin-membership";
import { fetchAccessGroupNames } from "@/lib/special-programmes";
import { courseAudienceLabel } from "@/lib/lms";
import type { Audience } from "@/lib/uniklife";

/** Narrow a course to certain memberships (Diamond, Gold…) and/or batches, on top of the level
    rule. Nothing ticked = no extra limit ("all memberships" / "all batches"); "No one" = this rule
    grants nobody (0282), so only a special programme opens the course. A member must pass
    the level rule AND the membership rule AND the batch rule — OR be in a selected programme. */
export function CourseMembershipAudience({
  tiers,
  batches,
  tierNone,
  batchNone,
  onChange,
}: {
  tiers: string[];
  batches: string[];
  tierNone: boolean;
  batchNone: boolean;
  onChange: (next: { tiers: string[]; batches: string[]; tierNone: boolean; batchNone: boolean }) => void;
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
          <button type="button" className={chip(!tierNone && tiers.length === 0)} onClick={() => onChange({ tiers: [], batches, tierNone: false, batchNone })}>
            All memberships
          </button>
          {allTiers
            .filter((t) => t.active || tiers.includes(t.key))
            .map((t) => (
              <button key={t.key} type="button" aria-pressed={tiers.includes(t.key)} className={chip(!tierNone && tiers.includes(t.key))} onClick={() => onChange({ tiers: toggle(tiers, t.key), batches, tierNone: false, batchNone })}>
                {t.name} · {monthsLabel(t.validityMonths)}
              </button>
            ))}
          <button type="button" aria-pressed={tierNone} className={chip(tierNone)} onClick={() => onChange({ tiers: [], batches, tierNone: true, batchNone })}>
            No one
          </button>
        </div>
      </div>
      <div>
        <p className="mb-1.5 text-[11px] font-semibold text-ink-3">Batch</p>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={chip(!batchNone && batches.length === 0)} onClick={() => onChange({ tiers, batches: [], tierNone, batchNone: false })}>
            All batches
          </button>
          {allBatches
            .filter((b) => b.active || batches.includes(b.id))
            .map((b) => (
              <button key={b.id} type="button" aria-pressed={batches.includes(b.id)} className={chip(!batchNone && batches.includes(b.id))} onClick={() => onChange({ tiers, batches: toggle(batches, b.id), tierNone, batchNone: false })}>
                {b.code}
              </button>
            ))}
          <button type="button" aria-pressed={batchNone} className={chip(batchNone)} onClick={() => onChange({ tiers, batches: [], tierNone, batchNone: true })}>
            No one
          </button>
          {allBatches.length === 0 && <span className="text-[11px] text-ink-3">No batches yet — add them under People → Batches &amp; plans.</span>}
        </div>
      </div>
      <p className="text-[11px] text-ink-3">
        And{" "}
        <b className="text-ink-2">{tierNone ? "no membership" : tiers.length ? tierNames.join(" or ") : "any membership"}</b>
        {" · "}
        <b className="text-ink-2">{batchNone ? "no batch" : batches.length ? batchNames.join(" or ") : "any batch"}</b>. Members outside these
        do not see the course, cannot enrol or pay, and lose lessons if they move out.
      </p>
    </div>
  );
}

/** Special programme (0280, OR since 0282): members of the ticked groups always get the course,
    whatever the rules above say. With a rule above set to "No one", ONLY they do. */
export function CourseProgrammeAudience({
  groups,
  onChange,
  exclusive,
}: {
  groups: string[];
  onChange: (next: string[]) => void;
  /** Some rule above is "No one": the programme is the only way in. */
  exclusive: boolean;
}) {
  const [all, setAll] = useState<{ id: string; name: string; active: boolean }[]>([]);
  useEffect(() => {
    void fetchAccessGroupNames().then(setAll);
  }, []);
  const chip = (on: boolean) =>
    cn(
      "rounded-full border px-3 py-1.5 text-[12px] font-semibold transition",
      on ? "border-transparent bg-brand text-white" : "border-line bg-card-2 text-ink-2 hover:text-ink",
    );
  const names = groups.map((id) => all.find((g) => g.id === id)?.name ?? "…");
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        <button type="button" className={chip(groups.length === 0)} onClick={() => onChange([])}>
          Not a special programme
        </button>
        {all
          .filter((g) => g.active || groups.includes(g.id))
          .map((g) => (
            <button
              key={g.id}
              type="button"
              aria-pressed={groups.includes(g.id)}
              className={chip(groups.includes(g.id))}
              onClick={() => onChange(groups.includes(g.id) ? groups.filter((x) => x !== g.id) : [...groups, g.id])}
            >
              {g.name}
              {!g.active && " (inactive)"}
            </button>
          ))}
        {all.length === 0 && <span className="text-[11px] text-ink-3">No programmes yet — create them under People → Special programmes.</span>}
      </div>
      <p className="text-[11px] text-ink-3">
        {groups.length ? (
          <>
            {exclusive ? (
              <b className="text-ink-2">Only members of {names.join(" or ")}</b>
            ) : (
              <>
                Members of <b className="text-ink-2">{names.join(" or ")}</b> also get it, in addition to everyone the rules above allow. To make
                it programme-only, set a rule above to <b className="text-ink-2">No one</b>
              </>
            )}{" "}
            (while their programme date has not passed). Staff always see it.
          </>
        ) : (
          "Not a special programme: only the rules above decide."
        )}
      </p>
    </div>
  );
}

/** The one-line answer to "who gets this course?" — the same formula the database enforces (0282). */
export function CourseAccessSummary({
  course,
}: {
  course: { audience: Audience; audienceTiers: string[]; audienceBatches: string[]; audienceGroups: string[]; audienceNone: string[] };
}) {
  const [names, setNames] = useState<{ tiers: Record<string, string>; batches: Record<string, string>; groups: Record<string, string> }>();
  useEffect(() => {
    void Promise.all([fetchTiers(), fetchBatches(), fetchAccessGroupNames()]).then(([t, b, g]) =>
      setNames({
        tiers: Object.fromEntries(t.map((x) => [x.key, x.name])),
        batches: Object.fromEntries(b.map((x) => [x.id, x.code])),
        groups: Object.fromEntries(g.map((x) => [x.id, x.name])),
      }),
    );
  }, []);
  const label = courseAudienceLabel(course, names);
  const nobody = label === "No one" || (!course.audience.all && course.audience.levels.length === 0 && !course.audienceGroups.length);
  return (
    <div className={cn("rounded-xl border px-3 py-2 text-[12px]", nobody ? "border-danger/40 bg-danger/5 text-danger" : "border-brand/30 bg-brand/5 text-ink-2")}>
      <span className="font-semibold">{nobody ? "No one can enrol (staff only)" : label.startsWith("Only ") ? label : `Open to: ${label}`}</span>
      <span className="text-ink-3"> · nobody else can enrol, pay or watch. Staff always see every course.</span>
    </div>
  );
}
