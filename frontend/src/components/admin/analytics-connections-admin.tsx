"use client";

/* Admin → Platform & Settings → Analytics.
   One home for the web analytics the site loads: Google Analytics 4, the Meta
   Pixel (+ Graph API token, kept in Vault), and PostHog. Settings live in
   system_settings.analytics (0257); the root layout injects each script only
   when it is enabled and its id is well-formed. See lib/analytics-settings.ts. */

import { useCallback, useEffect, useState } from "react";
import { btn } from "@/components/ui/button";
import { Field } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import {
  type AnalyticsSettings,
  type ConnectionResult,
  type MetaTokenStatus,
  defaultAnalyticsSettings,
  fetchAnalyticsSettings,
  fetchMetaTokenStatus,
  isValidGa4,
  isValidPixel,
  isValidPosthogHost,
  isValidPosthogKey,
  saveAnalyticsSettings,
  setMetaToken,
  testAnalyticsConnection,
} from "@/lib/analytics-settings";
import { fetchSeoSettings } from "@/lib/seo";
import { toast } from "@/lib/store";
import { useStaffAccess } from "./staff-access";
import { Panel, Pill, SectionHead } from "./widgets";

type Provider = keyof AnalyticsSettings;

function StatusLine({ result }: { result: ConnectionResult | null }) {
  if (!result) return null;
  return (
    <p className={`mt-2 text-[12px] ${result.ok ? "text-success" : "text-danger"}`}>
      {result.ok ? `✓ ${result.name ?? "Connected"}` : `✕ ${result.error ?? "Failed"}`}
    </p>
  );
}

