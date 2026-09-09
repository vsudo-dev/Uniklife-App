"use client";

/**
 * Plans & feature flags — the screen that decides what every account can do.
 *
 * It replaces a page that toggled a hardcoded array in React state and saved
 * nothing. Every control here writes to the tables the enforcement triggers
 * read, so a change lands on the next request with no deploy:
 *
 *   Enforcement   system_settings.entitlements.mode — off | warn | hard
 *   Matrix        plan_entitlements  — what each plan gets, and how much
 *   Kill-switch   platform_features.global_enabled — off for everyone, any plan
 *   Denials       what warn mode caught, so `hard` is an informed decision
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
  MODE_COPY,
  PLAN_ORDER,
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
  type PlanEntitlement,
  type PlatformFeature,
} from "@/lib/plan-features";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead, Table } from "./widgets";

export function PlanFeaturesAdmin() {
  const [features, setFeatures] = useState<PlatformFeature[]>([]);
  const [ents, setEnts] = useState<PlanEntitlement[]>([]);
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
        <Loader2 className="size-4 animate-spin" /> Loading the plan matrix…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="Plans & feature flags"
        sub="What each plan can do, how much of it, and whether limits are enforced — live, no deploy"
      />

      <EnforcementBanner mode={mode} onChange={changeMode} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Features" value={String(features.length)} icon={Flag} tone="brand" />
        <Kpi label="Metered" value={String(metered)} icon={ShieldCheck} tone="info" />
        <Kpi label="Killed globally" value={String(disabled)} icon={Ban} tone={disabled ? "danger" : "muted"} />
        <Kpi label="Plans" value={String(PLAN_ORDER.length)} icon={Check} tone="success" />
      </div>

      <Tabs
        urlKey="tab"
        items={[
          {
            id: "matrix",
            label: "Plan matrix",
            content: <MatrixTab features={features} ents={ents} onSaved={load} />,
          },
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

/* ------------------------------- plan matrix ------------------------------ */

function MatrixTab({
  features,
  ents,
  onSaved,
}: {
  features: PlatformFeature[];
  ents: PlanEntitlement[];
  onSaved: () => void;
}) {
  const [query, setQuery] = useState("");

  const byCell = useMemo(() => {
    const m = new Map<string, PlanEntitlement>();
    for (const e of ents) m.set(`${e.plan_key}:${e.feature_key}`, e);
    return m;
  }, [ents]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = features.filter(
      (f) => !q || f.name.toLowerCase().includes(q) || f.feature_key.toLowerCase().includes(q) || f.category.toLowerCase().includes(q),
    );
    const m = new Map<string, PlatformFeature[]>();
    for (const f of list) m.set(f.category, [...(m.get(f.category) ?? []), f]);
    return [...m.entries()];
  }, [features, query]);

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-3" />
        <input
          className="input w-full pl-9"
          placeholder="Find a feature — try “posts”, “catalogue”, “ai”"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      <p className="text-[11px] text-ink-3">
        Type a number for a cap, <code className="text-[10px]">unlimited</code> for no cap, or{" "}
        <code className="text-[10px]">none</code> to allow the feature with nothing left. Storage accepts{" "}
        <code className="text-[10px]">5 GB</code>. The toggle decides whether the plan gets the feature at all.
      </p>

      {groups.map(([category, list]) => (
        <Panel key={category} title={category}>
          <div className="scrollbar-thin overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-line">
                  <th className="px-3 py-2 text-[10px] font-bold tracking-wide text-ink-3 uppercase">Feature</th>
                  {PLAN_ORDER.map((p) => (
                    <th key={p} className="px-3 py-2 text-[10px] font-bold tracking-wide text-ink-3 uppercase">
                      {p}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.map((f) => (
                  <tr key={f.feature_key} className={cn("border-b border-line/60", !f.global_enabled && "opacity-50")}>
                    <td className="px-3 py-2.5">
                      <p className="flex items-center gap-1.5 text-[12px] font-semibold">
                        {f.name}
                        {!f.global_enabled ? <Pill tone="danger">killed</Pill> : null}
                      </p>
                      <code className="font-mono text-[10px] text-ink-3">{f.feature_key}</code>
                    </td>
                    {PLAN_ORDER.map((plan) => (
                      <td key={plan} className="px-3 py-2.5">
                        <MatrixCell
                          plan={plan}
                          feature={f}
                          row={byCell.get(`${plan}:${f.feature_key}`)}
                          onSaved={onSaved}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ))}
      {groups.length === 0 ? (
        <Panel>
          <p className="py-6 text-center text-[13px] text-ink-3">Nothing matches “{query}”.</p>
        </Panel>
      ) : null}
    </div>
  );
}

function MatrixCell({
  plan,
  feature,
  row,
  onSaved,
}: {
  plan: string;
  feature: PlatformFeature;
  row?: PlanEntitlement;
  onSaved: () => void;
}) {
  const enabled = row?.enabled ?? false;
  const [text, setText] = useState(() => formatLimit(row?.limit_value ?? null, feature.limit_unit));
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setText(formatLimit(row?.limit_value ?? null, feature.limit_unit));
  }, [row?.limit_value, feature.limit_unit]);

  async function persist(next: { enabled?: boolean; limit_value?: number | null }) {
    setBusy(true);
    const { error } = await saveEntitlement({
      plan_key: plan,
      feature_key: feature.feature_key,
      enabled: next.enabled ?? enabled,
      limit_value: next.limit_value !== undefined ? next.limit_value : (row?.limit_value ?? null),
      limit_unit: feature.limit_unit,
    });
    setBusy(false);
    if (error) return toast(error, "danger");
    onSaved();
  }

  return (
    <div className="flex items-center gap-2">
      <Switch on={enabled} onToggle={() => void persist({ enabled: !enabled })} label={`${feature.name} on ${plan}`} />
      {feature.is_metered || feature.limit_unit ? (
        <input
          className="input h-8 w-24 text-[11px]"
          value={text}
          disabled={!enabled || busy}
          onChange={(e) => setText(e.target.value)}
          onBlur={() => {
            const parsed = parseLimit(text, feature.limit_unit);
            if (parsed === (row?.limit_value ?? null)) {
              setText(formatLimit(row?.limit_value ?? null, feature.limit_unit));
              return;
            }
            void persist({ limit_value: parsed });
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") (e.target as HTMLInputElement).blur();
          }}
        />
      ) : (
        <span className="text-[11px] text-ink-3">{enabled ? "Included" : "—"}</span>
      )}
      {row?.limit_value != null && row.limit_value < 0 ? <InfinityIcon className="size-3.5 text-brand" /> : null}
    </div>
  );
}

/* ------------------------------ feature flags ----------------------------- */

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
