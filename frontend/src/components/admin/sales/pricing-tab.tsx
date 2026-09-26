"use client";

/**
 * Pricing & commission — the one place a membership level or a course gets a
 * ticket price and an affiliate commission.
 *
 * Sales are offline: a member asks, staff confirm payment on the Sales tab, and
 * the level or course is granted with the affiliate's one-time commission
 * credited automatically. So this tab is the price list those confirmations
 * read from. Each row saves on its own; nothing here moves money.
 */

import { useCallback, useEffect, useState } from "react";
import { BookOpen, Loader2, RefreshCw, Save, Star } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Switch } from "@/components/ui/switch";
import { type AffiliateOffer } from "@/lib/affiliates";
import { fetchAllCoursesAdmin } from "@/lib/lms";
import { fetchCatalog } from "@/lib/purchases";
import { saveCourseOffer, saveLevelOffer } from "@/lib/purchases-admin";
import { toast } from "@/lib/store";
import { JOURNEY_STAGES, type JourneyKey } from "@/lib/uniklife";
import { cn } from "@/lib/utils";
import { Panel, Table } from "../widgets";
import { exampleLine, LevelChip, type CommissionKind } from "./sales-shared";

type Draft = {
  price: string;
  commissionKind: CommissionKind;
  commissionValue: string;
  cap: string;
  holdDays: string;
  active: boolean;
};

const blank = (): Draft => ({
  price: "",
  commissionKind: "percent",
  commissionValue: "20",
  cap: "",
  holdDays: "14",
  active: true,
});

function fromOffer(price: number, active: boolean, o: AffiliateOffer | undefined): Draft {
  return {
    price: price ? String(price) : "",
    commissionKind: o?.commissionKind === "flat" ? "flat" : "percent",
    commissionValue: o ? String(o.commissionValue) : "20",
    cap: o?.maxCommissionInr ? String(o.maxCommissionInr) : "",
    holdDays: o ? String(o.holdDays) : "14",
    active,
  };
}

const n = (s: string) => {
  const v = Number(s);
  return Number.isFinite(v) && v > 0 ? v : 0;
};

export function PricingTab({
  offers,
  canWrite,
  onSaved,
}: {
  offers: AffiliateOffer[];
  canWrite: boolean;
  onSaved: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [levels, setLevels] = useState<Record<string, Draft>>({});
  const [courses, setCourses] = useState<{ id: string; title: string; draft: Draft }[]>([]);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cat, allCourses] = await Promise.all([fetchCatalog(), fetchAllCoursesAdmin()]);
      if (cat.error) throw new Error(cat.error);
      const catalog = cat.data;
      const byId = new Map(offers.map((o) => [o.id, o]));
      const lv: Record<string, Draft> = {};
      for (const s of JOURNEY_STAGES) {
        const c = catalog.levels.find((l) => String(l.level).toLowerCase() === s.key);
        const o =
          (c?.offerId ? byId.get(c.offerId) : undefined) ??
          offers.find((x) => x.kind === "membership" && x.level === s.key);
        lv[s.key] = c ? fromOffer(c.priceInr, c.active !== false, o) : o ? fromOffer(o.priceInr, o.active, o) : blank();
      }
      setLevels(lv);
      setCourses(
        allCourses.map((course) => {
          const c = catalog.courses.find((x) => x.courseId === course.id);
          const o =
            (c?.offerId ? byId.get(c.offerId) : undefined) ??
            offers.find((x) => x.kind === "course" && x.courseId === course.id);
          const price = c?.priceInr ?? o?.priceInr ?? 0;
          return {
            id: course.id,
            title: course.title,
            draft: c || o ? fromOffer(price, o ? o.active : true, o) : blank(),
          };
        }),
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not read the price list");
    }
    setLoading(false);
  }, [offers]);

  useEffect(() => {
    void load();
  }, [load]);

  function check(d: Draft): string | null {
    const v = Number(d.commissionValue);
    if (!Number.isFinite(v) || v < 0) return "Commission must be a number of zero or more.";
    if (d.commissionKind === "percent" && v > 50) return "A commission over 50% is refused — check the decimal point.";
    if (d.commissionKind === "flat" && n(d.price) && v > n(d.price)) return "A flat commission cannot exceed the price.";
    const h = Number(d.holdDays);
    if (!Number.isFinite(h) || h < 0 || h > 180) return "Hold days must be between 0 and 180.";
    return null;
  }

  async function saveLevel(level: JourneyKey) {
    const d = levels[level];
    const problem = check(d);
    if (problem) return toast(problem, "danger");
    if (!n(d.price)) return toast("Enter a ticket price above zero to sell this level.", "danger");
    setBusy(`level:${level}`);
    const res = await saveLevelOffer({
      level,
      price_inr: n(d.price),
      commission_kind: d.commissionKind,
      commission_value: Number(d.commissionValue) || 0,
      max_commission_inr: n(d.cap) || null,
      hold_days: Number(d.holdDays) || 0,
      active: d.active,
    });
    setBusy(null);
    if (!res.ok) return toast(res.error || "Could not save that level", "danger");
    toast(`${level.toUpperCase()} pricing saved`, "success");
    onSaved();
  }

  async function saveCourse(id: string) {
    const row = courses.find((c) => c.id === id);
    if (!row) return;
    /* Price 0 = make the course free (saveCourseOffer frees the course and
       switches its offer off); commission checks don't apply to a free course. */
    const makingFree = !n(row.draft.price);
    if (!makingFree) {
      const problem = check(row.draft);
      if (problem) return toast(problem, "danger");
    }
    setBusy(`course:${id}`);
    const d = row.draft;
    const res = await saveCourseOffer({
      course_id: id,
      price_inr: n(d.price),
      commission_kind: d.commissionKind,
      commission_value: Number(d.commissionValue) || 0,
      max_commission_inr: n(d.cap) || null,
      hold_days: Number(d.holdDays) || 0,
      active: d.active,
    });
    setBusy(null);
    if (!res.ok) return toast(res.error || "Could not save that course", "danger");
    toast(makingFree ? `${row.title} is free again` : `${row.title}: pricing saved`, "success");
    onSaved();
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
        <Loader2 className="size-5 animate-spin text-brand" /> Reading the price list…
      </div>
    );
  }

  if (error) {
    return (
      <EmptyState
        icon={Star}
        title="Could not read the price list"
        description={error}
        action={
          <button type="button" className={btn("soft", "sm")} onClick={() => void load()}>
            <RefreshCw className="size-3.5" /> Try again
          </button>
        }
      />
    );
  }

  return (
    <div className="space-y-5">
      <div className="card border-info/30 bg-info/5 p-3 text-[12px] text-ink-2">
        <b className="font-bold">Sold offline.</b> Members request a level or course; staff confirm
        payment on the Sales tab. The level or course is granted then, and the affiliate&rsquo;s{" "}
        <b>one-time</b> commission is credited automatically using the numbers below. Hold days is
        how long the credit waits before the affiliate can draw it (covers refunds).
        {!canWrite && <span className="mt-1 block text-warning">Read-only — changing prices needs finance.write.</span>}
      </div>

      <Panel title="Membership levels" sub="One row per level. Blank or 0 price means the level is not sold.">
        <Table head={["Level", "Ticket price ₹", "Commission", "Cap ₹", "Hold days", "Active", ""]}>
          {JOURNEY_STAGES.map((s) => {
            const d = levels[s.key] ?? blank();
            return (
              <PriceRow
                key={s.key}
                label={<LevelChip level={s.key} />}
                draft={d}
                canWrite={canWrite}
                busy={busy === `level:${s.key}`}
                onChange={(next) => setLevels((prev) => ({ ...prev, [s.key]: next }))}
                onSave={() => void saveLevel(s.key)}
              />
            );
          })}
        </Table>
      </Panel>

      <Panel title="Courses" sub="Every course in the LMS. Blank or 0 price means the course is free.">
        {courses.length === 0 ? (
          <EmptyState icon={BookOpen} title="No courses yet" description="Create a course in the LMS first." compact />
        ) : (
          <Table head={["Course", "Price ₹", "Commission", "Cap ₹", "Hold days", "Active", ""]}>
            {courses.map((c) => (
              <PriceRow
                key={c.id}
                label={<span className="text-[13px] font-semibold">{c.title}</span>}
                draft={c.draft}
                canWrite={canWrite}
                busy={busy === `course:${c.id}`}
                onChange={(next) =>
                  setCourses((prev) => prev.map((x) => (x.id === c.id ? { ...x, draft: next } : x)))
                }
                onSave={() => void saveCourse(c.id)}
              />
            ))}
          </Table>
        )}
      </Panel>
    </div>
  );
}

