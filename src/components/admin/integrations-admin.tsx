"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Blocks,
  Check,
  Copy,
  KeyRound,
  Loader2,
  Mail,
  Plus,
  RefreshCw,
  Rocket,
  Send,
  Trash2,
  Webhook,
  Workflow,
  Zap,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { toast } from "@/lib/store";
import {
  API_GATEWAY_URL,
  createKey,
  deleteConnector,
  deleteWebhook,
  emitTestEvent,
  fetchOverview,
  listConnectors,
  listKeys,
  listWebhooks,
  revokeKey,
  runDispatch,
  saveConnector,
  saveWebhook,
  testConnector,
  testWebhook,
  type ApiKeyRow,
  type ConnectorRow,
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
  const [catalog, setCatalog] = useState<IntegrationsCatalog>(EMPTY_CATALOG);
  const [counts, setCounts] = useState<IntegrationsOverview | null>(null);
  const [dispatching, setDispatching] = useState(false);

  const loadOverview = useCallback(async () => {
    const { data, error } = await fetchOverview();
    if (error) return toast(error, "danger");
    if (data) {
      setCatalog(data.catalog);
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
          <button type="button" className={btn("primary", "sm")} disabled={dispatching} onClick={() => void dispatch()}>
            {dispatching ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Run dispatch
          </button>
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
        items={[
          { id: "keys", label: "API Keys", content: <KeysTab catalog={catalog} onChange={loadOverview} /> },
          { id: "webhooks", label: "Webhooks", content: <WebhooksTab catalog={catalog} onChange={loadOverview} /> },
          { id: "connectors", label: "Connectors", content: <ConnectorsTab catalog={catalog} onChange={loadOverview} /> },
          { id: "endpoints", label: "REST API", content: <EndpointsTab /> },
          { id: "events", label: "Events", content: <EventsTab catalog={catalog} /> },
        ]}
      />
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
  const [scopes, setScopes] = useState<string[]>(["businesses:read", "products:read"]);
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
          <div>
            <p className="mb-1.5 text-[11px] font-semibold text-ink-3">Scopes</p>
            <div className="flex flex-wrap gap-1.5">
              {scopeList.map((sc) => {
                const on = scopes.includes(sc);
                return (
                  <button key={sc} type="button" onClick={() => setScopes((p) => (on ? p.filter((x) => x !== sc) : [...p, sc]))} className={cn("rounded-full border px-2.5 py-1 font-mono text-[11px]", on ? "border-brand bg-brand/10 text-brand" : "border-line text-ink-3")}>{sc}</button>
                );
              })}
            </div>
          </div>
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
        <p className="text-[12px] text-ink-3">We POST signed events (HMAC-SHA256 in <code className="text-[11px]">X-Unikbiz-Signature</code>) to your URLs, with retries.</p>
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

      <Modal open={!!secret} onClose={() => setSecret(null)} title="Signing secret" sub="Verify the X-Unikbiz-Signature header with this. Shown once.">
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

/* =============================== REST docs ================================= */

const ROUTES: { method: string; path: string; scope: string; desc: string }[] = [
  { method: "GET", path: "/v1/ping", scope: "—", desc: "Key identity + scopes" },
  { method: "GET", path: "/v1/businesses", scope: "businesses:read", desc: "List businesses (?city=&category=&limit=)" },
  { method: "GET", path: "/v1/businesses/:slug", scope: "businesses:read", desc: "Single business" },
  { method: "GET", path: "/v1/products", scope: "products:read", desc: "List products (?business_id=&limit=)" },
  { method: "GET", path: "/v1/posts", scope: "posts:read", desc: "Public feed posts" },
  { method: "GET", path: "/v1/rfqs", scope: "rfqs:read", desc: "Requirements (?status=&limit=)" },
  { method: "POST", path: "/v1/events", scope: "events:write", desc: "Ingest an event: { type, data } → fans out to webhooks/connectors" },
];

function EndpointsTab() {
  const example = useMemo(
    () => `curl ${API_GATEWAY_URL}/v1/businesses?limit=5 \\\n  -H "Authorization: Bearer ub_live_xxx"`,
    [],
  );
  return (
    <div className="space-y-3">
      <Panel title="Base URL" action={<button type="button" className={btn("soft", "sm")} onClick={() => copy(API_GATEWAY_URL, "Base URL copied")}><Copy className="size-3.5" /> Copy</button>}>
        <code className="block break-all rounded-lg bg-card-2 p-2.5 font-mono text-[12px]">{API_GATEWAY_URL}</code>
        <p className="mt-2 text-[12px] text-ink-3">Authenticate every request with <code className="text-[11px]">Authorization: Bearer &lt;your API key&gt;</code>. Rate limit 120 req/min per key.</p>
      </Panel>
      <Panel title="Endpoints (v1)">
        <Table head={["Method", "Path", "Scope", "Description"]}>
          {ROUTES.map((r) => (
            <tr key={r.path}>
              <td className="px-4 py-2.5"><Pill tone="success">{r.method}</Pill></td>
              <td className="px-4 py-2.5 font-mono text-[12px] font-semibold">{r.path}</td>
              <td className="px-4 py-2.5 font-mono text-[11px] text-ink-3">{r.scope}</td>
              <td className="px-4 py-2.5 text-[12px] text-ink-2">{r.desc}</td>
            </tr>
          ))}
        </Table>
      </Panel>
      <Panel title="Example" action={<button type="button" className={btn("soft", "sm")} onClick={() => copy(example, "Example copied")}><Copy className="size-3.5" /> Copy</button>}>
        <pre className="overflow-x-auto rounded-lg bg-card-2 p-3 font-mono text-[11px] leading-relaxed">{example}</pre>
      </Panel>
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
