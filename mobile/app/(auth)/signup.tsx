/**
 * Uniklife mobile signup — animated, step-by-step (web onboarding parity).
 *
 *   Mandatory:  Account (name · username · email · password) → Verify (email OTP)
 *   Skippable:  role → goals → interests → industry → location → experience →
 *               business → expectations → topics → animated finish
 *
 * OTP-first: verifying the email mints a session (SessionProvider signs in),
 * so every personalization step can write straight to the profile. A persistent
 * "Skip all" jumps to the finish once the mandatory details are done.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import {
  ChevronLeft,
  Gift,
  CheckCircle2,
  XCircle,
  Link2,
  CheckSquare,
  Square,
  Circle,
} from "@/components/ui/app-icon";
import { Link, router, useLocalSearchParams } from "expo-router";
import { backOr } from "@/lib/navigation";
import { useBackIntercept } from "@/providers/back-provider";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  FadeIn,
  FadeInDown,
  SlideInLeft,
  SlideInRight,
  SlideOutLeft,
  SlideOutRight,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { AuthField } from "@/components/auth-field";
import { GoogleMark } from "@/components/google-mark";
import { isGoogleEnabled, signInWithGoogle } from "@/lib/google-auth";
import { AuthActionButton } from "@/components/auth-action-button";
import { Chips } from "@/components/onboarding/chips";
import {
  AI_LOAD_STEPS,
  BUSINESS_ROLES,
  COMPANY_SIZES,
  EXPECTATIONS,
  EXPERIENCE_LEVELS,
  FOLLOW_TOPICS,
  INTEREST_GROUPS,
  LOOKING_FOR,
  MAX_INTERESTS,
  MIN_FOLLOW_TOPICS,
  PRIMARY_INDUSTRIES,
  COUNTRIES,
  emptyDraft,
  isUsernameAvailable,
  persistOnboarding,
  slugifyHandle,
  statesForCountry,
  validateUsername,
  type OnboardingDraft,
} from "@/lib/onboarding";
import { sendEmailOtp, verifyEmailOtp } from "@/lib/auth-otp";
import { claimReferral, peekRefCode, rememberRefCode } from "@/lib/referrals";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/providers/session-provider";
import { haptic } from "@/lib/haptics";
import { toastError, toastInfo, toastWarn } from "@/lib/feedback";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

const STEPS = [
  "account", "verify", "role", "goals", "interests", "industry",
  "location", "experience", "business", "expectations", "topics", "finish",
] as const;
type StepId = (typeof STEPS)[number];
const idx = (id: StepId) => STEPS.indexOf(id);
const FINISH = STEPS.length - 1;
const FIRST_PERSONALIZE = idx("role");

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Signup() {
  const { colors } = useTheme();
  const s = useStyles();
  /** Offer Google unless an admin has switched the provider off. */
  const [googleOn, setGoogleOn] = useState(true);
  const insets = useSafeAreaInsets();
  const { patchMe, refreshMe } = useSession();

  // An invite deep link lands on /i/<code>, which parks the code before sending
  // the visitor here; arriving with ?ref= directly (or ?invite=) is also honoured.
  // Web reads the same two params.
  const { ref: refParam, invite: inviteParam } = useLocalSearchParams<{
    ref?: string;
    invite?: string;
  }>();
  useEffect(() => {
    const incoming = String(refParam ?? inviteParam ?? "").trim();
    if (incoming) rememberRefCode(incoming);
  }, [refParam, inviteParam]);
  const refCode = String(refParam ?? inviteParam ?? "").toUpperCase() || peekRefCode() || "";

  const [step, setStep] = useState(0);
  const dirRef = useRef(1);

  // Account
  const [name, setName] = useState("");
  const [handle, setHandle] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");

  // Username availability
  const [hChecking, setHChecking] = useState(false);
  const [hOk, setHOk] = useState<boolean | null>(null);
  const [hMsg, setHMsg] = useState("");

  // OTP
  const [code, setCode] = useState("");
  const [resendIn, setResendIn] = useState(0);
  const [busy, setBusy] = useState(false);
  /** Terms + Privacy consent. Required before an account can be created. */
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [consentError, setConsentError] = useState(false);

  // Personalization
  const [draft, setDraft] = useState<OnboardingDraft>(emptyDraft);
  const [userId, setUserId] = useState<string | null>(null);
  const [aiStep, setAiStep] = useState(0);

  const emailRef = useRef<TextInput>(null);
  const handleRef = useRef<TextInput>(null);
  const passRef = useRef<TextInput>(null);

  /* ---- username live check (debounced) ---- */
  useEffect(() => {
    const v = validateUsername(handle);
    if (!handle.trim()) {
      setHOk(null);
      setHMsg("");
      return;
    }
    if (!v.ok) {
      setHOk(false);
      setHMsg(v.reason ?? "");
      return;
    }
    setHChecking(true);
    setHMsg("");
    const t = setTimeout(async () => {
      const r = await isUsernameAvailable(v.value);
      setHChecking(false);
      setHOk(r.available);
      setHMsg(r.available ? "Available" : "That username is taken");
    }, 420);
    return () => clearTimeout(t);
  }, [handle]);

  /* ---- resend countdown ---- */
  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setInterval(() => setResendIn((n) => Math.max(0, n - 1)), 1000);
    return () => clearInterval(t);
  }, [resendIn]);

  /* ---- finish: AI animation + persist + enter app ---- */
  useEffect(() => {
    if (step !== FINISH) return;
    let alive = true;
    haptic("success");
    const tick = setInterval(() => {
      setAiStep((n) => Math.min(AI_LOAD_STEPS.length - 1, n + 1));
    }, 480);
    (async () => {
      let uid = userId;
      if (!uid && supabase) uid = (await supabase.auth.getUser()).data.user?.id ?? null;
      if (uid) await persistOnboarding(uid, { name: name.trim(), handle: slugifyHandle(handle), phone: phone.trim() }, draft);
      // Pull the freshly-written profile back into the app-wide `me` so the city
      // just entered here reaches the communities Official slot without waiting
      // for a relaunch. (loadMe now selects city.)
      if (uid) await refreshMe();
      // Retry in case the claim right after OTP verification lost the network;
      // already_attributed makes a second successful call a no-op.
      if (uid) await claimReferral();
      // Let the animation breathe, then enter the app.
      setTimeout(() => {
        if (!alive) return;
        clearInterval(tick);
        router.replace("/(tabs)/home");
      }, Math.max(600, AI_LOAD_STEPS.length * 480 - 400));
    })();
    return () => {
      alive = false;
      clearInterval(tick);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  /* ---------- navigation ---------- */
  const go = useCallback((to: number, dir: 1 | -1) => {
    dirRef.current = dir;
    haptic("selection");
    Keyboard.dismiss();
    setStep(to);
  }, []);
  const next = () => go(Math.min(FINISH, step + 1), 1);
  const back = () => {
    if (step === 0) {
      // An invite link can open signup directly, so there may be no history to
      // pop — land on login rather than doing nothing.
      backOr("/(auth)/login");
      return;
    }
    go(Math.max(0, step - 1), -1);
  };

  /**
   * Hardware back steps the wizard, it does not abandon it.
   *
   * Without this, Android back on step 4 of 6 leaves signup entirely and every
   * answer is gone. Only step 0 falls through to the normal policy.
   */
  useBackIntercept(() => {
    if (step === 0) return false;
    go(Math.max(0, step - 1), -1);
    return true;
  });
  const skipAll = () => go(FINISH, 1);

  useEffect(() => {
    let alive = true;
    void isGoogleEnabled().then((on) => {
      if (alive) setGoogleOn(on);
    });
    return () => {
      alive = false;
    };
  }, []);

  /**
   * Sign up with Google.
   *
   * Google has already verified the address, so this skips the OTP step the email
   * path needs. Onboarding still runs afterwards — the account exists but the
   * profile details do not, and dropping someone straight into the feed with an
   * empty profile is worse than asking for a name.
   */
  async function googleSignUp() {
    setBusy(true);
    const res = await signInWithGoogle();
    setBusy(false);
    if (res.cancelled) return;
    if (res.error) {
      toastError("Could not continue with Google", res.error);
      return;
    }
    go(FIRST_PERSONALIZE, 1);
  }

  /* ---------- account → send OTP ---------- */
  async function submitAccount() {
    Keyboard.dismiss();
    const cleanName = name.trim();
    const v = validateUsername(handle);
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName) return toastWarn("Add your name", "Tell us who you are.");
    if (!v.ok) return toastWarn("Pick a username", v.reason ?? "Choose a valid username.");
    if (hOk === false) return toastWarn("Username taken", "Try a different username.");
    if (!EMAIL_RE.test(cleanEmail)) return toastWarn("Check your email", "Enter a valid email address.");
    if (password.length < 8) return toastWarn("Stronger password", "Use at least 8 characters.");
    if (!acceptedTerms) {
      setConsentError(true);
      return toastWarn(
        "One more thing",
        "Accept the Terms of Service and Privacy Policy to continue.",
      );
    }
    if (!supabase) return toastError("Cloud is offline", "Check your connection and try again.");

    setBusy(true);
    const r = await sendEmailOtp(cleanEmail, "signup");
    setBusy(false);
    if (!r.ok) return toastError("Couldn't send the code", r.error);
    setCode("");
    setResendIn(30);
    go(idx("verify"), 1);
  }

  async function resend() {
    if (resendIn > 0 || busy) return;
    setBusy(true);
    const r = await sendEmailOtp(email.trim().toLowerCase(), "signup");
    setBusy(false);
    if (!r.ok) return toastError("Couldn't resend", r.error);
    setResendIn(30);
    toastInfo("Code sent", "Check your inbox for a fresh code.");
  }

  /* ---------- verify → session + set password ---------- */
  async function submitVerify(codeStr: string) {
    if (busy) return;
    if (codeStr.length < 6) return;
    Keyboard.dismiss();
    setBusy(true);
    const r = await verifyEmailOtp(email.trim().toLowerCase(), codeStr, "signup");
    if (!r.ok) {
      setBusy(false);
      setCode("");
      return toastError("Wrong code", r.error);
    }
    // Signed in now — set the chosen password + seed name/handle.
    let uid = r.userId ?? null;
    try {
      if (!uid && supabase) uid = (await supabase.auth.getUser()).data.user?.id ?? null;
      if (supabase) await supabase.auth.updateUser({ password });
      if (uid) {
        setUserId(uid);
        const cleanHandle = slugifyHandle(handle);
        await supabase?.from("profiles").update({ name: name.trim(), handle: cleanHandle }).eq("id", uid);
        patchMe({ name: name.trim() });
      }
    } catch {
      /* non-fatal — profile writes retry at finish */
    }
    // Credit the referrer here rather than at the finish step: verifying the OTP
    // is the moment the session exists, and personalization can be abandoned or
    // skipped entirely. Idempotent, so the retry below costs nothing.
    if (uid) void claimReferral();
    setBusy(false);
    haptic("success");
    go(idx("role"), 1);
  }

  /* ---------- draft helpers ---------- */
  const setSingle = (key: keyof OnboardingDraft, val: string) =>
    setDraft((d) => ({ ...d, [key]: d[key] === val ? "" : val }));
  const toggleMulti = (key: keyof OnboardingDraft, val: string, cap?: number) =>
    setDraft((d) => {
      const arr = d[key] as string[];
      const has = arr.includes(val);
      if (!has && cap && arr.length >= cap) {
        haptic("warning");
        return d;
      }
      return { ...d, [key]: has ? arr.filter((x) => x !== val) : [...arr, val] };
    });

  /* ---------- per-step meta ---------- */
  const isPersonalize = step >= FIRST_PERSONALIZE && step < FINISH;

  const footer = useMemo(() => {
    switch (STEPS[step]) {
      case "role":
        return { canGo: !!draft.role, go: next };
      case "goals":
        return { canGo: draft.lookingFor.length > 0, go: next };
      case "interests":
        return { canGo: draft.interests.length > 0, go: next };
      case "industry":
        return { canGo: !!draft.industry, go: next };
      case "location":
        return { canGo: !!(draft.state || draft.city.trim()), go: next };
      case "experience":
        return { canGo: !!draft.experience, go: next };
      case "business":
        return { canGo: true, go: next };
      case "expectations":
        return { canGo: draft.expectations.length > 0, go: next };
      case "topics":
        return { canGo: draft.followedTopics.length >= MIN_FOLLOW_TOPICS, go: () => go(FINISH, 1) };
      default:
        return null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, draft]);

  const pwScore = scorePassword(password);

  return (
    <View style={[s.page, { paddingTop: insets.top }]}>
      {/* ── Header: back · progress · skip all ── */}
      {step < FINISH ? (
        <View style={s.header}>
          <Touchable onPress={back} hitSlop={12} style={s.iconBtn} accessibilityLabel="Back">
            <ChevronLeft size={22} color={colors.text} strokeWidth={2.4} />
          </Touchable>
          <Progress value={step / (FINISH - 1)} />
          {isPersonalize ? (
            <Touchable onPress={skipAll} hitSlop={12} style={s.skipAll}>
              <Text style={s.skipAllText}>Skip all</Text>
            </Touchable>
          ) : (
            <View style={s.iconBtn} />
          )}
        </View>
      ) : null}

      <KeyboardAvoidingView style={s.fill} behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}>
        <Animated.View
          key={step}
          entering={(dirRef.current >= 0 ? SlideInRight : SlideInLeft).duration(300)}
          exiting={(dirRef.current >= 0 ? SlideOutLeft : SlideOutRight).duration(200)}
          style={s.fill}
        >
          <ScrollView
            contentContainerStyle={s.scroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {renderStep()}
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>

      {/* ── Shared personalization footer ── */}
      {isPersonalize && footer ? (
        <Animated.View entering={FadeInDown.duration(220)} style={[s.footer, { paddingBottom: Math.max(insets.bottom, 14) }]}>
          <AuthActionButton
            label="Continue"
            icon="arrow-forward"
            disabled={!footer.canGo}
            onPress={() => footer.go()}
          />
          <Touchable onPress={next} hitSlop={8} style={s.skipStep}>
            <Text style={s.skipStepText}>Skip this step</Text>
          </Touchable>
        </Animated.View>
      ) : null}
    </View>
  );

  /* ============================ step bodies ============================ */
  function renderStep() {
    switch (STEPS[step]) {
      /* ---- Account ---- */
      case "account":
        return (
          <View style={s.body}>
            <StepHead
              eyebrow="Create account"
              title="Let's set up your profile"
              sub="A few details to build your business identity."
            />
            {/* Confirms the invite carried through the deep link. Says "joining
                with" rather than claiming a reward was applied — nothing writes
                referral_invites at signup yet, on web or here. */}
            {refCode ? (
              <View style={s.refNote}>
                <Gift size={16} color={colors.blue} strokeWidth={2} />
                <Text style={s.refNoteText}>Joining with invite {refCode}</Text>
              </View>
            ) : null}
            <AuthField
              icon="person-outline"
              label="Full name"
              placeholder="Your full name"
              autoCapitalize="words"
              textContentType="name"
              autoComplete="name"
              value={name}
              onChangeText={(t) => {
                setName(t);
                if (!handle) setHandle(slugifyHandle(t));
              }}
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => handleRef.current?.focus()}
            />
            <View>
              <AuthField
                ref={handleRef}
                icon="at-outline"
                label="Username"
                placeholder="yourname"
                autoCapitalize="none"
                autoCorrect={false}
                value={handle}
                onChangeText={(t) => setHandle(t.replace(/\s/g, ""))}
                returnKeyType="next"
                blurOnSubmit={false}
                onSubmitEditing={() => emailRef.current?.focus()}
              />
              <View style={s.hint}>
                {hChecking ? (
                  <ActivityIndicator size="small" color={colors.muted} />
                ) : hOk === true ? (
                  <CheckCircle2 size={14} color={colors.green} strokeWidth={2.2} />
                ) : hOk === false ? (
                  <XCircle size={14} color={colors.danger} strokeWidth={2} />
                ) : (
                  <Link2 size={14} color={colors.muted3} strokeWidth={2} />
                )}
                <Text
                  style={[
                    s.hintText,
                    hOk === true && { color: colors.green },
                    hOk === false && { color: colors.danger },
                  ]}
                >
                  {hMsg || "Used in your public profile link"}
                </Text>
              </View>
            </View>
            <AuthField
              ref={emailRef}
              icon="mail-outline"
              label="Email"
              placeholder="you@company.in"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="emailAddress"
              autoComplete="email"
              value={email}
              onChangeText={setEmail}
              returnKeyType="next"
              blurOnSubmit={false}
              onSubmitEditing={() => passRef.current?.focus()}
            />
            <View>
              <AuthField
                ref={passRef}
                icon="shield-checkmark-outline"
                label="Password"
                isPassword
                placeholder="At least 8 characters"
                value={password}
                onChangeText={setPassword}
                returnKeyType="done"
                onSubmitEditing={() => void submitAccount()}
              />
              {password.length > 0 ? (
                <View style={s.pwRow}>
                  {[0, 1, 2, 3].map((i) => (
                    <View
                      key={i}
                      style={[
                        s.pwBar,
                        { backgroundColor: i < pwScore.n ? pwScore.color : colors.hairline },
                      ]}
                    />
                  ))}
                  <Text style={[s.pwLabel, { color: pwScore.color }]}>{pwScore.label}</Text>
                </View>
              ) : null}
            </View>
            <AuthField
              icon="call-outline"
              label="Mobile number  ·  optional"
              placeholder="98765 43210"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={(t) => setPhone(t.replace(/[^\d]/g, ""))}
            />

            {/* Consent gate — an account cannot be created without it. */}
            <Touchable
              style={[
                s.consent,
                {
                  borderColor: consentError ? colors.danger : colors.border,
                  backgroundColor: consentError ? colors.softRed : colors.card2,
                },
              ]}
              onPress={() => {
                setAcceptedTerms((v) => !v);
                setConsentError(false);
              }}
              accessibilityRole="checkbox"
              // Touchable does not forward accessibilityState, so the checked
              // state has to travel in the label to be announced at all.
              accessibilityLabel={`Agree to the Terms of Service and Privacy Policy. ${
                acceptedTerms ? "Checked" : "Not checked"
              }`}
            >
              {acceptedTerms ? (
                <CheckSquare
                  size={20}
                  color={colors.blue}
                  strokeWidth={2.2}
                />
              ) : (
                <Square
                  size={20}
                  color={colors.muted}
                  strokeWidth={1.8}
                />
              )}
              <Text style={[s.consentText, { color: colors.muted }]}>
                I agree to the{" "}
                <Text
                  style={[s.consentLink, { color: colors.blue }]}
                  onPress={() => router.push("/legal/terms")}
                >
                  Terms of Service
                </Text>{" "}
                and the{" "}
                <Text
                  style={[s.consentLink, { color: colors.blue }]}
                  onPress={() => router.push("/legal/privacy")}
                >
                  Privacy Policy
                </Text>
                .
              </Text>
            </Touchable>

            <AuthActionButton
              label={busy ? "Sending code…" : "Continue"}
              icon="sparkles"
              disabled={busy}
              onPress={() => void submitAccount()}
            />
            <Link href="/(auth)/login" style={s.loginLink}>
              Already a member? Sign in
            </Link>
          </View>
        );

      /* ---- Verify OTP ---- */
      case "verify":
        return (
          <View style={s.body}>
            <StepHead
              eyebrow="Verify email"
              title="Enter the 6-digit code"
              sub={`We sent a code to ${email.trim().toLowerCase()}.`}
            />
            <OtpRow
              value={code}
              onChange={(v) => {
                setCode(v);
                if (v.length === 6) void submitVerify(v);
              }}
            />
            {busy ? (
              <View style={s.verifyBusy}>
                <ActivityIndicator color={colors.blue} />
                <Text style={s.verifyBusyText}>Verifying…</Text>
              </View>
            ) : (
              <AuthActionButton
                label="Verify & continue"
                icon="checkmark"
                disabled={code.length < 6}
                onPress={() => void submitVerify(code)}
              />
            )}
            <View style={s.verifyActions}>
              <Touchable onPress={() => void resend()} disabled={resendIn > 0}>
                <Text style={[s.verifyLink, resendIn > 0 && { color: colors.muted3 }]}>
                  {resendIn > 0 ? `Resend code in ${resendIn}s` : "Resend code"}
                </Text>
              </Touchable>
              <Touchable onPress={back}>
                <Text style={s.verifyLink}>Change email</Text>
              </Touchable>
            </View>
          </View>
        );

      /* ---- Role ---- */
      case "role":
        return (
          <StepShell
            eyebrow="About you"
            title="What best describes you?"
            sub="Pick the role that fits you today."
          >
            <Chips options={BUSINESS_ROLES} isSelected={(o) => draft.role === o} onToggle={(o) => setSingle("role", o)} />
          </StepShell>
        );

      /* ---- Goals ---- */
      case "goals":
        return (
          <StepShell
            eyebrow="Your goals"
            title="What are you here to do?"
            sub={`${draft.lookingFor.length} selected · pick a few`}
          >
            <Chips options={LOOKING_FOR} isSelected={(o) => draft.lookingFor.includes(o)} onToggle={(o) => toggleMulti("lookingFor", o)} />
          </StepShell>
        );

      /* ---- Interests ---- */
      case "interests":
        return (
          <StepShell
            eyebrow="Interests"
            title="What are you into?"
            sub={`${draft.interests.length}/${MAX_INTERESTS} selected`}
          >
            <View style={{ gap: 18 }}>
              {INTEREST_GROUPS.map((g) => (
                <View key={g.id} style={{ gap: 10 }}>
                  <Text style={s.groupTitle}>{g.title}</Text>
                  <Chips
                    options={g.items}
                    isSelected={(o) => draft.interests.includes(o)}
                    onToggle={(o) => toggleMulti("interests", o, MAX_INTERESTS)}
                  />
                </View>
              ))}
            </View>
          </StepShell>
        );

      /* ---- Industry ---- */
      case "industry":
        return (
          <StepShell eyebrow="Industry" title="Your primary industry" sub="Helps us match the right people & leads.">
            <Chips options={PRIMARY_INDUSTRIES} isSelected={(o) => draft.industry === o} onToggle={(o) => setSingle("industry", o)} />
          </StepShell>
        );

      /* ---- Location ---- */
      case "location":
        return (
          <StepShell eyebrow="Location" title="Where do you do business?" sub="Unlocks local networking & discovery.">
            <View style={{ gap: 16 }}>
              <Field label="Country">
                <Chips
                  options={COUNTRIES.map((c) => c.name)}
                  isSelected={(o) => COUNTRIES.find((c) => c.code === draft.country)?.name === o}
                  onToggle={(o) => {
                    const c = COUNTRIES.find((x) => x.name === o);
                    if (c) setDraft((d) => ({ ...d, country: c.code, state: "" }));
                  }}
                />
              </Field>
              <Field label="State / region">
                <Chips options={statesForCountry(draft.country)} isSelected={(o) => draft.state === o} onToggle={(o) => setSingle("state", o)} />
              </Field>
              <Field label="City  ·  optional">
                <PlainInput placeholder="City or town" value={draft.city} onChangeText={(t) => setDraft((d) => ({ ...d, city: t }))} />
              </Field>
            </View>
          </StepShell>
        );

      /* ---- Experience ---- */
      case "experience":
        return (
          <StepShell eyebrow="Experience" title="How long in business?" sub="So we can tailor learning & guidance.">
            <Chips options={EXPERIENCE_LEVELS} isSelected={(o) => draft.experience === o} onToggle={(o) => setSingle("experience", o)} />
          </StepShell>
        );

      /* ---- Business ---- */
      case "business":
        return (
          <StepShell eyebrow="Your business" title="Tell us about your business" sub="All optional — add what you like.">
            <View style={{ gap: 16 }}>
              <Field label="Business name">
                <PlainInput placeholder="e.g. Mehta Precision Works" value={draft.company} onChangeText={(t) => setDraft((d) => ({ ...d, company: t }))} />
              </Field>
              <Field label="Business category">
                <PlainInput placeholder={draft.industry || "e.g. Precision components"} value={draft.businessCategory} onChangeText={(t) => setDraft((d) => ({ ...d, businessCategory: t }))} />
              </Field>
              <Field label="Products you sell  ·  optional">
                <PlainInput placeholder="Brass inserts, LED drivers, cotton yarn…" value={draft.products} onChangeText={(t) => setDraft((d) => ({ ...d, products: t }))} multiline />
              </Field>
              <Field label="Services you offer  ·  optional">
                <PlainInput placeholder="CNC machining, logistics, GST consulting…" value={draft.services} onChangeText={(t) => setDraft((d) => ({ ...d, services: t }))} multiline />
              </Field>
              <Field label="Company size">
                <Chips options={COMPANY_SIZES} isSelected={(o) => draft.companySize === o} onToggle={(o) => setSingle("companySize", o)} />
              </Field>
              <Field label="Website  ·  optional">
                <PlainInput placeholder="https://yourcompany.com" autoCapitalize="none" keyboardType="url" value={draft.website} onChangeText={(t) => setDraft((d) => ({ ...d, website: t }))} />
              </Field>
            </View>
          </StepShell>
        );

      /* ---- Expectations ---- */
      case "expectations":
        return (
          <StepShell eyebrow="Expectations" title="What do you expect from Uniklife?" sub={`${draft.expectations.length} selected`}>
            <Chips options={EXPECTATIONS} isSelected={(o) => draft.expectations.includes(o)} onToggle={(o) => toggleMulti("expectations", o)} />
          </StepShell>
        );

      /* ---- Topics ---- */
      case "topics":
        return (
          <StepShell
            eyebrow="Your feed"
            title="Follow topics to get started"
            sub={`Follow at least ${MIN_FOLLOW_TOPICS} · ${draft.followedTopics.length} selected`}
          >
            <Chips options={FOLLOW_TOPICS} isSelected={(o) => draft.followedTopics.includes(o)} onToggle={(o) => toggleMulti("followedTopics", o)} />
          </StepShell>
        );

      /* ---- Finish ---- */
      case "finish":
        return <FinishView step={aiStep} />;

      default:
        return null;
    }
  }
}

/* ===== Presentational components — module scope so TextInputs keep focus ===== */

function StepHead({ eyebrow, title, sub }: { eyebrow: string; title: string; sub: string }) {
  const s = useStyles();
  return (
    <Animated.View entering={FadeInDown.duration(260)} style={s.head2}>
      <Text style={s.eyebrow}>{eyebrow.toUpperCase()}</Text>
      <Text style={s.title}>{title}</Text>
      <Text style={s.sub}>{sub}</Text>
    </Animated.View>
  );
}

function StepShell({ eyebrow, title, sub, children }: { eyebrow: string; title: string; sub: string; children: React.ReactNode }) {
  const s = useStyles();
  return (
    <View style={s.body}>
      <StepHead eyebrow={eyebrow} title={title} sub={sub} />
      <Animated.View entering={FadeIn.delay(80).duration(280)}>{children}</Animated.View>
    </View>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  const s = useStyles();
  return (
    <View style={{ gap: 9 }}>
      <Text style={s.fieldLabel}>{label}</Text>
      {children}
    </View>
  );
}

function PlainInput(props: React.ComponentProps<typeof TextInput>) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <TextInput placeholderTextColor={colors.muted3} style={[s.input, props.multiline && s.inputMulti]} {...props} />
  );
}

