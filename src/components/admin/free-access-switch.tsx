"use client";

/**
 * Give every member a paid plan, free, until a date.
 *
 * The alternative was a complimentary membership per user, which is not a
 * campaign — it is thousands of rows to write, more for everyone who signs up
 * mid-window, and all of them to find again at the end. This writes one row
 * (`system_settings.free_access`); migration 0124 makes the plan resolvers read
 * it, so limits, badges and quotas all move at once and switching it off leaves
 * nothing behind to unwind.
 *
 * Two rules worth knowing before using it:
 *  · It only ever upgrades. A paying Max member during a Pro giveaway keeps Max,
 *    and nobody's real subscription, period end or renewal is touched.
 *  · The end date is the last day INCLUDED. Access lasts to 23:59 local on it.
 *
 * Starting one asks for confirmation, because the blast radius is the whole
 * platform and the switch is two centimetres from the monthly-billing one.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { Gift, Loader2 } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { confirmDialog } from "@/lib/confirm";
import {
  fetchFreeAccess,
  freeAccessEndsLabel,
  freeAccessPlanLabel,
  isFreeAccessLive,
  saveFreeAccess,
  type FreeAccessConfig,
  type FreeAccessPlan,
} from "@/lib/free-access";
import type { DbPlan } from "@/lib/monetization";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Pill } from "./widgets";

/** A `<input type="date">` value for the local day of an ISO timestamp. */
function toDateInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * The chosen day, inclusive. "Until the 14th" means access still works on the
 * 14th — ending it at midnight would cut a day off every campaign.
 */
function fromDateInput(value: string): string | null {
  if (!value) return null;
  const [y, m, d] = value.split("-").map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 23, 59, 59, 999).toISOString();
}

function plusDays(n: number): string {
  const d = new Date();
  d.setDate(d.getDate() + n - 1); // n days of access, today included
  return toDateInput(d.toISOString());
}

function daysLeft(iso: string | null): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso) - Date.now();
  if (!Number.isFinite(ms) || ms <= 0) return 0;
  return Math.ceil(ms / 86_400_000);
}

