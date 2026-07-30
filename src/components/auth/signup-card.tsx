"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Building2,
  Check,
  CheckCircle2,
  Globe2,
  Link2,
  Loader2,
  Mail,
  MapPin,
  Navigation,
  Sparkles,
  Target,
  User,
  Users,
} from "lucide-react";
import { btn } from "@/components/ui/button";
import {
  attachReferralOnSignup,
  type ReferralClaimReason,
  peekRefCode,
  rememberRefCode,
} from "@/lib/referrals";
import {
  AI_LOAD_STEPS,
  BUSINESS_ROLES,
  COMPANY_SIZES,
  COUNTRIES,
  EXPECTATIONS,
  EXPERIENCE_LEVELS,
  FOLLOW_TOPICS,
  INTEREST_GROUPS,
  LOOKING_FOR,
  MAX_INTERESTS,
  MIN_FOLLOW_TOPICS,
  PRIMARY_INDUSTRIES,
  buildAiBusinessProfile,
  clearOnboardingSkippedLocal,
  clearPersonalizeCursorLocal,
  emptyOnboardingDraft,
  isDetailsComplete,
  isLocationComplete,
  loadDraftLocal,
  loadOnboardingPrefillFromAccount,
  loadRecommendedBusinesses,
  loadRecommendedLeaders,
  markOnboardingDoneLocal,
  markOnboardingSkippedLocal,
  markPersonalizationSkippedCloud,
  mergeDraftPreferringAnswers,
  parseTagList,
  persistOnboardingToCloud,
  PERSONALIZE_START_STEP,
  requestGps,
  resolvePersonalizeResumeStep,
  saveDraftLocal,
  savePersonalizeCursorLocal,
  skipFilledProfileSteps,
  statesForCountry,
  type OnboardingDraft,
  type RecommendBiz,
  type RecommendLeader,
} from "@/lib/onboarding";
import { toast, updateUserProfile, updateUserBusiness } from "@/lib/store";
import { signUpUser } from "@/lib/supabase/auth";
import {
  loadPlatformAuthConfig,
  sendEmailOtp,
  sendPhoneOtp,
  signInWithGoogle,
  verifyEmailOtp,
  verifyPhoneOtp,
} from "@/lib/auth-security";
import { supabase } from "@/lib/supabase/client";
import { normalizeUsername, validateUsername } from "@/lib/usernames";
import { cn } from "@/lib/utils";
import { UsernameField } from "@/components/ui/username-field";
import { GoogleMark } from "./google-mark";
import { AuthCard } from "./auth-card";
import {
  ChipSelect,
  ObLabel,
  ObProgress,
  ObStep,
  ObTrustStrip,
  SelectRow,
  StepNav,
  phaseForStepIndex,
  personalizePhaseForStepIndex,
  type PersonalizeStepMeta,
} from "./onboarding-ui";
import { OtpRow } from "./otp-input";

const STEPS = [
  "welcome",
  "account",
  "verify",
  "role",
  "goals",
  "interests",
  "industry",
  "location",
  "experience",
  "details",
  "expectations",
  "topics",
  "businesses",
  "leaders",
  "ai",
] as const;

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
    title: "Welcome to Unikbiz",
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
  role: {
    eyebrow: "Personalization",
    title: "Your business role",
    sub: "Select one — shapes how Unikbiz introduces you.",
  },
  goals: {
    eyebrow: "Goals",
    title: "What are you looking for?",
    sub: "Multi-select. Powers feed, marketplace and AI from day one.",
  },
  interests: {
    eyebrow: "Interests",
    title: "Business interests",
    sub: `Up to ${MAX_INTERESTS}. Sales, Management, Technology & Industries.`,
  },
  industry: {
    eyebrow: "Industry",
    title: "Primary industry",
    sub: "Choose one. Filters communities, events and recommendations.",
  },
  location: {
    eyebrow: "Location",
    title: "Business location",
    sub: "Country & state required. City optional. GPS for nearby discovery.",
  },
  experience: {
    eyebrow: "Experience",
    title: "Business experience",
    sub: "How long have you been building?",
  },
  details: {
    eyebrow: "Business",
    title: "Business details",
    sub: "Name, products, services and size for your public presence.",
  },
  expectations: {
    eyebrow: "Expectations",
    title: "What do you expect from Unikbiz?",
    sub: "Multi-select — trains recommendations and AI guidance.",
  },
  topics: {
    eyebrow: "Topics",
    title: "Follow business topics",
    sub: `Follow at least ${MIN_FOLLOW_TOPICS} topics for a sharper feed.`,
  },
  businesses: {
    eyebrow: "Network",
    title: "Follow businesses",
    sub: "Verified, local and industry leaders — skip if none yet.",
  },
  leaders: {
    eyebrow: "Leaders",
    title: "Follow business leaders",
    sub: "Founders, CEOs, mentors, investors and experts.",
  },
  ai: {
    eyebrow: "Almost ready",
    title: "Personalizing Unikbiz",
    sub: "Feed · Marketplace · Communities · Events · Learning · AI",
  },
};

