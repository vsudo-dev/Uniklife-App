"use client";

import { useMemo, useState } from "react";
import { BusinessLocationPicker } from "@/components/business/business-location-picker";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Check, Loader2, ShieldCheck, X } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { createBusiness, getBusinessQuota } from "@/lib/business-profiles";
import { verifyGstin } from "@/lib/gst";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

const STEPS = ["Basics", "Brand", "Catalogue", "Publish"] as const;

const TYPES = ["Manufacturer", "Trader", "Distributor", "Retailer", "Service", "Exporter", "Other"];
const INDUSTRIES = [
  "Textiles & Apparel",
  "Manufacturing",
  "Food & FMCG",
  "IT & SaaS",
  "Logistics",
  "Healthcare",
  "Finance",
  "Home & Decor",
  "Engineering",
  "Other",
];

export function CreateBusinessWizard() {
  const router = useRouter();
  const authUser = useStore((s) => s.authUser);
  const [step, setStep] = useState(0);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({
    name: "",
    businessType: "Manufacturer",
    industry: "Manufacturing",
    city: "",
    lat: null as number | null,
    lng: null as number | null,
    gst: false,
    gstin: "",
    msme: false,
    blurb: "",
    website: "",
    phone: "",
    email: "",
    logoUrl: "",
    coverUrl: "",
    address: "",
    publish: true,
  });

  function set<K extends keyof typeof form>(k: K, v: (typeof form)[K]) {
    setForm((f) => ({ ...f, [k]: v }));
  }

  async function finish() {
    if (!form.name.trim()) {
      toast("Business name required", "danger");
      setStep(0);
      return;
    }
    setBusy(true);
    const quota = await getBusinessQuota(authUser?.id);
    if (quota.remaining === 0) {
      setBusy(false);
      // Nothing to buy: the cap is set per account, so the next step is a
      // person, not a checkout.
      toast("Business limit reached — email support@unikbiz.com to raise it", "danger");
      return;
    }
    const res = await createBusiness(
      {
        name: form.name,
        businessType: form.businessType,
        industry: form.industry,
        category: form.industry,
        city: form.city,
        gst: form.gst,
        gstin: form.gst ? form.gstin.trim().toUpperCase() : undefined,
        msme: form.msme,
        blurb: form.blurb,
        website: form.website,
        phone: form.phone,
        email: form.email,
        logoUrl: form.logoUrl || undefined,
        coverUrl: form.coverUrl || undefined,
        address: form.address,
        lat: form.lat,
        lng: form.lng,
        published: form.publish,
      },
      authUser?.id,
    );
    setBusy(false);
    if (!res.ok) {
      toast(res.error || "Could not create business", "danger");
      return;
    }
    toast(`${res.business!.name} created`, "success");
    router.push(`/businesses/${res.business!.slug}/settings`);
  }

  return (
    <div className="mx-auto w-full max-w-xl space-y-4 sm:space-y-6">
      <div>
        <button
          type="button"
          className={cn(btn("ghost", "sm"), "min-h-10 touch-manipulation")}
          onClick={() => router.push("/businesses")}
        >
          <ArrowLeft className="size-3.5" /> Businesses
        </button>
        <h1 className="page-title mt-2 text-lg sm:text-xl">Create business</h1>
        <p className="page-sub text-[12px] sm:text-[13px]">
          4 steps — independent feed, catalogue, CRM and billing.
        </p>
      </div>

      <div className="flex gap-1 sm:gap-1.5">
        {STEPS.map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => setStep(i)}
            aria-label={`Step ${i + 1}: ${label}`}
            aria-current={i === step ? "step" : undefined}
            className={cn(
              "min-h-10 flex-1 touch-manipulation rounded-xl px-1.5 py-2 text-[10px] font-bold transition sm:min-h-0 sm:px-2 sm:text-[11px]",
              i === step ? "bg-brand text-white" : i < step ? "bg-brand/15 text-brand" : "bg-card-2 text-ink-3",
            )}
          >
            <span className="sm:hidden">{i + 1}</span>
            <span className="hidden sm:inline">
              {i + 1}. {label}
            </span>
          </button>
        ))}
      </div>
      <p className="text-center text-[12px] font-semibold text-ink-2 sm:hidden">
        Step {step + 1}: {STEPS[step]}
      </p>

      <div className="card space-y-3 p-3.5 sm:p-5">
        {step === 0 && (
          <>
            <Field label="Business name *">
              <input className="input" value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="ABC Technologies Pvt Ltd" />
            </Field>
            <Field label="Business type">
              <select aria-label="Business type" className="input" value={form.businessType} onChange={(e) => set("businessType", e.target.value)}>
                {TYPES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
            <Field label="Industry">
              <select aria-label="Industry" className="input" value={form.industry} onChange={(e) => set("industry", e.target.value)}>
                {INDUSTRIES.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </Field>
            {/* One control for where the business is, rather than a city box
                here and an address box on the next step that can disagree. The
                picker fills both from the pin. */}
            <BusinessLocationPicker
              value={{ lat: form.lat, lng: form.lng, address: form.address, city: form.city }}
              onChange={(next) =>
                setForm((f) => ({
                  ...f,
                  lat: next.lat,
                  lng: next.lng,
                  address: next.address ?? f.address,
                  city: next.city ?? f.city,
                }))
              }
            />
            <GstVerifyField
              gstin={form.gstin}
              businessName={form.name}
              verified={form.gst}
              onChange={(gstin, verified) => {
                setForm((f) => ({ ...f, gstin, gst: verified }));
              }}
            />
            <div className="flex flex-wrap gap-4">
              <label className="flex items-center gap-2 text-[13px]">
                <input aria-label="MSME registered" type="checkbox" checked={form.msme} onChange={(e) => set("msme", e.target.checked)} /> MSME
              </label>
            </div>
          </>
        )}

        {step === 1 && (
          <>
            <Field label="Description">
              <textarea className="input min-h-[88px]" value={form.blurb} onChange={(e) => set("blurb", e.target.value)} placeholder="What does this business do?" />
            </Field>
            <Field label="Website">
              <input className="input" value={form.website} onChange={(e) => set("website", e.target.value)} placeholder="https://" />
            </Field>
            <Field label="Phone">
              <input className="input" value={form.phone} onChange={(e) => set("phone", e.target.value)} />
            </Field>
            <Field label="Email">
              <input className="input" type="email" value={form.email} onChange={(e) => set("email", e.target.value)} />
            </Field>
            {/* Set by the picker on step 1; still editable, because a
                reverse-geocoded address is a road and a suburb, and a unit
                number is the half only the owner knows. */}
            <Field label="Address">
              <input className="input" value={form.address} onChange={(e) => set("address", e.target.value)} />
            </Field>
            <Field label="Logo URL (optional)">
              <input className="input" value={form.logoUrl} onChange={(e) => set("logoUrl", e.target.value)} placeholder="https://…" />
            </Field>
            <Field label="Cover URL (optional)">
              <input className="input" value={form.coverUrl} onChange={(e) => set("coverUrl", e.target.value)} placeholder="https://…" />
            </Field>
            <p className="text-[11px] text-ink-3">Business hours can be set later in workspace settings.</p>
          </>
        )}

        {step === 2 && (
          <div className="space-y-3 text-[13px] text-ink-2">
            <p className="font-semibold">Catalogue setup</p>
            <p className="text-[12px] text-ink-3">
              After creation you can add products, services and categories from the business
              workspace. Catalogue limits follow this business&apos;s plan.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-[12px]">
              <li>Products & services</li>
              <li>Categories & collections</li>
              <li>Reviews & inventory</li>
            </ul>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-3">
            <p className="text-[13px] font-semibold">Subscription & publish</p>
            <p className="text-[12px] text-ink-3">
              New businesses start on the <strong>Free</strong> business plan. Upgrade per-business for more team
              seats, storage, AI credits and catalogue limits.
            </p>
            <label className="flex items-center gap-2 text-[13px]">
              <input aria-label="Publish to directory when created" type="checkbox" checked={form.publish} onChange={(e) => set("publish", e.target.checked)} />
              Publish to directory when created
            </label>
            <div className="rounded-xl bg-card-2 p-3 text-[12px]">
              <p className="font-bold">{form.name || "Your business"}</p>
              <p className="text-ink-3">
                {form.industry} · {form.city || "Location TBD"}
                {form.gst ? " · GST" : ""}
                {form.msme ? " · MSME" : ""}
              </p>
            </div>
          </div>
        )}
      </div>

      <div className="flex justify-between gap-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          className={cn(btn("ghost", "sm"), "min-h-11 touch-manipulation sm:min-h-8")}
          disabled={step === 0 || busy}
          onClick={() => setStep((s) => Math.max(0, s - 1))}
        >
          <ArrowLeft className="size-3.5" /> Back
        </button>
        {step < STEPS.length - 1 ? (
          <button
            type="button"
            className={cn(btn("primary", "sm"), "min-h-11 touch-manipulation sm:min-h-8")}
            onClick={() => {
              if (step === 0 && !form.name.trim()) {
                toast("Enter a business name", "danger");
                return;
              }
              setStep((s) => s + 1);
            }}
          >
            Next <ArrowRight className="size-3.5" />
          </button>
        ) : (
          <button
            type="button"
            className={cn(btn("primary", "sm"), "min-h-11 touch-manipulation sm:min-h-8")}
            disabled={busy}
            onClick={() => void finish()}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-3.5" />}
            Create business
          </button>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="text-[12px] font-semibold text-ink-2">{label}</span>
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

/* ---------------------------------------------------------------------------
   GST verification — offline, open-spec checks (lib/gst.ts): format, official
   GSTN check digit, state decode, and business-name ↔ embedded-PAN initial.
   The GST badge is granted only when every check passes.
--------------------------------------------------------------------------- */
function GstVerifyField({
  gstin,
  businessName,
  verified,
  onChange,
}: {
  gstin: string;
  businessName: string;
  verified: boolean;
  onChange: (gstin: string, verified: boolean) => void;
}) {
  const [enabled, setEnabled] = useState(gstin.length > 0 || verified);

  const result = useMemo(
    () => (enabled && gstin.trim().length > 0 ? verifyGstin(gstin, businessName) : null),
    [enabled, gstin, businessName],
  );

  return (
    <div className="space-y-2">
      <label className="flex items-center gap-2 text-[13px]">
        <input
          type="checkbox"
          aria-label="GST registered"
          checked={enabled}
          onChange={(e) => {
            setEnabled(e.target.checked);
            if (!e.target.checked) onChange("", false);
          }}
        />
        GST registered
      </label>

      {enabled && (
        <div className="card space-y-3 p-3.5">
          <Field label="GSTIN (15 characters, from the GST certificate)">
            <input
              className="input font-mono tracking-wide uppercase"
              value={gstin}
              maxLength={15}
              placeholder="27AAPFU0939F1ZV"
              onChange={(e) => {
                const next = e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, "");
                const r = next.length > 0 ? verifyGstin(next, businessName) : null;
                onChange(next, !!r?.valid);
              }}
            />
          </Field>

          {result && (
            <>
              <div className="space-y-1.5">
                {result.checks.map((c) => (
                  <div key={c.id} className="flex items-start gap-2 text-[12px]">
                    <span
                      className={cn(
                        "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full",
                        c.ok ? "bg-success/15 text-success" : "bg-danger/15 text-danger",
                      )}
                    >
                      {c.ok ? <Check className="size-3" /> : <X className="size-3" />}
                    </span>
                    <span>
                      <span className="font-semibold">{c.label}</span>
                      <span className="text-ink-3"> — {c.detail}</span>
                    </span>
                  </div>
                ))}
              </div>

              {result.valid ? (
                <p className="flex items-center gap-1.5 rounded-lg bg-success/10 px-3 py-2 text-[12px] font-semibold text-success">
                  <ShieldCheck className="size-4" />
                  GSTIN verified against the number's own structure
                  {result.holderType ? ` · ${result.holderType}` : ""}
                  {result.stateName ? ` · ${result.stateName}` : ""}
                </p>
              ) : (
                <p className="rounded-lg bg-card-2 px-3 py-2 text-[11px] text-ink-3">
                  All checks must pass to get the GST badge. These checks are fully offline
                  (official GSTN check-digit + PAN structure) — live registry name lookup
                  requires the government GSP API and is not wired.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