function FinishView({ step: aiIdx }: { step: number }) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={[s.body, s.finishWrap]}>
      <Animated.View entering={FadeIn.duration(400)} style={s.finishBadge}>
        <ActivityIndicator size="large" color="#fff" />
      </Animated.View>
      <Text style={s.finishTitle}>Personalizing Uniklife</Text>
      <View style={s.finishList}>
        {AI_LOAD_STEPS.map((label, i) => {
          if (i > aiIdx) return null;
          const done = i < aiIdx;
          const active = i === aiIdx;
          return (
            <Animated.View key={label} entering={FadeInDown.duration(240)} style={s.finishRow}>
              {done ? (
                <CheckCircle2 size={18} color={colors.green} strokeWidth={2.2} />
              ) : (
                <Circle size={18} color={colors.blue} strokeWidth={2} />
              )}
              <Text style={[s.finishRowText, active && { color: colors.text, fontWeight: "800" }]}>{label}</Text>
            </Animated.View>
          );
        })}
      </View>
    </View>
  );
}

function Progress({ value }: { value: number }) {
  const s = useStyles();
  const w = useSharedValue(value);
  useEffect(() => {
    w.value = withSpring(Math.max(0, Math.min(1, value)), { damping: 18, stiffness: 130 });
  }, [value, w]);
  const style = useAnimatedStyle(() => ({ width: `${Math.max(5, w.value * 100)}%` }));
  return (
    <View style={s.track}>
      <Animated.View style={[s.trackFill, style]} />
    </View>
  );
}

