/**
 * Password recovery — one 6-digit code, then a new password.
 *
 * This screen used to call `supabase.auth.resetPasswordForEmail`, which sends
 * Supabase's own magic link through Supabase SMTP. Unikbiz does not send auth
 * mail that way — codes go out through the admin-configured provider behind the
 * `auth-otp` edge function — so the link never arrived and recovery was dead on
 * mobile while it worked on web. Same OTP path as the web flow now, and the
 * same three steps, so an account recovers identically on either surface.
 *
 * The code is requested with purpose "reset", which the server will only issue
 * for an address that already belongs to an account. Recovery cannot register
 * anybody.
 */
import { useEffect, useRef, useState } from "react";
import { Keyboard, StyleSheet, Text, TextInput, View } from "react-native";
import { sheet } from "@/lib/sheet";
import { Ionicons } from "@expo/vector-icons";
import { Link, router } from "expo-router";
import { AuthField } from "@/components/auth-field";
import { AuthShell } from "@/components/auth-shell";
import { AuthActionButton } from "@/components/auth-action-button";
import { Touchable } from "@/components/ui/press";
import { sendEmailOtp, verifyEmailOtp } from "@/lib/auth-otp";
import { toastError, toastInfo, toastSuccess, toastWarn } from "@/lib/feedback";
import { haptic } from "@/lib/haptics";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/providers/theme-provider";

