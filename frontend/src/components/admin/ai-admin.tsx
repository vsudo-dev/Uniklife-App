"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  PlugZap,
  RefreshCw,
  Save,
  Sparkles,
  Star,
  Trash2,
  XCircle,
  Zap,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { confirmDialog } from "@/lib/confirm";
import {
  categoryLabel,
  deleteAiService,
  emptyCustomService,
  formatTokens,
  formatUsd,
  getPlatformAiUsageSummary,
  listAiServices,
  listAiUsage,
  listProviderModels,
  MODEL_PRESETS,
  saveAiService,
  setDefaultAiService,
  setupModeFor,
  testAiConnection,
  testStepLabel,
  VENDOR_LABELS,
  type AiConnectionTestResult,
  type AiService,
  type AiServiceCategory,
  type AiServiceKind,
  type AiUsageEvent,
} from "@/lib/ai-services";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead, Table } from "./widgets";

export function AiAdmin() {
  const [services, setServices] = useState<AiService[]>([]);
  const [usage, setUsage] = useState<AiUsageEvent[]>([]);
  const [summary, setSummary] = useState({
    requests: 0,
    tokens: 0,
    cost_usd: 0,
    errors: 0,
    by_provider: [] as { key: string; requests: number }[],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<AiService | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const [svc, usg, sum] = await Promise.all([
      listAiServices(),
      listAiUsage({ limit: 80 }),
      getPlatformAiUsageSummary(),
    ]);
    if (svc.error) setError(svc.error);
    setServices(svc.data);
    setUsage(usg.data);
    if (sum.data) setSummary(sum.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const def = services.find((s) => s.is_default);
  const enabledCount = services.filter((s) => s.enabled).length;

  async function onSetDefault(id: string) {
    const { error: err } = await setDefaultAiService(id);
    if (err) {
      toast(err, "danger");
      return;
    }
    toast("Default AI updated for everyone", "success");
    await load();
  }

  async function onSave(doc: AiService) {
    setSaving(true);
    const { data, error: err } = await saveAiService(doc);
    setSaving(false);
    if (err || !data) {
      toast(err ?? "Could not save service", "danger");
      return;
    }
    toast(doc.is_default ? "Saved · this is the platform default" : "AI service saved — you can test connection now", "success");
    // Stay on editor so admin can hit Test connection with the saved id/key.
    setEditing({ ...data, api_key: doc.api_key && !/^•+$/.test(doc.api_key) ? doc.api_key : data.api_key });
    await load();
  }

  async function onDelete(id: string) {
    const svc = services.find((s) => s.id === id);
    if (svc?.is_default) {
      toast("Choose another default before deleting this service", "danger");
      return;
    }
    const ok = await confirmDialog({
      title: "Delete AI service?",
      description: "This removes the provider configuration. In-flight requests may fail until another default is set.",
      detail: svc?.name,
      confirmLabel: "Delete service",
      tone: "danger",
    });
    if (!ok) return;
    const { error: err } = await deleteAiService(id);
    if (err) {
      toast(err, "danger");
      return;
    }
    toast("Service removed", "info");
    setEditing(null);
    await load();
  }

  function startCustom() {
    const blank = emptyCustomService();
    setEditing({
      ...blank,
      category: "custom",
      vendor: "custom",
      id: "",
      has_key: false,
      created_at: "",
      updated_at: "",
      last_test_status: null,
      last_test_at: null,
      last_test_error: null,
      last_test_latency_ms: null,
      last_test_step: null,
    });
  }

  function startSelfHosted() {
    const blank = emptyCustomService();
    setEditing({
      ...blank,
      key: `selfhost_${Math.random().toString(36).slice(2, 8)}`,
      name: "Self-hosted endpoint",
      category: "open_source",
      vendor: "ollama",
      base_url: "http://127.0.0.1:11434/v1",
      model: "llama3.2",
      id: "",
      has_key: false,
      created_at: "",
      updated_at: "",
      last_test_status: null,
      last_test_at: null,
      last_test_error: null,
      last_test_latency_ms: null,
      last_test_step: null,
    });
  }

  if (editing) {
    return (
      <ServiceEditor
        doc={editing}
        saving={saving}
        onChange={setEditing}
        onSave={() => void onSave(editing)}
        onDelete={editing.id ? () => void onDelete(editing.id) : undefined}
        onBack={() => setEditing(null)}
        onTested={(patch) => {
          setEditing((d) => (d ? { ...d, ...patch } : d));
          void load();
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="AI platform"
        sub="Providers, default model for everyone, usage & cost — commercial, open-source and custom endpoints"
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
              <RefreshCw className={cn("size-3.5", loading && "animate-spin")} /> Reload
            </button>
            <button type="button" className={btn("soft", "sm")} onClick={startSelfHosted}>
              <Plus className="size-3.5" /> Self-hosted
            </button>
            <button type="button" className={btn("primary", "sm")} onClick={startCustom}>
              <Plus className="size-3.5" /> Custom / 3rd party
            </button>
          </div>
        }
      />

      {error ? (
        <div className="card border border-warning/30 bg-warning/5 p-4 text-[13px]">
          <p className="font-bold text-warning">Could not load AI services</p>
          <p className="mt-1 text-ink-2">{error}</p>
          <p className="mt-2 text-[11px] text-ink-3">
            Apply migration <code className="rounded bg-card-2 px-1">0013_ai_services.sql</code> then reload.
          </p>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Services" value={loading ? "…" : String(services.length)} icon={Sparkles} tone="ai" />
        <Kpi label="Enabled" value={loading ? "…" : String(enabledCount)} icon={Zap} tone="success" />
        <Kpi label="Requests logged" value={loading ? "…" : String(summary.requests)} icon={Sparkles} tone="brand" />
        <Kpi label="Tokens" value={loading ? "…" : formatTokens(summary.tokens)} icon={Zap} tone="info" />
      </div>

      {def ? (
        <div className="card flex flex-wrap items-center gap-3 border border-ai/25 bg-ai/5 p-4">
          <span className="flex size-10 items-center justify-center rounded-xl bg-ai/15 text-ai">
            <Star className="size-5" />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
              Platform default
              <Pill tone="ai">Everyone</Pill>
            </p>
            <p className="text-[12px] text-ink-2">
              {def.name} · <span className="font-mono text-[11px]">{def.model || "no model"}</span>
              {def.base_url ? (
                <span className="text-ink-3"> · {def.base_url}</span>
              ) : null}
            </p>
          </div>
          <button type="button" className={btn("soft", "sm")} onClick={() => setEditing(def)}>
            Configure
          </button>
        </div>
      ) : (
        <div className="card border border-warning/30 bg-warning/5 p-4 text-[13px] text-warning">
          No default AI selected. Enable a service and mark it as default so Unik AI works for all users.
        </div>
      )}

      <Tabs
        urlKey="tab"
        items={[
          {
            id: "services",
            label: "Services",
            badge: services.length || undefined,
            content: (
              <ServicesGrid
                services={services}
                loading={loading}
                onEdit={setEditing}
                onDefault={(id) => void onSetDefault(id)}
              />
            ),
          },
          {
            id: "usage",
            label: "Usage",
            content: (
              <UsagePanel
                usage={usage}
                summary={summary}
                loading={loading}
                services={services}
              />
            ),
          },
        ]}
      />
    </div>
  );
}

/* ------------------------------ services grid ----------------------------- */

function ServicesGrid({
  services,
  loading,
  onEdit,
  onDefault,
}: {
  services: AiService[];
  loading: boolean;
  onEdit: (s: AiService) => void;
  onDefault: (id: string) => void;
}) {
  const groups = useMemo(() => {
    const order: AiServiceCategory[] = ["commercial", "open_source", "custom"];
    return order.map((cat) => ({
      cat,
      label:
        cat === "commercial"
          ? "Major providers — API key only"
          : cat === "open_source"
            ? "Self-hosted / open source — full endpoint settings"
            : "Custom / 3rd party — base URL, model & key",
      hint:
        cat === "commercial"
          ? "Paste an API key, pick a model, enable, set as default."
          : "Configure base URL, model id, and optional auth.",
      items: services.filter((s) => s.category === cat),
    }));
  }, [services]);

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-16 text-ink-3">
        <Loader2 className="size-5 animate-spin" /> Loading services…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {groups.map((g) =>
        g.items.length === 0 ? null : (
          <div key={g.cat}>
            <div className="mb-2">
              <p className="text-[11px] font-bold tracking-wide text-ink-3 uppercase">{g.label}</p>
              <p className="text-[11px] text-ink-3">{g.hint}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {g.items.map((s) => {
                const mode = setupModeFor(s);
                return (
                  <div
                    key={s.id}
                    className={cn(
                      "card flex flex-col gap-2 p-4",
                      s.is_default && "border-ai/40 ring-1 ring-ai/20",
                      !s.enabled && "opacity-75",
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="truncate text-[13px] font-bold">{s.name}</p>
                        <p className="text-[11px] text-ink-3">
                          {VENDOR_LABELS[s.vendor] ?? s.vendor}
                        </p>
                      </div>
                      <div className="flex flex-wrap justify-end gap-1">
                        <Pill tone={mode === "simple" ? "brand" : "muted"}>
                          {mode === "simple" ? "API key" : "Full setup"}
                        </Pill>
                        {s.is_default ? <Pill tone="ai">Default</Pill> : null}
                        <Pill tone={s.enabled ? "success" : "muted"}>{s.enabled ? "On" : "Off"}</Pill>
                        {s.last_test_status === "passed" ? (
                          <Pill tone="success">Passed</Pill>
                        ) : s.last_test_status === "failed" ? (
                          <Pill tone="danger">Failed</Pill>
                        ) : null}
                      </div>
                    </div>
                    <p className="truncate font-mono text-[11px] text-ink-2">{s.model || "—"}</p>
                    {s.last_test_status === "failed" && s.last_test_error ? (
                      <p className="line-clamp-2 text-[10px] text-danger" title={s.last_test_error}>
                        {testStepLabel(s.last_test_step)}: {s.last_test_error}
                      </p>
                    ) : s.last_test_status === "passed" ? (
                      <p className="text-[10px] text-success">
                        Connection OK
                        {s.last_test_latency_ms != null ? ` · ${s.last_test_latency_ms}ms` : ""}
                        {s.last_test_at
                          ? ` · ${new Date(s.last_test_at).toLocaleString()}`
                          : ""}
                      </p>
                    ) : mode === "advanced" && s.base_url ? (
                      <p className="truncate text-[10px] text-ink-3" title={s.base_url}>
                        {s.base_url}
                      </p>
                    ) : (
                      <p className="text-[10px] text-ink-3">
                        {mode === "simple"
                          ? s.has_key
                            ? "Key saved · test connection recommended"
                            : "Needs API key"
                          : "Base URL + model required"}
                      </p>
                    )}
                    <div className="mt-auto flex flex-wrap gap-1.5 pt-1">
                      <button type="button" className={btn("soft", "sm")} onClick={() => onEdit(s)}>
                        {mode === "simple" ? "Add key" : "Configure"}
                      </button>
                      {!s.is_default ? (
                        <button
                          type="button"
                          className={btn("ghost", "sm")}
                          disabled={
                            !s.enabled &&
                            !s.has_key &&
                            !["ollama", "vllm", "localai", "lmstudio"].includes(s.vendor)
                          }
                          onClick={() => onDefault(s.id)}
                          title="Make this the default AI for all users"
                        >
                          <Star className="size-3.5" /> Set default
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 text-[11px] font-semibold text-ai">
                          <CheckCircle2 className="size-3.5" /> Live default
                        </span>
                      )}
                      {s.docs_url ? (
                        <a href={s.docs_url} target="_blank" rel="noreferrer" className={btn("ghost", "sm")}>
                          <ExternalLink className="size-3.5" />
                        </a>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ),
      )}
    </div>
  );
}

/* -------------------------------- usage ----------------------------------- */

function UsagePanel({
  usage,
  summary,
  loading,
  services,
}: {
  usage: AiUsageEvent[];
  summary: {
    requests: number;
    tokens: number;
    cost_usd: number;
    errors: number;
    by_provider: { key: string; requests: number }[];
  };
  loading: boolean;
  services: AiService[];
}) {
  const nameByKey = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of services) m.set(s.key, s.name);
    return m;
  }, [services]);

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Kpi label="Requests" value={String(summary.requests)} icon={Sparkles} tone="ai" />
        <Kpi label="Tokens" value={formatTokens(summary.tokens)} icon={Zap} tone="brand" />
        <Kpi label="Est. cost" value={formatUsd(summary.cost_usd)} icon={Sparkles} tone="warning" />
        <Kpi label="Errors" value={String(summary.errors)} icon={Zap} tone={summary.errors ? "danger" : "success"} />
      </div>

      {summary.by_provider.length > 0 ? (
        <Panel title="By provider">
          <div className="flex flex-wrap gap-2">
            {summary.by_provider.map((p) => (
              <Pill key={p.key} tone="muted">
                {nameByKey.get(p.key) ?? p.key}: {p.requests}
              </Pill>
            ))}
          </div>
        </Panel>
      ) : null}

      <Panel title="Recent usage" sub="Logged by ai-gateway when users chat with Unik AI">
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-ink-3">
            <Loader2 className="size-4 animate-spin" /> Loading…
          </div>
        ) : usage.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-ink-3">
            No usage yet. Requests appear after the gateway is called with a signed-in user.
          </p>
        ) : (
          <Table head={["When", "Provider", "Model", "Tokens", "Status", "Source"]}>
            {usage.map((u) => (
              <tr key={u.id}>
                <td className="px-4 py-2.5 text-[12px] text-ink-3 whitespace-nowrap">
                  {u.created_at ? new Date(u.created_at).toLocaleString() : "—"}
                </td>
                <td className="px-4 py-2.5 text-[12px] font-semibold">
                  {nameByKey.get(u.provider_key || "") ?? u.provider_key ?? "—"}
                </td>
                <td className="px-4 py-2.5 font-mono text-[11px]">{u.model || "—"}</td>
                <td className="px-4 py-2.5 tabular-nums text-[12px]">{formatTokens(u.total_tokens)}</td>
                <td className="px-4 py-2.5">
                  <Pill tone={u.status === "ok" ? "success" : "danger"}>{u.status}</Pill>
                </td>
                <td className="px-4 py-2.5 text-[11px] text-ink-3">{u.source}</td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>
    </div>
  );
}

/* -------------------------------- editor ---------------------------------- */

function ServiceEditor({
  doc,
  saving,
  onChange,
  onSave,
  onDelete,
  onBack,
  onTested,
}: {
  doc: AiService;
  saving: boolean;
  onChange: (d: AiService) => void;
  onSave: () => void;
  onDelete?: () => void;
  onBack: () => void;
  onTested?: (patch: Partial<AiService>) => void;
}) {
  const mode = setupModeFor(doc);
  const isNew = !doc.id;
  const isLockedMajor = mode === "simple" && !!doc.id;
  /* Live list when the provider has been asked, presets until then. The
     live list wins because it is the only one that can be right: presets
     are a snapshot of what existed when they were written. */
  const [liveModels, setLiveModels] = useState<string[] | null>(null);
  const [loadingModels, setLoadingModels] = useState(false);
  const presets = liveModels ?? MODEL_PRESETS[doc.vendor] ?? [];
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<AiConnectionTestResult | null>(null);

  function patch(p: Partial<AiService>) {
    /* A live list belongs to one vendor. Keeping it across a vendor change
       would offer OpenAI's models for an Anthropic key. */
    if (p.vendor && p.vendor !== doc.vendor) setLiveModels(null);
    onChange({ ...doc, ...p });
    setTestResult(null);
  }

  async function refreshModels() {
    if (!doc.id) {
      toast("Save the provider first, then refresh", "info");
      return;
    }
    setLoadingModels(true);
    const { models, error } = await listProviderModels(doc.id);
    setLoadingModels(false);
    if (error) {
      toast(error, "danger");
      return;
    }
    if (!models.length) {
      toast("The provider returned no models", "info");
      return;
    }
    setLiveModels(models);
    toast(`${models.length} models from the provider`, "success");
  }

  async function runTest() {
    if (!doc.model.trim()) {
      toast("Set a model before testing", "danger");
      return;
    }
    const hasFreshKey = !!doc.api_key && !/^•+$/.test(doc.api_key);
    if (!doc.id && !hasFreshKey && !["ollama", "vllm", "localai", "lmstudio"].includes(doc.vendor)) {
      toast("Save the service (or paste an API key) before testing", "info");
      return;
    }
    setTesting(true);
    setTestResult(null);
    const { data, error } = await testAiConnection({
      serviceId: doc.id || undefined,
      config: {
        key: doc.key,
        name: doc.name,
        vendor: doc.vendor,
        base_url: doc.base_url,
        model: doc.model,
        api_key: doc.api_key,
        extra_headers: doc.extra_headers,
      },
    });
    setTesting(false);
    if (error || !data) {
      const fail: AiConnectionTestResult = {
        ok: false,
        status: "failed",
        step: "network",
        latency_ms: 0,
        error: error ?? "Test failed",
      };
      setTestResult(fail);
      toast(`Connection failed · ${fail.error}`, "danger");
      onTested?.({
        last_test_status: "failed",
        last_test_error: fail.error ?? null,
        last_test_step: fail.step,
        last_test_at: new Date().toISOString(),
        last_test_latency_ms: 0,
      });
      return;
    }
    setTestResult(data);
    onTested?.({
      last_test_status: data.status,
      last_test_error: data.ok ? null : data.error ?? null,
      last_test_step: data.step,
      last_test_at: new Date().toISOString(),
      last_test_latency_ms: data.latency_ms,
    });
    if (data.ok) toast(`Connection passed · ${data.latency_ms}ms`, "success");
    else toast(`Connection failed · ${testStepLabel(data.step)}`, "danger");
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" onClick={onBack} className="text-xs font-semibold text-ink-2 hover:text-ink">
          ← Back to AI services
        </button>
        <div className="flex flex-wrap gap-2">
          {onDelete && (mode === "advanced" || isNew) ? (
            <button type="button" className={btn("ghost", "sm")} onClick={onDelete}>
              <Trash2 className="size-3.5 text-danger" /> Delete
            </button>
          ) : null}
          <button
            type="button"
            className={btn("soft", "sm")}
            disabled={testing || saving || !doc.model.trim()}
            onClick={() => void runTest()}
            title={isNew ? "Save first so the server can load the stored key" : "Send a live probe to this provider"}
          >
            {testing ? <Loader2 className="size-3.5 animate-spin" /> : <PlugZap className="size-3.5" />}
            Test connection
          </button>
          <button type="button" className={btn("primary", "sm")} disabled={saving || !doc.name.trim()} onClick={onSave}>
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
            Save
          </button>
        </div>
      </div>

      <TestResultBanner result={testResult} stored={doc} testing={testing} />

      <SectionHead
        title={isNew ? (doc.category === "open_source" ? "New self-hosted service" : "New custom / 3rd party") : doc.name}
        sub={
          mode === "simple"
            ? `${categoryLabel(doc.category)} · only needs an API key. Model & default are optional.`
            : `${categoryLabel(doc.category)} · configure base URL, model, auth and docs.`
        }
        actions={
          <>
            <Pill tone={mode === "simple" ? "brand" : "muted"}>{mode === "simple" ? "API key only" : "Full setup"}</Pill>
            {doc.is_default ? <Pill tone="ai">Platform default</Pill> : null}
            {doc.enabled ? <Pill tone="success">Enabled</Pill> : <Pill tone="muted">Disabled</Pill>}
          </>
        }
      />

      {mode === "simple" ? (
        <div className="grid gap-4 lg:grid-cols-[1.1fr_0.9fr]">
          <Panel title="API key" sub={`${VENDOR_LABELS[doc.vendor] ?? doc.vendor} · secrets never leave the server`}>
            <div className="space-y-3">
              <div className="rounded-xl border border-line bg-card-2/40 px-3 py-2.5 text-[12px] text-ink-2">
                <p className="font-bold text-ink">{doc.name}</p>
                <p className="mt-0.5 text-[11px] text-ink-3">
                  Vendor locked · base URL is built-in · you only paste the key
                </p>
              </div>
              <Field
                label="API key"
                hint={doc.has_key ? "Key is saved · leave blank to keep current" : "Required before enabling for production traffic"}
              >
                <input
                  className="input h-10 w-full font-mono text-[12px]"
                  type="password"
                  autoComplete="new-password"
                  value={doc.api_key}
                  onChange={(e) => patch({ api_key: e.target.value })}
                  placeholder={doc.has_key ? "••••••••" : "sk-… or provider key"}
                  onFocus={() => {
                    if (doc.api_key === "••••••••" || /^•+$/.test(doc.api_key)) patch({ api_key: "" });
                  }}
                />
              </Field>
              <Field label="Model" hint="Preset models for this provider">
                {presets.length > 0 ? (
                  <select
                    className="input h-10 w-full font-mono text-[12px]"
                    value={presets.includes(doc.model) ? doc.model : "__custom__"}
                    onChange={(e) => {
                      if (e.target.value === "__custom__") return;
                      patch({ model: e.target.value });
                    }}
                  >
                    {presets.map((m) => (
                      <option key={m} value={m}>{m}</option>
                    ))}
                    {!presets.includes(doc.model) && doc.model ? (
                      <option value="__custom__">{doc.model} (custom)</option>
                    ) : null}
                  </select>
                ) : null}
                <input
                  className={cn("input h-10 w-full font-mono text-[12px]", presets.length > 0 && "mt-2")}
                  value={doc.model}
                  onChange={(e) => patch({ model: e.target.value })}
                  placeholder="model-id"
                />
                {/* The suggestions above are a snapshot; this asks the provider
                    what the key can reach today. */}
                <button
                  type="button"
                  className="mt-2 text-[12px] font-semibold text-brand underline-offset-4 hover:underline disabled:opacity-50"
                  onClick={() => void refreshModels()}
                  disabled={loadingModels || !doc.id}
                >
                  {loadingModels
                    ? "Asking the provider…"
                    : liveModels
                      ? `Refresh models (${liveModels.length} live)`
                      : "Refresh models from provider"}
                </button>
              </Field>
              {doc.docs_url ? (
                <a
                  href={doc.docs_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[12px] font-semibold text-brand"
                >
                  <ExternalLink className="size-3.5" /> Open provider docs / console
                </a>
              ) : null}
            </div>
          </Panel>

          <Panel title="Platform use">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card-2/40 px-3 py-2.5">
                <div>
                  <p className="text-[13px] font-bold">Enabled</p>
                  <p className="text-[11px] text-ink-3">Available for routing</p>
                </div>
                <Switch on={doc.enabled} onToggle={() => patch({ enabled: !doc.enabled })} label="Enabled" />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card-2/40 px-3 py-2.5">
                <div>
                  <p className="text-[13px] font-bold">Default for everyone</p>
                  <p className="text-[11px] text-ink-3">Unik AI uses this provider platform-wide</p>
                </div>
                <Switch
                  on={doc.is_default}
                  onToggle={() =>
                    patch({
                      is_default: !doc.is_default,
                      enabled: !doc.is_default ? true : doc.enabled,
                    })
                  }
                  label="Default"
                />
              </div>
              {doc.notes ? (
                <p className="text-[12px] leading-relaxed text-ink-3">{doc.notes}</p>
              ) : null}
            </div>
          </Panel>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title="Identity">
            <div className="space-y-3">
              <Field label="Display name">
                <input className="input h-10 w-full" value={doc.name} onChange={(e) => patch({ name: e.target.value })} />
              </Field>
              <Field label="Key" hint="Stable unique id">
                <input
                  className="input h-10 w-full font-mono text-[12px]"
                  value={doc.key}
                  disabled={isLockedMajor}
                  onChange={(e) => patch({ key: e.target.value.replace(/[^a-z0-9_-]/gi, "-").toLowerCase() })}
                />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Stack">
                  <select
                    className="input h-10 w-full"
                    value={doc.vendor}
                    onChange={(e) => {
                      const vendor = e.target.value;
                      const category: AiServiceCategory =
                        vendor === "custom"
                          ? "custom"
                          : ["ollama", "vllm", "localai", "lmstudio", "huggingface"].includes(vendor)
                            ? "open_source"
                            : vendor === "azure_openai"
                              ? "commercial"
                              : doc.category;
                      patch({ vendor, category });
                    }}
                  >
                    <optgroup label="Self-hosted / open source">
                      {["ollama", "vllm", "localai", "lmstudio", "huggingface"].map((k) => (
                        <option key={k} value={k}>{VENDOR_LABELS[k]}</option>
                      ))}
                    </optgroup>
                    <optgroup label="Generation providers">
                      {/* Job-queue providers: submit a task, poll for the file.
                          Listed here so more kie.ai models can be added as rows
                          without a migration — paste the model id from its
                          market page and Test connection will verify it. */}
                      <option value="kie">{VENDOR_LABELS.kie}</option>
                    </optgroup>
                    <optgroup label="3rd party / custom">
                      <option value="custom">Custom OpenAI-compatible</option>
                      <option value="azure_openai">Azure OpenAI</option>
                    </optgroup>
                  </select>
                </Field>
                <Field label="Kind">
                  <select
                    className="input h-10 w-full"
                    value={doc.kind}
                    onChange={(e) => patch({ kind: e.target.value as AiServiceKind })}
                  >
                    {(["chat", "completion", "embedding", "image", "audio", "video", "other"] as AiServiceKind[]).map((k) => (
                      <option key={k} value={k}>{k}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="Category">
                <select
                  className="input h-10 w-full"
                  value={doc.category}
                  onChange={(e) => patch({ category: e.target.value as AiServiceCategory })}
                >
                  <option value="open_source">Self-hosted / open source</option>
                  <option value="custom">Custom / 3rd party</option>
                  <option value="commercial">Major (advanced, e.g. Azure)</option>
                </select>
              </Field>
            </div>
          </Panel>

          <Panel title="Endpoint & model" sub="Required for self-hosted and custom gateways">
            <div className="space-y-3">
              <Field label="Base URL" hint="Usually ends with /v1 for OpenAI-compatible servers">
                <input
                  className="input h-10 w-full font-mono text-[12px]"
                  value={doc.base_url ?? ""}
                  onChange={(e) => patch({ base_url: e.target.value })}
                  placeholder="http://127.0.0.1:11434/v1"
                />
              </Field>
              <Field label="Model id">
                <input
                  className="input h-10 w-full font-mono text-[12px]"
                  value={doc.model}
                  onChange={(e) => patch({ model: e.target.value })}
                  placeholder="llama3.2"
                />
              </Field>
              <Field label="Docs / console link">
                <input
                  className="input h-10 w-full font-mono text-[12px]"
                  value={doc.docs_url ?? ""}
                  onChange={(e) => patch({ docs_url: e.target.value })}
                  placeholder="https://…"
                />
              </Field>
              <Field
                label="API key"
                hint={doc.has_key ? "Saved · leave blank to keep" : "Optional for local Ollama / no-auth endpoints"}
              >
                <input
                  className="input h-10 w-full font-mono text-[12px]"
                  type="password"
                  autoComplete="new-password"
                  value={doc.api_key}
                  onChange={(e) => patch({ api_key: e.target.value })}
                  placeholder={doc.has_key ? "••••••••" : "optional"}
                  onFocus={() => {
                    if (doc.api_key === "••••••••" || /^•+$/.test(doc.api_key)) patch({ api_key: "" });
                  }}
                />
              </Field>
            </div>
          </Panel>

          <Panel title="Flags">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card-2/40 px-3 py-2.5">
                <div>
                  <p className="text-[13px] font-bold">Enabled</p>
                  <p className="text-[11px] text-ink-3">Allow routing through this service</p>
                </div>
                <Switch on={doc.enabled} onToggle={() => patch({ enabled: !doc.enabled })} label="Enabled" />
              </div>
              <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card-2/40 px-3 py-2.5">
                <div>
                  <p className="text-[13px] font-bold">Platform default</p>
                  <p className="text-[11px] text-ink-3">Unik AI for every user uses this service</p>
                </div>
                <Switch
                  on={doc.is_default}
                  onToggle={() =>
                    patch({
                      is_default: !doc.is_default,
                      enabled: !doc.is_default ? true : doc.enabled,
                    })
                  }
                  label="Default"
                />
              </div>
              <Field label="Sort order">
                <input
                  type="number"
                  className="input h-10 w-full"
                  value={doc.sort_order}
                  onChange={(e) => patch({ sort_order: Number(e.target.value) || 0 })}
                />
              </Field>
            </div>
          </Panel>

          <Panel title="Notes">
            <textarea
              className="input min-h-[140px] w-full resize-y text-[13px]"
              value={doc.notes}
              onChange={(e) => patch({ notes: e.target.value })}
              placeholder="Internal notes for operators…"
            />
          </Panel>
        </div>
      )}
    </div>
  );
}

function TestResultBanner({
  result,
  stored,
  testing,
}: {
  result: AiConnectionTestResult | null;
  stored: AiService;
  testing: boolean;
}) {
  if (testing) {
    return (
      <div className="card flex items-center gap-3 border border-ai/25 bg-ai/5 p-4 text-[13px]">
        <Loader2 className="size-5 animate-spin text-ai" />
        <div>
          <p className="font-bold">Testing connection…</p>
          <p className="text-[11px] text-ink-3">Sending a live probe to the provider with your current settings.</p>
        </div>
      </div>
    );
  }

  const active = result ?? (stored.last_test_status
    ? {
        ok: stored.last_test_status === "passed",
        status: stored.last_test_status,
        step: stored.last_test_step || "response",
        latency_ms: stored.last_test_latency_ms ?? 0,
        error: stored.last_test_error ?? undefined,
      } satisfies AiConnectionTestResult
    : null);

  if (!active) {
    return (
      <div className="card border border-line bg-card-2/30 p-4 text-[12px] text-ink-3">
        No connection test yet. Save settings, then click <strong className="text-ink-2">Test connection</strong> to
        verify the API key, model and endpoint.
      </div>
    );
  }

  if (active.ok || active.status === "passed") {
    return (
      <div className="card flex items-start gap-3 border border-success/30 bg-success/5 p-4">
        <CheckCircle2 className="mt-0.5 size-5 shrink-0 text-success" />
        <div className="min-w-0">
          <p className="text-[13px] font-bold text-success">Passed</p>
          <p className="mt-0.5 text-[12px] text-ink-2">
            Live reply received
            {active.latency_ms ? ` in ${active.latency_ms}ms` : ""}
            {active.model ? ` · model ${active.model}` : ""}
            {active.endpoint ? (
              <span className="mt-1 block truncate font-mono text-[10px] text-ink-3" title={active.endpoint}>
                {active.endpoint}
              </span>
            ) : null}
          </p>
          {active.sample ? (
            <p className="mt-1 rounded-lg bg-card px-2 py-1 font-mono text-[11px] text-ink-3">“{active.sample}”</p>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="card flex items-start gap-3 border border-danger/30 bg-danger/5 p-4">
      <XCircle className="mt-0.5 size-5 shrink-0 text-danger" />
      <div className="min-w-0">
        <p className="text-[13px] font-bold text-danger">Failed</p>
        <p className="mt-1 flex flex-wrap items-center gap-1.5 text-[12px] text-ink-2">
          <AlertTriangle className="size-3.5 text-warning" />
          <span className="font-semibold">Where:</span>
          <Pill tone="warning">{testStepLabel(active.step)}</Pill>
          {active.latency_ms ? <span className="text-ink-3">· {active.latency_ms}ms</span> : null}
        </p>
        <p className="mt-1.5 text-[12px] leading-relaxed text-danger">
          {active.error || active.detail || "Unknown error"}
        </p>
        {active.endpoint ? (
          <p className="mt-1 truncate font-mono text-[10px] text-ink-3" title={active.endpoint}>
            Endpoint: {active.endpoint}
          </p>
        ) : null}
        <p className="mt-2 text-[11px] text-ink-3">
          Fix the step above (key, model, or base URL), save, then test again.
        </p>
      </div>
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-[12px] font-semibold text-ink-2">{label}</span>
      {children}
      {hint ? <span className="block text-[10px] text-ink-3">{hint}</span> : null}
    </label>
  );
}
