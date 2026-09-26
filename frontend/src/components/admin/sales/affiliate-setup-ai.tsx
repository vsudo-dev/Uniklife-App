"use client";

/**
 * Set up with AI — one prompt prices every level and course.
 *
 * The admin types something like "BOSS ₹5,000 … 20% capped at ₹5,000 …", the
 * platform AI drafts a plan (draftAffiliateSetup), and the result opens as a
 * REVIEW table: current → proposed, every cell editable, each row can be
 * skipped. Nothing is written until "Apply N changes" is confirmed, and then
 * each row goes through the same saveLevelOffer/saveCourseOffer the Pricing &
 * commission tab uses.
 */

import { useState } from "react";
import { Check, Loader2, Sparkles, X } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { draftAffiliateSetup } from "@/lib/affiliate-ai";
import { checkCommission, type CurrentValues, type SetupContext, type SetupRow } from "@/lib/affiliate-setup";
import { type AffiliateOffer } from "@/lib/affiliates";
import { fetchAllCoursesAdmin } from "@/lib/lms";
import { fetchCatalog } from "@/lib/purchases";
import { saveCourseOffer, saveLevelOffer } from "@/lib/purchases-admin";
import { toast } from "@/lib/store";
import { JOURNEY_STAGES } from "@/lib/uniklife";
import { cn } from "@/lib/utils";
import { exampleLine, LevelChip, type CommissionKind } from "./sales-shared";

const EXAMPLES = [
  "BOSS ₹5,000, UBM ₹10,000, MSGB ₹20,000, SIP ₹35,000, VKM ₹50,000; 20% on levels capped at ₹5,000; courses 15%; 30-day hold",
  "Keep level prices, but pay affiliates a flat ₹1,000 on every level sale with a 21-day hold",
  "Make every course ₹2,999 with 25% commission, no cap",
];

type Cells = {
  price: string;
  commissionKind: CommissionKind;
  commissionValue: string;
  cap: string;
  holdDays: string;
  active: boolean;
};

type Row = {
  key: string;
  kind: "level" | "course";
  id: string;
  label: string;
  current: Cells | null;
  proposed: Cells;
  include: boolean;
  status?: "ok" | "failed";
  error?: string;
};

const num = (s: string) => {
  const v = Number(s);
  return Number.isFinite(v) && v > 0 ? v : 0;
};

const toCells = (r: SetupRow): Cells => ({
  price: r.price_inr ? String(r.price_inr) : "0",
  commissionKind: r.commission_kind,
  commissionValue: String(r.commission_value),
  cap: r.max_commission_inr ? String(r.max_commission_inr) : "",
  holdDays: String(r.hold_days),
  active: r.active,
});

function currentOf(price: number, active: boolean, o: AffiliateOffer | undefined): CurrentValues & { price_inr: number } {
  return {
    price_inr: price,
    active,
    ...(o
      ? {
          commission_kind: o.commissionKind === "flat" ? "flat" : "percent",
          commission_value: o.commissionValue,
          max_commission_inr: o.maxCommissionInr ?? null,
          hold_days: o.holdDays,
        }
      : {}),
  };
}

function cellsFromCurrent(c: CurrentValues & { price_inr: number }): Cells {
  return {
    price: String(c.price_inr || 0),
    commissionKind: c.commission_kind ?? "percent",
    commissionValue: c.commission_value != null ? String(c.commission_value) : "—",
    cap: c.max_commission_inr ? String(c.max_commission_inr) : "",
    holdDays: c.hold_days != null ? String(c.hold_days) : "—",
    active: c.active ?? true,
  };
}

function rowProblem(r: Row): string | null {
  const p = r.proposed;
  if (p.price.trim() === "" || !Number.isFinite(Number(p.price)) || Number(p.price) < 0)
    return "Enter a price of zero or more.";
  if (r.kind === "level" && !num(p.price)) return "A level needs a price above zero.";
  if (r.kind === "course" && !num(p.price)) return null; // making it free — commission not used
  return checkCommission(num(p.price), p.commissionKind, Number(p.commissionValue), Number(p.holdDays));
}

const changed = (r: Row, k: keyof Cells) => !r.current || String(r.current[k]) !== String(r.proposed[k]);
const rowChanged = (r: Row) =>
  (["price", "commissionKind", "commissionValue", "cap", "holdDays", "active"] as const).some((k) => changed(r, k));

