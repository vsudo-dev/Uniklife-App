"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CreditCard,
  Gift,
  IndianRupee,
  Loader2,
  Plus,
  PlugZap,
  RefreshCw,
  Save,
  Tag,
  Trash2,
  Wallet,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { FreeAccessSwitch } from "@/components/admin/free-access-switch";
import { MonthlyVisibilitySwitch } from "@/components/admin/monthly-visibility-switch";
import { TierBadge } from "@/components/layout/logo";
import { Field, Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { Tabs } from "@/components/ui/tabs";
import {
  deleteCouponDb,
  deleteGateway,
  deletePlan,
  emptyGateway,
  GATEWAY_VENDORS,
  grantCompDb,
  listComps,
  listCoupons,
  listGateways,
  listPayments,
  listPlans,
  revokeCompDb,
  saveCoupon,
  saveGateway,
  savePlan,
  testGateway,
  toggleCouponDb,
  type DbComp,
  type DbCoupon,
  type DbPayment,
  type DbPlan,
  type PaymentGateway,
} from "@/lib/monetization";
import { confirmDialog } from "@/lib/confirm";
import { toast } from "@/lib/store";
import { cn } from "@/lib/utils";
import { Kpi, Panel, Pill, SectionHead, Table, type Tone } from "./widgets";

export function MonetizationAdmin() {
  const [plans, setPlans] = useState<DbPlan[]>([]);
  const [coupons, setCoupons] = useState<DbCoupon[]>([]);
  const [comps, setComps] = useState<DbComp[]>([]);
  const [gateways, setGateways] = useState<PaymentGateway[]>([]);
  const [payments, setPayments] = useState<DbPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [editPlan, setEditPlan] = useState<DbPlan | null>(null);
  const [editGw, setEditGw] = useState<PaymentGateway | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [p, c, m, g, pay] = await Promise.all([
      listPlans(true),
      listCoupons(),
      listComps(),
      listGateways(),
      listPayments(80),
    ]);
    if (p.error) toast(p.error, "danger");
    setPlans(p.data);
    setCoupons(c.data);
    setComps(m.data);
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
        sub="Live plans, coupons, complimentary access, payment gateways & transactions"
        actions={
          <button type="button" className={btn("ghost", "sm")} onClick={() => void load()} disabled={loading}>
            {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Refresh
          </button>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Plans" value={String(plans.filter((p) => p.active).length)} icon={Wallet} tone="brand" />
        <Kpi label="Active coupons" value={String(coupons.filter((c) => c.active).length)} icon={Tag} tone="info" />
        <Kpi label="Comps" value={String(comps.filter((c) => c.active).length)} icon={Gift} tone="warning" />
        <Kpi label="Payments (ok)" value={String(successPay)} icon={IndianRupee} tone="success" />
      </div>

      {loading && plans.length === 0 ? (
        <div className="flex justify-center py-16 text-ink-3">
          <Loader2 className="size-5 animate-spin" />
        </div>
      ) : (
        <Tabs
        urlKey="tab"
          defaultId="plans"
          items={[
            {
              id: "plans",
              label: "Plans",
              content: (
                <PlansTab
                  plans={plans}
                  onCreate={() =>
                    setEditPlan({
                      id: "",
                      key: `plan_${Date.now().toString(36)}`,
                      name: "New plan",
                      tagline: "",
                      monthly: 999,
                      yearly: 9990,
                      popular: false,
                      ai_credits: "1,000 / mo",
                      storage: "50 GB",
                      highlights: ["Feature one", "Feature two"],
                      sort_order: plans.length,
                      active: true,
                      is_public: true,
                      badge_text: null,
                      trial_days: 0,
                      grace_period_days: 0,
                      gst_percentage: 18,
                      monthly_enabled: true,
                      yearly_enabled: true,
                      tier_tag: null,
                      tier_tag_from: null,
                      tier_tag_to: null,
                    })
                  }
                  onEdit={setEditPlan}
                  onDelete={async (id) => {
                    const ok = await confirmDialog({
                      title: "Delete this plan?",
                      description: "Subscribers on this plan keep access until their period ends. The plan will disappear from pricing.",
                      confirmLabel: "Delete plan",
                      tone: "danger",
                    });
                    if (!ok) return;
                    const { error } = await deletePlan(id);
                    if (error) toast(error, "danger");
                    else {
                      toast("Plan deleted", "info");
                      await load();
                    }
                  }}
                />
              ),
            },
            {
              id: "coupons",
              label: "Coupons",
              content: <CouponsTab coupons={coupons} plans={plans} onChanged={load} />,
            },
            {
              id: "comp",
              label: "Complimentary",
              content: <CompsTab comps={comps} plans={plans} onChanged={load} />,
            },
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
              content: <RevenueTab payments={payments} plans={plans} mrrHint={mrr} />,
            },
          ]}
        />
      )}

      {editPlan && (
        <PlanModal
          plan={editPlan}
          onClose={() => setEditPlan(null)}
          onSaved={async () => {
            setEditPlan(null);
            await load();
          }}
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

function PlansTab({
  plans,
  onCreate,
  onEdit,
  onDelete,
}: {
  plans: DbPlan[];
  onCreate: () => void;
  onEdit: (p: DbPlan) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <div className="space-y-3">
      {/* Global, so they sit above the per-plan list rather than inside one plan. */}
      <MonthlyVisibilitySwitch />
      <FreeAccessSwitch plans={plans} />
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] text-ink-3">
          Plans are granted per account from Users — there is no public pricing page and nothing is
          sold to members. These values drive limits and entitlements.
        </p>
        <button type="button" className={btn("primary", "sm")} onClick={onCreate}>
          <Plus className="size-3.5" /> New plan
        </button>
      </div>
      {plans.map((p) => (
        <div key={p.id} className="card flex flex-wrap items-center gap-3 p-4">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-[13px] font-bold">
              {p.name}
              <span className="font-mono text-[10px] font-normal text-ink-3">{p.key}</span>
              {p.popular && <Pill tone="brand">Popular</Pill>}
              {p.active ? <Pill tone="success">Active</Pill> : <Pill tone="muted">Hidden</Pill>}
            </p>
            <p className="text-[11px] text-ink-3">{p.tagline}</p>
            <p className="mt-1 text-[12px] font-semibold">
              {p.monthly == null
                ? "Custom pricing"
                : `₹${Number(p.monthly).toLocaleString("en-IN")}/mo · ₹${Number(p.yearly ?? 0).toLocaleString("en-IN")}/yr`}
            </p>
          </div>
          <button type="button" className={btn("soft", "sm")} onClick={() => onEdit(p)}>
            Edit
          </button>
          {p.key !== "free" && (
            <button type="button" className={btn("soft", "sm")} onClick={() => onDelete(p.id)}>
              <Trash2 className="size-3.5 text-danger" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

function PlanModal({
  plan,
  onClose,
  onSaved,
}: {
  plan: DbPlan;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState(plan);
  const [highlights, setHighlights] = useState(plan.highlights.join("\n"));
  const [saving, setSaving] = useState(false);
  const custom = form.monthly == null;

  async function save() {
    setSaving(true);
    const { error } = await savePlan({
      ...form,
      highlights: highlights
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean),
    });
    setSaving(false);
    if (error) toast(error, "danger");
    else {
      toast("Plan saved", "success");
      onSaved();
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={plan.id ? "Edit plan" : "Create plan"}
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
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Key" hint="unique id">
            <input
              className="input font-mono text-[13px]"
              value={form.key}
              disabled={!!plan.id && form.key === "free"}
              onChange={(e) => setForm((f) => ({ ...f, key: e.target.value.toLowerCase() }))}
            />
          </Field>
          <Field label="Name">
            <input className="input" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          </Field>
        </div>
        <Field label="Tagline">
          <input className="input" value={form.tagline} onChange={(e) => setForm((f) => ({ ...f, tagline: e.target.value }))} />
        </Field>
        <div className="flex items-center gap-3">
          <Switch
            label="Custom pricing"
            on={custom}
            onToggle={() =>
              setForm((f) => ({
                ...f,
                monthly: custom ? 999 : null,
                yearly: custom ? 9990 : null,
              }))
            }
          />
          <span className="text-[12px] text-ink-3">Enterprise-style “contact sales”</span>
        </div>
        {!custom && (
          <>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="₹ / month">
                <input
                  type="number"
                  className="input"
                  value={form.monthly ?? 0}
                  disabled={!form.monthly_enabled}
                  onChange={(e) => setForm((f) => ({ ...f, monthly: Number(e.target.value) }))}
                />
              </Field>
              <Field label="₹ / year (full)">
                <input
                  type="number"
                  className="input"
                  value={form.yearly ?? 0}
                  disabled={!form.yearly_enabled}
                  onChange={(e) => setForm((f) => ({ ...f, yearly: Number(e.target.value) }))}
                />
              </Field>
            </div>
            {/* Availability, not price. Blanking a price used to be the only way to
                withdraw a cycle, and the pricing page reads a null price as
                "contact sales" rather than "not offered". */}
            <div className="grid gap-2 sm:grid-cols-2">
              <Toggle
                label="Sell monthly"
                desc="Offer the monthly cycle"
                on={form.monthly_enabled}
                onToggle={() => setForm((f) => ({ ...f, monthly_enabled: !f.monthly_enabled }))}
              />
              <Toggle
                label="Sell yearly"
                desc="Offer the annual cycle"
                on={form.yearly_enabled}
                onToggle={() => setForm((f) => ({ ...f, yearly_enabled: !f.yearly_enabled }))}
              />
            </div>
            {!form.monthly_enabled && !form.yearly_enabled && (
              <p className="rounded-lg bg-warning/10 px-3 py-2 text-[12px] text-warning">
                Both cycles are off, so this plan cannot be bought. Existing subscribers
                keep access until their period ends.
              </p>
            )}
          </>
        )}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="AI credits">
            <input
              className="input"
              value={form.ai_credits}
              onChange={(e) => setForm((f) => ({ ...f, ai_credits: e.target.value }))}
            />
          </Field>
          <Field label="Storage">
            <input className="input" value={form.storage} onChange={(e) => setForm((f) => ({ ...f, storage: e.target.value }))} />
          </Field>
        </div>
        <Field label="Highlights" hint="One per line">
          <textarea className="input min-h-28 resize-y text-[13px]" value={highlights} onChange={(e) => setHighlights(e.target.value)} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Trial days" hint="0 = none">
            <input type="number" min={0} className="input" value={form.trial_days}
              onChange={(e) => setForm((f) => ({ ...f, trial_days: Math.max(0, Number(e.target.value) || 0) }))} />
          </Field>
          <Field label="Grace days" hint="After a failed renewal">
            <input type="number" min={0} className="input" value={form.grace_period_days}
              onChange={(e) => setForm((f) => ({ ...f, grace_period_days: Math.max(0, Number(e.target.value) || 0) }))} />
          </Field>
          <Field label="GST %">
            <input type="number" min={0} className="input" value={form.gst_percentage}
              onChange={(e) => setForm((f) => ({ ...f, gst_percentage: Math.max(0, Number(e.target.value) || 0) }))} />
          </Field>
        </div>

        <Field label="Pricing flash" hint="Card ribbon, e.g. MOST POPULAR — blank for none">
          <input className="input" value={form.badge_text ?? ""}
            onChange={(e) => setForm((f) => ({ ...f, badge_text: e.target.value }))} />
        </Field>

        {/* Subscriber badge. Distinct from the pricing flash above: this one follows
            the user around the product beside the wordmark, the way Amazon Prime and
            Flipkart Plus do. Held as data rather than a hardcoded key map so renaming
            a tier or recolouring its badge needs no deploy in either codebase. */}
        <div className="rounded-xl border border-line p-3">
          <div className="mb-2 flex items-center justify-between gap-3">
            <p className="text-[12px] font-bold">Subscriber badge</p>
            {form.tier_tag ? (
              <TierBadge tag={form.tier_tag} from={form.tier_tag_from} to={form.tier_tag_to} />
            ) : (
              <span className="text-[11px] text-ink-3">No badge</span>
            )}
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Label" hint="Blank for free tiers">
              <input className="input" placeholder="PRO" value={form.tier_tag ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, tier_tag: e.target.value.toUpperCase() }))} />
            </Field>
            <Field label="Gradient from">
              <input className="input" placeholder="#2563EB" value={form.tier_tag_from ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, tier_tag_from: e.target.value }))} />
            </Field>
            <Field label="Gradient to">
              <input className="input" placeholder="#7C3AED" value={form.tier_tag_to ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, tier_tag_to: e.target.value }))} />
            </Field>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          <Toggle label="Popular badge" desc="Highlight on pricing" on={form.popular} onToggle={() => setForm((f) => ({ ...f, popular: !f.popular }))} />
          <Toggle label="Active" desc="Sold and visible" on={form.active} onToggle={() => setForm((f) => ({ ...f, active: !f.active }))} />
          <Toggle label="Public" desc="Listed on the pricing page" on={form.is_public} onToggle={() => setForm((f) => ({ ...f, is_public: !f.is_public }))} />
        </div>
      </div>
    </Modal>
  );
}

/* -------------------------------- Coupons --------------------------------- */

function CouponsTab({
  coupons,
  plans,
  onChanged,
}: {
  coupons: DbCoupon[];
  plans: DbPlan[];
  onChanged: () => Promise<void>;
}) {
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"percent" | "flat">("percent");
  const [value, setValue] = useState(20);
  const [applies, setApplies] = useState("all");
  const [maxUses, setMaxUses] = useState<string>("");
  const [perUser, setPerUser] = useState(1);
  const [emails, setEmails] = useState("");
  const [expiry, setExpiry] = useState("");

  async function create() {
    if (!code.trim()) return;
    const allowed = emails
      .split(/[,\n]/)
      .map((e) => e.trim().toLowerCase())
      .filter(Boolean);
    const { error } = await saveCoupon({
      code: code.trim().toUpperCase(),
      kind,
      value,
      applies_to: applies,
      active: true,
      max_uses: maxUses === "" ? null : Number(maxUses),
      max_uses_per_user: perUser,
      allowed_emails: allowed,
      expires_at: expiry ? new Date(expiry).toISOString() : null,
    });
    if (error) toast(error, "danger");
    else {
      toast("Coupon created", "success");
      setCode("");
      setEmails("");
      await onChanged();
    }
  }

  return (
    <div className="space-y-3">
      <Panel title="Create coupon" sub="Global limit · per-user limit · single-person (email whitelist)">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Code">
            <input className="input uppercase" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="FESTIVE25" />
          </Field>
          <Field label="Type">
            <select className="input" value={kind} onChange={(e) => setKind(e.target.value as "percent" | "flat")}>
              <option value="percent">% off</option>
              <option value="flat">₹ off</option>
            </select>
          </Field>
          <Field label="Value">
            <input type="number" className="input" value={value} onChange={(e) => setValue(Number(e.target.value))} />
          </Field>
          <Field label="Applies to">
            <select className="input" value={applies} onChange={(e) => setApplies(e.target.value)}>
              <option value="all">All plans</option>
              {plans.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Max total uses" hint="blank = unlimited">
            <input className="input" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} placeholder="∞" />
          </Field>
          <Field label="Max uses per user" hint="1 = one-person once">
            <input type="number" min={1} className="input" value={perUser} onChange={(e) => setPerUser(Number(e.target.value))} />
          </Field>
          <Field label="Allowed emails only" hint="comma-separated — leave empty for anyone">
            <input className="input" value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="vip@company.in" />
          </Field>
          <Field label="Expires">
            <input type="date" className="input" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
          </Field>
        </div>
        <button type="button" className={btn("primary", "sm", "mt-3")} disabled={!code.trim()} onClick={() => void create()}>
          <Plus className="size-3.5" /> Create coupon
        </button>
      </Panel>

      <div className="space-y-2">
        {coupons.map((c) => (
          <div key={c.id} className="card flex flex-wrap items-center gap-3 p-3.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-brand/10 text-brand">
              <Tag className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-mono text-[13px] font-bold">
                {c.code}{" "}
                <Pill tone={c.active ? "success" : "muted"}>{c.active ? "Active" : "Off"}</Pill>
                {c.allowed_emails.length === 1 && <Pill tone="warning">Single-person</Pill>}
                {c.allowed_emails.length > 1 && <Pill tone="info">Whitelist</Pill>}
              </p>
              <p className="text-[11px] text-ink-3">
                {c.kind === "percent" ? `${c.value}%` : `₹${c.value}`} off · {c.applies_to === "all" ? "All plans" : c.applies_to} ·{" "}
                {c.uses}
                {c.max_uses != null ? `/${c.max_uses}` : ""} uses · ≤{c.max_uses_per_user}/user
                {c.expires_at ? ` · exp ${new Date(c.expires_at).toLocaleDateString()}` : ""}
                {c.allowed_emails.length ? ` · ${c.allowed_emails.join(", ")}` : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={async () => {
                await toggleCouponDb(c.id, !c.active);
                await onChanged();
              }}
              className={cn("relative h-6 w-11 rounded-full transition", c.active ? "bg-brand" : "bg-card-2")}
            >
              <span className={cn("absolute top-0.5 size-5 rounded-full bg-white shadow-soft transition-all", c.active ? "left-[22px]" : "left-0.5")} />
            </button>
            <button
              type="button"
              className={btn("soft", "sm")}
              onClick={async () => {
                const ok = await confirmDialog({
                  title: "Delete coupon?",
                  description: "Existing redemptions stay in history. New checkouts can no longer use this code.",
                  detail: c.code,
                  confirmLabel: "Delete coupon",
                  tone: "danger",
                });
                if (!ok) return;
                await deleteCouponDb(c.id);
                await onChanged();
              }}
            >
              <Trash2 className="size-3.5 text-danger" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/* --------------------------------- Comps ---------------------------------- */

function CompsTab({
  comps,
  plans,
  onChanged,
}: {
  comps: DbComp[];
  plans: DbPlan[];
  onChanged: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [plan, setPlan] = useState("pro");
  const [months, setMonths] = useState(12);
  const [reason, setReason] = useState("");

  async function grant() {
    if (!name.trim() || !email.trim()) return;
    const { error } = await grantCompDb({
      name: name.trim(),
      email: email.trim(),
      plan_key: plan,
      months,
      reason: reason || "Granted by admin",
    });
    if (error) toast(error, "danger");
    else {
      toast("Complimentary access granted", "success");
      setName("");
      setEmail("");
      await onChanged();
    }
  }

  return (
    <div className="space-y-3">
      <Panel title="Grant complimentary membership" sub="Partners, mentors, VIP — activates if they already have an account">
        <div className="flex flex-wrap items-end gap-3">
          <Field label="Name">
            <input className="input h-9 w-40" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Email">
            <input className="input h-9 w-48" value={email} onChange={(e) => setEmail(e.target.value)} />
          </Field>
          <Field label="Plan">
            <select className="input h-9 w-36" value={plan} onChange={(e) => setPlan(e.target.value)}>
              {plans.filter((p) => p.key !== "free").map((p) => (
                <option key={p.key} value={p.key}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Months">
            <input type="number" className="input h-9 w-20" value={months} onChange={(e) => setMonths(Number(e.target.value))} />
          </Field>
          <Field label="Reason">
            <input className="input h-9 w-40" value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <button type="button" className={btn("primary", "sm")} onClick={() => void grant()}>
            <Gift className="size-3.5" /> Grant
          </button>
        </div>
      </Panel>
      <div className="space-y-2">
        {comps.map((c) => (
          <div key={c.id} className="card flex items-center gap-3 p-3.5">
            <span className="flex size-9 items-center justify-center rounded-xl bg-gold/10 text-gold">
              <Gift className="size-4" />
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-bold">
                {c.name}{" "}
                <Pill tone={c.active ? "success" : "muted"}>{c.active ? "Active" : "Revoked"}</Pill>
              </p>
              <p className="text-[11px] text-ink-3">
                {c.email} · {c.plan_key} · {c.months} mo · {c.reason}
                {c.expires_at ? ` · until ${new Date(c.expires_at).toLocaleDateString()}` : ""}
              </p>
            </div>
            {c.active && (
              <button
                type="button"
                className={btn("soft", "sm")}
                onClick={async () => {
                  await revokeCompDb(c.id);
                  await onChanged();
                }}
              >
                Revoke
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* -------------------------------- Gateways -------------------------------- */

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
  plans,
  mrrHint,
}: {
  payments: DbPayment[];
  plans: DbPlan[];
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
  const byPlan = plans.map((p) => {
    const rows = payments.filter((x) => x.plan_key === p.key && x.status === "success");
    const rev = rows.reduce((n, x) => n + x.amount_inr, 0);
    return { name: p.name, count: rows.length, rev };
  });

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Success volume" value={`₹${payments.filter((p) => p.status === "success").reduce((n, p) => n + p.amount_inr, 0).toLocaleString("en-IN")}`} icon={IndianRupee} tone="success" />
        <Kpi label="Monthly charges" value={`₹${mrrHint.toLocaleString("en-IN")}`} icon={Wallet} tone="info" />
        <Kpi label="Txns" value={String(payments.length)} icon={CreditCard} tone="brand" />
        <Kpi label="Failed" value={String(payments.filter((p) => p.status === "failed").length)} icon={Trash2} tone="danger" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title="Revenue by plan">
          <Table head={["Plan", "Paid txns", "Revenue"]}>
            {byPlan.map((p) => (
              <tr key={p.name}>
                <td className="px-4 py-2.5 font-semibold">{p.name}</td>
                <td className="px-4 py-2.5">{p.count}</td>
                <td className="px-4 py-2.5 font-semibold">₹{p.rev.toLocaleString("en-IN")}</td>
              </tr>
            ))}
          </Table>
        </Panel>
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
