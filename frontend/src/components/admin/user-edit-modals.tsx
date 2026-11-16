"use client";

import { useEffect, useState } from "react";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { updateMemberDetails, type MemberDetailsPatch } from "@/lib/admin-user";
import { updateBusinessDetails } from "@/lib/admin-business";
import { toast } from "@/lib/store";
import type { AdminUser } from "./data";
import type { UserBiz } from "./user-detail";

/* ---------------------------------------------------------------------------
   Edit a member — name, sign-in email, phone, handle, location, business line,
   public bio, plus the verified flag and trust score. Saved through admin-ops
   because email/phone are also the member's login in auth.users.
--------------------------------------------------------------------------- */

type MemberForm = {
  name: string;
  email: string;
  phone: string;
  handle: string;
  city: string;
  district: string;
  company: string;
  industry: string;
  website: string;
  bio: string;
  verified: boolean;
  trust: string;
};

const formFrom = (u: AdminUser): MemberForm => ({
  name: u.name ?? "",
  email: u.email ?? "",
  phone: u.phone ?? "",
  handle: u.handle ?? "",
  city: u.city ?? "",
  district: u.district ?? "",
  company: u.company ?? "",
  industry: u.businessType ?? "",
  website: u.website ?? "",
  bio: u.bio ?? "",
  verified: u.verified === true,
  trust: String(u.trust ?? 0),
});

