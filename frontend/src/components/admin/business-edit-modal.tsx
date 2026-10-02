"use client";

import { useEffect, useState } from "react";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { updateBusinessDetails, type BusinessDetailsPatch } from "@/lib/admin-business";
import { toast } from "@/lib/store";
import type { AdminBusiness } from "./businesses-admin";

type Form = {
  name: string;
  category: string;
  industry: string;
  business_type: string;
  city: string;
  district: string;
  address: string;
  phone: string;
  email: string;
  website: string;
  gstin: string;
  years: string;
  blurb: string;
  msme: boolean;
  exporter: boolean;
};

const formFrom = (b: AdminBusiness): Form => ({
  name: b.name,
  category: b.category === "Business" ? "" : b.category,
  industry: b.industry,
  business_type: b.businessType,
  city: b.city,
  district: b.district,
  address: b.address ?? "",
  phone: b.phone ?? "",
  email: b.email ?? "",
  website: b.website ?? "",
  gstin: b.gstin ?? "",
  years: String(b.years ?? 0),
  blurb: b.blurb,
  msme: b.msme,
  exporter: b.exporter,
});

/* Edit every field staff may need to correct on a business. Saved through
   admin-ops, which validates it and records before → after in the activity log. */
export function BusinessEditModal({
  business,
  open,
  onClose,
  onSaved,
}: {
  business: AdminBusiness;
  open: boolean;
  onClose: () => void;
  onSaved: (patch: Partial<AdminBusiness>) => void;
}) {
  const [f, setF] = useState<Form>(() => formFrom(business));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setF(formFrom(business));
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when (re)opened
  }, [open]);

  const set = <K extends keyof Form>(k: K, v: Form[K]) => setF((p) => ({ ...p, [k]: v }));

  async function save() {
    const before = formFrom(business);
    const patch: BusinessDetailsPatch = {};
    (
      ["name", "category", "industry", "business_type", "city", "district", "address", "phone", "email", "website", "gstin", "blurb"] as const
    ).forEach((k) => {
      if (f[k].trim() !== before[k].trim()) patch[k] = f[k].trim();
    });
    if (f.msme !== before.msme) patch.msme = f.msme;
    if (f.exporter !== before.exporter) patch.exporter = f.exporter;
    if (f.years.trim() !== before.years.trim()) patch.years = Number(f.years);

    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    setBusy(true);
    setError(null);
    const res = await updateBusinessDetails(business.id, patch);
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    const gstin = f.gstin.trim().toUpperCase();
    onSaved({
      name: f.name.trim(),
      category: f.category.trim() || f.industry.trim() || "Business",
      industry: f.industry.trim(),
      businessType: f.business_type.trim(),
      city: f.city.trim(),
      district: f.district.trim(),
      address: f.address.trim() || undefined,
      phone: f.phone.trim() || undefined,
      email: f.email.trim().toLowerCase() || undefined,
      website: f.website.trim() || undefined,
      gstin: gstin || undefined,
      gst: !!gstin,
      years: Number(f.years) || 0,
      blurb: f.blurb.trim(),
      msme: f.msme,
      exporter: f.exporter,
    });
    toast(`${f.name.trim() || business.name} updated`, "success");
    onClose();
  }

  const input = (k: keyof Form, props: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <input
      className="input w-full"
      value={String(f[k])}
      onChange={(e) => set(k, e.target.value as Form[typeof k])}
      {...props}
    />
  );

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      size="lg"
      title={`Edit ${business.name}`}
      sub="Changes are logged with the old and new values."
      footer={
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={onClose} className={btn("soft", "md", "flex-1")}>
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !f.name.trim()}
            onClick={() => void save()}
            className={btn("primary", "md", "flex-1")}
          >
            {busy ? "Saving…" : "Save changes"}
          </button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Business name">{input("name")}</Field>
        </div>
        <Field label="Category">{input("category")}</Field>
        <Field label="Industry">{input("industry")}</Field>
        <Field label="Business type">{input("business_type")}</Field>
        <Field label="Years in business">{input("years", { type: "number", min: 0 })}</Field>
        <Field label="City">{input("city")}</Field>
        <Field label="District">{input("district")}</Field>
        <div className="sm:col-span-2">
          <Field label="Address">{input("address")}</Field>
        </div>
        <Field label="Phone">{input("phone")}</Field>
        <Field label="Email">{input("email", { type: "email" })}</Field>
        <Field label="Website">{input("website")}</Field>
        <Field label="GSTIN" hint="15 characters, blank if none">
          {input("gstin", { className: "input w-full font-mono" })}
        </Field>
        <div className="sm:col-span-2">
          <Field label="About">
            <textarea rows={3} className="input w-full py-2" value={f.blurb} onChange={(e) => set("blurb", e.target.value)} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-[13px] font-semibold text-ink-2">
          <input type="checkbox" checked={f.msme} onChange={(e) => set("msme", e.target.checked)} /> MSME registered
        </label>
        <label className="flex items-center gap-2 text-[13px] font-semibold text-ink-2">
          <input type="checkbox" checked={f.exporter} onChange={(e) => set("exporter", e.target.checked)} /> Exporter
        </label>
      </div>
      {error && <p className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-[12px] font-semibold text-danger">{error}</p>}
    </Modal>
  );
}
