"use client";

/**
 * Member levels & feature flags — the screen that decides what every account
 * can do.
 *
 * It replaces a page that toggled a hardcoded array in React state and saved
 * nothing. Every control here writes to the tables the enforcement triggers
 * read, so a change lands on the next request with no deploy:
 *
 *   Enforcement   system_settings.entitlements.mode — off | warn | hard
 *   Matrix        level_entitlements — what each of BOSS/UBM/MSGB/SIP/VKM gets
 *   Kill-switch   platform_features.global_enabled — off for everyone, any level
 *   Denials       what warn mode caught, so `hard` is an informed decision
 *
 * The matrix used to be keyed on the subscription plan. Since migration 0202 it
 * is keyed on the member level, because that is the only axis members actually
 * sit on now — and the registry itself was pruned at the same time to the
 * features something in the product really enforces, so every flag on this
 * screen changes something.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Ban,
  Check,
  Flag,
  Infinity as InfinityIcon,
  Loader2,
  Search,
  ShieldCheck,
  TriangleAlert,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { toast } from "@/lib/store";
import {
  LEVEL_ORDER,
  MODE_COPY,
  denialSummary,
  formatLimit,
  getEnforcementMode,
  listEntitlements,
  listFeatures,
  parseLimit,
  saveEntitlement,
  saveFeature,
  setEnforcementMode,
  type DenialSummaryRow,
  type EnforcementMode,
  type LevelEntitlement,
  type PlatformFeature,
} from "@/lib/plan-features";
import { JOURNEY_STAGES, journeyStage, type JourneyKey } from "@/lib/uniklife";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead, Table } from "./widgets";

/**
 * Two views over the same data.
 *
 * `flags` — Platform & Settings → Feature flags & kill-switch: enforcement mode,
 * the per-feature global switch and the denial log.
 * `levels` — Learning & Events → Progression: the Uniklife level matrix, which is
 * member progression rather than platform configuration.
 */
export function PlanFeaturesAdmin({ view = "flags" }: { view?: "flags" | "levels" }) {
  const [features, setFeatures] = useState<PlatformFeature[]>([]);
  const [ents, setEnts] = useState<LevelEntitlement[]>([]);
  const [mode, setMode] = useState<EnforcementMode>("warn");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    const [f, e, m] = await Promise.all([listFeatures(), listEntitlements(), getEnforcementMode()]);
    setLoading(false);
    if (f.error) return toast(f.error, "danger");
    if (e.error) return toast(e.error, "danger");
    setFeatures(f.data);
    setEnts(e.data);
    setMode(m);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function changeMode(next: EnforcementMode) {
    const prev = mode;
    setMode(next);
    const { error } = await setEnforcementMode(next);
    if (error) {
      setMode(prev);
      return toast(error, "danger");
    }
    toast(`Enforcement set to ${MODE_COPY[next].label.toLowerCase()}`, "success");
  }

  const metered = features.filter((f) => f.is_metered).length;
  const disabled = features.filter((f) => !f.global_enabled).length;

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-16 text-ink-3">
        <Loader2 className="size-4 animate-spin" /> Loading feature flags…
      </div>
    );
  }

  if (view === "levels") {
    return (
      <div className="space-y-4">
        <SectionHead
          title="Level matrix"
          sub="What each Uniklife level can do and how much of it — live, no deploy. Enforcement mode lives under Platform & Settings → Feature flags."
        />
        <LevelsTab features={features} ents={ents} onSaved={load} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="Feature flags & kill-switch"
        sub="Whether limits are enforced and which features are switched on — live, no deploy. Every flag listed here is read by something real: a database trigger, an edge function or a screen. The level matrix is under Learning & Events → Progression."
      />

      <EnforcementBanner mode={mode} onChange={changeMode} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Features" value={String(features.length)} icon={Flag} tone="brand" />
        <Kpi label="Metered" value={String(metered)} icon={ShieldCheck} tone="info" />
        <Kpi label="Killed globally" value={String(disabled)} icon={Ban} tone={disabled ? "danger" : "muted"} />
      </div>

      <Tabs
        urlKey="tab"
        items={[
          {
            id: "flags",
            label: "Feature flags",
            content: <FlagsTab features={features} onSaved={load} />,
          },
          { id: "denials", label: "Denials", content: <DenialsTab mode={mode} /> },
        ]}
      />
    </div>
  );
}

