"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Blocks,
  Check,
  ChevronRight,
  Copy,
  KeyRound,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Rocket,
  Search,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  Webhook,
  Workflow,
  Zap,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { PartnerSyncAdmin } from "@/components/admin/partner-sync-admin";
import { toast } from "@/lib/store";
import {
  API_GATEWAY_URL,
  API_ROUTES,
  SCOPE_META,
  SCOPE_PRESETS,
  applyIntegrationPlan,
  createKey,
  deleteConnector,
  deleteWebhook,
  emitTestEvent,
  fetchOverview,
  generateIntegrationPlan,
  listConnectors,
  listKeys,
  listWebhooks,
  mergeCatalog,
  revokeKey,
  runDispatch,
  saveConnector,
  saveWebhook,
  testConnector,
  testWebhook,
  type ApiKeyRow,
  type ApiRoute,
  type ConnectorRow,
  type IntegrationPlan,
  type IntegrationsCatalog,
  type IntegrationsOverview,
  type WebhookDelivery,
  type WebhookRow,
} from "@/lib/integrations";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead, Table } from "./widgets";

const EMPTY_CATALOG: IntegrationsCatalog = { events: [], scopes: [] };

function copy(text: string, label = "Copied") {
  void navigator.clipboard?.writeText(text).then(
    () => toast(label, "success"),
    () => toast("Copy failed", "danger"),
  );
}