export function AffiliateSetupAi({
  offers,
  canWrite,
  onSaved,
}: {
  offers: AffiliateOffer[];
  canWrite: boolean;
  onSaved: () => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[] | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [applying, setApplying] = useState(false);

  async function draft() {
    if (!prompt.trim()) return;
    setBusy(true);
    setError(null);
    setRows(null);
    setNotes([]);
    try {
      const [cat, allCourses] = await Promise.all([fetchCatalog(), fetchAllCoursesAdmin()]);
      if (cat.error) throw new Error(cat.error);
      const byId = new Map(offers.map((o) => [o.id, o]));
      const currents = new Map<string, CurrentValues & { price_inr: number }>();
      const labels = new Map<string, string>();

      const ctx: SetupContext = { levels: [], courses: [] };
      for (const s of JOURNEY_STAGES) {
        const c = cat.data.levels.find((l) => String(l.level).toLowerCase() === s.key);
        const o =
          (c?.offerId ? byId.get(c.offerId) : undefined) ??
          offers.find((x) => x.kind === "membership" && x.level === s.key);
        const cur = currentOf(c?.priceInr ?? o?.priceInr ?? 0, c ? c.active !== false : o?.active ?? true, o);
        if (c || o) currents.set(`level:${s.key}`, cur);
        labels.set(`level:${s.key}`, s.code);
        ctx.levels.push({ level: s.key, code: s.code, currentPrice: cur.price_inr || undefined, current: c || o ? cur : undefined });
      }
      for (const course of allCourses) {
        const c = cat.data.courses.find((x) => x.courseId === course.id);
        const o =
          (c?.offerId ? byId.get(c.offerId) : undefined) ??
          offers.find((x) => x.kind === "course" && x.courseId === course.id);
        const price = c?.priceInr ?? o?.priceInr ?? 0;
        const cur = currentOf(price, o ? o.active : true, o);
        currents.set(`course:${course.id}`, cur);
        labels.set(`course:${course.id}`, course.title);
        ctx.courses.push({
          courseId: course.id,
          title: course.title,
          currentPrice: price || undefined,
          isFree: !price,
          current: c || o ? cur : undefined,
        });
      }

      const res = await draftAffiliateSetup(prompt, ctx);
      if (!res.ok || !res.plan) {
        setError(res.error || "Couldn't draft that — try rephrasing.");
      } else {
        const make = (kind: "level" | "course", id: string, r: SetupRow): Row => {
          const key = `${kind}:${id}`;
          const cur = currents.get(key);
          return {
            key,
            kind,
            id,
            label: labels.get(key) ?? id,
            current: cur ? cellsFromCurrent(cur) : null,
            proposed: toCells(r),
            include: true,
          };
        };
        const next = [
          ...res.plan.levels.map((l) => make("level", l.level, l)),
          ...res.plan.courses.map((c) => make("course", c.course_id, c)),
        ].map((r) => ({ ...r, include: rowChanged(r) }));
        setRows(next);
        setNotes(res.plan.notes);
      }
    } catch {
      setError("Couldn't draft that — try rephrasing.");
    }
    setBusy(false);
  }

  const update = (key: string, patch: Partial<Row> | ((r: Row) => Partial<Row>)) =>
    setRows((prev) =>
      prev ? prev.map((r) => (r.key === key ? { ...r, ...(typeof patch === "function" ? patch(r) : patch), status: undefined, error: undefined } : r)) : prev,
    );

  const selected = (rows ?? []).filter((r) => r.include && r.status !== "ok");
  const blocked = selected.filter((r) => rowProblem(r));

  async function apply() {
    setConfirm(false);
    setApplying(true);
    let ok = 0;
    for (const r of selected) {
      const p = r.proposed;
      const body = {
        price_inr: num(p.price),
        commission_kind: p.commissionKind,
        commission_value: Number(p.commissionValue) || 0,
        max_commission_inr: p.commissionKind === "flat" ? null : num(p.cap) || null,
        hold_days: Number(p.holdDays) || 0,
        active: p.active,
      };
      const res =
        r.kind === "level"
          ? await saveLevelOffer({ level: r.id as (typeof JOURNEY_STAGES)[number]["key"], ...body })
          : await saveCourseOffer({ course_id: r.id, ...body });
      if (res.ok) ok++;
      setRows((prev) =>
        prev
          ? prev.map((x) =>
              x.key === r.key
                ? { ...x, status: res.ok ? "ok" : "failed", error: res.ok ? undefined : res.error || "Save failed" }
                : x,
            )
          : prev,
      );
    }
    setApplying(false);
    const failed = selected.length - ok;
    toast(
      failed ? `${ok} saved, ${failed} failed — see the table.` : `${ok} change${ok === 1 ? "" : "s"} saved`,
      failed ? "danger" : "success",
    );
    if (ok) onSaved();
  }

  return (
    <div className="card space-y-4 border-brand/30 p-4">
      <header className="flex items-start gap-2.5">
        <Sparkles className="mt-0.5 size-5 shrink-0 text-brand" />
        <div>
          <h3 className="text-[15px] font-bold tracking-tight text-ink">Set up with AI</h3>
          <p className="mt-0.5 text-[12px] text-ink-3">
            Describe prices and commissions for levels and courses in one go. You get a review
            table — nothing is saved until you apply it.
          </p>
        </div>
      </header>

      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        rows={3}
        placeholder={EXAMPLES[0]}
        className="input w-full resize-y py-2 text-[13px]"
      />
      <div className="flex flex-wrap gap-1.5">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            type="button"
            onClick={() => setPrompt(ex)}
            className="rounded-full border border-line bg-card-2 px-2.5 py-1 text-left text-[11px] text-ink-2 hover:border-brand/40"
          >
            {ex.length > 70 ? `${ex.slice(0, 70)}…` : ex}
          </button>
        ))}
      </div>
      <div>
        <button type="button" className={btn("primary", "sm")} disabled={busy || !prompt.trim()} onClick={() => void draft()}>
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
          {busy ? "Drafting…" : "Draft setup"}
        </button>
      </div>

      {error && <div className="card border-danger/30 bg-danger/5 p-3 text-[12px] text-danger">{error}</div>}

      {rows && (
        <div className="space-y-3">
          {notes.length > 0 && (
            <ul className="card list-disc space-y-0.5 border-warning/30 bg-warning/5 p-3 pl-7 text-[12px] text-ink-2">
              {notes.map((n, i) => (
                <li key={i}>{n}</li>
              ))}
            </ul>
          )}
          {!canWrite && <p className="text-[12px] text-warning">Read-only — applying prices needs finance.write.</p>}

          <div className="overflow-x-auto rounded-xl border border-line">
            <table className="w-full min-w-[900px] text-[12px]">
              <thead className="bg-card-2 text-left text-[11px] font-bold uppercase text-ink-3">
                <tr>
                  <th className="px-3 py-2">Apply</th>
                  <th className="px-3 py-2">Item</th>
                  <th className="px-3 py-2">Price ₹</th>
                  <th className="px-3 py-2">Commission</th>
                  <th className="px-3 py-2">Cap ₹</th>
                  <th className="px-3 py-2">Hold days</th>
                  <th className="px-3 py-2">Active</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <ReviewRow key={r.key} row={r} canWrite={canWrite && !applying} onChange={(p) => update(r.key, p)} />
                ))}
              </tbody>
            </table>
          </div>

          {canWrite && (
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                className={btn("primary", "sm")}
                disabled={applying || selected.length === 0 || blocked.length > 0}
                onClick={() => setConfirm(true)}
              >
                {applying ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
                Apply {selected.length} change{selected.length === 1 ? "" : "s"}
              </button>
              {blocked.length > 0 && (
                <span className="text-[12px] text-danger">Fix or skip {blocked.length} row(s) with errors first.</span>
              )}
            </div>
          )}
        </div>
      )}

      <Modal
        open={confirm}
        onClose={() => setConfirm(false)}
        title={`Apply ${selected.length} change${selected.length === 1 ? "" : "s"}?`}
        sub="Each row is saved one by one. Future sales use the new numbers; past sales are not changed."
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className={btn("soft", "sm")} onClick={() => setConfirm(false)}>
              Cancel
            </button>
            <button type="button" className={btn("primary", "sm")} onClick={() => void apply()}>
              Apply
            </button>
          </div>
        }
      >
        <ul className="space-y-1.5 text-[13px]">
          {selected.map((r) => (
            <li key={r.key}>
              <b>{r.label}</b> — {summary(r)}
            </li>
          ))}
        </ul>
      </Modal>
    </div>
  );
}

