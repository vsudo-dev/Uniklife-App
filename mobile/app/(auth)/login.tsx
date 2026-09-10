import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import {
  AppIcon,
  ShieldCheck,
  Mail,
  ShieldAlert,
  Lock,
  CheckCircle2,
  Circle,
} from "@/components/ui/app-icon";
import { Link, router } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import { StatusBar } from "expo-status-bar";
import Animated, {
  FadeIn,
  useAnimatedKeyboard,
  useAnimatedStyle,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { sheet } from "@/lib/sheet";
import { shadow } from "@/lib/shadow";
import { onColor } from "@/lib/color";
import { Touchable } from "@/components/ui/press";
import { GoogleMark } from "@/components/google-mark";
import { BusinessLoginHero } from "@/components/business-login-hero";
import { isGoogleEnabled, signInWithGoogle } from "@/lib/google-auth";
import { AuthActionButton } from "@/components/auth-action-button";
import { AuthField } from "@/components/auth-field";
import { sendEmailOtp, verifyEmailOtp } from "@/lib/auth-otp";
import { checkLoginThrottle, formatWait, recordLoginAttempt } from "@/lib/auth-throttle";
import {
  toastError,
  toastInfo,
  toastSuccess,
  toastWarn,
} from "@/lib/feedback";
import { storage } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import { useMobileConfig } from "@/providers/mobile-config-provider";
import { useTheme } from "@/providers/theme-provider";

/**
 * The first colour of the hero gradient.
 *
 * The status band has to be this exact value, not the gradient's end colour — a few
 * shades out and there is a visible seam directly under the clock, which is the first
 * thing anyone sees on the screen.
 */

const REMEMBER_KEY = "ub-login-email";
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

type LoginMode = "otp" | "password";

export default function Login() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { config } = useMobileConfig();
  const { appName } = config.branding;
  const [mode, setMode] = useState<LoginMode>("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [otpSent, setOtpSent] = useState(false);
  const [code, setCode] = useState("");
  const [resendLeft, setResendLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("Securing your workspace");
  const [lockLeft, setLockLeft] = useState(0);
  const [googleOn, setGoogleOn] = useState(true);
  const passwordRef = useRef<TextInput>(null);
  const scrollRef = useRef<ScrollView>(null);
  const formY = useRef(0);
  const revealForm = () => scrollRef.current?.scrollTo({ y: Math.max(0, formY.current - insets.top), animated: true });
  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", revealForm);
    return () => show.remove();
  }, [insets.top]);

  useEffect(() => {
    const saved = storage.getString(REMEMBER_KEY);
    if (saved) setEmail(saved);
  }, []);

  useEffect(() => {
    let alive = true;
    void isGoogleEnabled().then((on) => {
      if (alive) setGoogleOn(on);
    });
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (lockLeft <= 0) return;
    const timer = setTimeout(() => setLockLeft((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [lockLeft]);

  useEffect(() => {
    if (resendLeft <= 0) return;
    const timer = setTimeout(() => setResendLeft((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendLeft]);

  function cleanEmail() {
    return email.trim().toLowerCase();
  }

  function validateEmail() {
    const clean = cleanEmail();
    if (!EMAIL_RE.test(clean)) {
      toastWarn("Check your email", "Enter a valid work email address.");
      return null;
    }
    return clean;
  }

  function persistEmail(clean: string) {
    if (remember) storage.setString(REMEMBER_KEY, clean);
    else storage.remove(REMEMBER_KEY);
  }

  async function googleSignIn() {
    setBusyLabel("Opening Google securely");
    setBusy(true);
    const result = await signInWithGoogle();
    setBusy(false);
    if (result.cancelled) return;
    if (result.error) {
      if (result.noAccount || result.error.includes("No account found")) {
        toastWarn(
          "Account not found",
          "No account found with this Google email. Please sign up to create your account first.",
        );
        router.push("/(auth)/signup");
        return;
      }
      toastError("Could not sign in with Google", result.error);
      return;
    }
    router.replace("/(tabs)/home");
  }

  async function sendCode(resend = false) {
    if (busy || (resend && resendLeft > 0)) return;
    Keyboard.dismiss();
    const clean = validateEmail();
    if (!clean) return;

    setBusyLabel(resend ? "Sending a fresh code" : "Emailing your secure code");
    setBusy(true);
    const result = await sendEmailOtp(clean, "login");
    setBusy(false);
    if (!result.ok) {
      toastError(resend ? "Could not resend the code" : "Could not send the code", result.error);
      return;
    }

    setCode("");
    setOtpSent(true);
    setResendLeft(30);
    toastInfo(
      resend ? "Fresh code sent" : "Check your inbox",
      `We sent a 6-digit code to ${clean}.`,
    );
  }

  async function verifyCode() {
    if (busy) return;
    if (code.length !== 6) {
      toastWarn("Enter the complete code", "Use the 6 digits from your email.");
      return;
    }

    Keyboard.dismiss();
    const clean = validateEmail();
    if (!clean) return;
    setBusyLabel("Verifying your email");
    setBusy(true);
    const result = await verifyEmailOtp(clean, code, "login");
    setBusy(false);
    if (!result.ok) {
      setCode("");
      toastError("That code did not work", result.error);
      return;
    }

    persistEmail(clean);
    toastSuccess("Welcome back", "Your workspace is ready.");
    router.replace("/(tabs)/home");
  }

  async function passwordLogin() {
    Keyboard.dismiss();
    const clean = validateEmail();
    if (!clean) return;
    if (!password) {
      toastWarn("Enter your password", "Your password is required to continue.");
      return;
    }
    if (!supabase) {
      toastError("Cloud is unavailable", "Check the app configuration and try again.");
      return;
    }

    setBusyLabel("Signing you in securely");
    setBusy(true);
    try {
      const preflight = await checkLoginThrottle(clean);
      if (preflight.locked) {
        setLockLeft(Math.max(1, preflight.retryAfter));
        toastError(
          "Sign-in paused",
          `Too many failed attempts. Try again in ${formatWait(preflight.retryAfter)}.`,
        );
        return;
      }

      const { error } = await supabase.auth.signInWithPassword({
        email: clean,
        password,
      });
      if (error) {
        const attempt = await recordLoginAttempt(clean, false);
        if (attempt.locked) {
          setLockLeft(Math.max(1, attempt.retryAfter));
          toastError(
            "Sign-in paused",
            `Too many failed attempts. Try again in ${formatWait(attempt.retryAfter)}.`,
          );
          return;
        }
        toastError(
          "Could not sign in",
          error.message.includes("Invalid")
            ? attempt.attemptsLeft <= 2
              ? `Your email or password is incorrect. ${attempt.attemptsLeft} attempt${
                  attempt.attemptsLeft === 1 ? "" : "s"
                } left before sign-in is locked.`
              : "Your email or password is incorrect."
            : error.message,
        );
        return;
      }

      void recordLoginAttempt(clean, true);
      setLockLeft(0);
      persistEmail(clean);
      router.replace("/(tabs)/home");
    } catch {
      toastError("Connection problem", "Check your internet connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  function changeMode(next: LoginMode) {
    Keyboard.dismiss();
    setMode(next);
    setOtpSent(false);
    setCode("");
    setResendLeft(0);
  }

  const actionLabel =
    mode === "password"
      ? lockLeft > 0
        ? `Try again in ${formatWait(lockLeft)}`
        : "Sign in securely"
      : otpSent
        ? "Verify & continue"
        : "Continue with email";

  /* Measured on the UI thread, so a keyboard opening costs no React render. */
  const keyboard = useAnimatedKeyboard({ isStatusBarTranslucentAndroid: true, isNavigationBarTranslucentAndroid: true });
  const keyboardPad = useAnimatedStyle(() => ({ paddingBottom: keyboard.height.value }));

  return (
    <Animated.View style={[styles.page, { backgroundColor: colors.surface }, keyboardPad]}>
      {/* This screen is dark in BOTH themes, so the icons cannot follow the colour
          scheme — they are always light here. */}
      <StatusBar style="light" />
      {/* Opens on the hero's exact colour, so the band, the hero and the
          backdrop are one surface instead of three shades of nearly-the-same. */}
      <LinearGradient
        colors={[colors.launch, colors.launch, colors.launch]}
        locations={[0, 0.43, 1]}
        style={StyleSheet.absoluteFill}
      />
      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        // The parent shrinks by the IME height on the UI thread. Do not also
        // apply automatic content insets: that would count the keyboard twice.
        automaticallyAdjustKeyboardInsets={false}
        contentContainerStyle={styles.scroll}
        ref={scrollRef}
        onLayout={() => { if (Keyboard.isVisible()) revealForm(); }}
      >
        <BusinessLoginHero safeTop={insets.top} />

        <Animated.View
          onLayout={event => { formY.current = event.nativeEvent.layout.y; }}
          style={[
            styles.surface,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              boxShadow: "none",
              // Room to scroll the last field clear of the keyboard — the code row can
              // otherwise sit flush against the top of the keypad with the Verify button
              // hidden behind it.
              //
              // This belongs to the sheet, not to the scroll container. As container
              // padding it sat *outside* the card, and since the card is flex: 1 it
              // stopped short of the padding — leaving a band of page background below a
              // sheet that is supposed to run to the bottom edge. Same scroll room either
              // way; the difference is whether that space is part of the card.
              paddingBottom: Math.max(insets.bottom + 24, 32),
            },
          ]}
        >


          <View style={styles.intro}>
            <View style={[styles.eyebrow, { backgroundColor: colors.blueSoft }]}>
              <ShieldCheck size={12} color={colors.blue} strokeWidth={2.2} />
              <Text style={[styles.eyebrowText, { color: colors.blue }]}>MEMBER SIGN IN</Text>
            </View>
            <Text style={[styles.title, { color: colors.text }]}>
              Welcome back.
            </Text>
            <Text style={[styles.subtitle, { color: colors.muted }]}>
              Continue learning with your community.
            </Text>
          </View>

          {!otpSent ? (
            <View style={[styles.modeSwitch, { backgroundColor: colors.card2 }]}>
              {/* Password leads: it is one step for a returning user, where the code is
                  three (request, wait for mail, type six digits). The code stays one tap
                  away for anyone who has forgotten theirs. */}
              <ModeButton
                label="Password"
                icon="key-outline"
                active={mode === "password"}
                onPress={() => changeMode("password")}
              />
              <ModeButton
                label="Email code"
                icon="mail-outline"
                active={mode === "otp"}
                onPress={() => changeMode("otp")}
              />
            </View>
          ) : null}

          {mode === "otp" ? (
            !otpSent ? (
              <>
                <AuthField
                  onFocusField={() => { if (Keyboard.isVisible()) revealForm(); }}
                  icon="mail-outline"
                  label="Email address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  keyboardType="email-address"
                  textContentType="emailAddress"
                  autoComplete="email"
                  placeholder="you@company.in"
                  value={email}
                  onChangeText={setEmail}
                  returnKeyType="send"
                  onSubmitEditing={() => void sendCode()}
                />
                <RememberEmail value={remember} onChange={setRemember} />
              </>
            ) : (
              <View style={styles.otpSection}>
                <View style={[styles.sentTo, { backgroundColor: colors.blueSoft }]}>
                  <View style={[styles.sentIcon, { backgroundColor: colors.surface }]}>
                    <Mail size={18} color={colors.blue} strokeWidth={2} />
                  </View>
                  <View style={styles.sentCopy}>
                    <Text style={[styles.sentLabel, { color: colors.muted }]}>
                      Code sent to
                    </Text>
                    <Text numberOfLines={1} style={[styles.sentEmail, { color: colors.text }]}>
                      {cleanEmail()}
                    </Text>
                  </View>
                  <Touchable
                    onPress={() => {
                      setOtpSent(false);
                      setCode("");
                    }}
                    hitSlop={8}
                    accessibilityLabel="Change email address"
                  >
                    <Text style={[styles.changeText, { color: colors.blue }]}>Change</Text>
                  </Touchable>
                </View>

                <Text style={[styles.codeLabel, { color: colors.muted }]}>
                  6-DIGIT EMAIL CODE
                </Text>
                <OtpCodeInput
                  value={code}
                  onChange={setCode}
                  onComplete={() => void verifyCode()}
                />
                <View style={styles.resendRow}>
                  <Text style={[styles.resendHint, { color: colors.muted }]}>
                    Didn&apos;t receive it?
                  </Text>
                  {resendLeft > 0 ? (
                    <Text style={[styles.resendWait, { color: colors.muted }]}>
                      Resend in 0:{String(resendLeft).padStart(2, "0")}
                    </Text>
                  ) : (
                    <Touchable
                      onPress={() => void sendCode(true)}
                      disabled={busy}
                      accessibilityLabel="Resend email code"
                    >
                      <Text style={[styles.resendAction, { color: colors.blue }]}>Resend code</Text>
                    </Touchable>
                  )}
                </View>
              </View>
            )
          ) : (
            <>
              <AuthField
                  onFocusField={() => { if (Keyboard.isVisible()) revealForm(); }}
                icon="mail-outline"
                label="Work email"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="email-address"
                textContentType="emailAddress"
                autoComplete="email"
                placeholder="you@company.in"
                value={email}
                onChangeText={setEmail}
                returnKeyType="next"
                blurOnSubmit={false}
                onSubmitEditing={() => passwordRef.current?.focus()}
              />
              <AuthField
                  onFocusField={() => { if (Keyboard.isVisible()) revealForm(); }}
                ref={passwordRef}
                icon="key-outline"
                label="Password"
                isPassword
                placeholder="Your password"
                value={password}
                onChangeText={setPassword}
                returnKeyType="done"
                onSubmitEditing={() => void passwordLogin()}
              />
              <View style={styles.passwordMeta}>
                <RememberEmail value={remember} onChange={setRemember} />
                <Link href="/(auth)/forgot" style={[styles.forgot, { color: colors.blue }]}>
                  Forgot password?
                </Link>
              </View>
            </>
          )}

          {mode === "password" && lockLeft > 0 ? (
            <View
              style={[
                styles.lockCard,
                { borderColor: colors.orange, backgroundColor: colors.softOrange },
              ]}
            >
              <ShieldAlert size={16} color={colors.orange} strokeWidth={2} />
              <View style={styles.lockText}>
                <Text style={[styles.lockTitle, { color: colors.text }]}>Sign-in paused</Text>
                <Text style={[styles.lockSub, { color: colors.muted }]}>
                  Try again in {formatWait(lockLeft)}, or switch to an email code.
                </Text>
              </View>
            </View>
          ) : null}

          <AuthActionButton
            label={actionLabel}
            icon={mode === "otp" ? (otpSent ? "checkmark" : "mail") : "arrow-forward"}
            onPress={() => {
              if (mode === "password") void passwordLogin();
              else if (otpSent) void verifyCode();
              else void sendCode();
            }}
            disabled={busy || (mode === "password" && lockLeft > 0)}
          />

          {googleOn && !otpSent ? (
            <>
              <View style={styles.divider}>
                <View style={[styles.line, { backgroundColor: colors.border }]} />
                <Text style={[styles.or, { color: colors.muted }]}>OR CONTINUE WITH</Text>
                <View style={[styles.line, { backgroundColor: colors.border }]} />
              </View>
              <Touchable
                style={[
                  styles.google,
                  { borderColor: colors.border, backgroundColor: colors.card },
                ]}
                onPress={() => void googleSignIn()}
                disabled={busy}
                haptics="medium"
                accessibilityLabel="Sign in with Google"
              >
                <GoogleMark size={19} />
                <Text style={[styles.googleText, { color: colors.text }]}>
                  Sign in with Google
                </Text>
              </Touchable>
              <Text style={[styles.googleHint, { color: colors.muted }]}>
                For existing accounts registered with Google email
              </Text>
            </>
          ) : null}

          <View style={styles.signupRow}>
            <Text style={[styles.signupPrompt, { color: colors.muted }]}>
              New to {appName}?
            </Text>
            <Link href="/(auth)/signup" style={[styles.signup, { color: colors.blue }]}>
              Create your account
            </Link>
          </View>
          <View style={styles.trustRow}>
            <Lock size={12} color={colors.green} strokeWidth={2} />
            <Text style={[styles.trust, { color: colors.muted }]}>
              Encrypted session · Your member space
            </Text>
          </View>
        </Animated.View>
      </Animated.ScrollView>

      {/*
        Status bar backdrop, in the hero's own opening colour.

        The hero lives inside the ScrollView, so as soon as the page scrolls its brand
        row slides up under the transparent status bar and collides with the clock and
        battery. A fixed band in the hero's own top colour, painted above the scrolling
        layer, means nothing ever shares those pixels — the same trick every app with a
        full-bleed header uses.
      */}
      <View
        pointerEvents="none"
        style={[styles.statusScrim, { height: insets.top, backgroundColor: colors.launch }]}
      />

      {busy ? (
        <Animated.View
          entering={FadeIn.duration(160)}
          style={[styles.busyOverlay, { backgroundColor: colors.overlay }]}
        >
          <View
            style={[
              styles.busyCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                boxShadow: shadow(0, 18, 42, "#000000", 0.22),
              },
            ]}
          >
            <LinearGradient
              colors={[colors.blueSoft, colors.softPurple]}
              style={styles.busyIcon}
            >
              <ActivityIndicator color={colors.blue} />
            </LinearGradient>
            <View style={styles.busyCopy}>
              <Text style={[styles.busyTitle, { color: colors.text }]}>{busyLabel}</Text>
              <Text style={[styles.busySubtitle, { color: colors.muted }]}>
                Connecting safely to your account…
              </Text>
            </View>
          </View>
        </Animated.View>
      ) : null}
    </Animated.View>
  );
}

function ModeButton({
  label,
  icon,
  active,
  onPress,
}: {
  label: string;
  icon: string;
  active: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const ink = onColor(colors.blue);
  return (
    <Touchable
      onPress={onPress}
      haptics="selection"
      accessibilityRole="tab"
      selected={active}
      style={[
        styles.modeButton,
        active && {
          backgroundColor: colors.blue,
          boxShadow: shadow(0, 5, 12, colors.blue, 0.2),
        },
      ]}
    >
      <AppIcon
        name={icon}
        size={15}
        color={active ? ink : colors.muted}
        strokeWidth={2}
      />
      <Text style={[styles.modeButtonText, { color: active ? ink : colors.muted }]}>
        {label}
      </Text>
    </Touchable>
  );
}

function RememberEmail({
  value,
  onChange,
}: {
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const { colors } = useTheme();
  return (
    <Touchable
      onPress={() => onChange(!value)}
      style={styles.remember}
      accessibilityRole="checkbox"
      checked={value}
      haptics="selection"
      scaleTo={0.97}
      accessibilityLabel="Remember email"
    >
      {value ? (
        <CheckCircle2
          size={19}
          color={colors.blue}
          strokeWidth={2.2}
        />
      ) : (
        <Circle
          size={19}
          color={colors.muted}
          strokeWidth={1.8}
        />
      )}
      <Text style={[styles.rememberText, { color: colors.muted }]}>Remember email</Text>
    </Touchable>
  );
}

function OtpCodeInput({
  value,
  onChange,
  onComplete,
}: {
  value: string;
  onChange: (value: string) => void;
  onComplete: () => void;
}) {
  const { colors } = useTheme();
  const inputRef = useRef<TextInput>(null);

  return (
    <Touchable
      style={styles.otpRow}
      onPress={() => inputRef.current?.focus()}
      accessibilityLabel="Enter the 6-digit code"
    >
      {[0, 1, 2, 3, 4, 5].map((index) => {
        const character = value[index] ?? "";
        const active = index === value.length;
        return (
          <View
            key={index}
            style={[
              styles.otpCell,
              {
                borderColor: character || active ? colors.blue : colors.border,
                backgroundColor: active ? colors.blueSoft : colors.inputBg,
              },
            ]}
          >
            <Text style={[styles.otpCharacter, { color: colors.text }]}>{character}</Text>
          </View>
        );
      })}
      <TextInput
        ref={inputRef}
        value={value}
        onChangeText={(text) => onChange(text.replace(/[^\d]/g, "").slice(0, 6))}
        onSubmitEditing={() => {
          if (value.length === 6) onComplete();
        }}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="sms-otp"
        maxLength={6}
        autoFocus
        // Hidden, not absent — otherwise the caret sits on top of the first cell.
        caretHidden
        style={styles.otpHidden}
      />
    </Touchable>
  );
}

const styles = sheet({
  page: { flex: 1, overflow: "hidden" },
  statusScrim: { position: "absolute", top: 0, left: 0, right: 0 },
  scroll: { flexGrow: 1 },
  surface: {
    flex: 1,
    marginTop: 0,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    borderCurve: "continuous",
    borderWidth: 0,
    borderBottomWidth: 0,
    paddingTop: 22,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
  handle: {
    width: 38,
    height: 4,
    borderRadius: 999,
    alignSelf: "center",
    marginBottom: 14,
    opacity: 0.75,
  },
  intro: { alignItems: "center", marginBottom: 18 },
  eyebrow: {
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  eyebrowText: { fontSize: 9.5, fontWeight: "900", letterSpacing: 0.8 },
  title: {
    marginTop: 9,
    textAlign: "center",
    fontSize: 28,
    lineHeight: 31,
    fontWeight: "900",
    letterSpacing: -1,
  },
  subtitle: {
    marginTop: 7,
    maxWidth: 330,
    textAlign: "center",
    fontSize: 13.5,
    lineHeight: 20,
    fontWeight: "500",
  },
  modeSwitch: {
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: 16,
    borderCurve: "continuous",
    marginBottom: 18,
  },
  modeButton: {
    flex: 1,
    minHeight: 40,
    borderRadius: 12,
    borderCurve: "continuous",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
  },
  modeButtonText: { fontSize: 12.5, fontWeight: "800" },
  remember: {
    minHeight: 34,
    marginTop: -5,
    marginBottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  rememberText: { fontSize: 12.5, fontWeight: "700" },
  passwordMeta: {
    marginTop: -5,
    marginBottom: 10,
    minHeight: 34,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  forgot: { fontSize: 12.5, fontWeight: "800" },
  otpSection: { marginBottom: 15 },
  sentTo: {
    minHeight: 58,
    borderRadius: 16,
    borderCurve: "continuous",
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 16,
  },
  sentIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  sentCopy: { flex: 1, minWidth: 0 },
  sentLabel: { fontSize: 10.5, fontWeight: "700" },
  sentEmail: { marginTop: 2, fontSize: 13, fontWeight: "800" },
  changeText: { fontSize: 12, fontWeight: "900" },
  codeLabel: {
    marginBottom: 8,
    fontSize: 9.5,
    fontWeight: "900",
    letterSpacing: 0.75,
  },
  otpRow: {
    position: "relative",
    flexDirection: "row",
    gap: 7,
  },
  otpCell: {
    flex: 1,
    minWidth: 0,
    height: 52,
    borderRadius: 14,
    borderCurve: "continuous",
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  otpCharacter: { fontSize: 21, fontWeight: "900" },
  /**
   * The real code input, stretched invisibly across the whole row.
   *
   * It was a 1x1 transparent dot that only the wrapping Touchable could focus by ref.
   * After dismissing the keyboard part-way through a code, tapping a cell frequently did
   * nothing — the press landed on a cell View and the ref focus did not take, leaving no
   * way to finish entering the code. Covering the row means a tap on any cell IS a tap
   * on the input, so the keyboard opens exactly as it does for every other field.
   */
  otpHidden: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    opacity: 0,
    // Android will not route touches to an input it measures as having no text height.
    fontSize: 24,
  },
  resendRow: {
    marginTop: 11,
    minHeight: 28,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  resendHint: { fontSize: 11.5, fontWeight: "600" },
  resendWait: { fontSize: 11.5, fontWeight: "700" },
  resendAction: { fontSize: 11.5, fontWeight: "900" },
  lockCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
    borderWidth: 1,
    borderRadius: 14,
    borderCurve: "continuous",
    paddingVertical: 10,
    paddingHorizontal: 11,
    marginBottom: 12,
  },
  lockText: { flex: 1 },
  lockTitle: { fontSize: 12.5, fontWeight: "800" },
  lockSub: { marginTop: 2, fontSize: 11.5, fontWeight: "500", lineHeight: 16 },
  divider: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginVertical: 16,
  },
  line: { height: StyleSheet.hairlineWidth, flex: 1 },
  or: { fontSize: 8.5, fontWeight: "900", letterSpacing: 0.65 },
  google: {
    minHeight: 52,
    borderRadius: 16,
    borderCurve: "continuous",
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
  },
  googleText: { fontSize: 14, fontWeight: "800" },
  googleHint: {
    fontSize: 11,
    fontWeight: "500",
    textAlign: "center",
    marginTop: 6,
    marginBottom: 4,
  },
  signupRow: {
    marginTop: 18,
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "center",
    alignItems: "center",
    gap: 5,
  },
  signupPrompt: { fontSize: 12.5, fontWeight: "600" },
  signup: { fontSize: 12.5, fontWeight: "900" },
  trustRow: {
    marginTop: 11,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  trust: { fontSize: 10, fontWeight: "600" },
  busyOverlay: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 20,
    alignItems: "center",
    justifyContent: "center",
    padding: 24,
  },
  busyCard: {
    width: "100%",
    maxWidth: 360,
    minHeight: 78,
    borderRadius: 22,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    padding: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  busyIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  busyCopy: { flex: 1 },
  busyTitle: { fontSize: 13.5, fontWeight: "900" },
  busySubtitle: { marginTop: 3, fontSize: 11.5, fontWeight: "500" },
});