export function FreeAccessSwitch({ plans }: { plans: DbPlan[] }) {
  const [saved, setSaved] = useState<FreeAccessConfig | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [planKey, setPlanKey] = useState<FreeAccessPlan>("max");
  const [date, setDate] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const c = await fetchFreeAccess(true);
    setSaved(c);
    setEnabled(c.enabled);
    setPlanKey(c.planKey);
    setDate(toDateInput(c.expiresAt));
    setNote(c.note ?? "");
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  /* Only tiers the entitlement registry actually has rows for can be given
     away — a custom plan key would resolve to free and grant nothing. */
  const options = useMemo(() => {
    const seen = new Map<FreeAccessPlan, string>();
    for (const p of plans) {
      const tier: FreeAccessPlan | null =
        p.key === "pro" || p.key === "starter" || p.key === "professional"
          ? "pro"
          : p.key === "max" || p.key === "business" || p.key === "enterprise"
            ? "max"
            : null;
      if (tier && !seen.has(tier)) seen.set(tier, p.name);
    }
    return [
      { key: "pro" as const, name: seen.get("pro") ?? "Pro" },
      { key: "max" as const, name: seen.get("max") ?? "Max" },
    ];
  }, [plans]);

  const live = isFreeAccessLive(saved);
  const expiresAt = fromDateInput(date);
  const dirty =
    !!saved &&
    (enabled !== saved.enabled ||
      planKey !== saved.planKey ||
      expiresAt !== saved.expiresAt ||
      (note.trim() || null) !== saved.note);

  const pastDate = enabled && expiresAt !== null && Date.parse(expiresAt) <= Date.now();
  const left = daysLeft(saved?.expiresAt ?? null);
  const planName = options.find((o) => o.key === planKey)?.name ?? freeAccessPlanLabel(planKey);

  async function commit() {
    if (saving || !dirty) return;
    if (pastDate) {
      toast("Pick an end date in the future", "danger");
      return;
    }

    // Turning it ON is the one that reaches every account at once.
    if (enabled && !saved?.enabled) {
      const until = expiresAt
        ? `until ${freeAccessEndsLabel(expiresAt)}`
        : "with no end date — it runs until you switch it off";
      const ok = await confirmDialog({
        title: `Give every member ${planName}?`,
        description: `Everyone on the platform gets ${planName} ${until}. Paying members on a higher plan keep theirs, and no subscription or renewal is changed.`,
        confirmLabel: `Start free ${planName}`,
      });
      if (!ok) return;
    }

    setSaving(true);
    const { error } = await saveFreeAccess({
      enabled,
      planKey,
      expiresAt,
      note: note.trim() || null,
    });
    setSaving(false);
    if (error) {
      toast(error, "danger");
      return;
    }
    setSaved({ enabled, planKey, expiresAt, note: note.trim() || null, updatedAt: new Date().toISOString() });
    toast(enabled ? `Free ${planName} is live for everyone` : "Free access turned off", enabled ? "success" : "info");
  }

  const loading = saved === null;

  return (
    <div className="card p-4">
      <div className="flex items-start gap-3">
        <span
          className={cn(
            "grid size-9 shrink-0 place-items-center rounded-xl",
            live ? "bg-success/10 text-success" : "bg-brand/10 text-brand",
          )}
        >
          <Gift className="size-4" />
        </span>

        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
            Free access for everyone
            {live ? (
              <Pill tone="success">Running</Pill>
            ) : saved?.enabled ? (
              <Pill tone="muted">Ended</Pill>
            ) : (
              <Pill tone="muted">Off</Pill>
            )}
          </p>
          <p className="mt-0.5 text-[12px] text-ink-3">
            {live && saved
              ? `Every member has ${freeAccessPlanLabel(saved.planKey)}${
                  saved.expiresAt
                    ? ` until ${freeAccessEndsLabel(saved.expiresAt)}${left != null ? ` · ${left} day${left === 1 ? "" : "s"} left` : ""}`
                    : " until you switch this off"
                }. Anyone already on a higher plan keeps it.`
              : "Hand the whole platform a paid plan for a set period. One switch — no subscriptions are created, and turning it off restores everyone to what they were paying for."}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setEnabled((v) => !v)}
          disabled={loading || saving}
          role="switch"
          aria-checked={enabled}
          aria-label="Free access for every member"
          className={cn(
            "relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50",
            enabled ? "bg-brand" : "bg-line-strong",
          )}
        >
          <span
            className={cn(
              "absolute top-0.5 grid size-5 place-items-center rounded-full bg-white shadow transition-all",
              enabled ? "left-[22px]" : "left-0.5",
            )}
          >
            {(loading || saving) && <Loader2 className="size-3 animate-spin text-ink-3" />}
          </span>
        </button>
      </div>

      <div className="mt-3 grid gap-3 border-t border-line pt-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <label className="block">
          <span className="mb-1.5 block text-xs font-semibold text-ink-2">Plan to give</span>
          <select
            className="input"
            value={planKey}
            onChange={(e) => setPlanKey(e.target.value as FreeAccessPlan)}
            disabled={loading || saving}
          >
            {options.map((o) => (
              <option key={o.key} value={o.key}>
                {o.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block">
          <span className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-2">Last day included</span>
            <span className="text-[11px] text-ink-3">Ends 23:59 that day</span>
          </span>
          <input
            type="date"
            className="input"
            value={date}
            min={toDateInput(new Date().toISOString())}
            onChange={(e) => setDate(e.target.value)}
            disabled={loading || saving}
          />
        </label>

        <div className="flex flex-wrap items-center gap-1.5 sm:col-span-2">
          {[7, 14, 30].map((n) => (
            <button
              key={n}
              type="button"
              className={btn("soft", "sm")}
              onClick={() => setDate(plusDays(n))}
              disabled={loading || saving}
            >
              {n} days
            </button>
          ))}
          <button
            type="button"
            className={btn("ghost", "sm")}
            onClick={() => setDate("")}
            disabled={loading || saving}
          >
            No end date
          </button>
        </div>

        <label className="block sm:col-span-2">
          <span className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-ink-2">Banner note</span>
            <span className="text-[11px] text-ink-3">Optional · shown to members</span>
          </span>
          <input
            className="input"
            value={note}
            maxLength={90}
            placeholder="Our third birthday"
            onChange={(e) => setNote(e.target.value)}
            disabled={loading || saving}
          />
        </label>
      </div>

      {pastDate && (
        <p className="mt-2 text-[11px] text-danger">
          That date has already passed — members would see nothing. Pick a later one.
        </p>
      )}
      {enabled && !date && !pastDate && (
        <p className="mt-2 text-[11px] text-warning">
          No end date: this runs until you switch it off.
        </p>
      )}

      <div className="mt-3 flex items-center justify-end gap-2">
        {dirty && (
          <button
            type="button"
            className={btn("ghost", "sm")}
            onClick={() => void load()}
            disabled={saving}
          >
            Discard
          </button>
        )}
        <button
          type="button"
          className={btn(enabled ? "primary" : "soft", "sm")}
          onClick={() => void commit()}
          disabled={loading || saving || !dirty}
        >
          {saving ? <Loader2 className="size-3.5 animate-spin" /> : null}
          {!enabled && saved?.enabled ? "Turn off free access" : enabled && !saved?.enabled ? `Start free ${planName}` : "Save changes"}
        </button>
      </div>
    </div>
  );
}