/** First personalization step index (role). Account = 0–2. */
const PERSONALIZE_START = PERSONALIZE_START_STEP;
/** Default copy for per-step skip (not “leave entire wizard”). */
const SKIP_STEP_LABEL = "Skip this step";

export function SignupCard({
  mode = "signup",
  embedded = false,
  onDone,
  onStepMeta,
}: {
  /** signup = full wizard; personalize = already signed in (post-payment / resume). */
  mode?: "signup" | "personalize";
  /** Rendered inside an in-app sheet (no page chrome, no navigation on finish). */
  embedded?: boolean;
  /** Called when personalization finishes or is skipped in embedded mode. */
  onDone?: () => void;
  /** Live progress for the sticky sheet hero (embedded personalize). */
  onStepMeta?: (meta: PersonalizeStepMeta) => void;
}) {
  const router = useRouter();
  /** Leave the wizard. Embedded (in-app sheet) → close it and refresh state in
      place; standalone → navigate. Either way we never bounce through /login. */
  const exitToApp = (target: string) => {
    if (embedded && onDone) {
      onDone();
      // Reflect the just-completed state without a full navigation.
      try {
        const q = target.split("?")[1];
        if (q && typeof window !== "undefined") {
          window.history.replaceState(null, "", `/home?${q}`);
        }
      } catch {
        /* ignore */
      }
      return;
    }
    router.push(target);
  };
  const searchParams = useSearchParams();
  const [step, setStep] = useState(() =>
    mode === "personalize" ? resolvePersonalizeResumeStep(loadDraftLocal()) : 0,
  );
  const [draft, setDraft] = useState<OnboardingDraft>(emptyOnboardingDraft);
  const [loading, setLoading] = useState(false);
  const [otpChannel, setOtpChannel] = useState<"email" | "sms">("email");
  const [otpSent, setOtpSent] = useState(false);
  const [otpCode, setOtpCode] = useState("");
  const [googleOn, setGoogleOn] = useState(true);
  const [aiStep, setAiStep] = useState(0);
  const [productsRaw, setProductsRaw] = useState("");
  const [servicesRaw, setServicesRaw] = useState("");
  const [bizList, setBizList] = useState<RecommendBiz[]>([]);
  const [leaderList, setLeaderList] = useState<RecommendLeader[]>([]);
  const [recLoading, setRecLoading] = useState(false);
  const [handleOk, setHandleOk] = useState(false);
  /** Terms + Privacy consent. Required before an account can be created. */
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [consentError, setConsentError] = useState(false);
  const [stepDir, setStepDir] = useState<"forward" | "back">("forward");
  const [hydrated, setHydrated] = useState(mode !== "personalize");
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

      // Pull profile + business profile so location / company are not re-asked.
      if (mode === "personalize") {
        const prefill = await loadOnboardingPrefillFromAccount();
        if (!active) return;
        nextDraft = mergeDraftPreferringAnswers(nextDraft, prefill);
      }

      if (!active) return;
      setDraft(nextDraft);
      if (nextDraft.products?.length) setProductsRaw(nextDraft.products.join(", "));
      if (nextDraft.services?.length) setServicesRaw(nextDraft.services.join(", "));

      // Resume at saved cursor, skipping location/details when already on account.
      if (mode === "personalize") {
        const resumeAt = resolvePersonalizeResumeStep(nextDraft);
        setStep(resumeAt);
        savePersonalizeCursorLocal(resumeAt);
      }
      setHydrated(true);
    })();

    void loadPlatformAuthConfig().then((c) => {
      if (active) setGoogleOn(c.googleOAuth);
    });

    // Auth metadata fallback (email / name / handle)
    if (mode === "personalize" && supabase) {
      void supabase.auth.getUser().then(({ data }) => {
        const u = data.user;
        if (!u || !active) return;
        setDraft((d) => ({
          ...d,
          email: d.email || u.email || "",
          name: d.name || String(u.user_metadata?.name || ""),
          handle:
            d.handle ||
            normalizeUsername(String(u.user_metadata?.handle || "")) ||
            "",
        }));
      });
    }

    return () => {
      active = false;
    };
  }, [mode]);

  useEffect(() => {
    saveDraftLocal(draft);
  }, [draft]);

  // Persist cursor whenever the user is inside personalization steps.
  useEffect(() => {
    if (!hydrated) return;
    if (mode === "personalize" || step >= PERSONALIZE_START) {
      if (step >= PERSONALIZE_START && step < STEPS.length) {
        savePersonalizeCursorLocal(step);
      }
    }
  }, [step, mode, hydrated]);

  useEffect(() => {
    if (step !== 12 && step !== 13) return;
    let active = true;
    setRecLoading(true);
    void (async () => {
      if (step === 12) {
        const list = await loadRecommendedBusinesses({
          industry: draft.industry,
          city: draft.city,
          state: draft.state,
        });
        if (active) setBizList(list);
      } else {
        const list = await loadRecommendedLeaders({
          industry: draft.industry,
          city: draft.city,
        });
        if (active) setLeaderList(list);
      }
      if (active) setRecLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [step, draft.industry, draft.city, draft.state]);

  function patch(p: Partial<OnboardingDraft>) {
    setDraft((d) => ({ ...d, ...p }));
  }

  function go(n: number) {
    const dir = n >= step ? "forward" : "back";
    let next = Math.max(0, Math.min(STEPS.length - 1, n));
    // Never re-ask location / company details when profile already has them.
    if (next >= PERSONALIZE_START) {
      next = skipFilledProfileSteps(next, draft, dir === "forward" ? "forward" : "back");
    }
    setStepDir(dir);
    setStep(next);
    // Keep resume point in sync while moving through personalization.
    if (next >= PERSONALIZE_START) savePersonalizeCursorLocal(next);
  }

  /** Advance past the current personalize step only — answers kept, next section opens. */
  function skipThisStep(nextStep: number) {
    go(nextStep);
  }

  /**
   * Close the sheet / leave app without finishing. Progress (answers + step) stays
   * so the next open continues from the same place — not from zero.
   */
  function pausePersonalization() {
    if (step >= PERSONALIZE_START) savePersonalizeCursorLocal(step);
    else savePersonalizeCursorLocal(PERSONALIZE_START);
    saveDraftLocal(draft);
    markOnboardingSkippedLocal();
    void supabase?.auth.getUser().then(({ data }) => {
      const uid = data.user?.id;
      if (uid) void markPersonalizationSkippedCloud(uid);
    });
    toast("Progress saved — continue where you left off anytime", "success");
    exitToApp(afterPayment ? "/home?welcome_paid=1" : "/home?skip_personalize=1");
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
    toast(
      claim === "attributed" || claim === "already_attributed"
        ? `Account created · invite ${refCode} applied`
        : "Account created — personalize now or skip all steps",
      "success",
    );
    go(PERSONALIZE_START);
  }

  async function runAiAndFinish() {
    const ai = buildAiBusinessProfile(draft);
    patch({ headline: ai.headline, about: ai.about });
    setAiStep(0);
    for (let i = 0; i < AI_LOAD_STEPS.length; i++) {
      setAiStep(i);
      await new Promise((r) => setTimeout(r, 520));
    }
    setLoading(true);
    const { data } = (await supabase?.auth.getUser()) ?? { data: { user: null } };
    const uid = data.user?.id;
    if (uid) {
      const res = await persistOnboardingToCloud(uid, {
        ...draft,
        products: parseTagList(productsRaw),
        services: parseTagList(servicesRaw),
        headline: ai.headline,
        about: ai.about,
      });
      if (!res.ok) toast(res.error || "Saved locally — cloud sync later", "info");
    }
    const place = [draft.city.trim(), draft.state.trim()].filter(Boolean).join(", ");
    updateUserProfile(
      {
        name: draft.name.trim(),
        role: draft.role,
        company: draft.company.trim(),
        city: place || draft.city.trim(),
        headline: ai.headline,
        about: ai.about,
        phone: `${draft.dial}${draft.phone.replace(/\D/g, "")}`,
        email: draft.email.trim(),
        website: draft.website.trim(),
        skills: ai.skills,
      },
      { silent: true },
    );
    updateUserBusiness(
      {
        name: draft.company.trim(),
        category: draft.industry,
        city: place || draft.state.trim(),
        blurb: ai.blurb,
        website: draft.website.trim(),
        phone: `${draft.dial}${draft.phone.replace(/\D/g, "")}`,
        email: draft.email.trim(),
      },
      { silent: true },
    );
    setLoading(false);
    markOnboardingDoneLocal();
    clearOnboardingSkippedLocal();
    clearPersonalizeCursorLocal();
    toast(`Welcome to Unikbiz, ${draft.name.split(" ")[0] || "there"} 🎉`, "success");
    exitToApp("/home?onboarded=1");
  }

  const key = STEPS[step];
  const isPersonalizeFlow = mode === "personalize";
  const localTotal = STEPS.length - PERSONALIZE_START;
  const localStep = Math.max(0, step - PERSONALIZE_START);
  const personalizePhase = personalizePhaseForStepIndex(step);
  const denom = Math.max(1, localTotal - 1);
  const personalizePct = Math.round((Math.min(localStep, denom) / denom) * 100);

  // Standalone personalize page keeps a warm intro on role; the in-app sheet
  // already owns that story in the sticky hero — use normal step copy instead.
  const meta =
    isPersonalizeFlow && key === "role" && !embedded
      ? {
          eyebrow: afterPayment ? "You're subscribed" : "Personalize",
          title: afterPayment
            ? "Customize your Unikbiz experience"
            : "Finish personalizing Unikbiz",
          sub: afterPayment
            ? "Payment is done — set role, goals and interests so the feed and AI match your business."
            : "A few quick steps. You can skip and return anytime.",
        }
      : COPY[key];
  const field = "ub-auth-input";
  const personalizing = step >= PERSONALIZE_START && key !== "ai";
  const phase = phaseForStepIndex(step);

  // Push live step meta to the sticky sheet hero (embedded personalize only).
  useEffect(() => {
    if (!isPersonalizeFlow || !onStepMeta) return;
    onStepMeta({
      step,
      localStep,
      localTotal,
      displayStep: Math.min(localStep + 1, localTotal),
      pct: personalizePct,
      phase: personalizePhase,
      title: meta.title,
      sub: meta.sub,
      eyebrow: meta.eyebrow,
    });
  }, [
    isPersonalizeFlow,
    onStepMeta,
    step,
    localStep,
    localTotal,
    personalizePct,
    personalizePhase,
    meta.title,
    meta.sub,
    meta.eyebrow,
  ]);

  // Sheet hero owns progress when embedded; standalone signup keeps inline bar.
  // "Save & continue later" pauses at the current step (resume next open).
  const headerExtra =
    embedded && isPersonalizeFlow
      ? personalizing
        ? (
            <div className="flex justify-end">
              <button
                type="button"
                disabled={loading}
                onClick={() => pausePersonalization()}
                className="ub-ob-skip"
              >
                Save & continue later
              </button>
            </div>
          )
        : null
      : step > 0 && step < STEPS.length - 1
        ? (
            <div className="space-y-2">
              <ObProgress step={step} total={STEPS.length} phase={phase} />
              {personalizing ? (
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => pausePersonalization()}
                    className="ub-ob-skip"
                  >
                    Save & continue later
                  </button>
                </div>
              ) : null}
            </div>
          )
        : null;

  return (
    <AuthCard
      title={meta.title}
      sub={meta.sub}
      eyebrow={embedded && isPersonalizeFlow ? undefined : meta.eyebrow}
      headerExtra={headerExtra}
      embedded={embedded}
    >
      {/* ── Welcome ─────────────────────────────────────────────── */}
      {key === "welcome" && mode === "signup" && (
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
                "B2B marketplace with RFQs and trusted trade",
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

            {googleOn && (
              <button
                type="button"
                className={cn(btn("outline", "md", "w-full gap-2"), "min-h-11")}
                onClick={() => {
                  void signInWithGoogle(
                    `${typeof window !== "undefined" ? window.location.origin : ""}/onboarding`,
                  ).then((err) => err && toast(err, "danger"));
                }}
              >
                <GoogleMark />
                Continue with Google
              </button>
            )}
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
      {key === "account" && mode === "signup" && (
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

      {/* ── Role ────────────────────────────────────────────────── */}
      {key === "role" && (
        <ObStep stepKey="role" dir={stepDir}>
          <ChipSelect
            options={BUSINESS_ROLES}
            selected={draft.role ? [draft.role] : []}
            onToggle={(v) => patch({ role: draft.role === v ? "" : v })}
          />
          <StepNav
            onBack={mode === "personalize" ? undefined : () => go(2)}
            onSkip={() => skipThisStep(4)}
            skipLabel={SKIP_STEP_LABEL}
            onNext={() => {
              if (!draft.role) return toast("Select your business role", "info");
              go(4);
            }}
          />
        </ObStep>
      )}

      {/* ── Goals ───────────────────────────────────────────────── */}
      {key === "goals" && (
        <ObStep stepKey="goals" dir={stepDir}>
          <p className="text-[11px] font-semibold text-ink-3">
            {draft.lookingFor.length} selected · multi-select
          </p>
          <ChipSelect
            options={LOOKING_FOR}
            selected={draft.lookingFor}
            multi
            onToggle={(v) => {
              const s = new Set(draft.lookingFor);
              s.has(v) ? s.delete(v) : s.add(v);
              patch({ lookingFor: [...s] });
            }}
          />
          <StepNav
            onBack={() => go(3)}
            onSkip={() => skipThisStep(5)}
            skipLabel={SKIP_STEP_LABEL}
            onNext={() => {
              if (!draft.lookingFor.length) return toast("Pick at least one goal", "info");
              go(5);
            }}
          />
        </ObStep>
      )}

      {/* ── Interests ───────────────────────────────────────────── */}
      {key === "interests" && (
        <ObStep stepKey="interests" dir={stepDir}>
          <p className="text-[11px] font-bold tabular-nums text-ink-3">
            <span className="text-brand">{draft.interests.length}</span>/{MAX_INTERESTS}
          </p>
          <div className="max-h-[min(42dvh,380px)] space-y-5 overflow-y-auto pr-1 scrollbar-thin">
            {INTEREST_GROUPS.map((g, gi) => (
              <div
                key={g.id}
                className="ub-ob-ai-line"
                style={{ animationDelay: `${gi * 0.04}s` }}
              >
                <p className="mb-2.5 text-[10px] font-bold tracking-[0.1em] text-ink-3 uppercase">
                  {g.title}
                </p>
                <ChipSelect
                  options={g.items}
                  selected={draft.interests}
                  multi
                  max={MAX_INTERESTS}
                  onToggle={(v) => {
                    const s = new Set(draft.interests);
                    if (s.has(v)) s.delete(v);
                    else {
                      if (s.size >= MAX_INTERESTS)
                        return toast(`Up to ${MAX_INTERESTS} interests`, "info");
                      s.add(v);
                    }
                    patch({ interests: [...s] });
                  }}
                />
              </div>
            ))}
          </div>
          <StepNav
            onBack={() => go(4)}
            onSkip={() => skipThisStep(6)}
            skipLabel={SKIP_STEP_LABEL}
            onNext={() => {
              if (!draft.interests.length) return toast("Select at least one interest", "info");
              go(6);
            }}
          />
        </ObStep>
      )}

      {/* ── Industry ────────────────────────────────────────────── */}
      {key === "industry" && (
        <ObStep stepKey="industry" dir={stepDir}>
          <ChipSelect
            options={PRIMARY_INDUSTRIES}
            selected={draft.industry ? [draft.industry] : []}
            onToggle={(v) => patch({ industry: draft.industry === v ? "" : v })}
          />
          <StepNav
            onBack={() => go(5)}
            onNext={() => {
              if (!draft.industry) return toast("Choose your primary industry", "info");
              go(7);
            }}
            onSkip={() => skipThisStep(7)}
            skipLabel={SKIP_STEP_LABEL}
          />
        </ObStep>
      )}

      {/* ── Location ────────────────────────────────────────────── */}
      {key === "location" && (
        <ObStep stepKey="location" dir={stepDir} className="space-y-3.5">
          {isLocationComplete(draft) ? (
            <p className="rounded-[12px] border border-brand/20 bg-brand/[0.06] px-3 py-2 text-[12px] font-medium text-ink-2">
              Using location from your profile
              {draft.city || draft.state
                ? ` · ${[draft.city, draft.state].filter(Boolean).join(", ")}`
                : ""}
              . You can edit below or continue.
            </p>
          ) : null}
          <div>
            <ObLabel icon={Globe2}>Country</ObLabel>
            <select
              value={draft.country}
              onChange={(e) => {
                const c = COUNTRIES.find((x) => x.code === e.target.value);
                const states = statesForCountry(e.target.value);
                patch({
                  country: e.target.value,
                  dial: c?.dial || draft.dial,
                  state: states.includes(draft.state) ? draft.state : "",
                });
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
          <div>
            <ObLabel icon={MapPin}>State</ObLabel>
            <select
              value={draft.state}
              onChange={(e) => patch({ state: e.target.value })}
              className={field}
            >
              <option value="">Select state</option>
              {statesForCountry(draft.country).map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div>
            <ObLabel icon={Target} optional>
              City
            </ObLabel>
            <input
              value={draft.city}
              onChange={(e) => patch({ city: e.target.value })}
              className={field}
              placeholder="City or town"
            />
          </div>
          <button
            type="button"
            className={cn(
              "ub-ob-chip flex w-full items-center justify-center gap-2 rounded-[14px] border px-3 py-3 text-[13px] font-semibold transition",
              draft.gpsEnabled
                ? "border-brand/30 bg-brand/10 text-brand"
                : "border-line bg-card text-ink-2 hover:bg-card-2",
            )}
            onClick={() => {
              void requestGps().then((r) => {
                if (!r.ok) return toast(r.error || "Could not get location", "danger");
                patch({ gpsEnabled: true, lat: r.lat ?? null, lng: r.lng ?? null });
                toast("GPS on for nearby recommendations", "success");
              });
            }}
          >
            <Navigation className="size-4" />
            {draft.gpsEnabled
              ? `GPS on · ${draft.lat?.toFixed(3)}, ${draft.lng?.toFixed(3)}`
              : "Allow GPS location"}
          </button>
          <div className="rounded-[12px] border border-line bg-card-2/40 px-3 py-2.5">
            <p className="text-[10px] font-bold tracking-wide text-ink-3 uppercase">Used for</p>
            <p className="mt-1 text-[11.5px] leading-snug text-ink-2">
              Nearby businesses · Local marketplace · City communities · Events · Local
              recommendations
            </p>
          </div>
          <StepNav
            onBack={() => go(6)}
            onNext={() => {
              if (!draft.state?.trim() && !draft.city?.trim()) {
                return toast("Select state or city", "info");
              }
              go(8);
            }}
            onSkip={() => skipThisStep(8)}
            skipLabel={SKIP_STEP_LABEL}
          />
        </ObStep>
      )}

      {/* ── Experience ──────────────────────────────────────────── */}
      {key === "experience" && (
        <ObStep stepKey="experience" dir={stepDir}>
          <ChipSelect
            options={EXPERIENCE_LEVELS}
            selected={draft.experience ? [draft.experience] : []}
            onToggle={(v) => patch({ experience: draft.experience === v ? "" : v })}
          />
          <StepNav
            onBack={() => go(7)}
            onNext={() => {
              if (!draft.experience) return toast("Select experience level", "info");
              go(9);
            }}
            onSkip={() => skipThisStep(9)}
            skipLabel={SKIP_STEP_LABEL}
          />
        </ObStep>
      )}

      {/* ── Business details ────────────────────────────────────── */}
      {key === "details" && (
        <ObStep stepKey="details" dir={stepDir} className="max-h-[min(52dvh,440px)] space-y-3.5 overflow-y-auto pr-0.5 scrollbar-thin">
          {isDetailsComplete(draft) ? (
            <p className="rounded-[12px] border border-brand/20 bg-brand/[0.06] px-3 py-2 text-[12px] font-medium text-ink-2">
              Using company details from your business profile
              {draft.company ? ` · ${draft.company}` : ""}. Edit only if something changed.
            </p>
          ) : null}
          <div>
            <ObLabel icon={Building2}>Business name</ObLabel>
            <input
              value={draft.company}
              onChange={(e) => patch({ company: e.target.value })}
              className={field}
              placeholder="e.g. Mehta Precision Works"
            />
          </div>
          <div>
            <ObLabel>Business category</ObLabel>
            <input
              value={draft.businessCategories[0] || draft.industry}
              onChange={(e) =>
                patch({ businessCategories: e.target.value ? [e.target.value] : [] })
              }
              className={field}
              placeholder={draft.industry || "e.g. Precision components"}
            />
          </div>
          <div>
            <ObLabel optional>Products you sell</ObLabel>
            <textarea
              value={productsRaw}
              onChange={(e) => setProductsRaw(e.target.value)}
              rows={3}
              className={field}
              placeholder="Brass inserts, LED drivers, cotton yarn…"
            />
          </div>
          <div>
            <ObLabel optional>Services you offer</ObLabel>
            <textarea
              value={servicesRaw}
              onChange={(e) => setServicesRaw(e.target.value)}
              rows={3}
              className={field}
              placeholder="CNC machining, logistics, GST consulting…"
            />
          </div>
          <div>
            <ObLabel>Company size</ObLabel>
            <ChipSelect
              options={COMPANY_SIZES}
              selected={draft.companySize ? [draft.companySize] : []}
              onToggle={(v) => patch({ companySize: draft.companySize === v ? "" : v })}
            />
          </div>
          <div>
            <ObLabel icon={Link2} optional>
              Website
            </ObLabel>
            <input
              value={draft.website}
              onChange={(e) => patch({ website: e.target.value })}
              className={field}
              placeholder="https://yourcompany.com"
              inputMode="url"
            />
          </div>
          <div>
            <ObLabel optional>Social links</ObLabel>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(
                [
                  ["linkedin", "linkedin.com/company/…"],
                  ["instagram", "instagram.com/…"],
                  ["x", "x.com/…"],
                  ["youtube", "youtube.com/@…"],
                ] as const
              ).map(([k, ph]) => (
                <input
                  key={k}
                  value={draft.socialLinks[k] || ""}
                  onChange={(e) =>
                    patch({ socialLinks: { ...draft.socialLinks, [k]: e.target.value } })
                  }
                  className={field}
                  placeholder={ph}
                />
              ))}
            </div>
          </div>
          <StepNav
            onBack={() => go(8)}
            onNext={() => {
              if (!draft.company.trim()) return toast("Business name required", "info");
              patch({
                products: parseTagList(productsRaw),
                services: parseTagList(servicesRaw),
              });
              go(10);
            }}
            onSkip={() => {
              patch({
                products: parseTagList(productsRaw),
                services: parseTagList(servicesRaw),
              });
              skipThisStep(10);
            }}
            skipLabel={SKIP_STEP_LABEL}
          />
        </ObStep>
      )}

      {/* ── Expectations ────────────────────────────────────────── */}
      {key === "expectations" && (
        <ObStep stepKey="expectations" dir={stepDir}>
          <ChipSelect
            options={EXPECTATIONS}
            selected={draft.expectations}
            multi
            onToggle={(v) => {
              const s = new Set(draft.expectations);
              s.has(v) ? s.delete(v) : s.add(v);
              patch({ expectations: [...s] });
            }}
          />
          <StepNav
            onBack={() => go(9)}
            onNext={() => {
              if (!draft.expectations.length)
                return toast("Select at least one expectation", "info");
              go(11);
            }}
            onSkip={() => skipThisStep(11)}
            skipLabel={SKIP_STEP_LABEL}
          />
        </ObStep>
      )}

      {/* ── Topics ──────────────────────────────────────────────── */}
      {key === "topics" && (
        <ObStep stepKey="topics" dir={stepDir}>
          <ChipSelect
            options={FOLLOW_TOPICS}
            selected={draft.followedTopics}
            multi
            minHint={MIN_FOLLOW_TOPICS}
            onToggle={(v) => {
              const s = new Set(draft.followedTopics);
              s.has(v) ? s.delete(v) : s.add(v);
              patch({ followedTopics: [...s] });
            }}
          />
          <StepNav
            onBack={() => go(10)}
            onNext={() => {
              if (draft.followedTopics.length < MIN_FOLLOW_TOPICS) {
                return toast(`Follow at least ${MIN_FOLLOW_TOPICS} topics`, "info");
              }
              go(12);
            }}
            onSkip={() => skipThisStep(12)}
            skipLabel={SKIP_STEP_LABEL}
          />
        </ObStep>
      )}

      {/* ── Businesses ──────────────────────────────────────────── */}
      {key === "businesses" && (
        <ObStep stepKey="businesses" dir={stepDir}>
          <p className="text-[11px] font-semibold text-ink-3">
            {draft.followedBusinesses.length} selected
          </p>
          {recLoading ? (
            <div className="flex justify-center py-10 text-ink-3">
              <Loader2 className="size-6 animate-spin text-brand" />
            </div>
          ) : bizList.length === 0 ? (
            <p className="rounded-[16px] border border-dashed border-line px-4 py-8 text-center text-[12.5px] leading-relaxed text-ink-3">
              No public businesses yet. Discover them after you join.
            </p>
          ) : (
            <ul className="max-h-[min(38dvh,320px)] space-y-2 overflow-y-auto scrollbar-thin">
              {bizList.map((b) => (
                <li key={b.id}>
                  <SelectRow
                    selected={draft.followedBusinesses.includes(b.id)}
                    title={b.name}
                    sub={[b.category, b.city].filter(Boolean).join(" · ")}
                    tag={b.tag}
                    icon={Building2}
                    onClick={() => {
                      const s = new Set(draft.followedBusinesses);
                      s.has(b.id) ? s.delete(b.id) : s.add(b.id);
                      patch({ followedBusinesses: [...s] });
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
          <StepNav
            onBack={() => go(11)}
            onSkip={() => skipThisStep(13)}
            skipLabel={SKIP_STEP_LABEL}
            onNext={() => go(13)}
          />
        </ObStep>
      )}

      {/* ── Leaders ─────────────────────────────────────────────── */}
      {key === "leaders" && (
        <ObStep stepKey="leaders" dir={stepDir}>
          <p className="text-[11px] font-semibold text-ink-3">
            {draft.followedLeaders.length} selected
          </p>
          {recLoading ? (
            <div className="flex justify-center py-10 text-ink-3">
              <Loader2 className="size-6 animate-spin text-brand" />
            </div>
          ) : leaderList.length === 0 ? (
            <p className="rounded-[16px] border border-dashed border-line px-4 py-8 text-center text-[12.5px] leading-relaxed text-ink-3">
              No leaders to recommend yet. Grow your network after you join.
            </p>
          ) : (
            <ul className="max-h-[min(38dvh,320px)] space-y-2 overflow-y-auto scrollbar-thin">
              {leaderList.map((l) => (
                <li key={l.id}>
                  <SelectRow
                    selected={draft.followedLeaders.includes(l.id)}
                    title={l.name}
                    sub={[l.role, l.company].filter(Boolean).join(" · ")}
                    tag={l.tag}
                    icon={Users}
                    onClick={() => {
                      const s = new Set(draft.followedLeaders);
                      s.has(l.id) ? s.delete(l.id) : s.add(l.id);
                      patch({ followedLeaders: [...s] });
                    }}
                  />
                </li>
              ))}
            </ul>
          )}
          <StepNav
            onBack={() => go(12)}
            nextLabel="Personalize"
            onNext={() => {
              const ai = buildAiBusinessProfile({
                ...draft,
                products: parseTagList(productsRaw),
                services: parseTagList(servicesRaw),
              });
              patch({
                products: parseTagList(productsRaw),
                services: parseTagList(servicesRaw),
                headline: ai.headline,
                about: ai.about,
              });
              go(14);
              void runAiAndFinish();
            }}
            onSkip={() => {
              // Skip network leaders → still finish personalization with what we have.
              const ai = buildAiBusinessProfile({
                ...draft,
                products: parseTagList(productsRaw),
                services: parseTagList(servicesRaw),
              });
              patch({
                products: parseTagList(productsRaw),
                services: parseTagList(servicesRaw),
                headline: ai.headline,
                about: ai.about,
              });
              go(14);
              void runAiAndFinish();
            }}
            skipLabel="Skip & finish"
          />
        </ObStep>
      )}

      {/* ── AI ──────────────────────────────────────────────────── */}
      {key === "ai" && (
        <ObStep stepKey="ai" dir={stepDir} className="space-y-6 py-1">
          <div className="flex justify-center">
            <span className="ub-ob-float relative flex size-16 items-center justify-center rounded-[20px] bg-gradient-to-br from-brand via-brand to-ai text-white shadow-glow">
              <Sparkles className="size-7" />
              <span className="absolute -inset-1 -z-10 rounded-[22px] bg-brand/20 blur-md" />
            </span>
          </div>
          <ul className="space-y-1">
            {AI_LOAD_STEPS.map((label, i) => {
              const done = i < aiStep;
              const active = i === aiStep;
              return (
                <li
                  key={label}
                  className={cn(
                    "ub-ob-ai-line flex items-center gap-3 rounded-[12px] px-3 py-2.5 text-[13px] transition",
                    done || active ? "bg-card-2/60 font-semibold text-ink" : "text-ink-3",
                  )}
                  style={{ animationDelay: `${i * 0.03}s` }}
                >
                  {done ? (
                    <CheckCircle2 className="size-4 shrink-0 text-success" />
                  ) : active ? (
                    <Loader2 className="size-4 shrink-0 animate-spin text-brand" />
                  ) : (
                    <span className="size-4 shrink-0 rounded-full border border-line" />
                  )}
                  {label}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap justify-center gap-1.5">
            {["Feed", "Marketplace", "Communities", "Events", "Learning", "AI"].map((t) => (
              <span
                key={t}
                className="rounded-full border border-line bg-card px-2.5 py-1 text-[10px] font-semibold text-ink-3"
              >
                {t}
              </span>
            ))}
          </div>
        </ObStep>
      )}
    </AuthCard>
  );
}
