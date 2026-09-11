"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CreditCard,
  IndianRupee,
  Loader2,
  Plus,
  PlugZap,
  RefreshCw,
  Save,
  Trash2,
  Wallet,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import {
  deleteGateway,
  emptyGateway,
  GATEWAY_VENDORS,
  listGateways,
  listPayments,
  saveGateway,
  testGateway,
  toggleCouponDb,
  type DbPayment,
  type PaymentGateway,
} from "@/lib/monetization";
import { confirmDialog } from "@/lib/confirm";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";

export function MonetizationAdmin() {
  const [gateways, setGateways] = useState<PaymentGateway[]>([]);
  const [payments, setPayments] = useState<DbPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [editGw, setEditGw] = useState<PaymentGateway | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [g, pay] = await Promise.all([listGateways(), listPayments(80)]);
    if (g.error) toast(g.error, "danger");
    setGateways(g.data);
    setPayments(pay.data);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const mrr = payments
    .filter((p) => p.status === "success" && p.cycle === "monthly")
    .reduce((n, p) => n + p.amount_inr, 0);
  const successPay = payments.filter((p) => p.status === "success").length;

  return (
    <div className="space-y-4">
      <SectionHead
        title="Monetization"
        sub="Payment gateways & transactions. Subscriptions were removed from the platform — what is still sold is event tickets, and courses through affiliate links."
        actions={
          <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Refresh
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Gateways" value={String(gateways.filter((g) => g.enabled).length)} icon={Wallet} tone="brand" />
        <Kpi label="Payments (ok)" value={String(successPay)} icon={IndianRupee} tone="success" />
      </div>

      {loading && gateways.length === 0 ? (
        <div className="flex justify-center py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : (
        <Tabs
        urlKey="tab"
          defaultId="gateways"
          items={[
            {
              id: "gateways",
              label: "Gateways",
              content: (
                <GatewaysTab
                  gateways={gateways}
                  onAdd={() => setEditGw(emptyGateway("razorpay"))}
                  onEdit={setEditGw}
                  onDelete={async (id) => {
                    const ok = await confirmDialog({
                      title: "Remove payment gateway?",
                      description: "Checkout will fall back to another enabled gateway, or manual if none remain.",
                      confirmLabel: "Remove gateway",
                      tone: "danger",
                    });
                    if (!ok) return;
                    const { error } = await deleteGateway(id);
                    if (error) toast(error, "danger");
                    else {
                      toast("Gateway deleted", "info");
                      await load();
                    }
                  }}
                  onTest={async (g) => {
                    const r = await testGateway(g);
                    toast(r.detail, r.ok ? "success" : "danger");
                    await load();
                  }}
                />
              ),
            },
            {
              id: "revenue",
              label: "Revenue",
              content: <RevenueTab payments={payments} mrrHint={mrr} />,
            },
          ]}
        />
      )}

      {editGw && (
        <GatewayModal
          gateway={editGw}
          onClose={() => setEditGw(null)}
          onSaved={async () => {
            setEditGw(null);
            await load();
          }}
        />
      )}
    </div>
  );
}

/* --------------------------------- Plans ---------------------------------- */

function GatewaysTab({
  gateways,
  onAdd,
  onEdit,
  onDelete,
  onTest,
}: {
  gateways: PaymentGateway[];
  onAdd: () => void;
  onEdit: (g: PaymentGateway) => void;
  onDelete: (id: string) => void;
  onTest: (g: PaymentGateway) => void;
}) {
  return (
    <div className="space-y-3">
      <div className="flex justify-between gap-2">
        <p className="text-[12px] text-ink-3">
          Razorpay · Cashfree · PhonePe · PayU · Paytm · Instamojo · Stripe · PayPal
        </p>
        <button type="button" className={btn("primary", "sm")} onClick={onAdd}>
          <Plus className="size-3.5" /> Add gateway
        </button>
      </div>
      {gateways.length === 0 ? (
        <div className="card p-10 text-center text-[13px] text-ink-3">
          Connect Razorpay (recommended for India) or another gateway to collect subscriptions.
        </div>
      ) : (
        gateways.map((g) => (
          <div key={g.id} className="card flex flex-wrap items-center gap-3 p-3.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <CreditCard className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
                {g.name}
                {g.is_default && <Pill tone="brand">default</Pill>}
                {g.enabled ? <Pill tone="success">enabled</Pill> : <Pill tone="muted">off</Pill>}
                <Pill tone="muted">{g.mode}</Pill>
                {g.last_test_ok === true && <Pill tone="success">test ok</Pill>}
                {g.last_test_ok === false && <Pill tone="danger">test fail</Pill>}
              </p>
              <p className="text-[11px] text-ink-3">{g.vendor}</p>
            </div>
            <button type="button" className={btn("soft", "sm")} onClick={() => onTest(g)}>
              <PlugZap className="size-3.5" /> Test
            </button>
            <button type="button" className={btn("soft", "sm")} onClick={() => onEdit(g)}>
              Edit
            </button>
            <button type="button" className={btn("soft", "sm")} onClick={() => onDelete(g.id)}>
              <Trash2 className="size-3.5 text-danger" />
            </button>
          </div>
        ))
      )}
    </div>
  );
}

function GatewayModal({
  gateway,
  onClose,
  onSaved,
}: {
  gateway: PaymentGateway;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(gateway);
  const [saving, setSaving] = useState(false);
  const vdef = GATEWAY_VENDORS.find((v) => v.id === form.vendor);

  async function save() {
    setSaving(true);
    const { error } = await saveGateway(form);
    setSaving(false);
    if (error) toast(error, "danger");
    else {
      toast("Gateway saved", "success");
      onSaved();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={form.id ? "Edit gateway" : "Connect gateway"}
      size="lg"
      footer={
        <div className="flex gap-2">
          <button type="button" className={btn("outline", "md", "flex-1")} onClick={onClose}>
            Cancel
          </button>
          <button type="button" className={btn("primary", "md", "flex-1")} disabled={saving} onClick={() => void save()}>
            {saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />} Save
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <Field label="Vendor">
          <select
            className="input"
            value={form.vendor}
            onChange={(e) => {
              const id = e.target.value;
              const d = GATEWAY_VENDORS.find((v) => v.id === id);
              setForm((f) => ({ ...f, vendor: id, name: d?.label || id }));
            }}
          >
            {GATEWAY_VENDORS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
                {v.region ? ` (${v.region})` : ""}
              </option>
            ))}
          </select>
        </Field>
        {vdef?.hint && <p className="text-[12px] text-ink-3">{vdef.hint}</p>}
        <Field label="Display name">
          <input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
        </Field>
        <Field label="Mode">
          <select
            className="input"
            value={form.mode}
            onChange={(e) => setForm((f) => ({ ...f, mode: e.target.value as "test" | "live" }))}
          >
            <option value="test">Test</option>
            <option value="live">Live</option>
          </select>
        </Field>
        {(vdef?.fields.includes("public_key") ?? true) && (
          <Field label="Public key / Key ID">
            <input
              className="input font-mono text-[13px]"
              type="password"
              value={form.public_key}
              onChange={(e) => setForm((f) => ({ ...f, public_key: e.target.value }))}
            />
          </Field>
        )}
        {(vdef?.fields.includes("secret_key") ?? true) && (
          <Field label="Secret key">
            <input
              className="input font-mono text-[13px]"
              type="password"
              value={form.secret_key}
              onChange={(e) => setForm((f) => ({ ...f, secret_key: e.target.value }))}
            />
          </Field>
        )}
        {vdef?.fields.includes("webhook_secret") && (
          <Field label="Webhook secret">
            <input
              className="input font-mono text-[13px]"
              type="password"
              value={form.webhook_secret}
              onChange={(e) => setForm((f) => ({ ...f, webhook_secret: e.target.value }))}
            />
          </Field>
        )}
        {vdef?.fields.includes("merchant_id") && (
          <Field label="Merchant ID">
            <input
              className="input font-mono text-[13px]"
              value={form.merchant_id}
              onChange={(e) => setForm((f) => ({ ...f, merchant_id: e.target.value }))}
            />
          </Field>
        )}
        <div className="grid gap-2 sm:grid-cols-2">
          <Toggle label="Enabled" desc="Accept payments" on={form.enabled} onToggle={() => setForm((f) => ({ ...f, enabled: !f.enabled }))} />
          <Toggle label="Default" desc="Primary checkout gateway" on={form.is_default} onToggle={() => setForm((f) => ({ ...f, is_default: !f.is_default }))} />
        </div>
      </div>
    </Modal>
  );
}

/* -------------------------------- Revenue --------------------------------- */

function RevenueTab({
  payments,
  mrrHint,
}: {
  payments: DbPayment[];
  mrrHint: number;
}) {
  const TXN: Record<string, Tone> = {
    success: "success",
    refunded: "muted",
    failed: "danger",
    disputed: "warning",
    pending: "warning",
    comp: "info",
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Success volume" value={`₹${payments.filter((p) => p.status === "success").reduce((n, p) => n + p.amount_inr, 0).toLocaleString("en-IN")}`} icon={IndianRupee} tone="success" />
        <Kpi label="Monthly charges" value={`₹${mrrHint.toLocaleString("en-IN")}`} icon={Wallet} tone="info" />
        <Kpi label="Txns" value={String(payments.length)} icon={CreditCard} tone="brand" />
        <Kpi label="Failed" value={String(payments.filter((p) => p.status === "failed").length)} icon={Trash2} tone="danger" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Recent transactions">
          {payments.length === 0 ? (
            <p className="py-8 text-center text-[13px] text-ink-3">No payments yet — complete a checkout to see rows.</p>
          ) : (
            <Table head={["When", "Plan", "Amount", "Status"]}>
              {payments.slice(0, 20).map((t) => (
                <tr key={t.id}>
                  <td className="px-4 py-2.5 text-[11px] text-ink-3">{new Date(t.created_at).toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-[12px]">
                    {t.plan_key} · {t.cycle}
                    {t.coupon_code ? ` · ${t.coupon_code}` : ""}
                  </td>
                  <td className="px-4 py-2.5 font-semibold">₹{t.amount_inr.toLocaleString("en-IN")}</td>
                  <td className="px-4 py-2.5">
                    <Pill tone={TXN[t.status] || "muted"}>{t.status}</Pill>
                  </td>
                </tr>
              ))}
            </Table>
          )}
        </Panel>
      </div>
    </div>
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
