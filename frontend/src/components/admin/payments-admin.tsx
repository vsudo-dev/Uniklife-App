"use client";

/**
 * Admin → Money → Payments: which gateway takes online enrolment payments.
 *
 * Exactly one of Razorpay, Cashfree or Instamojo is switched on (or none).
 * Gateway secrets live only in Supabase function secrets; this panel shows
 * whether each is configured (booleans from admin-ops) and the webhook URL to
 * paste into that gateway's dashboard. Nothing secret ever reaches the page.
 */

import { useCallback, useEffect, useState } from "react";
import { CircleCheck, Copy, Loader2, RefreshCw, XCircle } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { invokeAdminOps } from "@/lib/admin-ops";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Panel, SectionHead } from "./widgets";

type GatewayKey = "razorpay" | "cashfree" | "instamojo";
type Settings = {
  active: string | null;
  configured: Record<GatewayKey, boolean>;
  webhook_urls: Record<GatewayKey, string>;
};

const GATEWAYS: { key: GatewayKey; label: string; secrets: string }[] = [
  { key: "razorpay", label: "Razorpay", secrets: "RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, RAZORPAY_ENROL_WEBHOOK_SECRET" },
  { key: "cashfree", label: "Cashfree", secrets: "CASHFREE_APP_ID, CASHFREE_SECRET_KEY, CASHFREE_ENV" },
  { key: "instamojo", label: "Instamojo", secrets: "INSTAMOJO_CLIENT_ID, INSTAMOJO_CLIENT_SECRET, INSTAMOJO_SALT, INSTAMOJO_ENV" },
];

export function PaymentsAdmin() {
  const [data, setData] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await invokeAdminOps<Settings>({ action: "payment_settings_get" });
    if (res.error) toast(res.error, "danger");
    else if (res.data) setData(res.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function setActive(active: GatewayKey | null) {
    setSaving(active ?? "off");
    const res = await invokeAdminOps<Settings>({ action: "payment_settings_set", active });
    setSaving(null);
    if (res.error) return toast(res.error, "danger");
    if (res.data) setData(res.data);
    toast(active ? `${GATEWAYS.find((g) => g.key === active)?.label} is now the active gateway` : "Online payments switched off", "success");
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast("Copied", "success");
    } catch {
      toast("Could not copy — select the URL and copy it manually", "danger");
    }
  }

  return (
    <div className="space-y-4">
      <SectionHead
        title="Online enrolment payments"
        sub="Choose the one gateway that takes payments for member levels, paid courses and event tickets. Secrets are set as Supabase function secrets, never here."
        actions={
          <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Refresh
          </button>
        }
      />

      {loading && !data ? (
        <div className="flex justify-center py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : !data ? (
        <Panel>
          <p className="text-[12.5px] text-ink-3">Could not load payment settings.</p>
        </Panel>
      ) : (
        <>
          <Panel title="Active gateway" sub="Only one gateway can be on. A gateway whose secrets are missing cannot take payments.">
            <div className="space-y-2" role="radiogroup" aria-label="Active gateway">
              {GATEWAYS.map((g) => {
                const on = data.active === g.key;
                const ok = !!data.configured?.[g.key];
                return (
                  <label
                    key={g.key}
                    className={cn(
                      "flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5",
                      on ? "border-brand bg-brand/5" : "border-line",
                    )}
                  >
                    <input
                      type="radio"
                      name="active-gateway"
                      checked={on}
                      disabled={!!saving}
                      onChange={() => void setActive(g.key)}
                      className="accent-[var(--brand,#4f46e5)]"
                    />
                    <span className="flex-1 text-[13px] font-semibold text-ink">{g.label}</span>
                    {saving === g.key && <Loader2 className="size-3.5 animate-spin text-ink-3" />}
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 text-[11.5px] font-semibold",
                        ok ? "text-emerald-700 dark:text-emerald-400" : "text-red-700 dark:text-red-400",
                      )}
                      title={ok ? "Secrets configured" : `Missing secrets: ${g.secrets}`}
                    >
                      {ok ? <CircleCheck className="size-3.5" /> : <XCircle className="size-3.5" />}
                      {ok ? "Secrets configured" : "Secrets missing"}
                    </span>
                  </label>
                );
              })}
              <label
                className={cn(
                  "flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5",
                  !data.active ? "border-brand bg-brand/5" : "border-line",
                )}
              >
                <input
                  type="radio"
                  name="active-gateway"
                  checked={!data.active}
                  disabled={!!saving}
                  onChange={() => void setActive(null)}
                />
                <span className="flex-1 text-[13px] font-semibold text-ink">Off — no online payments</span>
                {saving === "off" && <Loader2 className="size-3.5 animate-spin text-ink-3" />}
              </label>
            </div>
          </Panel>

          <Panel title="Webhook URLs" sub="Paste each into that gateway's dashboard (payment captured / order paid events). The webhook is what grants access.">
            <div className="space-y-2">
              {GATEWAYS.map((g) => {
                const url = data.webhook_urls?.[g.key] ?? "";
                return (
                  <div key={g.key} className="space-y-1">
                    <p className="text-[11.5px] font-bold text-ink-2">{g.label}</p>
                    <div className="flex items-center gap-2">
                      <code className="min-w-0 flex-1 truncate rounded-lg bg-card-2 px-2.5 py-1.5 text-[11.5px] text-ink">
                        {url || "—"}
                      </code>
                      <button type="button" className={btn("outline", "sm")} disabled={!url} onClick={() => void copy(url)}>
                        <Copy className="size-3.5" /> Copy
                      </button>
                    </div>
                    <p className="text-[10.5px] text-ink-3">Secrets: {g.secrets}</p>
                  </div>
                );
              })}
            </div>
          </Panel>
        </>
      )}
    </div>
  );
}