function fmtDate(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export function AnalyticsConnectionsAdmin() {
  const { can } = useStaffAccess();
  const canEdit = can("settings.configure");

  const [form, setForm] = useState<AnalyticsSettings>(defaultAnalyticsSettings());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<Provider | null>(null);
  const [testing, setTesting] = useState<Provider | null>(null);
  const [results, setResults] = useState<Partial<Record<Provider, ConnectionResult>>>({});
  const [legacyGa, setLegacyGa] = useState("");
  const [tokenStatus, setTokenStatus] = useState<MetaTokenStatus | null>(null);
  const [tokenError, setTokenError] = useState<string | null>(null);
  const [tokenDraft, setTokenDraft] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [tokenBusy, setTokenBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const [a, seo, ts] = await Promise.all([fetchAnalyticsSettings(), fetchSeoSettings(), fetchMetaTokenStatus()]);
    setForm(a ?? defaultAnalyticsSettings());
    setLegacyGa(seo.ga4Id?.trim() ?? "");
    if (ts.data) setTokenStatus(ts.data);
    setTokenError(ts.error ?? null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const patch = <P extends Provider>(p: P, v: Partial<AnalyticsSettings[P]>) =>
    setForm((f) => ({ ...f, [p]: { ...f[p], ...v } }));

  const problems: Record<Provider, string | null> = {
    ga4:
      form.ga4.measurementId && !isValidGa4(form.ga4.measurementId.toUpperCase())
        ? "Must look like G-XXXXXXXXXX"
        : form.ga4.enabled && !form.ga4.measurementId
          ? "Enter a measurement id to enable"
          : null,
    meta:
      form.meta.pixelId && !isValidPixel(form.meta.pixelId)
        ? "Pixel id is digits only"
        : form.meta.enabled && !form.meta.pixelId
          ? "Enter a pixel id to enable"
          : null,
    posthog:
      form.posthog.projectKey && !isValidPosthogKey(form.posthog.projectKey)
        ? "Project key starts with phc_"
        : !isValidPosthogHost(form.posthog.host)
          ? "Host must be an https origin, e.g. https://us.i.posthog.com"
          : form.posthog.enabled && !form.posthog.projectKey
            ? "Enter a project key to enable"
            : null,
  };

  async function save(p: Provider) {
    if (problems[p]) {
      toast(problems[p]!, "danger");
      return;
    }
    setSaving(p);
    // Save the whole row (the other cards' last-loaded values ride along).
    const next: AnalyticsSettings = {
      ...form,
      ga4: { ...form.ga4, measurementId: form.ga4.measurementId.trim().toUpperCase() },
      posthog: { ...form.posthog, host: form.posthog.host.trim().replace(/\/+$/, "") },
    };
    const { error } = await saveAnalyticsSettings(next);
    setSaving(null);
    if (error) {
      toast(`Could not save: ${error}`, "danger");
      return;
    }
    setForm(next);
    toast("Analytics settings saved — live on the site within a minute", "success");
  }

  async function test(p: Provider) {
    setTesting(p);
    setResults((r) => ({ ...r, [p]: undefined }));
    const res = await testAnalyticsConnection(p);
    setTesting(null);
    setResults((r) => ({ ...r, [p]: res }));
  }

  async function saveToken(value: string | null) {
    if (value !== null && value.trim().length < 20) {
      toast("That does not look like a Graph API access token", "danger");
      return;
    }
    setTokenBusy(true);
    const { data, error } = await setMetaToken(value);
    setTokenBusy(false);
    if (error) {
      toast(`Could not update the token: ${error}`, "danger");
      return;
    }
    setTokenDraft("");
    setReplacing(false);
    if (data) setTokenStatus(data);
    setResults((r) => ({ ...r, meta: undefined }));
    toast(value ? "Access token saved to the vault" : "Access token removed", "success");
  }

  const actions = (p: Provider) => (
    <div className="mt-4 flex flex-wrap items-center gap-2">
      {canEdit && (
        <button type="button" className={btn("primary", "sm")} disabled={saving !== null} onClick={() => void save(p)}>
          {saving === p ? "Saving…" : "Save"}
        </button>
      )}
      <button type="button" className={btn("soft", "sm")} disabled={testing !== null} onClick={() => void test(p)}>
        {testing === p ? "Testing…" : "Test connection"}
      </button>
      <span className="text-[11px] text-ink-3">Tests use the saved settings — save first.</span>
    </div>
  );

  const toggle = (p: Provider, on: boolean, label: string) => (
    <div className="flex items-center gap-2">
      <Pill tone={on ? "success" : "muted"}>{on ? "On" : "Off"}</Pill>
      <Switch on={on} label={label} disabled={!canEdit} onToggle={() => patch(p, { enabled: !on } as never)} />
    </div>
  );

  if (loading) return <p className="text-sm text-ink-3">Loading analytics settings…</p>;

  const gaFallback = !form.ga4.measurementId && legacyGa;

  return (
    <div className="space-y-4">
      <SectionHead
        title="Analytics"
        sub="Connect Google Analytics, Meta and PostHog. Scripts load on the website only when a provider is on and its id is valid."
      />
      {!canEdit && (
        <p className="text-[12px] text-ink-3">Read only — changing these needs the settings.configure permission.</p>
      )}

      <Panel
        title="Google Analytics 4"
        sub="Page views and traffic sources via gtag.js"
        action={toggle("ga4", form.ga4.enabled, "Enable Google Analytics")}
      >
        <Field label="Measurement ID" hint={problems.ga4 ?? undefined}>
          <input
            className="input font-mono text-[13px]"
            value={form.ga4.measurementId}
            disabled={!canEdit}
            onChange={(e) => patch("ga4", { measurementId: e.target.value })}
            placeholder={legacyGa || "G-XXXXXXXXXX"}
          />
        </Field>
        {gaFallback && (
          <p className="mt-2 text-[12px] text-ink-3">
            Currently using <code className="font-mono">{legacyGa}</code> from the old SEO setting. Save an id here to
            take over (or save with the switch off to stop GA).
          </p>
        )}
        {actions("ga4")}
        <StatusLine result={results.ga4 ?? null} />
      </Panel>

      <Panel
        title="Meta (Facebook) Pixel & Graph API"
        sub="Pixel PageView tracking on the website; the Graph API token is kept in the vault for server-side use"
        action={toggle("meta", form.meta.enabled, "Enable Meta Pixel")}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Pixel ID" hint={problems.meta ?? undefined}>
            <input
              className="input font-mono text-[13px]"
              inputMode="numeric"
              value={form.meta.pixelId}
              disabled={!canEdit}
              onChange={(e) => patch("meta", { pixelId: e.target.value.trim() })}
              placeholder="123456789012345"
            />
          </Field>
          <Field label="Graph API access token" hint="Write-only · never shown again">
            {tokenStatus?.set && !replacing ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12px] text-success">
                  Connected · ends in ••{tokenStatus.last4}
                  {tokenStatus.updated_at ? ` · updated ${fmtDate(tokenStatus.updated_at)}` : ""}
                </span>
                {canEdit && (
                  <>
                    <button type="button" className={btn("ghost", "sm")} onClick={() => setReplacing(true)}>
                      Replace
                    </button>
                    <button
                      type="button"
                      className={btn("ghost", "sm")}
                      disabled={tokenBusy}
                      onClick={() => {
                        if (window.confirm("Remove the Meta Graph API token from the vault?")) void saveToken(null);
                      }}
                    >
                      Disconnect
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className="flex gap-2">
                <input
                  type="password"
                  autoComplete="off"
                  className="input font-mono text-[13px]"
                  value={tokenDraft}
                  disabled={!canEdit}
                  onChange={(e) => setTokenDraft(e.target.value)}
                  placeholder={canEdit ? "Paste a system-user access token" : "Not set"}
                />
                {canEdit && (
                  <button
                    type="button"
                    className={btn("primary", "sm")}
                    disabled={tokenBusy || !tokenDraft.trim()}
                    onClick={() => void saveToken(tokenDraft.trim())}
                  >
                    {tokenBusy ? "Saving…" : "Store"}
                  </button>
                )}
                {replacing && (
                  <button type="button" className={btn("ghost", "sm")} onClick={() => setReplacing(false)}>
                    Cancel
                  </button>
                )}
              </div>
            )}
          </Field>
        </div>
        {tokenError && <p className="mt-2 text-[12px] text-warning">Token status unavailable: {tokenError}</p>}
        {actions("meta")}
        <StatusLine result={results.meta ?? null} />
      </Panel>

      <Panel
        title="PostHog"
        sub="Product analytics; person profiles are created for signed-in (identified) users only"
        action={toggle("posthog", form.posthog.enabled, "Enable PostHog")}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Project API key" hint={problems.posthog ?? undefined}>
            <input
              className="input font-mono text-[13px]"
              value={form.posthog.projectKey}
              disabled={!canEdit}
              onChange={(e) => patch("posthog", { projectKey: e.target.value.trim() })}
              placeholder="phc_…"
            />
          </Field>
          <Field label="Host">
            <select
              className="input text-[13px]"
              value={
                ["https://us.i.posthog.com", "https://eu.i.posthog.com"].includes(form.posthog.host)
                  ? form.posthog.host
                  : "custom"
              }
              disabled={!canEdit}
              onChange={(e) => patch("posthog", { host: e.target.value === "custom" ? "https://" : e.target.value })}
            >
              <option value="https://us.i.posthog.com">US cloud (us.i.posthog.com)</option>
              <option value="https://eu.i.posthog.com">EU cloud (eu.i.posthog.com)</option>
              <option value="custom">Custom…</option>
            </select>
          </Field>
        </div>
        {!["https://us.i.posthog.com", "https://eu.i.posthog.com"].includes(form.posthog.host) && (
          <div className="mt-3">
            <Field label="Custom host" hint="Must also be allowed in the site's Content-Security-Policy">
              <input
                className="input font-mono text-[13px]"
                value={form.posthog.host}
                disabled={!canEdit}
                onChange={(e) => patch("posthog", { host: e.target.value.trim() })}
                placeholder="https://ph.example.com"
              />
            </Field>
          </div>
        )}
        {actions("posthog")}
        <StatusLine result={results.posthog ?? null} />
      </Panel>
    </div>
  );
}