/* ---------------------------- enforcement mode ---------------------------- */

function EnforcementBanner({ mode, onChange }: { mode: EnforcementMode; onChange: (m: EnforcementMode) => void }) {
  const copy = MODE_COPY[mode];
  return (
    <div
      className={cn(
        "card space-y-3 p-4",
        mode === "hard" && "border border-success/30 bg-success/5",
        mode === "warn" && "border border-warning/30 bg-warning/5",
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={cn(
            "flex size-10 shrink-0 items-center justify-center rounded-xl",
            mode === "hard" ? "bg-success/10 text-success" : mode === "warn" ? "bg-warning/10 text-warning" : "bg-card-2 text-ink-3",
          )}
        >
          {mode === "hard" ? <ShieldCheck className="size-5" /> : <TriangleAlert className="size-5" />}
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center gap-2 text-[13px] font-bold">
            Enforcement <Pill tone={copy.tone}>{copy.label}</Pill>
          </p>
          <p className="text-[11px] text-ink-3">{copy.desc}</p>
        </div>
        <div className="flex gap-1.5">
          {(["off", "warn", "hard"] as const).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => onChange(m)}
              className={cn(
                "rounded-full px-3 py-1.5 text-[12px] font-semibold capitalize",
                mode === m ? "bg-brand text-white" : "bg-card-2 text-ink-2 hover:text-ink",
              )}
            >
              {MODE_COPY[m].label}
            </button>
          ))}
        </div>
      </div>
      {mode === "warn" ? (
        <p className="text-[11px] text-ink-3">
          Check the <span className="font-semibold">Denials</span> tab before switching to Enforced — it lists exactly who
          would have been blocked and on which feature.
        </p>
      ) : null}
    </div>
  );
}

/* ------------------------------ level matrix ------------------------------ */

/**
 * One feature × five levels, read straight off `level_entitlements`.
 *
 * Boolean features are a switch per level. Metered ones are a switch and a
 * number, because "can this level post at all" and "how many posts a month" are
 * different questions and the old single-control cell could not answer both —
 * that is exactly the monthly post cap this screen exists to set.
 *
 * A cell with no row is shown as not granted rather than invented as a default,
 * because that is what `effective_entitlement` does with it.
 */
