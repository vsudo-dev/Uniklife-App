"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Check,
  CheckCircle2,
  Globe2,
  Loader2,
  Mail,
  Sparkles,
  User,
} from "@/components/ui/icons";
import { btn } from "@/components/ui/button";
import {
  attachReferralOnSignup,
  type ReferralClaimReason,
  peekRefCode,
  rememberRefCode,
} from "@/lib/referrals";
import {
  COUNTRIES,
  clearDraftLocal,
  emptyOnboardingDraft,
  loadDraftLocal,
  saveDraftLocal,
  type OnboardingDraft,
} from "@/lib/onboarding";
import { toast, updateUserProfile } from "@/lib/store";
import { signUpUser } from "@/lib/supabase/auth";
import {
  sendEmailOtp,
  sendPhoneOtp,
  verifyEmailOtp,
  verifyPhoneOtp,
} from "@/lib/auth-security";
import { supabase } from "@/lib/supabase/client";
import { normalizeUsername, validateUsername } from "@/lib/usernames";
import { cn } from "@/lib/utils";
import { UsernameField } from "@/components/ui/username-field";
import { AuthCard } from "./auth-card";
import { useSignupOpen } from "@/lib/signup-gate";
import {
  ObLabel,
  ObProgress,
  ObStep,
  ObTrustStrip,
  StepNav,
  phaseForStepIndex,
} from "./onboarding-ui";
import { OtpRow } from "./otp-input";

/* Three. Creating an account is the whole job: who you are, how to reach you,
   and proof the address is yours. Everything that used to follow asked a
   business-networking product's questions of people arriving for courses and a
   community. */
const STEPS = ["welcome", "account", "verify"] as const;

type StepId = (typeof STEPS)[number];