function PriceRow({
  label,
  draft,
  canWrite,
  busy,
  onChange,
  onSave,
}: {
  label: React.ReactNode;
  draft: Draft;
  canWrite: boolean;
  busy: boolean;
  onChange: (d: Draft) => void;
  onSave: () => void;
}) {
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => onChange({ ...draft, [k]: v });
  const price = n(draft.price);
  return (
    <tr className={cn(!draft.active && "opacity-60")}>
      <td className="px-4 py-3">
        {label}
        <p className="mt-1 text-[11px] text-success">
          {exampleLine(price, draft.commissionKind, Number(draft.commissionValue) || 0, n(draft.cap) || null)}
        </p>
      </td>
      <td className="px-4 py-3">
        <input
          className="input w-28"
          type="number"
          min={0}
          placeholder="Free"
          disabled={!canWrite}
          value={draft.price}
          onChange={(e) => set("price", e.target.value)}
        />
      </td>
      <td className="px-4 py-3">
        <div className="flex items-center gap-1.5">
          <div className="inline-flex overflow-hidden rounded-lg border border-line">
            {(["percent", "flat"] as const).map((k) => (
              <button
                key={k}
                type="button"
                disabled={!canWrite}
                onClick={() => set("commissionKind", k)}
                className={cn(
                  "px-2 py-1 text-[11px] font-bold",
                  draft.commissionKind === k ? "bg-brand text-white" : "bg-card-2 text-ink-2",
                )}
              >
                {k === "percent" ? "%" : "₹ flat"}
              </button>
            ))}
          </div>
          <input
            className="input w-20"
            type="number"
            min={0}
            disabled={!canWrite}
            value={draft.commissionValue}
            onChange={(e) => set("commissionValue", e.target.value)}
          />
        </div>
      </td>
      <td className="px-4 py-3">
        <input
          className="input w-24"
          type="number"
          min={0}
          placeholder="No cap"
          disabled={!canWrite || draft.commissionKind === "flat"}
          value={draft.commissionKind === "flat" ? "" : draft.cap}
          onChange={(e) => set("cap", e.target.value)}
        />
      </td>
      <td className="px-4 py-3">
        <input
          className="input w-20"
          type="number"
          min={0}
          max={180}
          disabled={!canWrite}
          value={draft.holdDays}
          onChange={(e) => set("holdDays", e.target.value)}
        />
      </td>
      <td className="px-4 py-3">
        <Switch on={draft.active} disabled={!canWrite} onToggle={() => set("active", !draft.active)} label="Active" />
      </td>
      <td className="px-4 py-3 text-right">
        {canWrite && (
          <button type="button" className={btn("primary", "sm")} disabled={busy} onClick={onSave}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} Save
          </button>
        )}
      </td>
    </tr>
  );
}