function LevelsTab({
  features,
  ents,
  onSaved,
}: {
  features: PlatformFeature[];
  ents: LevelEntitlement[];
  onSaved: () => void;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  const byCell = useMemo(() => {
    const m = new Map<string, LevelEntitlement>();
    for (const e of ents) m.set(`${e.level_key}:${e.feature_key}`, e);
    return m;
  }, [ents]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return features;
    return features.filter(
      (f) => f.name.toLowerCase().includes(q) || f.feature_key.toLowerCase().includes(q) || f.category.includes(q),
    );
  }, [features, query]);

  const groups = useMemo(() => {
    const m = new Map<string, PlatformFeature[]>();
    for (const f of shown) m.set(f.category, [...(m.get(f.category) ?? []), f]);
    return [...m.entries()];
  }, [shown]);

  async function save(f: PlatformFeature, level: JourneyKey, patch: { enabled?: boolean; limit_value?: number | null }) {
    const cell = byCell.get(`${level}:${f.feature_key}`);
    const key = `${level}:${f.feature_key}`;
    setBusy(key);
    const { error } = await saveEntitlement({
      level_key: level,
      feature_key: f.feature_key,
      enabled: patch.enabled ?? cell?.enabled ?? false,
      limit_value: patch.limit_value !== undefined ? patch.limit_value : (cell?.limit_value ?? null),
      limit_unit: f.is_metered ? f.limit_unit : null,
    });
    setBusy(null);
    if (error) return toast(error, "danger");
    onSaved();
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-xl bg-card-2 px-3 py-2">
          <Search className="size-4 shrink-0 text-ink-3" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a feature…"
            className="min-w-0 flex-1 bg-transparent text-[13px] outline-none"
          />
        </label>
        <p className="text-[11px] text-ink-3">
          Limits accept <span className="font-semibold">unlimited</span>, <span className="font-semibold">none</span>,
          or a number — and <span className="font-semibold">5 GB</span> / <span className="font-semibold">50 MB</span> for storage.
        </p>
      </div>

      {groups.map(([category, rows]) => (
        <Panel key={category} title={category} sub={`${rows.length} feature${rows.length === 1 ? "" : "s"}`}>
          <div className="scroll-rail -mx-1 px-1 pt-1">
            <table className="w-full min-w-[720px] border-separate border-spacing-y-1.5">
              <thead>
                <tr>
                  <th className="w-[34%] px-2 pb-1 text-left text-[11px] font-semibold uppercase tracking-wide text-ink-3">
                    Feature
                  </th>
                  {JOURNEY_STAGES.map((st) => (
                    <th key={st.key} className="px-2 pb-1 text-center text-[11px] font-bold" style={{ color: st.color }}>
                      {st.code}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((f) => (
                  <tr key={f.feature_key} className="align-top">
                    <td className="rounded-l-xl bg-card-2 px-3 py-2">
                      <p className="text-[13px] font-bold">{f.name}</p>
                      <p className="font-mono text-[10px] text-ink-3">{f.feature_key}</p>
                      {!f.global_enabled ? (
                        <Pill tone="danger">killed globally — every level below is ignored</Pill>
                      ) : null}
                    </td>
                    {LEVEL_ORDER.map((level, i) => {
                      const cell = byCell.get(`${level}:${f.feature_key}`);
                      const on = cell?.enabled ?? false;
                      const cellKey = `${level}:${f.feature_key}`;
                      return (
                        <td
                          key={level}
                          className={cn(
                            "bg-card-2 px-2 py-2 text-center",
                            i === LEVEL_ORDER.length - 1 && "rounded-r-xl",
                            busy === cellKey && "opacity-50",
                          )}
                        >
                          <button
                            type="button"
                            disabled={busy === cellKey}
                            onClick={() => void save(f, level, { enabled: !on })}
                            className={cn(
                              "mx-auto flex size-7 items-center justify-center rounded-lg",
                              on ? "bg-success/15 text-success" : "bg-danger/10 text-danger",
                            )}
                            aria-label={`${f.name} for ${level}`}
                          >
                            {on ? <Check className="size-4" /> : <Ban className="size-4" />}
                          </button>
                          {f.is_metered ? (
                            <LimitCell
                              value={cell?.limit_value ?? null}
                              unit={f.limit_unit}
                              disabled={!on || busy === cellKey}
                              onCommit={(v) => void save(f, level, { limit_value: v })}
                            />
                          ) : null}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ))}

      {groups.length === 0 ? (
        <p className="py-10 text-center text-[13px] text-ink-3">No feature matches “{query}”.</p>
      ) : null}
    </div>
  );
}

/**
 * The number half of a metered cell.
 *
 * Kept as local text until blur or Enter so that typing "150" does not fire a
 * write at "1" and again at "15"; -1 is shown as the infinity glyph because
 * "-1" in a limit column reads like a bug.
 */
function LimitCell({
  value,
  unit,
  disabled,
  onCommit,
}: {
  value: number | null;
  unit: PlatformFeature["limit_unit"];
  disabled: boolean;
  onCommit: (next: number | null) => void;
}) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? formatLimit(value, unit);

  function commit() {
    if (text === null) return;
    const next = parseLimit(text, unit);
    setText(null);
    if (next !== value) onCommit(next);
  }

  return (
    <div className="mt-1 flex items-center justify-center gap-1">
      {value !== null && value < 0 && text === null ? (
        <InfinityIcon className="size-3.5 text-ink-3" />
      ) : (
        <input
          value={shown}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
            if (e.key === "Escape") setText(null);
          }}
          className="w-16 rounded-md bg-card px-1 py-0.5 text-center text-[11px] font-semibold tabular-nums outline-none disabled:opacity-40"
        />
      )}
      {value !== null && value < 0 && text === null ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => setText("")}
          className="text-[10px] font-semibold text-ink-3 hover:text-ink"
        >
          set
        </button>
      ) : null}
    </div>
  );
}

/* ------------------------------ kill-switches ----------------------------- */

function FlagsTab({ features, onSaved }: { features: PlatformFeature[]; onSaved: () => void }) {
  /**
   * The switch shows what the database says, not what was clicked.
   *
   * `saveFeature` can now come back with a real failure — an RLS-blocked write
   * used to report success — so the row is marked busy while it saves and only
   * moves once the reload confirms it. A switch that flips optimistically and
   * then quietly flips back is exactly how "I disabled Products and nothing
   * happened" got missed.
   */
  const [busy, setBusy] = useState<string | null>(null);

  async function toggle(f: PlatformFeature) {
    setBusy(f.feature_key);
    const { error } = await saveFeature(f.feature_key, { global_enabled: !f.global_enabled });
    setBusy(null);
    if (error) return toast(error, "danger");
    toast(`${f.name} ${f.global_enabled ? "switched off everywhere" : "switched back on"}`, "success");
    onSaved();
  }
  async function setRollout(f: PlatformFeature, pct: number) {
    const { error } = await saveFeature(f.feature_key, { rollout_percent: pct });
    if (error) return toast(error, "danger");
    onSaved();
  }

  /* Surfaces are whole sections of the product, not plan perks, so they lead —
     they are the switches someone opens this tab to find. */
  const surfaces = features.filter((f) => f.category === "surfaces");
  /* Held-back sections are opt-in on every client: hidden until this switch is
     on, including while a member's access is still loading or offline. */
  const OPT_IN_NOTE: Record<string, string> = {
    "surface.communities":
      "Controls Communities on web, mobile web, Android and iOS. Off (default): hidden everywhere — nav, Explore, search, create menus, rails and /community pages. Admin keeps full access.",
    "surface.tracker":
      "Opt-in: hidden on web and the apps until switched on.",
  };
  const rest = features.filter((f) => f.category !== "surfaces");

  const row = (f: PlatformFeature) => (
    <div
      key={f.feature_key}
      className={cn(
        "card flex flex-wrap items-center gap-3 p-3.5",
        busy === f.feature_key && "opacity-60",
        !f.global_enabled && "border border-danger/25 bg-danger/[0.03]",
      )}
    >
      {busy === f.feature_key ? (
        <Loader2 className="size-4 shrink-0 animate-spin text-ink-3" />
      ) : (
        <Flag className={cn("size-4 shrink-0", f.global_enabled ? "text-success" : "text-danger")} />
      )}
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
          {f.name}
          <Pill tone="muted">{f.category}</Pill>
          {f.is_metered ? <Pill tone="info">metered · {f.limit_unit}</Pill> : null}
          {!f.global_enabled ? <Pill tone="danger">hidden from everyone</Pill> : null}
        </p>
        <p className="text-[11px] text-ink-3">
          {f.description || <code className="font-mono text-[10px]">{f.feature_key}</code>}
        </p>
        {OPT_IN_NOTE[f.feature_key] ? (
          <p className="mt-0.5 text-[11px] font-semibold text-ink-2">{OPT_IN_NOTE[f.feature_key]}</p>
        ) : null}
      </div>
      {/* Rollout is meaningless for a section — it is on the platform or it is
          not — so the slider stays with the metered plan features. */}
      {f.category === "surfaces" ? null : (
        <div className="hidden w-44 items-center gap-2 sm:flex">
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={f.rollout_percent}
            onChange={(e) => void setRollout(f, Number(e.target.value))}
            className="h-1.5 flex-1 accent-[var(--brand)]"
            aria-label={`${f.name} rollout`}
          />
          <span className="w-9 text-right text-[11px] font-semibold text-ink-3">{f.rollout_percent}%</span>
        </div>
      )}
      <Switch
        on={f.global_enabled}
        onToggle={() => void toggle(f)}
        disabled={busy === f.feature_key}
        label={f.name}
      />
    </div>
  );

  return (
    <div className="space-y-4">
      {surfaces.length > 0 ? (
        <Panel
          title="Sections"
          sub="Whole areas of the product. Off means the tab, the nav row and the page are gone for everyone, on web and in the app."
        >
          <div className="space-y-2 pt-1">{surfaces.map(row)}</div>
        </Panel>
      ) : null}

      <Panel title="Plan features" sub="The kill-switch wins over every plan — the fastest way to pull something that is misbehaving without a deploy.">
        <div className="space-y-2 pt-1">{rest.map(row)}</div>
      </Panel>
    </div>
  );
}

/* --------------------------------- denials -------------------------------- */

function DenialsTab({ mode }: { mode: EnforcementMode }) {
  const [rows, setRows] = useState<DenialSummaryRow[]>([]);
  const [days, setDays] = useState(7);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let live = true;
    setLoading(true);
    void denialSummary(days).then((r) => {
      if (!live) return;
      setLoading(false);
      if (r.error) return toast(r.error, "danger");
      setRows(r.data);
    });
    return () => {
      live = false;
    };
  }, [days]);

  const total = rows.reduce((a, r) => a + Number(r.denials), 0);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[12px] text-ink-3">
          {mode === "hard"
            ? "Every row here is a user who was blocked."
            : "Every row here is a user who would be blocked once you switch to Enforced."}
        </p>
        <div className="flex gap-1.5">
          {[1, 7, 30].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={cn(
                "rounded-full px-3 py-1 text-[11px] font-semibold",
                days === d ? "bg-brand text-white" : "bg-card-2 text-ink-2",
              )}
            >
              {d}d
            </button>
          ))}
        </div>
      </div>

      <Panel title={`Denials · last ${days} day${days === 1 ? "" : "s"}`} sub={`${total} in total`}>
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-ink-3">
            <Loader2 className="size-4 animate-spin" /> Loading…
          </div>
        ) : rows.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-ink-3">
            Nothing hit a limit in this window. {mode === "warn" ? "Switching to Enforced would block nobody." : ""}
          </p>
        ) : (
          <Table head={["Feature", "Plan", "Denials", "Users", "Blocked"]}>
            {rows.map((r) => (
              <tr key={`${r.plan_key}:${r.feature_key}`}>
                <td className="px-4 py-2.5 font-mono text-[11px] font-semibold">{r.feature_key}</td>
                <td className="px-4 py-2.5">
                  <Pill tone={r.plan_key === "free" ? "muted" : "brand"}>{r.plan_key}</Pill>
                </td>
                <td className="px-4 py-2.5 tabular-nums text-[12px]">{r.denials}</td>
                <td className="px-4 py-2.5 tabular-nums text-[12px]">{r.users}</td>
                <td className="px-4 py-2.5">
                  {Number(r.enforced) > 0 ? (
                    <Pill tone="danger">{r.enforced} blocked</Pill>
                  ) : (
                    <Pill tone="warning">warned only</Pill>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  );
}