function strength(pw: string): { pct: number; label: string; cls: string } {
  let s = 0;
  if (pw.length >= 8) s++;
  if (/[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  return [
    { pct: 8, label: "Too short", cls: "bg-danger" },
    { pct: 30, label: "Weak", cls: "bg-danger" },
    { pct: 55, label: "Okay", cls: "bg-warning" },
    { pct: 80, label: "Good", cls: "bg-success" },
    { pct: 100, label: "Strong", cls: "bg-success" },
  ][s];
}

const COPY: Record<StepId, { title: string; sub: string; eyebrow?: string }> = {
  welcome: {
    eyebrow: "Business community",
    title: "Welcome to Uniklife",
    sub: "India's AI-powered business community — for founders, owners and professionals.",
  },
  account: {
    eyebrow: "Create account",
    title: "Create your account",
    sub: "Username, email and password. You can personalize the rest later.",
  },
  verify: {
    eyebrow: "Verification",
    title: "Verify your contact",
    sub: "Optional OTP — skip and verify later in Settings if you prefer.",
  },
};


/**
 * Create an account: name and username, email and password, then verify.
 *
 * It used to be fifteen steps. Eleven of them personalised a business
 * networking product — role, goals, interests, industry, experience, company
 * details, topics, two recommendation screens and an AI sequence. The product
 * is an LMS and a community now, and those questions bought ranking signal at
 * the price of standing between a person and the thing they came for.
 *
 * There is no "personalize" mode any more, and nothing to resume: the flow is
 * short enough that pausing it has no meaning.
 */
export function SignupCard() {
  const router = useRouter();
  const signupOpen = useSignupOpen();
  const exitToApp = (target: string) => router.push(target);
  const searchParams = useSearchParams();
  const [step, setStep] = useState(0);
  const [draft, setDraft] = useState<OnboardingDraft>(emptyOnboardingDraft);
  const [loading, setLoading] = useState(false);
  const [otpChannel, setOtpChannel] = useState<"email" | "sms">("email");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [handleOk, setHandleOk] = useState(false);
  /** Terms + Privacy consent. Required before an account can be created. */
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const [stepDir, setStepDir] = useState<"forward" | "back">("forward");
  const st = strength(draft.password);
  const refFromUrl = searchParams.get("ref") || searchParams.get("invite");
  const refCode = (refFromUrl || peekRefCode() || "").toUpperCase();
  const afterPayment = searchParams.get("after_payment") === "1";

  useEffect(() => {
    if (refFromUrl) rememberRefCode(refFromUrl);
  }, [refFromUrl]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const saved = loadDraftLocal();
      let nextDraft = emptyOnboardingDraft();
      if (saved) {
        nextDraft = {
          ...nextDraft,
          ...saved,
          password: "",
          handle: saved.handle || "",
          socialLinks: { ...nextDraft.socialLinks, ...saved.socialLinks },
        };
      }

      if (!active) return;
      setDraft(nextDraft);
    })();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    saveDraftLocal(draft);
  }, [draft]);

  function patch(p: Partial<OnboardingDraft>) {
    setDraft((d) => ({ ...d, ...p }));
  }

  function go(n: number) {
    const next = Math.max(0, Math.min(STEPS.length - 1, n));
    setStepDir(n >= step ? "forward" : "back");
    setStep(next);
  }

  function nextAccount() {
    if (!draft.name.trim()) return toast("Enter your full name", "info");
    const handle = normalizeUsername(draft.handle);
    const hv = validateUsername(handle);
    if (!hv.ok) return toast(hv.error || "Choose a valid username", "info");
    if (!handleOk) return toast("Wait for username availability check", "info");
    if (!draft.email.includes("@")) return toast("Enter a valid email address", "info");
    if (draft.password.length < 8) return toast("Password needs 8+ characters", "info");
    if (!acceptedTerms) {
      setConsentError(true);
      return toast("Accept the Terms and Privacy Policy to continue", "info");
    }
    // Phone is optional at signup
    patch({ handle: hv.value });
    go(2);
    setOtpSent(false);
    setOtpCode("");
  }

  async function sendVerify() {
    setLoading(true);
    // Signup is the one flow allowed to reach an address with no account yet —
    // the code goes out before `signUpUser` runs, so it must say so.
    const err =
      otpChannel === "email"
        ? await sendEmailOtp(draft.email.trim(), "signup")
        : await sendPhoneOtp(`${draft.dial}${draft.phone.replace(/\D/g, "")}`, "sms", "signup");
    setLoading(false);
    if (err) return toast(err, "danger");
    setOtpSent(true);
    toast(otpChannel === "email" ? "Code sent to email" : "Code sent to mobile", "success");
  }

  async function finishVerify(opts?: { skipOtp?: boolean }) {
    if (!opts?.skipOtp && otpSent && otpCode.trim().length < 4) {
      return toast("Enter the verification code, or resend", "info");
    }
    if (!acceptedTerms) {
      setConsentError(true);
      go(1);
      return toast("Accept the Terms and Privacy Policy to continue", "info");
    }
    setLoading(true);
    const error = await signUpUser({
      email: draft.email.trim(),
      password: draft.password,
      name: draft.name.trim(),
      handle: normalizeUsername(draft.handle) || undefined,
      phone: draft.phone
        ? `${draft.dial}${draft.phone.replace(/\D/g, "")}`
        : undefined,
      country: draft.country,
      acceptedTerms,
    });
    if (error) {
      setLoading(false);
      if (/already|registered|exists/i.test(error)) {
        toast("That email already has an account — sign in instead", "danger");
      } else toast(error, "danger");
      return;
    }
    if (!opts?.skipOtp && otpCode.trim().length >= 4) {
      if (otpChannel === "email")
        await verifyEmailOtp(draft.email.trim(), otpCode.trim(), "signup");
      else
        await verifyPhoneOtp(
          `${draft.dial}${draft.phone.replace(/\D/g, "")}`,
          otpCode.trim(),
          "signup",
        );
    }
    // Reflects what attribution actually did, rather than assuming it worked —
    // the previous toast claimed "invite applied" unconditionally while the
    // underlying insert was being rejected by RLS on every signup.
    let claim: ReferralClaimReason = "missing_code";
    try {
      const { data } = (await supabase?.auth.getUser()) ?? { data: { user: null } };
      if (data.user?.id) {
        claim = await attachReferralOnSignup(data.user.id);
        const handle = normalizeUsername(draft.handle);
        if (handle) {
          await supabase
            ?.from("profiles")
            .update({ handle, name: draft.name.trim() })
            .eq("id", data.user.id);
          updateUserProfile(
            { handle, name: draft.name.trim(), email: draft.email.trim() },
            { silent: true },
          );
        }
      }
    } catch {
      /* optional */
    }
    setLoading(false);
    /* Straight in. There is nothing left to ask, and the welcome belongs where
       the member can act on it rather than on a twelfth form. */
    clearDraftLocal();
    toast(
      claim === "attributed" || claim === "already_attributed"
        ? `Welcome to Uniklife · invite ${refCode} applied`
        : `Welcome to Uniklife, ${draft.name.split(" ")[0] || "there"} 🎉`,
      "success",
    );
    exitToApp(afterPayment ? "/?welcome_paid=1" : "/?onboarded=1");
  }

  const key = STEPS[step];
  const meta = COPY[key];

  const field = "ub-auth-input";
  const phase = phaseForStepIndex(step);
  /* Three steps, so the bar only earns its place on the middle one. */
  const headerExtra =
    step > 0 && step < STEPS.length - 1 ? (
      <ObProgress step={step} total={STEPS.length} phase={phase} />
    ) : null;

  /* The gate, at the one place every route into signup passes through.
     Hiding the "Create account" links is not enough on its own: the eight
     other entry points, a bookmark and a shared link all land here, and the
     server would otherwise refuse only at the last step — after someone had
     filled the whole wizard in. */
  if (signupOpen === false) return <InvitationOnly />;
  if (signupOpen === null) {
    return (
      <AuthCard title="One moment" sub="Checking whether registration is open">
        <div className="grid min-h-[8rem] place-items-center text-sm text-ink-3">
          <Loader2 className="size-5 animate-spin" />
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={meta.title}
      sub={meta.sub}
      eyebrow={meta.eyebrow}
      headerExtra={headerExtra}
    >
      {/* ── Welcome ─────────────────────────────────────────────── */}
      {key === "welcome" && (
        <ObStep stepKey="welcome" dir={stepDir}>
          <div className="ub-ob-hero-card">
            <div className="flex items-start justify-between gap-3">
              <span className="inline-flex size-11 items-center justify-center rounded-[14px] bg-gradient-to-br from-brand to-ai text-white shadow-glow">
                <Sparkles className="size-5" strokeWidth={2} />
              </span>
              <span className="rounded-full bg-brand/10 px-2.5 py-1 text-[11px] font-semibold text-brand">
                Business only
              </span>
            </div>
            <p className="mt-3.5 text-[15px] font-bold tracking-tight text-ink sm:text-[16px]">
              India&apos;s AI-powered business community
            </p>
            <p className="mt-1.5 text-[13px] leading-relaxed text-ink-2">
              Network, trade, learn and scale — built for founders, owners and operators.
            </p>
            <ul className="mt-3.5 space-y-2">
              {[
                "Founders, suppliers and manufacturers",
                "Verified business profiles and catalogues",
                "AI assistant tuned to your industry",
              ].map((t) => (
                <li key={t} className="flex items-start gap-2 text-[13px] text-ink-2">
                  <span className="mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full bg-success/12 text-success">
                    <Check className="size-2.5" strokeWidth={3} />
                  </span>
                  {t}
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[12px] leading-snug text-ink-3">
              Not for jobs, students, shopping or entertainment.
            </p>
          </div>

          <ObTrustStrip />

          <div className="space-y-2.5 pt-0.5">
            <button
              type="button"
              onClick={() => go(1)}
              className={cn(btn("primary", "lg", "w-full gap-2"), "min-h-11")}
            >
              <Mail className="size-4" />
              Continue with email
            </button>
          </div>

          <p className="text-center text-[13px] text-ink-3">
            Already have an account?{" "}
            <Link href="/login" className="font-semibold text-brand hover:underline">
              Sign in
            </Link>
          </p>
        </ObStep>
      )}

      {/* ── Account (username + email + password required) ──────── */}
      {key === "account" && (
        <ObStep stepKey="account" dir={stepDir} className="space-y-3.5">
          <div>
            <ObLabel icon={User}>Full name</ObLabel>
            <input
              value={draft.name}
              onChange={(e) => patch({ name: e.target.value })}
              autoFocus
              autoComplete="name"
              className={field}
              placeholder="Your full name"
            />
          </div>
          <UsernameField
            kind="profile"
            variant="auth"
            value={draft.handle}
            onChange={(v) => patch({ handle: v })}
            label="Username"
            hint="Letters, numbers and hyphens · used in your public profile link"
            onValidityChange={setHandleOk}
          />
          <div>
            <ObLabel icon={Mail}>Email</ObLabel>
            <input
              value={draft.email}
              onChange={(e) => patch({ email: e.target.value })}
              type="email"
              autoComplete="email"
              className={field}
              placeholder="you@company.com"
            />
          </div>
          <div>
            <ObLabel>Password</ObLabel>
            <input
              value={draft.password}
              onChange={(e) => patch({ password: e.target.value })}
              type="password"
              autoComplete="new-password"
              className={field}
              placeholder="At least 8 characters"
            />
            {draft.password ? (
              <div className="mt-2 flex items-center gap-2">
                <span className="h-1 flex-1 overflow-hidden rounded-full bg-card-2">
                  <span
                    className={cn("block h-full rounded-full transition-all duration-300", st.cls)}
                    style={{ width: `${st.pct}%` }}
                  />
                </span>
                <span className="text-[12px] font-medium text-ink-3">{st.label}</span>
              </div>
            ) : null}
          </div>
          <div>
            <ObLabel optional>Mobile number</ObLabel>
            <div className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-2">
              <select
                value={draft.country}
                onChange={(e) => {
                  const c = COUNTRIES.find((x) => x.code === e.target.value);
                  patch({ country: e.target.value, dial: c?.dial || "+91" });
                }}
                className={cn(field, "ub-auth-dial")}
                aria-label="Country code"
              >
                {COUNTRIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.dial}
                  </option>
                ))}
              </select>
              <input
                value={draft.phone}
                onChange={(e) => patch({ phone: e.target.value.replace(/[^\d ]/g, "") })}
                className={field}
                placeholder="98765 43210"
                inputMode="tel"
                autoComplete="tel-national"
                aria-label="Mobile number"
              />
            </div>
          </div>
          <div>
            <ObLabel icon={Globe2}>Country</ObLabel>
            <select
              value={draft.country}
              onChange={(e) => {
                const c = COUNTRIES.find((x) => x.code === e.target.value);
                patch({ country: e.target.value, dial: c?.dial || draft.dial });
              }}
              className={field}
            >
              {COUNTRIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          {/* Consent gate — an account cannot be created without it. */}
          <label
            className={cn(
              "flex cursor-pointer items-start gap-2.5 rounded-[14px] border p-3 transition",
              consentError
                ? "border-danger/50 bg-danger/5"
                : "border-line bg-card-2/40 hover:border-line-2",
            )}
          >
            <input
              type="checkbox"
              checked={acceptedTerms}
              onChange={(e) => {
                setAcceptedTerms(e.target.checked);
                if (e.target.checked) setConsentError(false);
              }}
              className="mt-0.5 size-4 shrink-0 accent-brand"
              aria-describedby="ub-signup-consent-note"
            />
            <span id="ub-signup-consent-note" className="text-[12px] leading-snug text-ink-2">
              I agree to the{" "}
              <Link
                href="/terms"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-brand underline underline-offset-2"
                onClick={(e) => e.stopPropagation()}
              >
                Terms of Service
              </Link>{" "}
              and the{" "}
              <Link
                href="/privacy"
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-brand underline underline-offset-2"
                onClick={(e) => e.stopPropagation()}
              >
                Privacy Policy
              </Link>
              .
            </span>
          </label>
          {consentError && (
            <p role="alert" className="-mt-1 text-[11.5px] font-semibold text-danger">
              Please accept the Terms of Service and Privacy Policy to continue.
            </p>
          )}
          <StepNav onBack={() => go(0)} onNext={nextAccount} />
        </ObStep>
      )}

      {/* ── Verify ──────────────────────────────────────────────── */}
      {key === "verify" && (
        <ObStep stepKey="verify" dir={stepDir}>
          <div className="flex gap-1.5 rounded-[14px] border border-line bg-card-2/50 p-1">
            {(["email", "sms"] as const).map((ch) => (
              <button
                key={ch}
                type="button"
                className={cn(
                  "ub-ob-chip flex-1 rounded-[10px] py-2.5 text-[12px] font-bold transition",
                  otpChannel === ch
                    ? "bg-card text-ink shadow-soft"
                    : "text-ink-3 hover:text-ink",
                )}
                onClick={() => {
                  setOtpChannel(ch);
                  setOtpSent(false);
                }}
              >
                {ch === "email" ? "Email OTP" : "Mobile OTP"}
              </button>
            ))}
          </div>
          <p className="text-[12px] text-ink-3">
            {otpChannel === "email"
              ? `Code goes to ${draft.email || "your email"}`
              : `Code goes to ${draft.dial} ${draft.phone || "your mobile"}`}
          </p>
          {!otpSent ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => void sendVerify()}
              className={cn(btn("primary", "md", "w-full min-h-11 shadow-glow"))}
            >
              {loading && <Loader2 className="size-4 animate-spin" />}
              Send verification code
            </button>
          ) : (
            <div className="space-y-3">
              <OtpRow onComplete={setOtpCode} />
              <input
                className={field}
                placeholder="Enter 6-digit code"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                inputMode="numeric"
                autoComplete="one-time-code"
              />
              <button
                type="button"
                disabled={loading}
                onClick={() => void finishVerify()}
                className={btn("primary", "md", "w-full min-h-11")}
              >
                {loading ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="size-4" />
                )}
                Verify & continue
              </button>
            </div>
          )}
          <button
            type="button"
            className={btn("soft", "sm", "w-full")}
            disabled={loading}
            onClick={() => void finishVerify({ skipOtp: true })}
          >
            Skip — verify later in Settings
          </button>
          <button type="button" onClick={() => go(1)} className={btn("ghost", "sm", "w-full")}>
            Back
          </button>
        </ObStep>
      )}

    </AuthCard>
  );
}