type Stage = "email" | "code" | "password" | "done";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Forgot() {
  const { colors } = useTheme();
  const [stage, setStage] = useState<Stage>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [busyLabel, setBusyLabel] = useState("Sending your code");
  const [resendIn, setResendIn] = useState(0);
  const fieldRef = useRef<TextInput>(null);

  useEffect(() => {
    if (resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  function cleanEmail() {
    return email.trim().toLowerCase();
  }

  async function sendCode(resend = false) {
    Keyboard.dismiss();
    if (busy || (resend && resendIn > 0)) return;
    const clean = cleanEmail();
    if (!EMAIL_RE.test(clean)) {
      return toastWarn("Check your email", "Enter the email you signed up with.");
    }
    if (!supabase) {
      return toastError("Cloud is unavailable", "Check the app configuration and try again.");
    }

    setBusyLabel(resend ? "Sending a fresh code" : "Emailing your recovery code");
    setBusy(true);
    const r = await sendEmailOtp(clean, "reset");
    setBusy(false);
    if (!r.ok) {
      // Covers "no account uses this email" too — the server is the only place
      // that knows, and its wording is already the right thing to show.
      return toastError(resend ? "Could not resend the code" : "Could not send the code", r.error);
    }

    setCode("");
    setStage("code");
    setResendIn(30);
    toastInfo("Check your inbox", `We sent a 6-digit code to ${clean}.`);
  }

  async function verifyCode(value?: string) {
    const entered = (value ?? code).trim();
    if (busy) return;
    if (entered.length !== 6) {
      return toastWarn("Enter the complete code", "Use the 6 digits from your email.");
    }
    Keyboard.dismiss();
    setBusyLabel("Verifying your code");
    setBusy(true);
    const r = await verifyEmailOtp(cleanEmail(), entered, "reset");
    setBusy(false);
    if (!r.ok) {
      setCode("");
      return toastError("That code did not work", r.error);
    }
    // Verified — a session is live, which is what lets updateUser set the
    // password below.
    haptic("success");
    setStage("password");
  }

  async function savePassword() {
    if (busy) return;
    Keyboard.dismiss();
    if (password.length < 8) {
      return toastWarn("Stronger password", "Use at least 8 characters.");
    }
    if (password !== confirm) {
      return toastWarn("Passwords don't match", "Type the same password twice.");
    }
    if (!supabase) {
      return toastError("Cloud is unavailable", "Check the app configuration and try again.");
    }

    setBusyLabel("Saving your new password");
    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    setBusy(false);
    if (error) {
      return toastError("Could not update your password", error.message);
    }
    haptic("success");
    setStage("done");
    toastSuccess("Password updated", "You're signed in on this device.");
  }

  const title =
    stage === "email"
      ? "Reset your password."
      : stage === "code"
        ? "Check your inbox."
        : stage === "password"
          ? "Set a new password."
          : "You're back in.";

  const subtitle =
    stage === "email"
      ? "Enter your account email and we'll send a 6-digit recovery code."
      : stage === "code"
        ? `We sent a 6-digit code to ${cleanEmail()}. It expires in 10 minutes.`
        : stage === "password"
          ? "Use at least 8 characters. You'll stay signed in on this device."
          : "Your password is updated and your workspace is ready.";

  return (
    <AuthShell
      eyebrow="Password help"
      title={title}
      subtitle={subtitle}
      busy={busy}
      busyLabel={busyLabel}
    >
      {stage === "email" ? (
        <>
          <AuthField
            ref={fieldRef}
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
            returnKeyType="done"
            onSubmitEditing={() => void sendCode()}
          />
          <AuthActionButton
            label="Send recovery code"
            onPress={() => void sendCode()}
            disabled={busy}
            icon="paper-plane-outline"
          />
          <Link href="/(auth)/login" style={[s.login, { color: colors.blue }]}>
            Remembered it? Sign in
          </Link>
        </>
      ) : null}

      {stage === "code" ? (
        <>
          <AuthField
            icon="keypad-outline"
            label="6-digit code"
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete="one-time-code"
            maxLength={6}
            placeholder="123456"
            value={code}
            onChangeText={(v) => {
              const digits = v.replace(/\D/g, "").slice(0, 6);
              setCode(digits);
              if (digits.length === 6) void verifyCode(digits);
            }}
            style={s.codeInput}
            returnKeyType="done"
            onSubmitEditing={() => void verifyCode()}
          />
          <AuthActionButton
            label="Verify & continue"
            onPress={() => void verifyCode()}
            disabled={busy}
            icon="checkmark"
          />
          <View style={s.codeFooter}>
            <Touchable
              onPress={() => {
                setStage("email");
                setCode("");
              }}
              hitSlop={8}
            >
              <Text style={[s.footerAction, { color: colors.muted }]}>Use a different email</Text>
            </Touchable>
            {resendIn > 0 ? (
              <Text style={[s.footerAction, { color: colors.muted }]}>
                Resend in 0:{String(resendIn).padStart(2, "0")}
              </Text>
            ) : (
              <Touchable onPress={() => void sendCode(true)} hitSlop={8}>
                <Text style={[s.footerAction, { color: colors.blue }]}>Resend code</Text>
              </Touchable>
            )}
          </View>
        </>
      ) : null}

      {stage === "password" ? (
        <>
          <AuthField
            label="New password"
            isPassword
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            placeholder="At least 8 characters"
            value={password}
            onChangeText={setPassword}
            returnKeyType="next"
          />
          <AuthField
            label="Confirm new password"
            isPassword
            autoCapitalize="none"
            autoComplete="new-password"
            textContentType="newPassword"
            placeholder="Type it again"
            value={confirm}
            onChangeText={setConfirm}
            returnKeyType="done"
            onSubmitEditing={() => void savePassword()}
          />
          <AuthActionButton
            label="Save new password"
            onPress={() => void savePassword()}
            disabled={busy}
            icon="lock-closed-outline"
          />
        </>
      ) : null}

      {stage === "done" ? (
        <View style={s.done}>
          <View style={[s.doneIcon, { backgroundColor: colors.softMint }]}>
            <Ionicons name="shield-checkmark-outline" size={24} color={colors.green} />
          </View>
          <Text style={[s.doneTitle, { color: colors.text }]}>Password updated</Text>
          <Text style={[s.doneCopy, { color: colors.muted }]}>
            Next time, sign in with your new password.
          </Text>
          <AuthActionButton
            label="Go to my workspace"
            onPress={() => router.replace("/(tabs)/home")}
            icon="arrow-forward"
          />
        </View>
      ) : null}
    </AuthShell>
  );
}

const s = sheet({
  login: { textAlign: "center", fontWeight: "800", fontSize: 14, marginTop: 18 },
  codeInput: { fontSize: 22, fontWeight: "900", letterSpacing: 8 },
  codeFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 16,
  },
  footerAction: { fontSize: 13, fontWeight: "800" },
  done: { alignItems: "center", gap: 10, paddingVertical: 6 },
  doneIcon: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  doneTitle: { fontSize: 18, fontWeight: "900" },
  doneCopy: { fontSize: 14, lineHeight: 20, textAlign: "center", marginBottom: 8 },
});
