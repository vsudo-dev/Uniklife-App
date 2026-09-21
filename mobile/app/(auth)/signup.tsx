/**
 * Uniklife mobile signup.
 *
 *   Account (name · username · email · password) → Verify (email OTP) → in.
 *
 * It used to continue into nine personalisation steps and an AI finish
 * animation. Those asked a business-networking product's questions of people
 * arriving for courses and a community, so they are gone: verifying the email
 * mints the session, the profile row is written there, and the member lands on
 * the feed.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { OtpCodeInput } from "@/components/otp-code-input";
import {
  ChevronLeft,
  Gift,
  CheckCircle2,
  XCircle,
  Link2,
  CheckSquare,
  Square,
} from "@/components/ui/app-icon";
import { Link, router, useLocalSearchParams } from "expo-router";
import { backOr } from "@/lib/navigation";
import { useBackIntercept } from "@/providers/back-provider";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  FadeInDown,
  SlideInLeft,
  SlideInRight,
  SlideOutLeft,
  SlideOutRight,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";
import { AuthField } from "@/components/auth-field";
import { AuthActionButton } from "@/components/auth-action-button";
import {
  isUsernameAvailable,
  persistOnboarding,
  slugifyHandle,
  validateUsername,
} from "@/lib/onboarding";
import { sendEmailOtp, verifyEmailOtp } from "@/lib/auth-otp";
import { claimReferral, peekRefCode, rememberRefCode } from "@/lib/referrals";
import { supabase } from "@/lib/supabase";
import { useSession } from "@/providers/session-provider";
import { haptic } from "@/lib/haptics";
import { toastError, toastInfo, toastWarn } from "@/lib/feedback";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { useSignupOpen } from "@/lib/signup-gate";

/* Two steps: who you are, and proof the address is yours. The nine
   personalisation steps between them asked a business-networking product's
   questions of people arriving for courses and a community. */
const STEPS = ["account", "verify"] as const;
type StepId = (typeof STEPS)[number];
const idx = (id: StepId) => STEPS.indexOf(id);


const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Signup() {
  const { colors } = useTheme();
  const signupOpen = useSignupOpen();
  const s = useStyles();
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

  /* ---------- navigation ---------- */
  const go = useCallback((to: number, dir: 1 | -1) => {
    dirRef.current = dir;
    haptic("selection");
    Keyboard.dismiss();
    setStep(to);
  }, []);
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
    /* The profile row is written here rather than at a later step, because
       there is no later step. */
    if (uid) {
      await persistOnboarding(uid, {
        name: name.trim(),
        handle: slugifyHandle(handle),
        phone: phone.trim(),
      });
      await refreshMe();
    }
    setBusy(false);
    haptic("success");
    router.replace("/(tabs)/home");
  }

  const pwScore = scorePassword(password);

  /*
     The gate, at the one place every route into signup passes through.

     Hiding the link on the sign-in screen is not enough on its own: a deep
     link, a notification payload or a restored navigation state all land
     straight here, and the server would otherwise refuse only at the very last
     step — after the whole wizard had been filled in. Mirrors the web, where
     the signup screen is the enforcement point for the same reason.
  */
  if (signupOpen === false) {
    return (
      <View style={[s.page, { paddingTop: insets.top, justifyContent: "center", padding: 24 }]}>
        <Text style={{ fontSize: 22, fontWeight: "800", color: colors.text, marginBottom: 8 }}>
          Invitation only
        </Text>
        <Text style={{ fontSize: 14, lineHeight: 21, color: colors.muted, marginBottom: 20 }}>
          Accounts are created by the Uniklife team. Ask your contact to add your email
          address, then sign in with that same address — using the code we email you, or
          with Google.
        </Text>
        <Touchable
          onPress={() => router.replace("/(auth)/login")}
          style={{
            backgroundColor: colors.blue,
            borderRadius: 14,
            paddingVertical: 14,
            alignItems: "center",
          }}
          accessibilityLabel="Go to sign in"
        >
          <Text style={{ color: "#fff", fontSize: 15, fontWeight: "800" }}>Go to sign in</Text>
        </Touchable>
      </View>
    );
  }

  return (
    <View style={[s.page, { paddingTop: insets.top }]}>
      {/* ── Header: back · progress ── */}
      <View style={s.header}>
        <Touchable onPress={back} hitSlop={12} style={s.iconBtn} accessibilityLabel="Back">
          <ChevronLeft size={22} color={colors.text} strokeWidth={2.4} />
        </Touchable>
        <Progress value={(step + 1) / STEPS.length} />
        <View style={s.iconBtn} />
      </View>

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
            <OtpCodeInput
              value={code}
              onChange={(v) => {
                setCode(v);
                if (v.length === 6) void submitVerify(v);
              }}
              onComplete={() => void submitVerify(code)}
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