/**
 * What a closed platform shows instead of the signup wizard.
 *
 * This is the screen people actually reach while registration is off, so it
 * gets the attention rather than the wizard behind it. It answers the two
 * questions somebody in this position has — why can't I sign up, and what do I
 * do instead — and names the two ways in that the server genuinely honours: an
 * emailed code, or Google against an address a staff member has already added.
 *
 * It ends at the sign-in screen rather than a dead end, because most people who
 * land here already have an account and simply took the wrong door.
 */
function InvitationOnly() {
  const steps = [
    { n: 1, text: "Ask your Uniklife contact to add your email address." },
    { n: 2, text: "Come back and sign in with that same address." },
    { n: 3, text: "Use the code we email you, or continue with Google." },
  ];

  return (
    <AuthCard
      title="Invitation only"
      sub="Accounts on Uniklife are created by the team, not signed up for."
      eyebrow="Members only"
    >
      <div className="space-y-5">
        <ol className="space-y-3">
          {steps.map((s) => (
            <li key={s.n} className="flex gap-3">
              <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full bg-brand-soft text-[11px] font-bold text-brand">
                {s.n}
              </span>
              <p className="text-[13.5px] leading-relaxed text-ink-2">{s.text}</p>
            </li>
          ))}
        </ol>

        <Link href="/login" className={cn(btn("primary", "md", "w-full"))}>
          Go to sign in
        </Link>

        <p className="flex items-start gap-1.5 rounded-xl bg-card-2/70 px-3 py-2.5 text-[11.5px] leading-relaxed text-ink-3">
          <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-success" strokeWidth={2.2} />
          Already been added and still cannot get in? Sign in with the exact email your
          contact registered — a different address will not find your account.
        </p>
      </div>
    </AuthCard>
  );
}
