"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2, RefreshCw, Save } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Panel, SectionHead } from "@/components/admin/widgets";
import { useStaffAccess } from "@/components/admin/staff-access";
import {
  loadAccessLimits,
  loadAccessOverview,
  saveAccessLimits,
  type AccessLimitsConfig as AccessLimits,
  type AccessOverview,
} from "@/lib/access-limits";
import { JOURNEY_STAGES } from "@/lib/uniklife";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";

type LevelKey = keyof AccessLimits["levels"];
type Overview = AccessOverview | null;

const DEVICE_RANGE = [1, 20] as const;
const STREAM_RANGE = [1, 10] as const;
const RELEASE_RANGE = [1, 60] as const;

function inRange(n: number | null, [lo, hi]: readonly [number, number]) {
  return n === null || (Number.isInteger(n) && n >= lo && n <= hi);
}

/** Parse a number input: "" → null, otherwise the number (NaN kept so validation can flag it). */
function parseNum(v: string): number | null {
  if (v.trim() === "") return null;
  return Number(v);
}

function validate(d: AccessLimits): string | null {
  if (!inRange(d.defaults.maxDevices, DEVICE_RANGE)) return "Devices per account must be 1–20.";
  if (!inRange(d.defaults.maxStreams, STREAM_RANGE)) return "Videos playing at once must be 1–10.";
  if (!inRange(d.streamReleaseMinutes, RELEASE_RANGE)) return "Free a video slot after must be 1–60 minutes.";
  for (const s of JOURNEY_STAGES) {
    const l = d.levels[s.key as LevelKey];
    if (!l) continue;
    if (!inRange(l.maxDevices, DEVICE_RANGE)) return `${s.code}: devices must be 1–20 or empty.`;
    if (!inRange(l.maxStreams, STREAM_RANGE)) return `${s.code}: videos at once must be 1–10 or empty.`;
  }
  return null;
}

function summary(d: AccessLimits): string {
  if (!d.enabled) return "Limits are off — members can sign in and watch on any number of devices.";
  const parts = [
    `Members may sign in on ${d.defaults.maxDevices} device${d.defaults.maxDevices === 1 ? "" : "s"} and watch on ${d.defaults.maxStreams} at once`,
  ];
  for (const s of JOURNEY_STAGES) {
    const l = d.levels[s.key as LevelKey];
    if (!l || (l.maxDevices === null && l.maxStreams === null)) continue;
    parts.push(`${s.code}: ${l.maxDevices ?? d.defaults.maxDevices} devices, ${l.maxStreams ?? d.defaults.maxStreams} at once`);
  }
  parts.push(d.onDeviceLimit === "block" ? "extra devices must sign one out" : "the oldest device is signed out automatically");
  if (d.staffExempt) parts.push("staff exempt");
  return parts.join(" · ");
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-[12px] font-bold text-ink-2">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-ink-3">{hint}</span>}
    </label>
  );
}

const inputCls =
  "w-full rounded-[10px] border border-line bg-card px-3 py-2 text-[13px] outline-none focus:border-brand disabled:opacity-60";

/**
 * Security & Audit → Devices & streaming: how many devices one member account may
 * be signed in on, and how many may play lesson videos at once (Netflix-style).
 * Reads/writes through `@/lib/access-limits`.
 */
