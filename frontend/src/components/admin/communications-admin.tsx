"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Bot,
  Loader2,
  Mail,
  MessageCircle,
  Plus,
  PlugZap,
  RefreshCw,
  Save,
  Smartphone,
  Sparkles,
  Trash2,
  XCircle,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import { confirmDialog } from "@/lib/confirm";
import {
  COMM_VENDORS,
  deleteCommProvider,
  deleteCommTemplate,
  emptyProvider,
  emptyTemplate,
  extractVariables,
  generateTemplateWithAi,
  listCommLogs,
  listCommProviders,
  listCommTemplates,
  saveCommProvider,
  saveCommTemplate,
  sendTestSms,
  testCommConnection,
  AIRTEL_MESSAGE_TYPES,
  vendorLabel,
  type CommChannel,
  type CommLog,
  type CommProvider,
  type CommTemplate,
  type CommVendorField,
  type SmsTestResult,
} from "@/lib/communications";
import { smsSegments } from "@/lib/sms-segments";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";

const CHANNELS: { id: CommChannel; label: string; icon: typeof Mail }[] = [
  { id: "email", label: "Email", icon: Mail },
  { id: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  { id: "sms", label: "SMS", icon: Smartphone },
];

/**
 * `providers` — sending providers and delivery logs.
 * `templates` — WhatsApp & SMS templates.
 *
 * Email templates are NOT here: they live only in Communications → Email
 * templates (EmailStudio). An embedded copy used to sit in this screen, which
 * let `notifications.view` reach email templates without `communications.read`.
 */
export function CommunicationsAdmin({ view = "providers" }: { view?: "providers" | "templates" }) {
  const [providers, setProviders] = useState<CommProvider[]>([]);
  const [templates, setTemplates] = useState<CommTemplate[]>([]);
  const [logs, setLogs] = useState<CommLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [editProvider, setEditProvider] = useState<CommProvider | null>(null);
  const [editTemplate, setEditTemplate] = useState<CommTemplate | null>(null);
  const [testingId, setTestingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [p, t, l] = await Promise.all([
      listCommProviders(),
      listCommTemplates(),
      listCommLogs(120),
    ]);
    if (p.error) toast(p.error, "danger");
    if (t.error) toast(t.error, "danger");
    if (l.error) toast(l.error, "danger");
    setProviders(p.data);
    setTemplates(t.data);
    setLogs(l.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const emailCount = providers.filter((p) => p.channel === "email" && p.enabled).length;
  const waCount = providers.filter((p) => p.channel === "whatsapp" && p.enabled).length;
  const smsCount = providers.filter((p) => p.channel === "sms" && p.enabled).length;
  const failLogs = logs.filter((l) => l.status === "failed" || l.status === "test_fail").length;

  async function onTest(p: CommProvider) {
    setTestingId(p.id || p.vendor);
    const r = await testCommConnection(p);
    setTestingId(null);
    if (r.ok) toast(`Connected · ${r.detail || r.step} (${r.latency_ms}ms)`, "success");
    else toast(r.error || "Connection failed", "danger");
    await load();
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title={view === "templates" ? "WhatsApp & SMS templates" : "Providers & delivery"}
        sub={view === "templates" ? "Short text messages tied to an approved provider template id" : "Email, WhatsApp & SMS providers and delivery logs — India-ready stack"}
        actions={
          <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Refresh
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Email live" value={String(emailCount)} icon={Mail} tone="brand" />
        <Kpi label="WhatsApp live" value={String(waCount)} icon={MessageCircle} tone="success" />
        <Kpi label="SMS live" value={String(smsCount)} icon={Smartphone} tone="info" />
        <Kpi label="Failed logs" value={String(failLogs)} icon={XCircle} tone={failLogs ? "danger" : "muted"} />
      </div>

      {loading && providers.length === 0 ? (
        <div className="flex items-center justify-center gap-2 py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" /> Loading communications…
        </div>
      ) : (
        <Tabs
          urlKey="tab"
          defaultId={view === "templates" ? "templates" : "providers"}
          items={[
            {
              id: "providers",
              label: "Providers",
              badge: providers.length || undefined,
              content: (
                <ProvidersTab
                  providers={providers}
                  testingId={testingId}
                  onAdd={(ch) => setEditProvider(emptyProvider(ch))}
                  onEdit={setEditProvider}
                  onTest={(p) => void onTest(p)}
                  onDelete={async (id) => {
                    const ok = await confirmDialog({
                      title: "Delete provider?",
                      description: "Messages using this provider will fail until another is configured.",
                      confirmLabel: "Delete provider",
                      tone: "danger",
                    });
                    if (!ok) return;
                    const { error } = await deleteCommProvider(id);
                    if (error) toast(error, "danger");
                    else {
                      toast("Provider deleted", "info");
                      await load();
                    }
                  }}
                />
              ),
            },
            {
              id: "templates",
              label: "WhatsApp & SMS",
              badge: templates.filter((t) => t.channel !== "email").length || undefined,
              content: (
                <TemplatesTab
                  templates={templates.filter((t) => t.channel !== "email")}
                  onCreate={(ch) => setEditTemplate(emptyTemplate(ch))}
                  onEdit={setEditTemplate}
                  onDelete={async (id) => {
                    const ok = await confirmDialog({
                      title: "Delete template?",
                      description: "This message template will no longer be available for sends.",
                      confirmLabel: "Delete template",
                      tone: "danger",
                    });
                    if (!ok) return;
                    const { error } = await deleteCommTemplate(id);
                    if (error) toast(error, "danger");
                    else {
                      toast("Template deleted", "info");
                      await load();
                    }
                  }}
                />
              ),
            },
            {
              id: "logs",
              label: "Logs",
              badge: logs.length || undefined,
              content: <LogsTab logs={logs} />,
            },
          ].filter((t) => (view === "templates" ? t.id === "templates" : t.id !== "templates"))}
        />
      )}

      {editProvider && (
        <ProviderModal
          provider={editProvider}
          onClose={() => setEditProvider(null)}
          onSaved={async () => {
            setEditProvider(null);
            await load();
          }}
          onTest={async (p) => {
            setEditProvider(p);
            await onTest(p);
          }}
        />
      )}

      {editTemplate && (
        <TemplateModal
          template={editTemplate}
          onClose={() => setEditTemplate(null)}
          onSaved={async () => {
            setEditTemplate(null);
            await load();
          }}
        />
      )}
    </div>
  );
}

/* -------------------------------- Providers ------------------------------- */

function ProvidersTab({
  providers,
  testingId,
  onAdd,
  onEdit,
  onTest,
  onDelete,
}: {
  providers: CommProvider[];
  testingId: string | null;
  onAdd: (ch: CommChannel) => void;
  onEdit: (p: CommProvider) => void;
  onTest: (p: CommProvider) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {CHANNELS.map((c) => {
          const Icon = c.icon;
          return (
            <button key={c.id} type="button" className={btn("soft", "sm")} onClick={() => onAdd(c.id)}>
              <Plus className="size-3.5" />
              <Icon className="size-3.5" /> Add {c.label}
            </button>
          );
        })}
      </div>

      {CHANNELS.map((c) => {
        const list = providers.filter((p) => p.channel === c.id);
        const Icon = c.icon;
        return (
          <Panel
            key={c.id}
            title={c.label}
            sub={
              c.id === "email"
                ? "Resend · Amazon SES · MailerSend · SendGrid · Postmark · Brevo"
                : c.id === "whatsapp"
                  ? "AiSensy · MSG91 · Interakt · Gupshup · Twilio"
                  : "MSG91 · Textlocal · Fast2SMS · Kaleyra · Twilio"
            }
          >
            {list.length === 0 ? (
              <p className="py-6 text-center text-[13px] text-ink-3">
                No {c.label} providers yet.{" "}
                <button type="button" className="font-bold text-brand" onClick={() => onAdd(c.id)}>
                  Connect one
                </button>
              </p>
            ) : (
              <div className="space-y-2">
                {list.map((p) => (
                  <div
                    key={p.id}
                    className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-card-2/40 p-3"
                  >
                    <span className="flex size-10 items-center justify-center rounded-xl bg-brand/10 text-brand">
                      <Icon className="size-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
                        {p.name}
                        {p.is_default && <Pill tone="brand">default</Pill>}
                        {p.enabled ? (
                          <Pill tone="success">enabled</Pill>
                        ) : (
                          <Pill tone="muted">disabled</Pill>
                        )}
                        {p.last_test_ok === true && <Pill tone="success">test ok</Pill>}
                        {p.last_test_ok === false && <Pill tone="danger">test fail</Pill>}
                      </p>
                      <p className="text-[11px] text-ink-3">
                        {vendorLabel(p.vendor)}
                        {p.from_identity ? ` · from ${p.from_identity}` : ""}
                        {p.last_test_at
                          ? ` · tested ${new Date(p.last_test_at).toLocaleString()}`
                          : ""}
                      </p>
                      {p.last_test_error && (
                        <p className="mt-0.5 text-[11px] text-danger">{p.last_test_error}</p>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        className={btn("soft", "sm")}
                        disabled={testingId === p.id}
                        onClick={() => onTest(p)}
                      >
                        {testingId === p.id ? (
                          <Loader2 className="size-3.5 animate-spin" />
                        ) : (
                          <PlugZap className="size-3.5" />
                        )}
                        Test
                      </button>
                      <button type="button" className={btn("soft", "sm")} onClick={() => onEdit(p)}>
                        Edit
                      </button>
                      <button
                        type="button"
                        className={btn("soft", "sm")}
                        onClick={() => onDelete(p.id)}
                        aria-label={`Delete provider ${p.name ?? ""}`.trim()}
                        title="Delete provider"
                      >
                        <Trash2 className="size-3.5 text-danger" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Panel>
        );
      })}
    </div>
  );
}

function ProviderModal({
  provider,
  onClose,
  onSaved,
  onTest,
}: {
  provider: CommProvider;
  onClose: () => void;
  onSaved: () => void;
  onTest: (p: CommProvider) => Promise<void>;
}) {
  const [form, setForm] = useState(provider);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);

  useEffect(() => setForm(provider), [provider]);

  const vendors = useMemo(
    () =>
      COMM_VENDORS.filter(
        (v) => v.channel === form.channel || v.channel === "multi" || v.id === "custom",
      ),
    [form.channel],
  );
  const vdef = COMM_VENDORS.find((v) => v.id === form.vendor);

  function set<K extends keyof CommProvider>(k: K, v: CommProvider[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  /** Vendor-specific wording wins; the generic label stays for everyone else. */
  const lbl = (k: CommVendorField, fb: string) => vdef?.labels?.[k] ?? fb;

  function setConfig(key: string, value: string) {
    setForm((f) => ({ ...f, config: { ...(f.config || {}), [key]: value } }));
  }

  async function save() {
    if (!form.name.trim()) {
      toast("Name required", "danger");
      return;
    }
    setSaving(true);
    const { data, error } = await saveCommProvider(form);
    setSaving(false);
    if (error || !data) {
      toast(error || "Save failed", "danger");
      return;
    }
    toast("Provider saved", "success");
    setForm({
      ...data,
      api_key: form.api_key && !/^•+$/.test(form.api_key) ? form.api_key : data.api_key,
      api_secret: form.api_secret && !/^•+$/.test(form.api_secret) ? form.api_secret : data.api_secret,
    });
    onSaved();
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={form.id ? "Edit provider" : "Connect provider"}
      sub={`${form.channel.toUpperCase()} · secrets stored encrypted-at-rest`}
      size="lg"
      footer={
        <div className="flex flex-wrap gap-2">
          <button type="button" className={btn("outline", "md")} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("soft", "md")}
            disabled={testing || !form.id}
            onClick={async () => {
              setTesting(true);
              await onTest(form);
              setTesting(false);
            }}
          >
            {testing ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />}
            Test connection
          </button>
          <button type="button" className={btn("primary", "md")} disabled={saving} onClick={() => void save()}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Save
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Channel">
            <select
              className="input"
              value={form.channel}
              onChange={(e) => {
                const ch = e.target.value as CommChannel;
                const first = COMM_VENDORS.find((v) => v.channel === ch) ?? COMM_VENDORS[0];
                setForm((f) => ({
                  ...f,
                  channel: ch,
                  vendor: first.id,
                  name: f.name || first.label,
                }));
              }}
            >
              {CHANNELS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Vendor">
            <select
              className="input"
              value={form.vendor}
              onChange={(e) => {
                const id = e.target.value;
                const d = COMM_VENDORS.find((v) => v.id === id);
                setForm((f) => ({
                  ...f,
                  vendor: id,
                  name: f.name === vendorLabel(f.vendor) || !f.name ? d?.label || id : f.name,
                }));
              }}
            >
              {vendors.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label}
                  {v.region ? ` (${v.region})` : ""}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {vdef?.hint && <p className="text-[12px] text-ink-3">{vdef.hint}</p>}
        {vdef?.docs && (
          <a
            href={vdef.docs}
            target="_blank"
            rel="noreferrer"
            className="text-[12px] font-bold text-brand hover:underline"
          >
            Vendor docs ↗
          </a>
        )}
        <Field label="Display name">
          <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        {(vdef?.fields.includes("api_key") ?? true) && (
          <Field label={lbl("api_key", "API key / Auth key")} hint="Leave bullets to keep existing">
            <input
              className="input font-mono text-[13px]"
              type="password"
              autoComplete="off"
              value={form.api_key}
              onChange={(e) => set("api_key", e.target.value)}
              placeholder="••••••••"
            />
          </Field>
        )}
        {vdef?.fields.includes("api_secret") && (
          <Field label={lbl("api_secret", "API secret / Auth token")}>
            <input
              className="input font-mono text-[13px]"
              type="password"
              autoComplete="off"
              value={form.api_secret}
              onChange={(e) => set("api_secret", e.target.value)}
            />
          </Field>
        )}
        {vdef?.fields.includes("account_id") && (
          <Field label={lbl("account_id", "Account / Region / App ID")}>
            <input
              className="input font-mono text-[13px]"
              value={form.account_id}
              onChange={(e) => set("account_id", e.target.value)}
              placeholder={
                vdef?.placeholders?.account_id ?? (form.vendor === "amazon_ses" ? "ap-south-1" : "project or SID")
              }
            />
          </Field>
        )}
        {vdef?.fields.includes("from_identity") && (
          <Field
            label={
              vdef?.labels?.from_identity ??
              (form.channel === "email"
                ? "From email"
                : form.channel === "whatsapp"
                  ? "WhatsApp number"
                  : "SMS sender ID")
            }
          >
            <input
              className="input"
              value={form.from_identity}
              onChange={(e) => set("from_identity", e.target.value)}
              placeholder={
                vdef?.placeholders?.from_identity ??
                (form.channel === "email"
                  ? "noreply@yourdomain.com"
                  : form.channel === "sms"
                    ? "UNIKBZ"
                    : "+9198XXXXXXXX")
              }
            />
          </Field>
        )}
        {vdef?.fields.includes("base_url") && (
          <Field label={lbl("base_url", "Base URL (optional)")}>
            <input
              className="input font-mono text-[13px]"
              value={form.base_url}
              onChange={(e) => set("base_url", e.target.value)}
              placeholder={vdef?.placeholders?.base_url}
            />
          </Field>
        )}
        {vdef?.configFields?.map((cf) => {
          const cur = String((form.config || {})[cf.key] ?? "");
          return (
            <Field key={cf.key} label={cf.label} hint={cf.help}>
              {cf.options ? (
                <select
                  className="input"
                  value={cur || cf.options[0]?.value}
                  onChange={(e) => setConfig(cf.key, e.target.value)}
                >
                  {cf.options.map((o) => (
                    <option key={o.value} value={o.value}>
                      {o.label}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  className="input font-mono text-[13px]"
                  value={cur}
                  onChange={(e) => setConfig(cf.key, e.target.value.trim())}
                  placeholder={cf.placeholder}
                />
              )}
            </Field>
          );
        })}
        {vdef?.fields.includes("webhook") && (
          <Field label="Webhook URL">
            <input
              className="input font-mono text-[13px]"
              value={form.webhook_url}
              onChange={(e) => set("webhook_url", e.target.value)}
              placeholder="https://…/functions/v1/comm-gateway"
            />
          </Field>
        )}
        <Field label="Notes">
          <textarea
            className="input min-h-16 resize-y text-[13px]"
            value={form.notes}
            onChange={(e) => set("notes", e.target.value)}
          />
        </Field>
        <div className="grid gap-2 sm:grid-cols-2">
          <Toggle
            label="Enabled"
            desc="Use this provider for sends"
            on={form.enabled}
            onToggle={() => set("enabled", !form.enabled)}
          />
          <Toggle
            label="Default for channel"
            desc="Primary provider for this channel"
            on={form.is_default}
            onToggle={() => set("is_default", !form.is_default)}
          />
        </div>
        {form.channel === "sms" && <SmsTestBox providerId={form.id || null} />}
      </div>
    </Modal>
  );
}

/* A real send through this provider with a real template, so the owner sees
   the exact rendered text that must match the DLT registration. One click is
   one SMS — nothing is retried. */
function SmsTestBox({ providerId }: { providerId: string | null }) {
  const [to, setTo] = useState("");
  const [templateId, setTemplateId] = useState("");
  const [templates, setTemplates] = useState<CommTemplate[]>([]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<SmsTestResult | null>(null);

  useEffect(() => {
    void listCommTemplates("sms").then(({ data }) => setTemplates(data));
  }, []);

  async function send() {
    setBusy(true);
    setResult(null);
    const r = await sendTestSms({ to, provider_id: providerId, template_id: templateId || null });
    setBusy(false);
    setResult(r);
  }

  return (
    <div className="space-y-2 rounded-xl border border-line p-3">
      <p className="text-[13px] font-bold">Send test SMS</p>
      {!providerId && <p className="text-[12px] text-ink-3">Save the provider first.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          className="input"
          inputMode="tel"
          value={to}
          onChange={(e) => setTo(e.target.value)}
          placeholder="+91 98765 43210"
        />
        <select className="input" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
          <option value="">auth.otp.sms (sample code 123456)</option>
          {templates
            .filter((t) => t.key !== "auth.otp.sms")
            .map((t) => (
              <option key={t.id} value={t.id}>
                {t.name || t.key}
              </option>
            ))}
        </select>
      </div>
      <button
        type="button"
        className={btn("soft", "sm")}
        disabled={busy || !providerId || to.replace(/\D/g, "").length < 10}
        onClick={() => void send()}
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />}
        Send test SMS
      </button>
      {result && (
        <div className="space-y-1 text-[12px]">
          <p className={result.ok ? "font-bold text-success" : "font-bold text-danger"}>
            {result.ok ? `Accepted by provider${result.external_id ? ` · ID ${result.external_id}` : ""}` : result.error}
          </p>
          {result.rendered && (
            <pre className="whitespace-pre-wrap rounded-lg bg-bg p-2 font-mono text-[12px]">{result.rendered}</pre>
          )}
        </div>
      )}
    </div>
  );
}

/* -------------------------------- Templates ------------------------------- */

function TemplatesTab({
  templates,
  onCreate,
  onEdit,
  onDelete,
}: {
  templates: CommTemplate[];
  onCreate: (ch: CommChannel) => void;
  onEdit: (t: CommTemplate) => void;
  onDelete: (id: string) => void;
}) {
  const [filter, setFilter] = useState<CommChannel | "all">("all");
  const shown = filter === "all" ? templates : templates.filter((t) => t.channel === filter);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn("primary", "sm")} onClick={() => onCreate("whatsapp")}>
          <Plus className="size-3.5" /> New template
        </button>
        {(["all", "whatsapp", "sms"] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={cn(
              "pill font-semibold capitalize",
              filter === f ? "bg-ink text-bg" : "bg-card-2 text-ink-2",
            )}
          >
            {f}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <div className="card p-10 text-center text-[13px] text-ink-3">
          No WhatsApp or SMS templates yet. Email templates live in the Email templates tab.
        </div>
      ) : (
        <Table head={["Template", "Channel", "Status", "Updated", "Actions"]}>
          {shown.map((t) => (
            <tr key={t.id}>
              <td className="px-4 py-2.5">
                <p className="font-semibold">{t.name}</p>
                <p className="font-mono text-[10px] text-ink-3">{t.key}</p>
              </td>
              <td className="px-4 py-2.5 capitalize">{t.channel}</td>
              <td className="px-4 py-2.5">
                <Pill
                  tone={
                    t.status === "active" ? "success" : t.status === "draft" ? "warning" : "muted"
                  }
                >
                  {t.status}
                </Pill>
                {t.ai_generated && <span className="ml-1"><Pill tone="ai">AI</Pill></span>}
              </td>
              <td className="px-4 py-2.5 text-[12px] text-ink-3">
                {t.updated_at ? new Date(t.updated_at).toLocaleString() : "—"}
              </td>
              <td className="px-4 py-2.5 text-right">
                <div className="flex justify-end gap-1.5">
                  <button type="button" className={btn("soft", "sm")} onClick={() => onEdit(t)}>
                    Edit
                  </button>
                  <button type="button" className={btn("soft", "sm")} onClick={() => onDelete(t.id)} aria-label="Delete template" title="Delete template">
                    <Trash2 className="size-3.5 text-danger" />
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </Table>
      )}

      <div className="flex flex-wrap gap-2">
        {CHANNELS.filter((c) => c.id !== "email").map((c) => (
          <button key={c.id} type="button" className={btn("soft", "sm")} onClick={() => onCreate(c.id)}>
            <Plus className="size-3.5" /> {c.label} template
          </button>
        ))}
      </div>
    </div>
  );
}

function TemplateModal({
  template,
  onClose,
  onSaved,
}: {
  template: CommTemplate;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(template);
  const [saving, setSaving] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiPurpose, setAiPurpose] = useState("");

  useEffect(() => setForm(template), [template]);

  function set<K extends keyof CommTemplate>(k: K, v: CommTemplate[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function save() {
    const vars = extractVariables(form.subject, form.body_html, form.body_text);
    setSaving(true);
    const { error } = await saveCommTemplate({ ...form, variables: vars });
    setSaving(false);
    if (error) {
      toast(error, "danger");
      return;
    }
    toast("Template saved", "success");
    onSaved();
  }

  async function runAi() {
    if (!aiPurpose.trim()) {
      toast("Describe the template purpose", "info");
      return;
    }
    setAiBusy(true);
    const r = await generateTemplateWithAi({
      channel: form.channel,
      purpose: aiPurpose.trim(),
    });
    setAiBusy(false);
    if (r.error) {
      toast(r.error, "danger");
      return;
    }
    setForm((f) => ({
      ...f,
      subject: r.subject || f.subject,
      body_text: r.text || f.body_text,
      body_html: r.html || f.body_html,
      ai_generated: true,
      variables: extractVariables(r.subject || "", r.html || "", r.text || ""),
      name: f.name === "Untitled template" ? aiPurpose.slice(0, 48) : f.name,
    }));
    toast("AI draft ready — edit then save", "ai");
  }

  const rich = form.rich_card || {};
  const buttons = Array.isArray(rich.buttons) ? (rich.buttons as { text?: string; url?: string }[]) : [];

  return (
    <Modal
      open
      onClose={onClose}
      title={form.id ? "Edit template" : "Create template"}
      sub="Rich email HTML · WhatsApp cards · SMS text · AI draft"
      size="xl"
      footer={
        <div className="flex gap-2">
          <button type="button" className={btn("outline", "md", "flex-1")} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={btn("primary", "md", "flex-1")} disabled={saving} onClick={() => void save()}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}
            Save template
          </button>
        </div>
      }
    >
      <div className="space-y-4">
        {/* AI */}
        <div className="rounded-2xl border border-ai/25 bg-ai/5 p-3">
          <p className="flex items-center gap-1.5 text-[13px] font-bold text-ink">
            <Sparkles className="size-4 text-ai" /> Create with AI
          </p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input
              className="input flex-1 text-[13px]"
              value={aiPurpose}
              onChange={(e) => setAiPurpose(e.target.value)}
              placeholder="e.g. Welcome email after signup with verify link"
            />
            <button type="button" className={btn("ai", "sm")} disabled={aiBusy} onClick={() => void runAi()}>
              {aiBusy ? <Loader2 className="size-3.5 animate-spin" /> : <Bot className="size-3.5" />}
              Generate
            </button>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name">
            <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
          <Field label="Key" hint="unique id">
            <input
              className="input font-mono text-[13px]"
              value={form.key}
              onChange={(e) => set("key", e.target.value)}
            />
          </Field>
          <Field label="Channel">
            <select
              className="input"
              value={form.channel}
              onChange={(e) => set("channel", e.target.value as CommChannel)}
            >
              {CHANNELS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Status">
            <select
              className="input"
              value={form.status}
              onChange={(e) => set("status", e.target.value as CommTemplate["status"])}
            >
              <option value="draft">Draft</option>
              <option value="active">Active</option>
              <option value="archived">Archived</option>
            </select>
          </Field>
          <Field label="Category">
            <input
              className="input"
              value={form.category}
              onChange={(e) => set("category", e.target.value)}
              placeholder="onboarding, otp, marketing…"
            />
          </Field>
          <Field label="Locale">
            <input className="input" value={form.locale} onChange={(e) => set("locale", e.target.value)} />
          </Field>
        </div>

        {form.channel === "email" && (
          <>
            <Field label="Subject">
              <input className="input" value={form.subject} onChange={(e) => set("subject", e.target.value)} />
            </Field>
            <Field label="Preview text">
              <input
                className="input"
                value={form.preview_text}
                onChange={(e) => set("preview_text", e.target.value)}
              />
            </Field>
            <Field label="HTML body (rich)" hint="Use {{name}} variables">
              <textarea
                className="input min-h-[180px] resize-y font-mono text-[12px] leading-relaxed"
                value={form.body_html}
                onChange={(e) => set("body_html", e.target.value)}
              />
            </Field>
            <div className="rounded-xl border border-line bg-card p-3">
              <p className="mb-2 text-[11px] font-bold text-ink-3 uppercase">Preview</p>
              {/*
                Email bodies are arbitrary rich HTML. Rendering them with
                dangerouslySetInnerHTML would execute any <script>/onerror=/
                javascript: they contain in the admin's session (stored XSS).
                A fully-restricted iframe (empty sandbox = no scripts, no
                same-origin, no forms) renders the HTML/CSS faithfully while
                neutralizing active content and isolating it from app state.
              */}
              <iframe
                title="Email preview"
                sandbox=""
                className="h-72 w-full rounded-lg border border-line bg-white"
                srcDoc={form.body_html || '<p style="color:#8a8f98;font-family:sans-serif">Empty</p>'}
              />
            </div>
          </>
        )}

        {(form.channel === "sms" || form.channel === "whatsapp") && (
          <Field label="Message text">
            <textarea
              className="input min-h-28 resize-y text-[14px]"
              value={form.body_text}
              onChange={(e) => set("body_text", e.target.value)}
            />
          </Field>
        )}

        {form.channel === "whatsapp" && (
          <div className="space-y-3 rounded-2xl border border-line bg-card-2/40 p-3">
            <p className="text-[13px] font-bold">Rich card (buttons)</p>
            <Field label="Card body">
              <textarea
                className="input min-h-20 resize-y"
                value={String(rich.body || form.body_text)}
                onChange={(e) =>
                  set("rich_card", { ...rich, type: "button", body: e.target.value })
                }
              />
            </Field>
            <Field label="Footer">
              <input
                className="input"
                value={String(rich.footer || "")}
                onChange={(e) => set("rich_card", { ...rich, footer: e.target.value })}
              />
            </Field>
            <Field label="Button label">
              <input
                className="input"
                value={buttons[0]?.text || ""}
                onChange={(e) =>
                  set("rich_card", {
                    ...rich,
                    buttons: [{ type: "url", text: e.target.value, url: buttons[0]?.url || "" }],
                  })
                }
              />
            </Field>
            <Field label="Button URL">
              <input
                className="input font-mono text-[13px]"
                value={buttons[0]?.url || ""}
                onChange={(e) =>
                  set("rich_card", {
                    ...rich,
                    buttons: [{ type: "url", text: buttons[0]?.text || "Open", url: e.target.value }],
                  })
                }
              />
            </Field>
          </div>
        )}

        <Field label={form.channel === "sms" ? "SMS text" : "Plain text fallback"}>
          <textarea
            className="input min-h-16 resize-y text-[13px]"
            value={form.body_text}
            onChange={(e) => set("body_text", e.target.value)}
          />
        </Field>
        {form.channel === "sms" && <SmsCounter text={form.body_text} />}
        <Field
          label={form.channel === "sms" ? "DLT template ID" : "Provider template ID"}
          hint={
            form.channel === "sms"
              ? "The ID DLT gave this exact text. Use {#var#} placeholders in DLT and {{variables}} here in the same positions."
              : "AiSensy / MSG91 approved template name"
          }
        >
          <input
            className="input font-mono text-[13px]"
            value={form.provider_tpl_id}
            onChange={(e) => set("provider_tpl_id", e.target.value.trim())}
          />
        </Field>
        {form.channel === "sms" && (
          <Field label="Message type" hint="Blank uses the provider's default (Airtel IQ)">
            <select
              className="input"
              value={String((form.meta || {}).message_type ?? "")}
              onChange={(e) => {
                const meta = { ...(form.meta || {}) };
                if (e.target.value) meta.message_type = e.target.value;
                else delete meta.message_type;
                set("meta", meta);
              }}
            >
              <option value="">Provider default</option>
              {AIRTEL_MESSAGE_TYPES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </Field>
        )}
        <p className="text-[11px] text-ink-3">
          Variables detected:{" "}
          {extractVariables(form.subject, form.body_html, form.body_text).join(", ") || "—"}
        </p>
      </div>
    </Modal>
  );
}

/* ---------------------------------- Logs ---------------------------------- */

function LogsTab({ logs }: { logs: CommLog[] }) {
  const tone = (s: string): Tone => {
    if (s === "test_ok" || s === "sent" || s === "delivered") return "success";
    if (s === "test_fail" || s === "failed" || s === "bounced") return "danger";
    if (s === "queued") return "warning";
    return "muted";
  };

  if (logs.length === 0) {
    return (
      <div className="card p-10 text-center text-[13px] text-ink-3">
        No logs yet. Test a provider connection to write the first entry.
      </div>
    );
  }

  return (
    <Table head={["When", "Channel", "Status", "Vendor", "To / From", "Detail"]}>
      {logs.map((l) => (
        <tr key={l.id}>
          <td className="px-4 py-2.5 text-[12px] text-ink-3 whitespace-nowrap">
            {new Date(l.created_at).toLocaleString()}
          </td>
          <td className="px-4 py-2.5 capitalize">{l.channel}</td>
          <td className="px-4 py-2.5">
            <Pill tone={tone(l.status)}>{l.status}</Pill>
          </td>
          <td className="px-4 py-2.5 text-[12px]">{l.vendor || "—"}</td>
          <td className="px-4 py-2.5 text-[11px] text-ink-2">
            <div className="max-w-[10rem] truncate">{l.to_identity || "—"}</div>
            <div className="max-w-[10rem] truncate text-ink-3">{l.from_identity || ""}</div>
          </td>
          <td className="px-4 py-2.5 text-[11px] text-ink-3">
            {l.error || l.body_preview || l.subject || "—"}
            {l.latency_ms != null ? ` · ${l.latency_ms}ms` : ""}
          </td>
        </tr>
      ))}
    </Table>
  );
}

function Toggle({
  label,
  desc,
  on,
  onToggle,
}: {
  label: string;
  desc: string;
  on: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card-2/40 px-3 py-2.5">
      <div className="min-w-0">
        <p className="text-[13px] font-semibold">{label}</p>
        <p className="text-[11px] text-ink-3">{desc}</p>
      </div>
      <Switch label={label} on={on} onToggle={onToggle} />
    </div>
  );
}

/** Live length + segment count. Counted on the template as written, so a
    {{variable}} counts as its placeholder, not its filled-in value. */
function SmsCounter({ text }: { text: string }) {
  const s = smsSegments(text);
  return (
    <p className={cn("text-[11px]", s.segments > 1 ? "font-bold text-warning" : "text-ink-3")}>
      {s.length} chars · {s.segments} SMS · {s.encoding} ({s.perSegment}/segment
      {s.encoding === "UCS-2" ? ", Unicode — 70 per SMS" : ", 160 per SMS"}) · variables count as written
    </p>
  );
}
