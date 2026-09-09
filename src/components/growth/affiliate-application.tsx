"use client";

/**
 * Joining the partner programme — the application.
 *
 * WHY THIS IS A FORM AND NOT A BUTTON
 *
 * Joining used to be one tap. That is the right amount of friction for a free
 * newsletter and the wrong amount for a relationship that ends in a bank
 * transfer: staff were asked to approve a person they knew nothing about, and
 * the payout details were collected later, separately, from a partner who had
 * already lost interest. Migration 0169 replaced `affiliate_join()` with
 * `affiliate_apply(jsonb)`, which asks for all of it once, at the moment of
 * highest intent — the moment someone decides they want in.
 *
 * WHY FOUR STEPS
 *
 * The application asks for a PAN and a bank account. Presented as one wall of
 * fourteen fields it reads as a credit application and people leave; presented
 * four questions at a time, each step is one idea — who you are, how you are
 * taxed, where the money goes, where you will promote — and the person can see
 * the end of it.
 *
 * WHY THE DRAFT SURVIVES
 *
 * Somebody halfway through will leave to go and find their IFSC, and coming
 * back to an empty form is where an application dies. The draft is kept in
 * `sessionStorage` rather than `localStorage` on purpose: it survives leaving
 * the page, navigating the app and a reload, and it does NOT survive closing
 * the tab — which matters because this draft holds a PAN and an account number
 * and this app is used on shared and borrowed devices. It is cleared the moment
 * the application is accepted.
 *
 * WHY VALIDATION IS PROBED, NOT RE-WRITTEN
 *
 * `validateApplication` returns the FIRST problem in a whole application, in
 * the same order the database checks them. To say something useful about one
 * field, this file hands that same function a known-good application with only
 * that one field swapped in. Any error it returns must therefore be about that
 * field — exact per-field messages, and not one regular expression copied out
 * of the data layer to drift away from it later.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BadgeCheck,
  Building2,
  Check,
  Handshake,
  Info,
  Landmark,
  Loader2,
  Megaphone,
  Receipt,
  ShieldCheck,
  UserRound,
  type LucideIcon,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import { Field, Modal } from "@/components/ui/modal";
import { Pill } from "@/components/admin/widgets";
import { FastLink } from "@/components/layout/nav-progress";
import {
  applyToProgramme,
  validateApplication,
  PROMO_CHANNELS,
  type AffiliateApplication,
  type AffiliatePartner,
} from "@/lib/affiliates";
import { toast, useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

/* ─────────────────────────────────────────────────────────────── the draft ── */

export type ApplicationDraft = {
  fullName: string;
  phone: string;
  city: string;
  state: string;
  pan: string;
  gstin: string;
  payoutMethod: "upi" | "bank";
  payoutUpi: string;
  bankAcc: string;
  bankIfsc: string;
  bankName: string;
  beneficiary: string;
  promoChannels: string[];
  audienceNote: string;
  agreedTerms: boolean;
};

const BLANK: ApplicationDraft = {
  fullName: "",
  phone: "",
  city: "",
  state: "",
  pan: "",
  gstin: "",
  payoutMethod: "upi",
  payoutUpi: "",
  bankAcc: "",
  bankIfsc: "",
  bankName: "",
  beneficiary: "",
  promoChannels: [],
  audienceNote: "",
  agreedTerms: false,
};

const DRAFT_KEY = "ub-aff-apply";

type StoredDraft = { step: number; draft: ApplicationDraft };

function readDraft(): StoredDraft | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDraft>;
    if (!parsed?.draft) return null;
    return {
      step: typeof parsed.step === "number" ? parsed.step : 0,
      draft: { ...BLANK, ...parsed.draft, promoChannels: parsed.draft.promoChannels ?? [] },
    };
  } catch {
    return null;
  }
}

function writeDraft(step: number, draft: ApplicationDraft): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(DRAFT_KEY, JSON.stringify({ step, draft } satisfies StoredDraft));
  } catch {
    /* Private mode, or a full quota. The form still works; only the safety net
       is gone, so nothing here should ever depend on it. */
  }
}

export function clearApplicationDraft(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(DRAFT_KEY);
  } catch {
    /* nothing to clear */
  }
}