export function DevicesStreamingAdmin() {
  const { can } = useStaffAccess();
  const canWrite = can("security.write") || can("security.configure") || can("*");

  const [saved, setSaved] = useState<AccessLimits | null>(null);
  const [draft, setDraft] = useState<AccessLimits | null>(null);
  const [overview, setOverview] = useState<Overview>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const [limits, ov] = await Promise.all([
      loadAccessLimits().catch((e: unknown) => {
        setLoadError(e instanceof Error ? e.message : "Could not load the limits.");
        return null;
      }),
      loadAccessOverview().catch(() => null),
    ]);
    setSaved(limits);
    setDraft(limits);
    setOverview(ov);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const dirty = useMemo(() => JSON.stringify(saved) !== JSON.stringify(draft), [saved, draft]);
  const error = draft ? validate(draft) : null;

  if (!loading && (loadError || !draft)) {
    return (
      <div className="flex items-center gap-3 p-6 text-[13px] text-danger">
        {loadError ?? "Could not load the limits."}
        <button type="button" className={btn("outline", "sm")} onClick={() => void refresh()}>
          <RefreshCw className="size-3.5" /> Retry
        </button>
      </div>
    );
  }

  if (loading || !draft) {
    return (
      <div className="flex items-center gap-2 p-6 text-[13px] text-ink-3">
        <Loader2 className="size-4 animate-spin" /> Loading device limits…
      </div>
    );
  }

  const ro = !canWrite;
  const set = (patch: Partial<AccessLimits>) => setDraft((d: AccessLimits | null) => (d ? { ...d, ...patch } : d));
  const setDefault = (k: keyof AccessLimits["defaults"], v: number | null) =>
    setDraft((d: AccessLimits | null) => (d ? { ...d, defaults: { ...d.defaults, [k]: v ?? NaN } } : d));
  const setLevel = (lvl: LevelKey, patch: Partial<AccessLimits["levels"][LevelKey]>) =>
    setDraft((d: AccessLimits | null) => (d ? { ...d, levels: { ...d.levels, [lvl]: { ...d.levels[lvl], ...patch } } } : d));

  async function save() {
    if (!draft || error) return;
    setSaving(true);
    try {
      await saveAccessLimits(draft);
    } catch (e) {
      setSaving(false);
      toast(e instanceof Error ? e.message : "Could not save the limits.", "danger");
      return;
    }
    setSaving(false);
    setSaved(draft);
    toast("Device & streaming limits saved");
  }

  const numVal = (n: number | null) => (n === null || Number.isNaN(n) ? "" : String(n));

  return (
    <div className="space-y-5 pb-20">
      <SectionHead
        title="Devices & streaming"
        sub="Limit how many devices one account can be signed in on, and how many can play lesson videos at the same time."
        actions={
          <button type="button" className={btn("outline", "sm")} onClick={() => void refresh()}>
            <RefreshCw className="size-3.5" /> Refresh
          </button>
        }
      />

      {ro && (
        <p className="rounded-[10px] bg-card-2 px-3 py-2 text-[12px] text-ink-3">
          Read-only — you need the <b>security.write</b> permission to change these limits.
        </p>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="card p-4">
          <div className="text-[11px] font-bold uppercase tracking-wide text-ink-3">Members at their device limit</div>
          <div className="mt-1 text-2xl font-extrabold">{overview ? overview.usersAtDeviceLimit : "—"}</div>
        </div>
        <div className="card p-4">
          <div className="text-[11px] font-bold uppercase tracking-wide text-ink-3">Videos playing now</div>
          <div className="mt-1 text-2xl font-extrabold">{overview ? overview.activeStreams : "—"}</div>
        </div>
      </div>

      <p className="rounded-[10px] border border-line px-3 py-2 text-[12px] text-ink-2">{summary(draft)}</p>

      <Panel title="Enforcement">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-bold">Enforce limits</div>
              <div className="text-[12px] text-ink-3">When off, nobody is limited.</div>
            </div>
            <Switch label="Enforce limits" on={draft.enabled} disabled={ro} onToggle={() => set({ enabled: !draft.enabled })} />
          </div>
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[13px] font-bold">Staff are exempt</div>
              <div className="text-[12px] text-ink-3">Staff accounts are never limited.</div>
            </div>
            <Switch label="Staff are exempt" on={draft.staffExempt} disabled={ro} onToggle={() => set({ staffExempt: !draft.staffExempt })} />
          </div>
        </div>
      </Panel>

      <Panel title="Defaults" sub="Apply to every member unless their level sets its own.">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Devices per account" hint="1–20">
            <input type="number" min={1} max={20} className={inputCls} disabled={ro}
              value={numVal(draft.defaults.maxDevices)} onChange={(e) => setDefault("maxDevices", parseNum(e.target.value))} />
          </Field>
          <Field label="Videos playing at once" hint="1–10">
            <input type="number" min={1} max={10} className={inputCls} disabled={ro}
              value={numVal(draft.defaults.maxStreams)} onChange={(e) => setDefault("maxStreams", parseNum(e.target.value))} />
          </Field>
          <Field label="Free a video slot after (minutes)"
            hint="A device that closes the app without stopping holds its slot this long. Members can always stop playback on another device to take over.">
            <input type="number" min={1} max={60} className={inputCls} disabled={ro}
              value={numVal(draft.streamReleaseMinutes)}
              onChange={(e) => set({ streamReleaseMinutes: parseNum(e.target.value) ?? NaN })} />
          </Field>
        </div>
      </Panel>

      <Panel title="When the device limit is reached">
        <div className="space-y-2" role="radiogroup">
          {([
            ["block", "Ask the member to sign out a device (like Netflix)"],
            ["evict_oldest", "Sign out their oldest device automatically"],
          ] as const).map(([v, label]) => (
            <label key={v} className="flex cursor-pointer items-center gap-2 text-[13px]">
              <input type="radio" name="onDeviceLimit" value={v} disabled={ro}
                checked={draft.onDeviceLimit === v} onChange={() => set({ onDeviceLimit: v })} />
              {label}
            </label>
          ))}
        </div>
      </Panel>

      <Panel title="Per membership level" sub="Leave empty to use the default.">
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-ink-3">
                <th className="py-2 pr-3">Level</th>
                <th className="py-2 pr-3">Devices</th>
                <th className="py-2 pr-3">Videos at once</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {JOURNEY_STAGES.map((s) => {
                const key = s.key as LevelKey;
                const l = draft.levels[key] ?? { maxDevices: null, maxStreams: null };
                const custom = l.maxDevices !== null || l.maxStreams !== null;
                return (
                  <tr key={s.key} className="border-t border-line">
                    <td className="py-2 pr-3">
                      <span className="inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold text-white" style={{ background: s.color }}>{s.code}</span>
                    </td>
                    <td className="py-2 pr-3">
                      <input type="number" min={1} max={20} className={cn(inputCls, "max-w-[140px]")} disabled={ro}
                        placeholder={`Default (${draft.defaults.maxDevices})`} value={numVal(l.maxDevices)}
                        onChange={(e) => setLevel(key, { maxDevices: parseNum(e.target.value) })} />
                    </td>
                    <td className="py-2 pr-3">
                      <input type="number" min={1} max={10} className={cn(inputCls, "max-w-[140px]")} disabled={ro}
                        placeholder={`Default (${draft.defaults.maxStreams})`} value={numVal(l.maxStreams)}
                        onChange={(e) => setLevel(key, { maxStreams: parseNum(e.target.value) })} />
                    </td>
                    <td className="py-2 text-right">
                      <button type="button" className={btn("ghost", "sm")} disabled={ro || !custom}
                        onClick={() => setLevel(key, { maxDevices: null, maxStreams: null })}>
                        Reset to default
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Panel>

      {canWrite && dirty && (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-line bg-card p-3 shadow-lg">
          <span className={cn("text-[12px]", error ? "text-danger" : "text-ink-2")}>{error ?? "You have unsaved changes."}</span>
          <div className="flex gap-2">
            <button type="button" className={btn("outline", "sm")} disabled={saving} onClick={() => setDraft(saved)}>
              Discard
            </button>
            <button type="button" className={btn("primary", "sm")} disabled={saving || !!error} onClick={() => void save()}>
              {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />} Save
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