export function EditMemberModal({
  user,
  open,
  onClose,
  onSaved,
}: {
  user: AdminUser;
  open: boolean;
  onClose: () => void;
  onSaved: (patch: Partial<AdminUser>) => void;
}) {
  const [f, setF] = useState<MemberForm>(() => formFrom(user));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setF(formFrom(user));
      setError(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reset only when (re)opened
  }, [open]);

  const set = <K extends keyof MemberForm>(k: K, v: MemberForm[K]) => setF((p) => ({ ...p, [k]: v }));
  const emailChanged = f.email.trim().toLowerCase() !== (user.email ?? "").toLowerCase();

  async function save() {
    if (!user.id) return;
    const before = formFrom(user);
    const patch: MemberDetailsPatch = {};
    (["name", "email", "phone", "handle", "city", "district", "company", "industry", "website", "bio"] as const).forEach(
      (k) => {
        if (f[k].trim() !== before[k].trim()) patch[k] = f[k].trim();
      },
    );
    if (f.verified !== before.verified) patch.verified = f.verified;
    if (f.trust.trim() !== before.trust.trim()) patch.trust_score = Number(f.trust);

    if (Object.keys(patch).length === 0) {
      onClose();
      return;
    }
    setBusy(true);
    setError(null);
    const res = await updateMemberDetails(user.id, patch);
    setBusy(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    const clean = (v: string) => v.trim() || undefined;
    onSaved({
      name: f.name.trim(),
      email: f.email.trim().toLowerCase(),
      phone: clean(f.phone),
      handle: clean(f.handle.replace(/^@/, "").toLowerCase()),
      city: clean(f.city),
      district: clean(f.district),
      company: clean(f.company),
      businessType: clean(f.industry),
      website: clean(f.website),
      bio: clean(f.bio),
      verified: f.verified,
      trust: Number.isFinite(Number(f.trust)) ? Math.round(Number(f.trust)) : user.trust,
    });
    for (const w of res.warnings ?? []) toast(w, "info");
    toast(`${f.name.trim() || user.name} updated`, "success");
    onClose();
  }

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      size="lg"
      title={`Edit ${user.name}`}
      sub="Changes are audit-logged. Email and phone also change how this member signs in."
      footer={
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={onClose} className={btn("soft", "md", "flex-1")}>
            Cancel
          </button>
          <button
            type="button"
            disabled={busy || !f.name.trim() || !f.email.trim()}
            onClick={() => void save()}
            className={btn("primary", "md", "flex-1")}
          >
            {busy ? "Saving…" : "Save changes"}
          </button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Full name">
          <input className="input w-full" value={f.name} onChange={(e) => set("name", e.target.value)} />
        </Field>
        <Field label="Handle" hint="3–30 letters, numbers, . _">
          <input className="input w-full" value={f.handle} onChange={(e) => set("handle", e.target.value)} />
        </Field>
        <Field label="Email (sign-in)">
          <input
            type="email"
            className="input w-full"
            value={f.email}
            onChange={(e) => set("email", e.target.value)}
          />
        </Field>
        <Field label="Phone">
          <input className="input w-full" value={f.phone} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field label="City">
          <input className="input w-full" value={f.city} onChange={(e) => set("city", e.target.value)} />
        </Field>
        <Field label="District">
          <input className="input w-full" value={f.district} onChange={(e) => set("district", e.target.value)} />
        </Field>
        <Field label="Business name">
          <input className="input w-full" value={f.company} onChange={(e) => set("company", e.target.value)} />
        </Field>
        <Field label="Business type">
          <input className="input w-full" value={f.industry} onChange={(e) => set("industry", e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Website">
            <input className="input w-full" value={f.website} onChange={(e) => set("website", e.target.value)} />
          </Field>
        </div>
        <div className="sm:col-span-2">
          <Field label="Bio">
            <textarea
              rows={3}
              className="input w-full py-2"
              value={f.bio}
              onChange={(e) => set("bio", e.target.value)}
            />
          </Field>
        </div>
        <Field label="Trust score" hint="0–100">
          <input
            type="number"
            min={0}
            max={100}
            className="input w-full"
            value={f.trust}
            onChange={(e) => set("trust", e.target.value)}
          />
        </Field>
        <label className="flex items-center gap-2 self-end pb-2 text-[13px] font-semibold text-ink-2">
          <input type="checkbox" checked={f.verified} onChange={(e) => set("verified", e.target.checked)} />
          Verified member
        </label>
      </div>
      {emailChanged && (
        <p className="mt-3 rounded-lg bg-warning/10 px-3 py-2 text-[12px] text-ink-2">
          The sign-in email will change immediately. The member must use the new address to log in.
        </p>
      )}
      {error && <p className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-[12px] font-semibold text-danger">{error}</p>}
    </Modal>
  );
}

/* ---------------------------------------------------------------------------
   Edit a linked business. RLS already lets staff with businesses.write update
   the row, so this is a direct update + an audit entry. Status / verified /
   delete stay on Admin → Businesses.
--------------------------------------------------------------------------- */

export function EditBusinessModal({
  biz,
  onClose,
  onSaved,
}: {
  biz: UserBiz | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [f, setF] = useState({ name: "", category: "", city: "", phone: "", email: "", gstin: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (biz) {
      setF({
        name: biz.name,
        category: biz.category === "—" ? "" : biz.category,
        city: biz.city,
        phone: biz.phone ?? "",
        email: biz.email ?? "",
        gstin: biz.gstin ?? "",
      });
      setError(null);
    }
  }, [biz]);

  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  async function save() {
    if (!biz) return;
    const name = f.name.trim();
    if (!name) {
      setError("Business name cannot be empty");
      return;
    }
    // Through admin-ops so it is validated and logged (before → after) in the
    // business's activity, exactly like an edit from Admin → Businesses.
    setBusy(true);
    setError(null);
    const { error: err } = await updateBusinessDetails(biz.id, {
      name,
      category: f.category.trim(),
      city: f.city.trim(),
      phone: f.phone.trim(),
      email: f.email.trim(),
      gstin: f.gstin.trim(),
    });
    setBusy(false);
    if (err) {
      setError(err);
      return;
    }
    toast(`${name} updated`, "success");
    onSaved();
    onClose();
  }

  return (
    <Modal
      open={!!biz}
      onClose={() => !busy && onClose()}
      title={biz ? `Edit ${biz.name}` : "Edit business"}
      sub="Status, verification and deletion stay on Admin → Businesses."
      footer={
        <div className="flex gap-2">
          <button type="button" disabled={busy} onClick={onClose} className={btn("soft", "md", "flex-1")}>
            Cancel
          </button>
          <button type="button" disabled={busy} onClick={() => void save()} className={btn("primary", "md", "flex-1")}>
            {busy ? "Saving…" : "Save changes"}
          </button>
        </div>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <Field label="Business name">
            <input className="input w-full" value={f.name} onChange={(e) => set("name", e.target.value)} />
          </Field>
        </div>
        <Field label="Category">
          <input className="input w-full" value={f.category} onChange={(e) => set("category", e.target.value)} />
        </Field>
        <Field label="City">
          <input className="input w-full" value={f.city} onChange={(e) => set("city", e.target.value)} />
        </Field>
        <Field label="Phone">
          <input className="input w-full" value={f.phone} onChange={(e) => set("phone", e.target.value)} />
        </Field>
        <Field label="Email">
          <input type="email" className="input w-full" value={f.email} onChange={(e) => set("email", e.target.value)} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="GSTIN" hint="Leave empty if not registered">
            <input
              className="input w-full font-mono"
              value={f.gstin}
              onChange={(e) => set("gstin", e.target.value)}
            />
          </Field>
        </div>
      </div>
      {error && <p className="mt-3 rounded-lg bg-danger/10 px-3 py-2 text-[12px] font-semibold text-danger">{error}</p>}
    </Modal>
  );
}