/** Is there something to come back to? Used to word the join button. */
export function hasApplicationDraft(): boolean {
  const saved = readDraft();
  if (!saved) return false;
  return Object.entries(saved.draft).some(([k, v]) => {
    if (k === "payoutMethod") return v !== "upi";
    if (Array.isArray(v)) return v.length > 0;
    if (typeof v === "boolean") return v;
    return typeof v === "string" && v.trim() !== "";
  });
}

function toApplication(d: ApplicationDraft): AffiliateApplication {
  return {
    fullName: d.fullName.trim(),
    phone: d.phone.trim(),
    city: d.city.trim(),
    state: d.state.trim() || undefined,
    pan: d.pan.trim().toUpperCase(),
    gstin: d.gstin.trim().toUpperCase() || undefined,
    payoutMethod: d.payoutMethod,
    payoutUpi: d.payoutUpi.trim() || undefined,
    bankAcc: d.bankAcc.trim() || undefined,
    bankIfsc: d.bankIfsc.trim().toUpperCase() || undefined,
    bankName: d.bankName.trim() || undefined,
    beneficiary: d.beneficiary.trim() || undefined,
    promoChannels: d.promoChannels,
    audienceNote: d.audienceNote.trim() || undefined,
    agreedTerms: d.agreedTerms,
  };
}

/* ───────────────────────────────────────────────────── per-field validation ── */

/**
 * An application the data layer is known to accept.
 *
 * Every field here exists only to be *replaced*: swap one real answer in, and
 * whatever `validateApplication` then complains about can only be that answer.
 */
const PROBE: AffiliateApplication = {
  fullName: "Probe",
  phone: "9000000000",
  city: "Probe",
  pan: "ABCDE1234F",
  payoutMethod: "upi",
  payoutUpi: "probe@bank",
  bankAcc: "000123456789",
  bankIfsc: "HDFC0001234",
  promoChannels: [],
  agreedTerms: true,
};

type FieldKey =
  | "fullName"
  | "phone"
  | "city"
  | "pan"
  | "gstin"
  | "payoutUpi"
  | "bankAcc"
  | "bankIfsc"
  | "agreedTerms";

function fieldError(d: ApplicationDraft, field: FieldKey): string | null {
  const a = toApplication(d);
  const probe: AffiliateApplication = { ...PROBE };

  switch (field) {
    case "fullName":
      probe.fullName = a.fullName;
      break;
    case "phone":
      probe.phone = a.phone;
      break;
    case "city":
      probe.city = a.city;
      break;
    case "pan":
      probe.pan = a.pan;
      break;
    case "gstin":
      probe.gstin = a.gstin;
      break;
    case "payoutUpi":
      probe.payoutMethod = "upi";
      probe.payoutUpi = a.payoutUpi;
      break;
    case "bankAcc":
      probe.payoutMethod = "bank";
      probe.bankAcc = a.bankAcc;
      break;
    case "bankIfsc":
      probe.payoutMethod = "bank";
      probe.bankIfsc = a.bankIfsc;
      break;
    case "agreedTerms":
      probe.agreedTerms = a.agreedTerms;
      break;
  }

  return validateApplication(probe);
}

/* ────────────────────────────────────────────────────────────────── steps ── */

const STEPS: { id: string; label: string; title: string; sub: string; icon: LucideIcon }[] = [
  {
    id: "you",
    label: "You",
    title: "Who is applying",
    sub: "The team reads this before approving, and payouts are made in this name.",
    icon: UserRound,
  },
  {
    id: "tax",
    label: "Tax",
    title: "Your PAN",
    sub: "Commission is taxable income, so tax is deducted before the money reaches you.",
    icon: Receipt,
  },
  {
    id: "payout",
    label: "Payout",
    title: "Where the money goes",
    sub: "Given once now, so nothing is holding up your first withdrawal later.",
    icon: Landmark,
  },
  {
    id: "reach",
    label: "Reach",
    title: "How you will promote",
    sub: "The one part of this the team actually weighs when approving.",
    icon: Megaphone,
  },
];

/** Which fields have to be right before a step will let you past it. */
function stepFields(step: number, d: ApplicationDraft): FieldKey[] {
  switch (step) {
    case 0:
      return ["fullName", "phone", "city"];
    case 1:
      return ["pan", "gstin"];
    case 2:
      return d.payoutMethod === "upi" ? ["payoutUpi"] : ["bankAcc", "bankIfsc"];
    default:
      return ["agreedTerms"];
  }
}