export function IntegrationsAdmin() {
  const [catalog, setCatalog] = useState<IntegrationsCatalog>(() => mergeCatalog(EMPTY_CATALOG));
  const [counts, setCounts] = useState<IntegrationsOverview | null>(null);
  const [dispatching, setDispatching] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);

  const loadOverview = useCallback(async () => {
    const { data, error } = await fetchOverview();
    if (error) return toast(error, "danger");
    if (data) {
      // Union with the local catalog so new scopes/events are pickable before
      // the edge functions are redeployed.
      setCatalog(mergeCatalog(data.catalog));
      setCounts(data.counts);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  async function dispatch() {
    setDispatching(true);
    const { data, error } = await runDispatch("drain");
    setDispatching(false);
    if (error) return toast(error, "danger");
    toast(
      `Dispatched ${data?.processedEvents ?? 0} events · ${data?.succeeded ?? 0} delivered${data?.failed ? `, ${data.failed} failed` : ""}`,
      "success",
    );
    void loadOverview();
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="API & Integrations"
        sub="API keys, signed webhooks, connectors (n8n, email marketing) and the public REST gateway — all live"
        actions={
          <>
            <button type="button" className={btn("soft", "sm")} onClick={() => setAiOpen(true)}>
              <Sparkles className="size-3.5" /> AI Generate
            </button>
            <button type="button" className={btn("primary", "sm")} disabled={dispatching} onClick={() => void dispatch()}>
              {dispatching ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
              Run dispatch
            </button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Active keys" value={counts ? String(counts.activeKeys) : "—"} icon={KeyRound} tone="brand" />
        <Kpi label="Webhooks" value={counts ? String(counts.activeWebhooks) : "—"} icon={Webhook} tone="info" />
        <Kpi label="Connectors" value={counts ? String(counts.activeConnectors) : "—"} icon={Blocks} tone="ai" />
        <Kpi label="API calls (24h)" value={counts ? String(counts.apiCalls24h) : "—"} icon={Zap} tone="success" />
      </div>
      {counts && (counts.unprocessedEvents > 0 || counts.pendingDeliveries > 0) ? (
        <div className="card flex flex-wrap items-center gap-2 border border-warning/30 bg-warning/5 p-3 text-[12px]">
          <Activity className="size-4 text-warning" />
          {counts.unprocessedEvents > 0 ? <span>{counts.unprocessedEvents} unprocessed events</span> : null}
          {counts.pendingDeliveries > 0 ? <span>· {counts.pendingDeliveries} deliveries pending/retrying</span> : null}
          <button type="button" className={btn("soft", "sm", "ml-auto")} disabled={dispatching} onClick={() => void dispatch()}>
            Process now
          </button>
        </div>
      ) : null}

      <Tabs
        urlKey="tab"
        items={[
          { id: "keys", label: "API Keys", content: <KeysTab catalog={catalog} onChange={loadOverview} /> },
          { id: "webhooks", label: "Webhooks", content: <WebhooksTab catalog={catalog} onChange={loadOverview} /> },
          { id: "connectors", label: "Connectors", content: <ConnectorsTab catalog={catalog} onChange={loadOverview} /> },
          { id: "partner-sync", label: "Partner sync", content: <PartnerSyncAdmin /> },
          { id: "endpoints", label: "REST API", content: <EndpointsTab /> },
          { id: "events", label: "Events", content: <EventsTab catalog={catalog} /> },
        ]}
      />

      {aiOpen ? <AiGenerateModal onClose={() => setAiOpen(false)} onCreated={loadOverview} /> : null}
    </div>
  );
}

/* ================================ API keys ================================= */

function KeysTab({ catalog, onChange }: { catalog: IntegrationsCatalog; onChange: () => void }) {
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [env, setEnv] = useState<"live" | "test">("live");
  const [scopes, setScopes] = useState<string[]>(["businesses:read", "posts:read"]);
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await listKeys();
    setLoading(false);
    if (error) return toast(error, "danger");
    setKeys(data?.keys ?? []);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function create() {
    if (!name.trim()) return toast("Name the key", "info");
    setBusy(true);
    const { data, error } = await createKey({ name: name.trim(), env, scopes });
    setBusy(false);
    if (error) return toast(error, "danger");
    setRevealed(data?.key ?? null);
    setOpen(false);
    setName("");
    void load();
    onChange();
  }

  async function revoke(id: string) {
    const { error } = await revokeKey(id);
    if (error) return toast(error, "danger");
    toast("Key revoked", "success");
    void load();
    onChange();
  }

  const scopeList = catalog.scopes.length ? catalog.scopes : scopes;

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[12px] text-ink-3">Secret keys authenticate server-to-server calls to the REST gateway. Shown once at creation.</p>
        <button type="button" className={btn("primary", "sm")} onClick={() => setOpen(true)}>
          <Plus className="size-3.5" /> Create key
        </button>
      </div>

      <Panel title="Keys">
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-ink-3"><Loader2 className="size-4 animate-spin" /> Loading…</div>
        ) : keys.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-ink-3">No API keys yet. Create one to call the REST API.</p>
        ) : (
          <Table head={["Name", "Key", "Scopes", "Calls", "Last used", "Status", ""]}>
            {keys.map((k) => (
              <tr key={k.id} className={cn(k.revoked_at && "opacity-50")}>
                <td className="px-4 py-2.5 text-[13px] font-semibold">{k.name}</td>
                <td className="px-4 py-2.5 font-mono text-[11px]">{k.key_prefix}…{k.last4} <Pill tone={k.env === "live" ? "brand" : "muted"}>{k.env}</Pill></td>
                <td className="px-4 py-2.5 text-[11px] text-ink-3">{k.scopes.length} scopes</td>
                <td className="px-4 py-2.5 tabular-nums text-[12px]">{k.request_count}</td>
                <td className="px-4 py-2.5 text-[11px] text-ink-3">{k.last_used_at ? new Date(k.last_used_at).toLocaleDateString() : "never"}</td>
                <td className="px-4 py-2.5">{k.revoked_at ? <Pill tone="danger">revoked</Pill> : <Pill tone="success">active</Pill>}</td>
                <td className="px-4 py-2.5 text-right">
                  {!k.revoked_at && (
                    <button type="button" className={btn("ghost", "sm")} onClick={() => void revoke(k.id)}>
                      <Trash2 className="size-3.5 text-danger" />
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>

      <Modal open={open} onClose={() => setOpen(false)} title="Create API key" sub="Grant only the scopes this key needs.">
        <div className="space-y-3">
          <input className="input w-full" placeholder="Key name (e.g. n8n integration)" value={name} onChange={(e) => setName(e.target.value)} />
          <div className="flex gap-2">
            {(["live", "test"] as const).map((e) => (
              <button key={e} type="button" onClick={() => setEnv(e)} className={cn("rounded-full px-3 py-1.5 text-[12px] font-semibold capitalize", env === e ? "bg-brand text-white" : "bg-card-2 text-ink-2")}>{e}</button>
            ))}
          </div>
          <ScopePicker all={scopeList} value={scopes} onChange={setScopes} />
          <button type="button" className={btn("primary", "md", "w-full")} disabled={busy} onClick={() => void create()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />} Create key
          </button>
        </div>
      </Modal>

      <Modal open={!!revealed} onClose={() => setRevealed(null)} title="Copy your API key now" sub="This is the only time the full key is shown. Store it securely.">
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-xl border border-line bg-card-2 p-3">
            <code className="flex-1 break-all font-mono text-[12px]">{revealed}</code>
            <button type="button" className={btn("soft", "sm")} onClick={() => revealed && copy(revealed, "API key copied")}><Copy className="size-3.5" /></button>
          </div>
          <button type="button" className={btn("primary", "md", "w-full")} onClick={() => setRevealed(null)}>Done</button>
        </div>
      </Modal>
    </div>
  );
}

/* ------------------------------ scope picker ------------------------------ */

/** Scopes read as jargon on their own, so every one carries a plain-English
    label, and presets cover the handful of things admins actually build. */
function ScopePicker({ all, value, onChange }: { all: string[]; value: string[]; onChange: (v: string[]) => void }) {
  const groups = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const sc of all) {
      const group = SCOPE_META[sc]?.group ?? "Other";
      map.set(group, [...(map.get(group) ?? []), sc]);
    }
    // Reserved scopes are not callable yet — keep them last.
    return [...map.entries()].sort((a, b) => (a[0] === "Reserved" ? 1 : b[0] === "Reserved" ? -1 : 0));
  }, [all]);

  const toggle = (sc: string) => onChange(value.includes(sc) ? value.filter((x) => x !== sc) : [...value, sc]);
  const sensitive = value.filter((sc) => SCOPE_META[sc]?.sensitive);

  return (
    <div className="space-y-2.5">
      <div>
        <p className="mb-1.5 text-[11px] font-semibold text-ink-3">Start from a preset</p>
        <div className="flex flex-wrap gap-1.5">
          {SCOPE_PRESETS.map((p) => (
            <button
              key={p.id}
              type="button"
              title={p.desc}
              onClick={() => onChange(p.scopes)}
              className="rounded-full border border-line px-2.5 py-1 text-[11px] font-semibold text-ink-2 hover:border-brand hover:text-brand"
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <p className="text-[11px] font-semibold text-ink-3">Permissions ({value.length} selected)</p>
          {value.length > 0 ? (
            <button type="button" className="text-[11px] font-semibold text-brand" onClick={() => onChange([])}>Clear</button>
          ) : null}
        </div>
        {groups.map(([group, scopes]) => (
          <div key={group}>
            <p className="mb-1 text-[10px] font-bold tracking-wide text-ink-3 uppercase">{group}</p>
            <div className="grid gap-1.5">
              {scopes.map((sc) => {
                const meta = SCOPE_META[sc];
                const on = value.includes(sc);
                return (
                  <button
                    key={sc}
                    type="button"
                    onClick={() => toggle(sc)}
                    className={cn(
                      "flex items-start gap-2.5 rounded-xl border p-2.5 text-left transition",
                      on ? "border-brand bg-brand/5" : "border-line hover:border-line-strong",
                    )}
                  >
                    <span className={cn("mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-md border", on ? "border-brand bg-brand text-white" : "border-line-strong")}>
                      {on ? <Check className="size-3" /> : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-1.5 text-[12px] font-semibold">
                        {meta?.label ?? sc}
                        {meta?.sensitive ? <Pill tone="warning">sensitive</Pill> : null}
                      </span>
                      <span className="block text-[11px] text-ink-3">{meta?.desc ?? "Custom scope"}</span>
                      <code className="block font-mono text-[10px] text-ink-3">{sc}</code>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {sensitive.length > 0 ? (
        <p className="flex items-start gap-2 rounded-xl border border-warning/30 bg-warning/5 p-2.5 text-[11px] text-ink-2">
          <ShieldAlert className="mt-0.5 size-3.5 shrink-0 text-warning" />
          This key returns real personal data ({sensitive.map((s) => SCOPE_META[s]?.label ?? s).join(", ")}). Only hand it to a system you control.
        </p>
      ) : null}
    </div>
  );
}

/* ============================== AI Generate ================================ */

/** Describe the integration in words; Unik AI turns it into a valid key + webhook
    plan, which stays fully editable before anything is created. */
function AiGenerateModal({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const [goal, setGoal] = useState("");
  const [thinking, setThinking] = useState(false);
  const [plan, setPlan] = useState<IntegrationPlan | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const [creating, setCreating] = useState(false);
  const [result, setResult] = useState<{ key?: string; webhookSecret?: string } | null>(null);

  const EXAMPLES = [
    "Sync every new Pro member to my CRM with their email, mobile and plan expiry",
    "Alert my team in n8n when a requirement is posted in Hyderabad",
    "Pull AI token usage per member every night for billing",
    "Show our plan pricing and validity on our marketing site",
  ];

  async function generate(text: string) {
    if (!text.trim()) return toast("Describe what you want to build", "info");
    setThinking(true);
    setResult(null);
    const { plan: p, providerLabel, offline: off } = await generateIntegrationPlan(text);
    setThinking(false);
    setPlan(p);
    setProvider(providerLabel ?? null);
    setOffline(off);
  }

  async function create() {
    if (!plan) return;
    if (!plan.keyName.trim()) return toast("Name the key", "info");
    if (plan.scopes.length === 0) return toast("Pick at least one permission", "info");
    setCreating(true);
    const res = await applyIntegrationPlan(plan);
    setCreating(false);
    if (res.error && !res.key) return toast(res.error, "danger");
    toast(res.error ?? "Integration created", res.error ? "danger" : "success");
    setResult({ key: res.key, webhookSecret: res.webhookSecret });
    onCreated();
  }

  const patch = (p: Partial<IntegrationPlan>) => setPlan((cur) => (cur ? { ...cur, ...p } : cur));

  if (result) {
    return (
      <Modal open onClose={onClose} size="lg" title="Integration created" sub="Copy these now — neither is ever shown again.">
        <div className="space-y-3">
          <SecretRow label="API key" value={result.key} />
          {result.webhookSecret ? <SecretRow label="Webhook signing secret" value={result.webhookSecret} /> : null}
          <button type="button" className={btn("primary", "md", "w-full")} onClick={onClose}>Done</button>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="lg"
      title="AI Generate an integration"
      sub="Say what you want to connect. Unik AI picks the permissions, events and endpoints — you review, then it creates them."
    >
      <div className="space-y-3">
        <textarea
          className="input min-h-[76px] w-full resize-y"
          placeholder="e.g. Sync every new Pro member to my CRM with their email, mobile and plan expiry"
          value={goal}
          onChange={(e) => setGoal(e.target.value)}
        />
        <div className="flex flex-wrap gap-1.5">
          {EXAMPLES.map((ex) => (
            <button key={ex} type="button" onClick={() => { setGoal(ex); void generate(ex); }} className="rounded-full border border-line px-2.5 py-1 text-left text-[11px] text-ink-3 hover:border-brand hover:text-brand">
              {ex}
            </button>
          ))}
        </div>
        <button type="button" className={btn("primary", "md", "w-full")} disabled={thinking} onClick={() => void generate(goal)}>
          {thinking ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />}
          {plan ? "Regenerate plan" : "Generate plan"}
        </button>

        {plan ? (
          <div className="space-y-3 border-t border-line pt-3">
            <p className="flex items-start gap-2 text-[12px] text-ink-2">
              <Sparkles className="mt-0.5 size-3.5 shrink-0 text-brand" />
              <span>
                {plan.summary}
                <span className="block text-[11px] text-ink-3">
                  {offline ? "Suggested offline — the AI gateway was unreachable, so this came from the built-in matcher." : provider ? `Generated by ${provider}` : "Generated by Unik AI"}
                </span>
              </span>
            </p>

            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-ink-3">Key name</p>
              <input className="input w-full" value={plan.keyName} onChange={(e) => patch({ keyName: e.target.value })} />
            </div>
            <div className="flex gap-2">
              {(["live", "test"] as const).map((e) => (
                <button key={e} type="button" onClick={() => patch({ env: e })} className={cn("rounded-full px-3 py-1.5 text-[12px] font-semibold capitalize", plan.env === e ? "bg-brand text-white" : "bg-card-2 text-ink-2")}>{e}</button>
              ))}
            </div>

            <ScopePicker all={Object.keys(SCOPE_META)} value={plan.scopes} onChange={(scopes) => patch({ scopes })} />

            <div>
              <p className="mb-1.5 text-[11px] font-semibold text-ink-3">Webhook URL (optional — created with the key)</p>
              <input
                className="input w-full font-mono text-[12px]"
                placeholder="https://your-endpoint.com/hooks"
                value={plan.webhookUrl}
                onChange={(e) => patch({ webhookUrl: e.target.value })}
              />
              {plan.events.length > 0 ? (
                <p className="mt-1.5 flex flex-wrap gap-1.5">
                  {plan.events.map((ev) => (
                    <code key={ev} className="rounded-full border border-line px-2 py-0.5 font-mono text-[10px] text-ink-3">{ev}</code>
                  ))}
                </p>
              ) : null}
            </div>

            {plan.endpoints.length > 0 ? (
              <div>
                <p className="mb-1.5 text-[11px] font-semibold text-ink-3">Endpoints to call</p>
                <div className="space-y-1">
                  {plan.endpoints.map((ep) => (
                    <code key={ep} className="block truncate rounded-lg bg-card-2 px-2.5 py-1.5 font-mono text-[11px]">{ep}</code>
                  ))}
                </div>
              </div>
            ) : null}

            {plan.snippet ? (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <p className="text-[11px] font-semibold text-ink-3">Snippet</p>
                  <button type="button" className="text-[11px] font-semibold text-brand" onClick={() => copy(plan.snippet, "Snippet copied")}>Copy</button>
                </div>
                <pre className="overflow-x-auto rounded-lg bg-card-2 p-2.5 font-mono text-[11px] leading-relaxed">{plan.snippet}</pre>
              </div>
            ) : null}

            {plan.notes.map((n) => (
              <p key={n} className="text-[11px] text-ink-3">· {n}</p>
            ))}

            <button type="button" className={btn("primary", "md", "w-full")} disabled={creating} onClick={() => void create()}>
              {creating ? <Loader2 className="size-4 animate-spin" /> : <KeyRound className="size-4" />}
              Create key{plan.webhookUrl ? " + webhook" : ""}
            </button>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}

function SecretRow({ label, value }: { label: string; value?: string }) {
  if (!value) return null;
  return (
    <div>
      <p className="mb-1.5 text-[11px] font-semibold text-ink-3">{label}</p>
      <div className="flex items-center gap-2 rounded-xl border border-line bg-card-2 p-3">
        <code className="flex-1 break-all font-mono text-[12px]">{value}</code>
        <button type="button" className={btn("soft", "sm")} onClick={() => copy(value, `${label} copied`)}><Copy className="size-3.5" /></button>
      </div>
    </div>
  );
}

/* ================================ Webhooks ================================= */

function WebhooksTab({ catalog, onChange }: { catalog: IntegrationsCatalog; onChange: () => void }) {
  const [hooks, setHooks] = useState<WebhookRow[]>([]);
  const [deliveries, setDeliveries] = useState<WebhookDelivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState("");
  const [events, setEvents] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [testing, setTesting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await listWebhooks();
    setLoading(false);
    if (error) return toast(error, "danger");
    setHooks(data?.webhooks ?? []);
    setDeliveries(data?.deliveries ?? []);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function add() {
    if (!/^https?:\/\//i.test(url)) return toast("Enter a valid https URL", "info");
    setBusy(true);
    const { data, error } = await saveWebhook({ url: url.trim(), events });
    setBusy(false);
    if (error) return toast(error, "danger");
    setSecret(data?.secret ?? null);
    setOpen(false);
    setUrl("");
    setEvents([]);
    void load();
    onChange();
  }

  async function test(id: string) {
    setTesting(id);
    const { data, error } = await testWebhook(id);
    setTesting(null);
    if (error) return toast(error, "danger");
    toast(data?.detail ?? (data?.ok ? "Delivered" : "Failed"), data?.ok ? "success" : "danger");
  }

  async function remove(id: string) {
    const { error } = await deleteWebhook(id);
    if (error) return toast(error, "danger");
    toast("Webhook deleted", "success");
    void load();
    onChange();
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-[12px] text-ink-3">We POST signed events (HMAC-SHA256 in <code className="text-[11px]">X-Uniklife-Signature</code>) to your URLs, with retries.</p>
        <button type="button" className={btn("primary", "sm")} onClick={() => setOpen(true)}><Plus className="size-3.5" /> Add endpoint</button>
      </div>

      <Panel title="Endpoints">
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-ink-3"><Loader2 className="size-4 animate-spin" /> Loading…</div>
        ) : hooks.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-ink-3">No webhook endpoints yet.</p>
        ) : (
          <div className="space-y-2">
            {hooks.map((h) => (
              <div key={h.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card-2/50 p-3">
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 truncate font-mono text-[12px] font-semibold">
                    {h.url}
                    {h.active ? <Pill tone="success">active</Pill> : <Pill tone="muted">paused</Pill>}
                    {h.failure_count > 0 ? <Pill tone="warning">{h.failure_count} fails</Pill> : null}
                  </p>
                  <p className="text-[11px] text-ink-3">{h.events.includes("*") ? "all events" : h.events.join(", ") || "no events"} · last {h.last_delivery_at ? new Date(h.last_delivery_at).toLocaleString() : "never"}</p>
                </div>
                <button type="button" className={btn("soft", "sm")} disabled={testing === h.id} onClick={() => void test(h.id)}>
                  {testing === h.id ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />} Test
                </button>
                <button type="button" className={btn("ghost", "sm")} onClick={() => void remove(h.id)}><Trash2 className="size-3.5 text-danger" /></button>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel title="Recent deliveries">
        {deliveries.length === 0 ? (
          <p className="py-4 text-center text-[12px] text-ink-3">No deliveries yet.</p>
        ) : (
          <Table head={["Event", "Status", "Code", "Latency", "Attempts", "When"]}>
            {deliveries.map((d) => (
              <tr key={d.id}>
                <td className="px-4 py-2.5 font-mono text-[11px]">{d.topic}</td>
                <td className="px-4 py-2.5"><Pill tone={d.status === "success" ? "success" : d.status === "failed" ? "danger" : "warning"}>{d.status}</Pill></td>
                <td className="px-4 py-2.5 text-[12px]">{d.response_status ?? "—"}</td>
                <td className="px-4 py-2.5 text-[12px]">{d.response_ms != null ? `${d.response_ms}ms` : "—"}</td>
                <td className="px-4 py-2.5 text-[12px]">{d.attempts}</td>
                <td className="px-4 py-2.5 text-[11px] text-ink-3 whitespace-nowrap">{new Date(d.created_at).toLocaleString()}</td>
              </tr>
            ))}
          </Table>
        )}
      </Panel>

      <Modal open={open} onClose={() => setOpen(false)} title="Add webhook endpoint" sub="We'll POST subscribed events here.">
        <div className="space-y-3">
          <input className="input w-full font-mono text-[12px]" placeholder="https://your-endpoint.com/hooks" value={url} onChange={(e) => setUrl(e.target.value)} />
          <EventPicker catalog={catalog} value={events} onChange={setEvents} />
          <button type="button" className={btn("primary", "md", "w-full")} disabled={busy} onClick={() => void add()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Webhook className="size-4" />} Add endpoint
          </button>
        </div>
      </Modal>

      <Modal open={!!secret} onClose={() => setSecret(null)} title="Signing secret" sub="Verify the X-Uniklife-Signature header with this. Shown once.">
        <div className="space-y-3">
          <div className="flex items-center gap-2 rounded-xl border border-line bg-card-2 p-3">
            <code className="flex-1 break-all font-mono text-[12px]">{secret}</code>
            <button type="button" className={btn("soft", "sm")} onClick={() => secret && copy(secret, "Secret copied")}><Copy className="size-3.5" /></button>
          </div>
          <button type="button" className={btn("primary", "md", "w-full")} onClick={() => setSecret(null)}>Done</button>
        </div>
      </Modal>
    </div>
  );
}

/* =============================== Connectors ================================ */

function ConnectorsTab({ catalog, onChange }: { catalog: IntegrationsCatalog; onChange: () => void }) {
  const [conns, setConns] = useState<ConnectorRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [modal, setModal] = useState<"n8n" | "email" | null>(null);
  const [testing, setTesting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const { data, error } = await listConnectors();
    setLoading(false);
    if (error) return toast(error, "danger");
    setConns(data?.connectors ?? []);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function toggle(c: ConnectorRow) {
    const { error } = await saveConnector({ id: c.id, kind: c.kind, vendor: c.vendor, name: c.name, enabled: !c.enabled, events: c.events, config: c.config, webhook_url: c.webhook_url ?? undefined });
    if (error) return toast(error, "danger");
    void load();
    onChange();
  }
  async function test(id: string) {
    setTesting(id);
    const { data, error } = await testConnector(id);
    setTesting(null);
    if (error) return toast(error, "danger");
    toast(data?.detail ?? (data?.ok ? "Connected" : "Failed"), data?.ok ? "success" : "danger");
  }
  async function remove(id: string) {
    const { error } = await deleteConnector(id);
    if (error) return toast(error, "danger");
    toast("Connector removed", "success");
    void load();
    onChange();
  }

  return (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <PresetCard icon={Workflow} title="n8n / Zapier / Make" desc="Forward signed events to an automation webhook URL." onAdd={() => setModal("n8n")} />
        <PresetCard icon={Mail} title="Email marketing" desc="Sync new users & upgrades to Brevo or Mailchimp lists." onAdd={() => setModal("email")} />
      </div>

      <Panel title="Connected">
        {loading ? (
          <div className="flex items-center gap-2 py-8 text-ink-3"><Loader2 className="size-4 animate-spin" /> Loading…</div>
        ) : conns.length === 0 ? (
          <p className="py-6 text-center text-[13px] text-ink-3">No connectors yet. Add one above.</p>
        ) : (
          <div className="space-y-2">
            {conns.map((c) => (
              <div key={c.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card-2/50 p-3">
                <span className="flex size-9 items-center justify-center rounded-xl bg-brand/10 text-brand">
                  {c.kind === "email_marketing" ? <Mail className="size-4" /> : <Workflow className="size-4" />}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-[13px] font-bold">
                    {c.name}
                    <Pill tone="muted">{c.vendor || c.kind}</Pill>
                    {c.last_ok === true ? <Pill tone="success">ok</Pill> : c.last_ok === false ? <Pill tone="danger">error</Pill> : null}
                  </p>
                  <p className="text-[11px] text-ink-3">{c.events.includes("*") ? "all events" : c.events.join(", ") || "no events"}{c.last_error ? ` · ${c.last_error}` : ""}</p>
                </div>
                <Switch on={c.enabled} onToggle={() => void toggle(c)} label={c.name} />
                <button type="button" className={btn("soft", "sm")} disabled={testing === c.id} onClick={() => void test(c.id)}>
                  {testing === c.id ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />} Test
                </button>
                <button type="button" className={btn("ghost", "sm")} onClick={() => void remove(c.id)}><Trash2 className="size-3.5 text-danger" /></button>
              </div>
            ))}
          </div>
        )}
      </Panel>

      {modal === "n8n" ? <N8nModal catalog={catalog} onClose={() => setModal(null)} onSaved={() => { setModal(null); void load(); onChange(); }} /> : null}
      {modal === "email" ? <EmailModal catalog={catalog} onClose={() => setModal(null)} onSaved={() => { setModal(null); void load(); onChange(); }} /> : null}
    </div>
  );
}

function PresetCard({ icon: Icon, title, desc, onAdd }: { icon: typeof Workflow; title: string; desc: string; onAdd: () => void }) {
  return (
    <div className="card flex items-start gap-3 p-4">
      <span className="flex size-10 items-center justify-center rounded-xl bg-brand/10 text-brand"><Icon className="size-5" /></span>
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-bold">{title}</p>
        <p className="text-[11px] text-ink-3">{desc}</p>
      </div>
      <button type="button" className={btn("soft", "sm")} onClick={onAdd}><Plus className="size-3.5" /> Add</button>
    </div>
  );
}

function N8nModal({ catalog, onClose, onSaved }: { catalog: IntegrationsCatalog; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState("n8n workflow");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [events, setEvents] = useState<string[]>(["rfq.created", "quote.accepted"]);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!/^https?:\/\//i.test(webhookUrl)) return toast("Enter your n8n webhook URL", "info");
    setBusy(true);
    const { error } = await saveConnector({ kind: "n8n", vendor: "n8n", name, events, webhook_url: webhookUrl.trim() });
    setBusy(false);
    if (error) return toast(error, "danger");
    toast("n8n connector added", "success");
    onSaved();
  }
  return (
    <Modal open onClose={onClose} title="Connect n8n / automation" sub="Paste the Webhook node URL from your n8n workflow.">
      <div className="space-y-3">
        <input className="input w-full" placeholder="Connector name" value={name} onChange={(e) => setName(e.target.value)} />
        <input className="input w-full font-mono text-[12px]" placeholder="https://n8n.example.com/webhook/abc" value={webhookUrl} onChange={(e) => setWebhookUrl(e.target.value)} />
        <EventPicker catalog={catalog} value={events} onChange={setEvents} />
        <button type="button" className={btn("primary", "md", "w-full")} disabled={busy} onClick={() => void save()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Workflow className="size-4" />} Add connector
        </button>
      </div>
    </Modal>
  );
}

function EmailModal({ catalog, onClose, onSaved }: { catalog: IntegrationsCatalog; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState("Email marketing");
  const [vendor, setVendor] = useState<"brevo" | "mailchimp" | "sendgrid">("brevo");
  const [apiKey, setApiKey] = useState("");
  const [listId, setListId] = useState("");
  const [dataCenter, setDataCenter] = useState("");
  const [events, setEvents] = useState<string[]>(["user.created", "subscription.updated"]);
  const [busy, setBusy] = useState(false);
  async function save() {
    if (!apiKey.trim()) return toast("Enter the provider API key", "info");
    setBusy(true);
    const config: Record<string, unknown> = {};
    if (listId.trim()) config.list_id = listId.trim();
    if (vendor === "mailchimp" && dataCenter.trim()) config.data_center = dataCenter.trim();
    const { error } = await saveConnector({ kind: "email_marketing", vendor, name, events, api_key: apiKey.trim(), config });
    setBusy(false);
    if (error) return toast(error, "danger");
    toast("Email marketing connector added", "success");
    onSaved();
  }
  return (
    <Modal open onClose={onClose} title="Connect email marketing" sub="New users and plan upgrades sync to your list automatically.">
      <div className="space-y-3">
        <input className="input w-full" placeholder="Connector name" value={name} onChange={(e) => setName(e.target.value)} />
        <div className="flex gap-2">
          {(["brevo", "mailchimp", "sendgrid"] as const).map((v) => (
            <button key={v} type="button" onClick={() => setVendor(v)} className={cn("rounded-full px-3 py-1.5 text-[12px] font-semibold capitalize", vendor === v ? "bg-brand text-white" : "bg-card-2 text-ink-2")}>{v}</button>
          ))}
        </div>
        <input className="input w-full font-mono text-[12px]" placeholder="API key" value={apiKey} onChange={(e) => setApiKey(e.target.value)} />
        <input className="input w-full" placeholder="List / audience ID (optional)" value={listId} onChange={(e) => setListId(e.target.value)} />
        {vendor === "mailchimp" ? <input className="input w-full" placeholder="Data center (e.g. us21)" value={dataCenter} onChange={(e) => setDataCenter(e.target.value)} /> : null}
        <EventPicker catalog={catalog} value={events} onChange={setEvents} />
        <button type="button" className={btn("primary", "md", "w-full")} disabled={busy} onClick={() => void save()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Mail className="size-4" />} Add connector
        </button>
      </div>
    </Modal>
  );
}

function EventPicker({ catalog, value, onChange }: { catalog: IntegrationsCatalog; value: string[]; onChange: (v: string[]) => void }) {
  const events = catalog.events.length ? catalog.events : value;
  const toggle = (e: string) => onChange(value.includes(e) ? value.filter((x) => x !== e) : [...value, e]);
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between">
        <p className="text-[11px] font-semibold text-ink-3">Events</p>
        <button type="button" className="text-[11px] font-semibold text-brand" onClick={() => onChange(value.includes("*") ? [] : ["*"])}>{value.includes("*") ? "Clear" : "All events"}</button>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {events.filter((e) => e !== "*").map((e) => {
          const on = value.includes(e) || value.includes("*");
          return (
            <button key={e} type="button" disabled={value.includes("*")} onClick={() => toggle(e)} className={cn("rounded-full border px-2.5 py-1 font-mono text-[11px]", on ? "border-brand bg-brand/10 text-brand" : "border-line text-ink-3")}>{e}</button>
          );
        })}
      </div>
    </div>
  );
}

/* =============================== REST docs =================================
   The reference an integrator actually needs: every endpoint, every query
   parameter, and every variable that comes back — searchable, because "which
   field carries plan expiry?" is the question this page gets asked.
========================================================================== */

function curlFor(route: ApiRoute): string {
  const body = route.method === "POST" ? ` \\\n  -H "Content-Type: application/json" \\\n  -d '{"type":"lead.won","data":{"id":"123"}}'` : "";
  return `curl -X ${route.method} "${API_GATEWAY_URL}${route.path}" \\\n  -H "Authorization: Bearer $UNIKLIFE_KEY"${body}`;
}

function EndpointsTab() {
  const [query, setQuery] = useState("");
  const [openPath, setOpenPath] = useState<string | null>("/v1/users");

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const matches = (r: ApiRoute) =>
      !q ||
      r.path.toLowerCase().includes(q) ||
      r.title.toLowerCase().includes(q) ||
      r.desc.toLowerCase().includes(q) ||
      r.scope.toLowerCase().includes(q) ||
      r.variables.some((v) => v.name.toLowerCase().includes(q) || v.desc.toLowerCase().includes(q)) ||
      (r.params ?? []).some((p) => p.name.toLowerCase().includes(q));

    const map = new Map<string, ApiRoute[]>();
    for (const r of API_ROUTES.filter(matches)) map.set(r.group, [...(map.get(r.group) ?? []), r]);
    return [...map.entries()];
  }, [query]);

  const totalVariables = useMemo(() => API_ROUTES.reduce((a, r) => a + r.variables.length, 0), []);

  return (
    <div className="space-y-3">
      <Panel title="Base URL" action={<button type="button" className={btn("soft", "sm")} onClick={() => copy(API_GATEWAY_URL, "Base URL copied")}><Copy className="size-3.5" /> Copy</button>}>
        <code className="block break-all rounded-lg bg-card-2 p-2.5 font-mono text-[12px]">{API_GATEWAY_URL}</code>
        <p className="mt-2 text-[12px] text-ink-3">
          Authenticate every request with <code className="text-[11px]">Authorization: Bearer &lt;your API key&gt;</code>. Rate limit 120 req/min per key.
          Member email and mobile arrive masked unless the key carries <code className="text-[11px]">users:pii</code>.
        </p>
      </Panel>

      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-ink-3" />
        <input
          className="input w-full pl-9"
          placeholder={`Search ${API_ROUTES.length} endpoints and ${totalVariables} variables — try "expiry", "mobile", "tokens"`}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {groups.length === 0 ? (
        <Panel><p className="py-6 text-center text-[13px] text-ink-3">Nothing matches “{query}”.</p></Panel>
      ) : null}

      {groups.map(([group, routes]) => (
        <Panel key={group} title={group}>
          <div className="space-y-2">
            {routes.map((r) => {
              const open = openPath === r.path;
              return (
                <div key={r.path} className="rounded-xl border border-line">
                  <button
                    type="button"
                    onClick={() => setOpenPath(open ? null : r.path)}
                    className="flex w-full flex-wrap items-center gap-2.5 p-3 text-left"
                  >
                    <ChevronRight className={cn("size-3.5 shrink-0 text-ink-3 transition", open && "rotate-90")} />
                    <Pill tone={r.method === "POST" ? "warning" : "success"}>{r.method}</Pill>
                    <code className="font-mono text-[12px] font-bold">{r.path}</code>
                    <span className="min-w-0 flex-1 truncate text-[12px] text-ink-3">{r.title}</span>
                    <code className="font-mono text-[10px] text-ink-3">{r.scope}</code>
                  </button>

                  {open ? (
                    <div className="space-y-3 border-t border-line p-3">
                      <p className="text-[12px] text-ink-2">{r.desc}</p>

                      {r.params?.length ? (
                        <div>
                          <p className="mb-1.5 text-[10px] font-bold tracking-wide text-ink-3 uppercase">Query parameters</p>
                          <div className="grid gap-1 sm:grid-cols-2">
                            {r.params.map((p) => (
                              <div key={p.name} className="flex gap-2 rounded-lg bg-card-2/60 px-2.5 py-1.5">
                                <code className="font-mono text-[11px] font-semibold text-brand">{p.name}</code>
                                <span className="min-w-0 flex-1 text-[11px] text-ink-3">{p.desc}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      <div>
                        <p className="mb-1.5 text-[10px] font-bold tracking-wide text-ink-3 uppercase">
                          Variables returned ({r.variables.length})
                        </p>
                        <div className="scrollbar-thin max-h-72 space-y-1 overflow-y-auto pr-1">
                          {r.variables.map((v) => (
                            <div key={v.name} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 rounded-lg bg-card-2/60 px-2.5 py-1.5">
                              <code className="font-mono text-[11px] font-semibold">{v.name}</code>
                              <code className="font-mono text-[10px] text-ink-3">{v.type}</code>
                              {v.sensitive ? <Pill tone="warning">masked by default</Pill> : null}
                              <span className="w-full text-[11px] text-ink-3 sm:w-auto sm:flex-1">{v.desc}</span>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div>
                        <div className="mb-1.5 flex items-center justify-between">
                          <p className="text-[10px] font-bold tracking-wide text-ink-3 uppercase">Try it</p>
                          <button type="button" className="text-[11px] font-semibold text-brand" onClick={() => copy(curlFor(r), "Command copied")}>Copy curl</button>
                        </div>
                        <pre className="overflow-x-auto rounded-lg bg-card-2 p-2.5 font-mono text-[11px] leading-relaxed">{curlFor(r)}</pre>
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </Panel>
      ))}
    </div>
  );
}

/* ================================= Events ================================= */

function EventsTab({ catalog }: { catalog: IntegrationsCatalog }) {
  const [busy, setBusy] = useState<string | null>(null);
  const events = catalog.events.length ? catalog.events : [];
  async function emit(topic: string) {
    setBusy(topic);
    const { error } = await emitTestEvent(topic);
    setBusy(null);
    if (error) return toast(error, "danger");
    toast(`Emitted ${topic} — run dispatch to deliver`, "success");
  }
  return (
    <Panel title="Event catalog" sub="Emitted into the domain_events outbox; webhooks & connectors subscribe to these. Emit a test to verify delivery.">
      <div className="space-y-2">
        {events.map((e) => (
          <div key={e} className="flex items-center gap-3 rounded-xl border border-line bg-card-2/50 p-2.5">
            <code className="flex-1 font-mono text-[12px] font-semibold">{e}</code>
            <button type="button" className={btn("soft", "sm")} disabled={busy === e} onClick={() => void emit(e)}>
              {busy === e ? <Loader2 className="size-3.5 animate-spin" /> : <Rocket className="size-3.5" />} Emit test
            </button>
          </div>
        ))}
        {events.length === 0 ? <p className="py-4 text-center text-[12px] text-ink-3">Loading catalog…</p> : null}
      </div>
    </Panel>
  );
}
