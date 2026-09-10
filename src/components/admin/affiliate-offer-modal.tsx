"use client";

/**
 * The offer editor — where staff answer the two questions the programme is
 * built around: how much does this pay, and who is allowed to sell it.
 *
 * Everything else on this form is in service of those two. The commission field
 * carries the researched band for the kind of thing being sold, and the row
 * underneath says in rupees what one sale actually hands the partner, because
 * "20%" and "₹600" are not equally easy to sanity-check.
 */

import { useMemo, useState } from "react";
import { Link as LinkIcon, Loader2, Save } from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { Switch } from "@/components/ui/switch";
import { formatInr, type AffiliateOffer, type CommissionKind, type OfferKind } from "@/lib/affiliates";
import { PLANS } from "@/lib/plans";
import { cn } from "@/lib/utils";
import { Note, OFFER_KINDS } from "./affiliate-bits";
import { Pill } from "./widgets";

export type OfferDraft = Partial<AffiliateOffer> & {
  slug: string;
  title: string;
  kind: OfferKind;
};

export function blankOffer(): OfferDraft {
  return {
    slug: "",
    title: "",
    kind: "course",
    summary: "",
    priceInr: 0,
    commissionKind: "percent",
    commissionValue: OFFER_KINDS.course.recommended,
    recurringMonths: 12,
    cookieDays: 60,
    holdDays: 30,
    requiresApplication: true,
    active: true,
    sortOrder: 0,
  };
}

const slugify = (raw: string) => raw.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-");

function Section({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="space-y-3 border-t border-line pt-4 first:border-0 first:pt-0">
      <div>
        <h4 className="text-[13px] font-bold tracking-tight">{title}</h4>
        {sub && <p className="mt-0.5 text-[11px] text-ink-3">{sub}</p>}
      </div>
      {children}
    </section>
  );
}