/* ─────────────────────────────────────────────────────────────── the form ── */

function Problem({ message }: { message: string | null }) {
  if (!message) return null;
  return <p className="mt-1 text-[11.5px] font-semibold text-danger">{message}</p>;
}

export function AffiliateApplicationWizard({
  open,
  onClose,
  onApplied,
  partner,
}: {
  open: boolean;
  onClose: () => void;
  /** Fired after the database accepted it, so the caller can refetch. */
  onApplied: () => void | Promise<void>;
  /** Set when re-applying after a rejection — seeds what they already gave. */
  partner?: AffiliatePartner | null;
}) {
  const profile = useStore((s) => s.userProfile);
  const authName = useStore((s) => s.authUser?.name);

  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<ApplicationDraft>(BLANK);
  const [touched, setTouched] = useState<Set<FieldKey>>(new Set());
  const [submitting, setSubmitting] = useState(false);
  const seeded = useRef(false);
  /* What the form looked like before they typed anything. Until it changes
     there is nothing worth saving — otherwise merely opening and closing the
     form would leave a "draft" of the prefilled name and the join button would
     start offering to "continue" an application nobody has begun. */
  const pristine = useRef<string | null>(null);

  /* Seed once per opening: a saved draft wins, then whatever the previous
     application recorded, then the signed-in profile. Retyping a name the app
     already knows is the fastest way to lose somebody on the first field. */
  useEffect(() => {
    if (!open || seeded.current) return;
    seeded.current = true;
    const saved = readDraft();
    if (saved) {
      pristine.current = null;
      setDraft(saved.draft);
      setStep(Math.min(Math.max(saved.step, 0), STEPS.length - 1));
      return;
    }
    const fresh: ApplicationDraft = {
      ...BLANK,
      fullName: partner?.fullName || profile.name || authName || "",
      phone: (partner?.phone || profile.phone || "").replace(/[^0-9]/g, "").slice(-10),
      city: partner?.city || profile.city || "",
      state: partner?.state || "",
      pan: partner?.pan || "",
      gstin: partner?.gstin || "",
      payoutMethod: partner?.payoutMethod || "upi",
      payoutUpi: partner?.payoutUpi || "",
      bankAcc: partner?.payoutBankAcc || "",
      bankIfsc: partner?.payoutBankIfsc || "",
      bankName: partner?.payoutBankName || "",
      beneficiary: partner?.payoutBeneficiary || "",
      promoChannels: partner?.promoChannels ?? [],
      audienceNote: partner?.audienceNote || "",
      agreedTerms: false,
    };
    pristine.current = JSON.stringify(fresh);
    setDraft(fresh);
  }, [open, partner, profile, authName]);

  useEffect(() => {
    if (!open) seeded.current = false;
  }, [open]);

  /* Every keystroke goes to the safety net, not only every step. */
  useEffect(() => {
    if (!open) return;
    if (pristine.current !== null && JSON.stringify(draft) === pristine.current && step === 0) return;
    pristine.current = null;
    writeDraft(step, draft);
  }, [open, step, draft]);

  const set = useCallback(<K extends keyof ApplicationDraft>(k: K, v: ApplicationDraft[K]) => {
    setDraft((d) => ({ ...d, [k]: v }));
  }, []);

  const touch = useCallback((f: FieldKey) => {
    setTouched((t) => (t.has(f) ? t : new Set(t).add(f)));
  }, []);

  /** Shown only once the person has left the field — never red on arrival. */
  const shownError = useCallback(
    (f: FieldKey): string | null => (touched.has(f) ? fieldError(draft, f) : null),
    [draft, touched],
  );

  const current = stepFields(step, draft);
  const stepBlocked = current.some((f) => fieldError(draft, f) !== null);

  const channelCount = draft.promoChannels.length;

  function next() {
    if (stepBlocked) {
      setTouched((t) => {
        const s = new Set(t);
        for (const f of current) s.add(f);
        return s;
      });
      return;
    }
    setStep((s) => Math.min(s + 1, STEPS.length - 1));
  }

  async function submit() {
    const app = toApplication(draft);
    const problem = validateApplication(app);
    if (problem) {
      /* Belt and braces: land them on the step that owns the complaint rather
         than showing an error beside a field they cannot see. */
      const owner = (["fullName", "phone", "city", "pan", "gstin", "payoutUpi", "bankAcc", "bankIfsc", "agreedTerms"] as FieldKey[]).find(
        (f) => fieldError(draft, f) !== null,
      );
      if (owner) {
        setTouched((t) => new Set(t).add(owner));
        const idx = [0, 1, 2, 3].find((i) => stepFields(i, draft).includes(owner));
        if (idx !== undefined) setStep(idx);
      }
      toast(problem, "danger");
      return;
    }

    setSubmitting(true);
    const res = await applyToProgramme(app);
    setSubmitting(false);

    if (!res.ok) {
      toast(res.error || "Could not send your application", "danger");
      return;
    }

    clearApplicationDraft();
    setDraft(BLANK);
    setTouched(new Set());
    setStep(0);
    seeded.current = false;
    toast("Application sent — the team reviews new partners before links go live", "success");
    onClose();
    await onApplied();
  }

  const meta = STEPS[step];
  const StepIcon = meta.icon;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={partner ? "Apply again" : "Join the partner programme"}
      sub="Four short steps. What you type is kept until you finish, so you can go and find your IFSC."
      icon={<Handshake className="size-4" />}
      size="lg"
    >
      <div className="space-y-4">
        {/* Where you are */}
        <div className="flex gap-1 sm:gap-1.5">
          {STEPS.map((s, i) => (
            <button
              key={s.id}
              type="button"
              /* Going back is always allowed; going forward past an unfinished
                 step is not, or the last step submits an invalid application. */
              onClick={() => setStep(i <= step ? i : step)}
              disabled={i > step}
              aria-label={`Step ${i + 1}: ${s.label}`}
              aria-current={i === step ? "step" : undefined}
              className={cn(
                "min-h-9 flex-1 touch-manipulation rounded-xl px-1.5 py-1.5 text-[10.5px] font-bold transition sm:text-[11px]",
                i === step
                  ? "bg-brand text-white"
                  : i < step
                    ? "bg-brand/15 text-brand"
                    : "bg-card-2 text-ink-3",
              )}
            >
              <span className="sm:hidden">{i + 1}</span>
              <span className="hidden sm:inline">
                {i + 1}. {s.label}
              </span>
            </button>
          ))}
        </div>

        <div className="flex items-start gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand">
            <StepIcon className="size-4" strokeWidth={2} />
          </span>
          <div className="min-w-0">
            <h3 className="text-[14px] font-bold tracking-tight text-ink">{meta.title}</h3>
            <p className="mt-0.5 text-[12px] leading-relaxed text-ink-3">{meta.sub}</p>
          </div>
        </div>

        {/* ── 1 · you ─────────────────────────────────────────────────── */}
        {step === 0 && (
          <div className="space-y-3">
            <Field label="Full name" hint="As it appears on your PAN">
              <input
                className="input"
                value={draft.fullName}
                onChange={(e) => set("fullName", e.target.value)}
                onBlur={() => touch("fullName")}
                placeholder="Ravi Kumar"
                autoComplete="name"
              />
              <Problem message={shownError("fullName")} />
            </Field>

            <Field label="Mobile number" hint="10 digits">
              <input
                className="input font-mono tabular-nums"
                inputMode="numeric"
                value={draft.phone}
                onChange={(e) => set("phone", e.target.value.replace(/[^0-9]/g, "").slice(0, 10))}
                onBlur={() => touch("phone")}
                placeholder="9876543210"
                autoComplete="tel-national"
              />
              <Problem message={shownError("phone")} />
            </Field>

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="City">
                <input
                  className="input"
                  value={draft.city}
                  onChange={(e) => set("city", e.target.value)}
                  onBlur={() => touch("city")}
                  placeholder="Guntur"
                  autoComplete="address-level2"
                />
                <Problem message={shownError("city")} />
              </Field>
              <Field label="State" hint="Optional">
                <input
                  className="input"
                  value={draft.state}
                  onChange={(e) => set("state", e.target.value)}
                  placeholder="Andhra Pradesh"
                  autoComplete="address-level1"
                />
              </Field>
            </div>
          </div>
        )}

        {/* ── 2 · tax ─────────────────────────────────────────────────── */}
        {step === 1 && (
          <div className="space-y-3">
            <div className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/5 p-3">
              <Info className="mt-0.5 size-4 shrink-0 text-warning" />
              <p className="text-[12px] leading-relaxed text-ink-2">
                <span className="font-semibold text-ink">This is your money, not paperwork.</span>{" "}
                Commission is commission income under section 194H, so tax is deducted at source
                before it reaches you. With a valid PAN that deduction is{" "}
                <span className="font-bold text-ink">2%</span>. Without one it is{" "}
                <span className="font-bold text-ink">20%</span> — on ₹10,000 of commission that is
                ₹1,800 you would never see again, because a deduction made without a PAN cannot be
                claimed back against your return.
              </p>
            </div>

            <Field label="PAN" hint="Required">
              <input
                className="input font-mono uppercase tracking-wider"
                value={draft.pan}
                onChange={(e) =>
                  set("pan", e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 10))
                }
                onBlur={() => touch("pan")}
                placeholder="ABCDE1234F"
                autoComplete="off"
                spellCheck={false}
              />
              <Problem message={shownError("pan")} />
            </Field>

            <Field label="GSTIN" hint="Only if you are registered">
              <input
                className="input font-mono uppercase tracking-wider"
                value={draft.gstin}
                onChange={(e) =>
                  set("gstin", e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 15))
                }
                onBlur={() => touch("gstin")}
                placeholder="Leave blank if you are not"
                autoComplete="off"
                spellCheck={false}
              />
              <Problem message={shownError("gstin")} />
            </Field>

            <p className="text-[11.5px] leading-relaxed text-ink-3">
              Every deduction is reported against this PAN and shows in your Form 26AS, so what was
              withheld is credited to you when you file.
            </p>
          </div>
        )}

        {/* ── 3 · payout ──────────────────────────────────────────────── */}
        {step === 2 && (
          <div className="space-y-3">
            <div className="flex rounded-xl bg-card-2 p-1">
              {(
                [
                  { id: "upi" as const, label: "UPI" },
                  { id: "bank" as const, label: "Bank transfer" },
                ]
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => set("payoutMethod", m.id)}
                  className={cn(
                    "seg-tab flex-1",
                    draft.payoutMethod === m.id ? "seg-tab-active" : "seg-tab-idle",
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>

            {draft.payoutMethod === "upi" ? (
              <Field label="UPI ID">
                <input
                  className="input font-mono"
                  value={draft.payoutUpi}
                  onChange={(e) => set("payoutUpi", e.target.value.trim())}
                  onBlur={() => touch("payoutUpi")}
                  placeholder="name@okaxis"
                  autoComplete="off"
                  spellCheck={false}
                />
                <Problem message={shownError("payoutUpi")} />
              </Field>
            ) : (
              <div className="space-y-3">
                <Field label="Beneficiary name" hint="Exactly as the bank has it">
                  <input
                    className="input"
                    value={draft.beneficiary}
                    onChange={(e) => set("beneficiary", e.target.value)}
                    placeholder={draft.fullName || "Account holder's name"}
                  />
                </Field>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label="Bank">
                    <input
                      className="input"
                      value={draft.bankName}
                      onChange={(e) => set("bankName", e.target.value)}
                      placeholder="HDFC Bank"
                    />
                  </Field>
                  <Field label="IFSC">
                    <input
                      className="input font-mono uppercase tracking-wider"
                      value={draft.bankIfsc}
                      onChange={(e) =>
                        set(
                          "bankIfsc",
                          e.target.value.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 11),
                        )
                      }
                      onBlur={() => touch("bankIfsc")}
                      placeholder="HDFC0001234"
                      spellCheck={false}
                    />
                    <Problem message={shownError("bankIfsc")} />
                  </Field>
                </div>
                <Field label="Account number">
                  <input
                    className="input font-mono tabular-nums"
                    inputMode="numeric"
                    value={draft.bankAcc}
                    onChange={(e) => set("bankAcc", e.target.value.replace(/[^0-9]/g, "").slice(0, 20))}
                    onBlur={() => touch("bankAcc")}
                    placeholder="Your account number"
                    autoComplete="off"
                  />
                  <Problem message={shownError("bankAcc")} />
                </Field>
              </div>
            )}

            <div className="flex items-start gap-2.5 rounded-xl bg-card-2 p-3">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-brand" />
              <p className="text-[11.5px] leading-relaxed text-ink-3">
                A payout is a real bank transfer settled by hand. A wrong digit here becomes a failed
                transfer and a support ticket, so check it against your passbook rather than memory.
                You can change this later in the portal.
              </p>
            </div>
          </div>
        )}

        {/* ── 4 · reach and terms ─────────────────────────────────────── */}
        {step === 3 && (
          <div className="space-y-3">
            <div>
              <p className="mb-1.5 text-xs font-semibold text-ink-2">
                Where will you promote?{" "}
                <span className="font-normal text-ink-3">Pick every one that applies</span>
              </p>
              <div className="flex flex-wrap gap-1.5">
                {PROMO_CHANNELS.map((c) => {
                  const on = draft.promoChannels.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        set(
                          "promoChannels",
                          on
                            ? draft.promoChannels.filter((x) => x !== c.id)
                            : [...draft.promoChannels, c.id],
                        )
                      }
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] font-semibold transition",
                        on
                          ? "border-brand bg-brand/10 text-brand"
                          : "border-line bg-card-2 text-ink-3 hover:border-line-2 hover:text-ink-2",
                      )}
                    >
                      {on && <Check className="size-3.5" />}
                      {c.label}
                    </button>
                  );
                })}
              </div>
              {channelCount === 0 && (
                <p className="mt-1.5 text-[11.5px] text-ink-3">
                  Optional, but an application with nothing here is the hardest kind to approve.
                </p>
              )}
            </div>

            <Field label="Tell the team about your audience" hint="Optional">
              <textarea
                className="input min-h-24"
                value={draft.audienceNote}
                onChange={(e) => set("audienceNote", e.target.value)}
                placeholder="e.g. I run a WhatsApp group of 400 shop owners in Guntur and cover one business topic a week."
                maxLength={600}
              />
            </Field>

            <label
              className={cn(
                "flex cursor-pointer items-start gap-2.5 rounded-[14px] border p-3 transition",
                shownError("agreedTerms")
                  ? "border-danger/50 bg-danger/5"
                  : "border-line bg-card-2/40 hover:border-line-2",
              )}
            >
              <input
                type="checkbox"
                checked={draft.agreedTerms}
                onChange={(e) => {
                  set("agreedTerms", e.target.checked);
                  touch("agreedTerms");
                }}
                className="mt-0.5 size-4 shrink-0 accent-brand"
              />
              <span className="text-[12px] leading-snug text-ink-2">
                I have read and accept the partner programme terms and the{" "}
                <FastLink
                  href="/terms"
                  className="font-bold text-brand underline underline-offset-2"
                  onClick={(e) => e.stopPropagation()}
                >
                  Terms of Service
                </FastLink>
                . I understand commission is only earned on sales the platform confirms, that credits
                clear after their refund window, and that tax is deducted before a payout is made.
              </span>
            </label>
            <Problem message={shownError("agreedTerms")} />

            <div className="flex items-start gap-2.5 rounded-xl bg-card-2 p-3">
              <BadgeCheck className="mt-0.5 size-4 shrink-0 text-brand" />
              <p className="text-[11.5px] leading-relaxed text-ink-3">
                One level only — you earn on what you sell, never on what someone you recruited
                sells. The team reviews new partners by hand, so expect a decision rather than an
                instant switch-on.
              </p>
            </div>
          </div>
        )}

        {/* ── move ────────────────────────────────────────────────────── */}
        <div className="flex items-center justify-between gap-2 border-t border-line pt-3">
          {step > 0 ? (
            <button
              type="button"
              className={btn("soft", "sm")}
              onClick={() => setStep((s) => s - 1)}
              disabled={submitting}
            >
              <ArrowLeft className="size-3.5" /> Back
            </button>
          ) : (
            <Pill tone="muted">
              <Building2 className="size-3" /> Free to join
            </Pill>
          )}

          {/* Neither of these is disabled while something is wrong, on purpose.
              A greyed-out button is a refusal with no reason attached, and the
              person is left hunting the field that caused it. Pressing it names
              the problem instead. */}
          {step < STEPS.length - 1 ? (
            <button type="button" className={btn("primary", "sm")} onClick={next}>
              Continue <ArrowRight className="size-3.5" />
            </button>
          ) : (
            <button
              type="button"
              className={btn("primary", "sm")}
              onClick={() => void submit()}
              disabled={submitting}
            >
              {submitting ? <Loader2 className="size-3.5 animate-spin" /> : <Handshake className="size-3.5" />}
              Send application
            </button>
          )}
        </div>
      </div>
    </Modal>
  );
}
