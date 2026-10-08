"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { fetchBatches, fetchTiers, monthsLabel, type MemberBatch, type MembershipTier } from "@/lib/admin-membership";
import { fetchAccessGroupNames } from "@/lib/special-programmes";
import { describeAudience, type Audience } from "@/lib/uniklife";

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
        <p className="text-[12px] font-bold text-ink">2. Which memberships?</p>
        <p className="mb-1.5 text-[11px] text-ink-3">Pick memberships to limit the course to them, or leave “Any membership”.</p>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={chip(!tierNone && tiers.length === 0)} onClick={() => onChange({ tiers: [], batches, tierNone: false, batchNone })}>
            Any membership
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
        <p className="text-[12px] font-bold text-ink">3. Which batches?</p>
        <p className="mb-1.5 text-[11px] text-ink-3">Pick batches to limit the course to them, or leave “Any batch”.</p>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" className={chip(!batchNone && batches.length === 0)} onClick={() => onChange({ tiers, batches: [], tierNone, batchNone: false })}>
            Any batch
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
        {tierNone ? "No membership gets it." : tiers.length ? `Only ${orList(tierNames)} members.` : ""}{" "}
        {batchNone ? "No batch gets it." : batches.length ? "Only members in the selected batches." : ""}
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
          None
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
            Members of <b className="text-ink-2">{orList(names)}</b> get the course while their programme date has not passed
            {exclusive ? "." : " — on top of the people chosen above. To give it ONLY to the programme, use the “Only a special programme” setup at the top."}
          </>
        ) : (
          "None."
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
  const { text, nobody } = courseAccessSentence(course, names);
  return (
    <div
      className={cn(
        "rounded-xl border-2 px-3 py-2.5 text-[13px]",
        nobody ? "border-danger/50 bg-danger/10 text-danger" : "border-brand/40 bg-brand/10 text-ink",
      )}
    >
      <span className="font-bold">Who gets this course: </span>
      {text}
    </div>
  );
}

/** "a", "a or b", "a, b or c". */
function orList(xs: string[]): string {
  if (xs.length <= 1) return xs[0] ?? "";
  return `${xs.slice(0, -1).join(", ")} or ${xs[xs.length - 1]}`;
}

/** The plain-English result of the four rules — same formula the database enforces (0282):
    (level AND membership AND batch) OR special programme. Staff always pass. */
function courseAccessSentence(
  c: { audience: Audience; audienceTiers: string[]; audienceBatches: string[]; audienceGroups: string[]; audienceNone: string[] },
  names?: { tiers: Record<string, string>; batches: Record<string, string>; groups: Record<string, string> },
): { text: string; nobody: boolean } {
  const tail = ". Staff always can.";
  const groups = c.audienceGroups.map((g) => names?.groups[g] ?? "…");
  const levelClosed = c.audienceNone.includes("level") || (c.audience.all === false && c.audience.levels.length === 0);
  const leftClosed = levelClosed || c.audienceNone.includes("tier") || c.audienceNone.includes("batch");
  const progText = groups.length ? `members of the ${orList(groups)} programme${groups.length > 1 ? "s" : ""}` : "";

  if (leftClosed) {
    if (!groups.length) return { text: "staff only — no member can see it.", nobody: true };
    return { text: `only ${progText}${tail}`, nobody: false };
  }

  const anyLevel = c.audience.all !== false;
  const tiers = c.audienceTiers.map((t) => names?.tiers[t] ?? t);
  const batches = c.audienceBatches.map((b) => names?.batches[b] ?? "…");
  if (anyLevel && !tiers.length && !batches.length) return { text: "everyone.", nobody: false };

  // Who passes rules 1–3, then what is left open in brackets.
  const who: string[] = [];
  if (batches.length) who.push(`in ${orList(batches)}`);
  if (tiers.length) who.push(`with ${orList(tiers)} membership`);
  if (!anyLevel) who.push(`at ${describeAudience(c.audience)}`);
  const open: string[] = [];
  if (anyLevel) open.push("any level");
  if (!tiers.length) open.push("any membership");
  if (!batches.length) open.push("any batch");
  const left = `members ${who.join(", ")}${open.length ? ` (${open.join(", ")})` : ""}`;
  return { text: `only ${left}${groups.length ? `, plus ${progText}` : ""}${tail}`, nobody: false };
}