export function OfferModal({
  value,
  isNew,
  courses,
  events,
  onClose,
  onSave,
}: {
  value: OfferDraft;
  isNew: boolean;
  courses: { id: string; title: string }[];
  events: { id: string; title: string }[];
  onClose: () => void;
  onSave: (draft: OfferDraft) => Promise<boolean>;
}) {
  const [form, setForm] = useState<OfferDraft>(value);
  const [busy, setBusy] = useState(false);
  const [touchedSlug, setTouchedSlug] = useState(!isNew);

  const set = <K extends keyof OfferDraft>(key: K, v: OfferDraft[K]) =>
    setForm((f) => ({ ...f, [key]: v }));

  const meta = OFFER_KINDS[form.kind] ?? OFFER_KINDS.platform;
  const percent = (form.commissionKind ?? "percent") === "percent";
  const commission = form.commissionValue ?? 0;
  const price = form.priceInr ?? 0;

  const perSale = percent ? Math.round((price * commission) / 100) : Math.min(commission, price || commission);

  /* The database refuses a percentage over 50; the band is softer advice. */
  const overHardLimit = percent && commission > 50;
  const overBand = percent && !overHardLimit && commission > meta.ceiling;

  const planOptions = useMemo(() => PLANS.map((p) => ({ key: p.id, name: p.name })), []);

  async function submit() {
    if (!form.title.trim() || !form.slug.trim()) return;
    if (overHardLimit) return;
    setBusy(true);
    const ok = await onSave({ ...form, slug: slugify(form.slug) });
    setBusy(false);
    if (ok) onClose();
  }

  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={isNew ? "New offer" : form.title || "Edit offer"}
      sub="What partners may promote, what it pays them, and what they have to do to get access."
    >
      <div className="space-y-5">
        {/* -------------------------------------------------------- what -- */}
        <Section title="What it is">
          <Field label="Kind">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {(Object.keys(OFFER_KINDS) as OfferKind[]).map((k) => {
                const m = OFFER_KINDS[k];
                const Icon = m.icon;
                const on = form.kind === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setForm((f) => ({
                        ...f,
                        kind: k,
                        /* Moving a course offer onto an event should not keep
                           the course's 30%. Only nudge an untouched default. */
                        commissionValue:
                          (f.commissionValue ?? 0) === (OFFER_KINDS[f.kind ?? "course"]?.recommended ?? -1)
                            ? m.recommended
                            : f.commissionValue,
                      }));
                    }}
                    className={cn(
                      "flex flex-col items-center gap-1 rounded-xl border p-2.5 text-[11px] font-semibold transition",
                      on
                        ? "border-brand bg-brand/10 text-brand"
                        : "border-line bg-card-2 text-ink-2 hover:border-line-strong",
                    )}
                  >
                    <Icon className="size-4" />
                    {m.label}
                  </button>
                );
              })}
            </div>
          </Field>
          <Note>{meta.blurb}</Note>

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Title">
              <input
                className="input"
                placeholder="e.g. BOSS cohort — January batch"
                value={form.title}
                onChange={(e) => {
                  const title = e.target.value;
                  setForm((f) => ({
                    ...f,
                    title,
                    slug: touchedSlug ? f.slug : slugify(title),
                  }));
                }}
              />
            </Field>
            <Field
              label="Slug"
              hint={isNew ? "Permanent" : "Cannot be changed"}
            >
              <input
                className="input font-mono disabled:opacity-60"
                placeholder="boss-cohort-jan"
                value={form.slug}
                disabled={!isNew}
                onChange={(e) => {
                  setTouchedSlug(true);
                  set("slug", e.target.value);
                }}
              />
            </Field>
          </div>
          {!isNew && (
            <Note>
              The slug is the offer&rsquo;s identity in every link a partner has already shared, and
              credits are matched on it. Retire this offer and create a new one rather than renaming.
            </Note>
          )}

          <Field label="Summary" hint="Shown to partners deciding whether to apply">
            <textarea
              className="input min-h-16 resize-y"
              placeholder="What the buyer gets, in the words a partner can repeat."
              value={form.summary ?? ""}
              onChange={(e) => set("summary", e.target.value)}
            />
          </Field>
        </Section>

        {/* ------------------------------------------------------ points -- */}
        <Section
          title="What it points at"
          sub="Link the offer to the real thing where one exists, so a credit can be traced back to it."
        >
          <div className="grid gap-3 sm:grid-cols-2">
            {form.kind === "course" && (
              <Field label="Course">
                <select
                  className="input"
                  value={form.courseId ?? ""}
                  onChange={(e) => set("courseId", e.target.value || null)}
                >
                  <option value="">Not linked</option>
                  {courses.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {form.kind === "event" && (
              <Field label="Event">
                <select
                  className="input"
                  value={form.eventId ?? ""}
                  onChange={(e) => set("eventId", e.target.value || null)}
                >
                  <option value="">Not linked</option>
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.id}>
                      {ev.title}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            {(form.kind === "membership" || form.kind === "platform") && (
              <Field label="Plan" hint="Matched against the payment">
                <select
                  className="input"
                  value={form.planKey ?? ""}
                  onChange={(e) => set("planKey", e.target.value || null)}
                >
                  <option value="">Any plan</option>
                  {planOptions.map((p) => (
                    <option key={p.key} value={p.key}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <Field label="Landing path" hint="On unikbiz.com">
              <input
                className="input font-mono text-xs"
                placeholder="/learning/course-slug"
                value={form.landingPath ?? ""}
                onChange={(e) => set("landingPath", e.target.value)}
              />
            </Field>
          </div>

          <Field label="Payment link">
            <div className="relative">
              <LinkIcon className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-3" />
              <input
                className="input pl-8 font-mono text-xs"
                placeholder="https://rzp.io/l/boss-cohort"
                value={form.paymentLinkUrl ?? ""}
                onChange={(e) => set("paymentLinkUrl", e.target.value)}
              />
            </div>
          </Field>
          <Note>
            Where the buyer actually pays when the platform does not sell this itself. The partner&rsquo;s
            code is appended as <code className="font-mono text-ink-2">?ref=CODE</code> automatically —
            do not add it here. Sales through this link are not seen by the platform, so they are
            recorded by hand on the Ledger tab.
          </Note>
        </Section>

        {/* --------------------------------------------------------- pays -- */}
        <Section title="What it pays" sub="How much commission this offer earns a partner.">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Price (₹)" hint="Listed price">
              <input
                className="input"
                type="number"
                min={0}
                value={price}
                onChange={(e) => set("priceInr", Number(e.target.value) || 0)}
              />
            </Field>
            <Field label="Commission">
              <select
                className="input"
                value={form.commissionKind ?? "percent"}
                onChange={(e) => set("commissionKind", e.target.value as CommissionKind)}
              >
                <option value="percent">Percentage of the sale</option>
                <option value="flat">Flat ₹ per sale</option>
              </select>
            </Field>
            <Field label={percent ? "Rate (%)" : "Amount (₹)"}>
              <input
                className={cn("input font-bold", overHardLimit && "border-danger text-danger")}
                type="number"
                min={0}
                max={percent ? 50 : undefined}
                value={commission}
                onChange={(e) => set("commissionValue", Number(e.target.value) || 0)}
              />
            </Field>
          </div>

          {/* Guidance, and the rupee figure that makes a rate legible. */}
          <div className="rounded-xl border border-line bg-card-2 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <Pill tone={meta.tone}>{meta.label}</Pill>
              <span className="text-[12px] font-semibold text-ink-2">
                Suggested {meta.recommended}%
                {meta.ceiling > meta.recommended ? `, up to ${meta.ceiling}%` : " (fixed)"}
              </span>
              {percent && commission !== meta.recommended && (
                <button
                  type="button"
                  className={btn("soft", "sm")}
                  onClick={() => set("commissionValue", meta.recommended)}
                >
                  Use {meta.recommended}%
                </button>
              )}
            </div>
            <Note>{meta.why}</Note>
            <p className="mt-2 text-[12px] font-semibold text-ink">
              {price > 0 || !percent ? (
                <>
                  A {formatInr(price)} sale pays the partner{" "}
                  <span className="text-success">{formatInr(perSale)}</span>
                  {percent && price > 0 ? `, leaving ${formatInr(price - perSale)}.` : "."}
                </>
              ) : (
                <span className="text-ink-3">Enter a price to see what one sale pays.</span>
              )}
            </p>
            {overHardLimit && (
              <Note tone="danger">
                The database refuses a percentage over 50 — that is almost always a misplaced decimal
                point. Fix it before saving.
              </Note>
            )}
            {overBand && (
              <Note tone="warning">
                Above the {meta.ceiling}% band for a {meta.label.toLowerCase()}. Allowed, but say why in
                the eligibility note so the next person understands it.
              </Note>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {meta.recurring && (
              <Field label="Pays for" hint="Renewals">
                <select
                  className="input"
                  value={form.recurringMonths === null ? "forever" : String(form.recurringMonths ?? 12)}
                  onChange={(e) =>
                    set("recurringMonths", e.target.value === "forever" ? null : Number(e.target.value))
                  }
                >
                  <option value="0">First payment only</option>
                  <option value="12">12 months</option>
                  <option value="24">24 months</option>
                  <option value="forever">As long as they stay</option>
                </select>
              </Field>
            )}
            <Field label="Cookie window (days)" hint="1–365">
              <input
                className="input"
                type="number"
                min={1}
                max={365}
                value={form.cookieDays ?? 60}
                onChange={(e) => set("cookieDays", Number(e.target.value) || 60)}
              />
            </Field>
            <Field label="Hold before drawable (days)" hint="0–180">
              <input
                className="input"
                type="number"
                min={0}
                max={180}
                value={form.holdDays ?? 30}
                onChange={(e) => set("holdDays", Number(e.target.value) || 0)}
              />
            </Field>
          </div>
          <Note>
            Refunds run 14 days, so a 30-day hold keeps a credit unspendable until the sale is safe.
            The cookie window is how long after a click a purchase still counts.
          </Note>
        </Section>

        {/* -------------------------------------------------------- gate -- */}
        <Section title="Who can sell it" sub="The application gate — this is where “what is required” is written down.">
          <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold">Partners must apply and be approved</p>
              <Note>
                {form.requiresApplication !== false
                  ? "Applications land on the Applications tab and earn nothing until someone approves them."
                  : "Any active partner can switch this on themselves and start earning immediately."}
              </Note>
            </div>
            <Switch
              on={form.requiresApplication !== false}
              onToggle={() => set("requiresApplication", form.requiresApplication === false)}
              label="Requires application"
            />
          </div>

          <Field label="What is required" hint="Shown on the application form">
            <textarea
              className="input min-h-16 resize-y"
              placeholder="e.g. Must have run at least one batch themselves, and an audience of business owners rather than students."
              value={form.eligibilityNote ?? ""}
              onChange={(e) => set("eligibilityNote", e.target.value)}
            />
          </Field>
        </Section>

        {/* ------------------------------------------------------ selling -- */}
        <Section title="What partners sell with" sub="The assets a partner needs in order to actually promote it.">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Badge">
              <input
                className="input"
                placeholder="Highest paying"
                value={form.badgeLabel ?? ""}
                onChange={(e) => set("badgeLabel", e.target.value)}
              />
            </Field>
            <Field label="Cover image URL">
              <input
                className="input font-mono text-xs"
                placeholder="https://…"
                value={form.coverUrl ?? ""}
                onChange={(e) => set("coverUrl", e.target.value)}
              />
            </Field>
          </div>
          <Field label="Swipe headline" hint="WhatsApp / social">
            <input
              className="input"
              placeholder="Six weeks that fixed my pricing."
              value={form.swipeHeadline ?? ""}
              onChange={(e) => set("swipeHeadline", e.target.value)}
            />
          </Field>
          <Field label="Swipe copy">
            <textarea
              className="input min-h-16 resize-y"
              placeholder="The message a partner can forward without editing it."
              value={form.swipeBody ?? ""}
              onChange={(e) => set("swipeBody", e.target.value)}
            />
          </Field>
        </Section>

        {/* -------------------------------------------------- visibility -- */}
        <Section title="Placement">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Sort order" hint="Lower shows first">
              <input
                className="input"
                type="number"
                value={form.sortOrder ?? 0}
                onChange={(e) => set("sortOrder", Number(e.target.value) || 0)}
              />
            </Field>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-line p-3">
              <div>
                <p className="text-[13px] font-semibold">Live for partners</p>
                <Note>Retiring an offer hides it; existing credits keep pointing at it.</Note>
              </div>
              <Switch
                on={form.active !== false}
                onToggle={() => set("active", form.active === false)}
                label="Active"
              />
            </div>
          </div>
        </Section>

        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <button type="button" className={btn("soft", "sm")} onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            type="button"
            className={btn("primary", "sm")}
            disabled={busy || !form.title.trim() || !form.slug.trim() || overHardLimit}
            onClick={() => void submit()}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
            {isNew ? "Create offer" : "Save offer"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