function summary(r: Row): string {
  const p = r.proposed;
  if (r.kind === "course" && !num(p.price)) return "make free";
  const comm = p.commissionKind === "flat" ? `₹${p.commissionValue} flat` : `${p.commissionValue}%`;
  return `₹${num(p.price).toLocaleString("en-IN")}, ${comm}${p.commissionKind === "percent" && num(p.cap) ? ` capped ₹${num(p.cap).toLocaleString("en-IN")}` : ""}, ${p.holdDays}-day hold${p.active ? "" : ", inactive"}`;
}

function ReviewRow({
  row,
  canWrite,
  onChange,
}: {
  row: Row;
  canWrite: boolean;
  onChange: (p: Partial<Row>) => void;
}) {
  const p = row.proposed;
  const set = <K extends keyof Cells>(k: K, v: Cells[K]) => onChange({ proposed: { ...p, [k]: v } });
  const hl = (k: keyof Cells) => (changed(row, k) ? "bg-brand/10 ring-1 ring-brand/40" : "");
  const was = (k: keyof Cells) =>
    row.current && changed(row, k) ? (
      <span className="block text-[10px] text-ink-3 line-through">{String(row.current[k]) || "—"}</span>
    ) : null;
  const problem = row.include ? rowProblem(row) : null;
  const price = num(p.price);

  return (
    <tr className={cn("border-t border-line align-top", !row.include && "opacity-50")}>
      <td className="px-3 py-2">
        <input
          type="checkbox"
          checked={row.include}
          disabled={!canWrite || row.status === "ok"}
          onChange={(e) => onChange({ include: e.target.checked })}
          aria-label={`Include ${row.label}`}
        />
      </td>
      <td className="px-3 py-2">
        {row.kind === "level" ? <LevelChip level={row.id} /> : <span className="font-semibold">{row.label}</span>}
        {!row.current && <span className="ml-1 text-[10px] text-info">new</span>}
        <p className="mt-1 text-[11px] text-success">
          {exampleLine(price, p.commissionKind, Number(p.commissionValue) || 0, p.commissionKind === "flat" ? null : num(p.cap) || null)}
        </p>
        {problem && <p className="mt-1 text-[11px] text-danger">{problem}</p>}
        {row.status === "ok" && (
          <p className="mt-1 flex items-center gap-1 text-[11px] text-success">
            <Check className="size-3" /> Saved
          </p>
        )}
        {row.status === "failed" && (
          <p className="mt-1 flex items-center gap-1 text-[11px] text-danger">
            <X className="size-3" /> {row.error}
          </p>
        )}
      </td>
      <td className="px-3 py-2">
        {was("price")}
        <input className={cn("input w-24", hl("price"))} type="number" min={0} disabled={!canWrite} value={p.price} onChange={(e) => set("price", e.target.value)} />
      </td>
      <td className="px-3 py-2">
        {(was("commissionKind") || was("commissionValue")) && row.current && (
          <span className="block text-[10px] text-ink-3 line-through">
            {row.current.commissionKind === "flat" ? `₹${row.current.commissionValue}` : `${row.current.commissionValue}%`}
          </span>
        )}
        <div className="flex items-center gap-1">
          <select
            className={cn("input h-9 w-16 px-1", hl("commissionKind"))}
            disabled={!canWrite}
            value={p.commissionKind}
            onChange={(e) => set("commissionKind", e.target.value as CommissionKind)}
          >
            <option value="percent">%</option>
            <option value="flat">₹</option>
          </select>
          <input className={cn("input w-20", hl("commissionValue"))} type="number" min={0} disabled={!canWrite} value={p.commissionValue} onChange={(e) => set("commissionValue", e.target.value)} />
        </div>
      </td>
      <td className="px-3 py-2">
        {was("cap")}
        <input
          className={cn("input w-24", hl("cap"))}
          type="number"
          min={0}
          placeholder="No cap"
          disabled={!canWrite || p.commissionKind === "flat"}
          value={p.commissionKind === "flat" ? "" : p.cap}
          onChange={(e) => set("cap", e.target.value)}
        />
      </td>
      <td className="px-3 py-2">
        {was("holdDays")}
        <input className={cn("input w-20", hl("holdDays"))} type="number" min={0} max={180} disabled={!canWrite} value={p.holdDays} onChange={(e) => set("holdDays", e.target.value)} />
      </td>
      <td className={cn("px-3 py-2", changed(row, "active") && "bg-brand/10")}>
        <Switch on={p.active} disabled={!canWrite} onToggle={() => set("active", !p.active)} label="Active" />
      </td>
    </tr>
  );
}