function OtpRow({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const { colors } = useTheme();
  const s = useStyles();
  const ref = useRef<TextInput>(null);
  return (
    <Touchable style={s.otpRow} onPress={() => ref.current?.focus()}>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const char = value[i] ?? "";
        const active = i === value.length;
        return (
          <View key={i} style={[s.otpCell, (char || active) && { borderColor: colors.blue }]}>
            <Text style={s.otpChar}>{char}</Text>
          </View>
        );
      })}
      <TextInput
        ref={ref}
        value={value}
        onChangeText={(t) => onChange(t.replace(/[^\d]/g, "").slice(0, 6))}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={6}
        autoFocus
        style={s.otpHidden}
      />
    </Touchable>
  );
}

/* password strength → {n, label, color} */
function scorePassword(pw: string): { n: number; label: string; color: string } {
  let n = 0;
  if (pw.length >= 8) n++;
  if (/[A-Z]/.test(pw)) n++;
  if (/\d/.test(pw)) n++;
  if (/[^A-Za-z0-9]/.test(pw)) n++;
  const map = [
    { label: "Too short", color: "#8A6A1F" },
    { label: "Weak", color: "#8A6A1F" },
    { label: "Okay", color: "#8A6A1F" },
    { label: "Good", color: "#14406E" },
    { label: "Strong", color: "#14406E" },
  ];
  return { n, ...map[n] };
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  fill: { flex: 1 },

  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  iconBtn: { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
  track: { flex: 1, height: 6, borderRadius: 999, backgroundColor: c.card2, overflow: "hidden" },
  trackFill: { height: "100%", borderRadius: 999, backgroundColor: c.blue },
  skipAll: { paddingHorizontal: 8, height: 36, justifyContent: "center" },
  skipAllText: { fontSize: 14, fontWeight: "800", color: c.blue },

  scroll: { paddingHorizontal: 20, paddingTop: 8, paddingBottom: 28, flexGrow: 1 },
  body: { gap: 16 },
  refNote: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: -4 },
  refNoteText: { color: c.muted, fontSize: 14, fontWeight: "600" },

  head2: { gap: 6, marginBottom: 2 },
  eyebrow: { fontSize: 12, fontWeight: "900", letterSpacing: 1, color: c.blue },
  title: { fontSize: 26, fontWeight: "900", letterSpacing: -0.6, color: c.text, lineHeight: 31 },
  sub: { fontSize: 14, fontWeight: "500", color: c.muted, lineHeight: 20 },

  hint: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 7, paddingHorizontal: 2 },
  hintText: { fontSize: 12, fontWeight: "600", color: c.muted3, flex: 1 },

  pwRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 9, paddingHorizontal: 2 },
  pwBar: { flex: 1, height: 4, borderRadius: 999 },
  pwLabel: { fontSize: 11, fontWeight: "800", marginLeft: 4, width: 58, textAlign: "right" },

  orRow: { flexDirection: "row" as const, alignItems: "center" as const, gap: 9, marginVertical: 16 },
  orLine: { height: 1, flex: 1 },
  orText: { fontSize: 11, fontWeight: "800" as const, letterSpacing: 0.7 },
  googleBtn: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 10,
    minHeight: 50,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    borderWidth: 1,
  },
  googleBtnText: { fontSize: 15, fontWeight: "700" as const },
  consent: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    borderWidth: 1,
    borderRadius: 14,
    borderCurve: "continuous",
    paddingVertical: 12,
    paddingHorizontal: 12,
    marginTop: 4,
    marginBottom: 12,
  },
  consentText: { flex: 1, fontSize: 12.5, fontWeight: "500", lineHeight: 18 },
  consentLink: { fontWeight: "800", textDecorationLine: "underline" },
  loginLink: { textAlign: "center", fontWeight: "800", fontSize: 14, color: c.blue, marginTop: 6 },

  /* OTP */
  otpRow: { flexDirection: "row", gap: 9, marginTop: 4 },
  otpCell: {
    flex: 1,
    height: 58,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: c.hairline,
    backgroundColor: c.card2,
    alignItems: "center",
    justifyContent: "center",
  },
  otpChar: { fontSize: 24, fontWeight: "900", color: c.text },
  otpHidden: { position: "absolute", width: 1, height: 1, opacity: 0 },
  verifyBusy: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingVertical: 14 },
  verifyBusyText: { fontSize: 14, fontWeight: "700", color: c.muted },
  verifyActions: { flexDirection: "row", justifyContent: "space-between", marginTop: 4, paddingHorizontal: 2 },
  verifyLink: { fontSize: 14, fontWeight: "800", color: c.blue },

  /* personalization */
  groupTitle: { fontSize: 12, fontWeight: "800", color: c.muted, textTransform: "uppercase", letterSpacing: 0.4 },
  fieldLabel: { fontSize: 14, fontWeight: "800", color: c.text },
  input: {
    minHeight: 52,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.hairline,
    backgroundColor: c.card2,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 14,
    fontWeight: "500",
    color: c.text,
  },
  inputMulti: { minHeight: 72, textAlignVertical: "top" },

  /* footer */
  footer: {
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: c.hairline,
    backgroundColor: c.bg,
  },
  skipStep: { alignSelf: "center", paddingVertical: 6, paddingHorizontal: 12 },
  skipStepText: { fontSize: 14, fontWeight: "700", color: c.muted },

  /* finish */
  finishWrap: { flex: 1, alignItems: "center", justifyContent: "center", gap: 18, paddingTop: 40 },
  finishBadge: {
    width: 88,
    height: 88,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: c.blue,
  },
  finishTitle: { fontSize: 20, fontWeight: "900", color: c.text, letterSpacing: -0.4 },
  finishList: { gap: 12, alignSelf: "stretch", paddingHorizontal: 12, marginTop: 6 },
  finishRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  finishRowText: { fontSize: 14, fontWeight: "600", color: c.muted, flex: 1 },
}));
