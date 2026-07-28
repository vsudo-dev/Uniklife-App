import { useEffect, useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { sheet } from "@/lib/sheet";
import { Touchable } from "@/components/ui/press";
import { Ionicons } from "@expo/vector-icons";
import { Link, router } from "expo-router";
import { GoogleMark } from "@/components/google-mark";
import { isGoogleEnabled, signInWithGoogle } from "@/lib/google-auth";
import { AuthActionButton } from "@/components/auth-action-button";
import { AuthField } from "@/components/auth-field";
import { AuthShell } from "@/components/auth-shell";
import { toastError, toastWarn } from "@/lib/feedback";
import { storage } from "@/lib/storage";
import { supabase } from "@/lib/supabase";
import { useMobileConfig } from "@/providers/mobile-config-provider";
import { useTheme } from "@/providers/theme-provider";

const REMEMBER_KEY = "ub-login-email";

export default function Login() {
  const { colors } = useTheme();
  const { config } = useMobileConfig();
  const { appName, tagline } = config.branding;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [remember, setRemember] = useState(true);
  const [busy, setBusy] = useState(false);
  const passwordRef = useRef<TextInput>(null);
  /**
   * Whether to offer Google at all.
   *
   * Starts true so the button is there on the first frame — waiting on a network
   * read would make it pop in after the screen has settled, which reads as a
   * glitch. An admin switching the provider off removes it a moment later.
   */
  const [googleOn, setGoogleOn] = useState(true);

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

  async function googleSignIn() {
    setBusy(true);
    const res = await signInWithGoogle();
    setBusy(false);
    // A dismissed sheet is a decision, not an error — say nothing.
    if (res.cancelled) return;
    if (res.error) {
      toastError("Could not sign in with Google", res.error);
      return;
    }
    // The session listener in SessionProvider routes on its own once the session
    // lands, so this only needs to leave the auth stack.
    router.replace("/(tabs)/home");
  }

  async function login() {
    Keyboard.dismiss();
    const clean = email.trim().toLowerCase();
    if (!clean || !password) {
      return toastWarn(
        "Complete your details",
        "Enter your email and password to continue.",
      );
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      return toastWarn("Check your email", "Use a valid work email address.");
    }
    if (!supabase) {
      return toastError(
        "Cloud is unavailable",
        "Check the app configuration and try again.",
      );
    }

    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: clean,
        password,
      });
      if (error) {
        toastError(
          "Could not sign in",
          error.message.includes("Invalid")
            ? "Your email or password is incorrect."
            : error.message,
        );
        return;
      }
      if (remember) storage.setString(REMEMBER_KEY, clean);
      else storage.remove(REMEMBER_KEY);
      router.replace("/(tabs)/home");
    } catch {
      toastError("Connection problem", "Check your internet connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Welcome back"
      title="Your next opportunity is waiting."
      subtitle={tagline || "Sign in to your network, conversations and business workspace."}
      busy={busy}
      busyLabel="Signing you in"
    >
      <AuthField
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
        ref={passwordRef}
        icon="key-outline"
        label="Password"
        isPassword
        placeholder="Your password"
        value={password}
        onChangeText={setPassword}
        returnKeyType="done"
        onSubmitEditing={() => void login()}
      />
      <View style={styles.row}>
        <Touchable
          onPress={() => setRemember((value) => !value)}
          style={styles.remember}
          accessibilityRole="checkbox"
          checked={remember}
          haptics="selection"
          scaleTo={0.97}
          accessibilityLabel="Remember me"
        >
          <Ionicons
            name={remember ? "checkmark-circle" : "ellipse-outline"}
            size={20}
            color={remember ? colors.blue : colors.muted}
          />
          <Text style={[styles.rememberText, { color: colors.muted }]}>Remember email</Text>
        </Touchable>
        <Link href="/(auth)/forgot" style={[styles.forgot, { color: colors.blue }]}>
          Forgot password?
        </Link>
      </View>
      <AuthActionButton
        label="Sign in securely"
        onPress={() => void login()}
        disabled={busy}
      />

      {googleOn ? (
        <>
          <View style={styles.divider}>
            <View style={[styles.line, { backgroundColor: colors.border }]} />
            <Text style={[styles.or, { color: colors.muted }]}>OR</Text>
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
            accessibilityLabel="Continue with Google"
          >
            <GoogleMark size={18} />
            <Text style={[styles.googleText, { color: colors.text }]}>
              Continue with Google
            </Text>
          </Touchable>
        </>
      ) : null}
      <View style={styles.divider}>
        <View style={[styles.line, { backgroundColor: colors.border }]} />
        <Text style={[styles.or, { color: colors.muted }]}>NEW TO {appName.toUpperCase()}?</Text>
        <View style={[styles.line, { backgroundColor: colors.border }]} />
      </View>
      <Link href="/(auth)/signup" style={[styles.signup, { color: colors.blue }]}>
        Create your business profile
      </Link>
      <Text style={[styles.trust, { color: colors.muted }]}>Encrypted session · Built for business</Text>
    </AuthShell>
  );
}

const styles = sheet({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: -2,
    marginBottom: 14,
  },
  remember: { flexDirection: "row", alignItems: "center", gap: 7, minHeight: 34 },
  rememberText: { fontSize: 14, fontWeight: "600" },
  forgot: { fontSize: 14, fontWeight: "800" },
  divider: { flexDirection: "row", alignItems: "center", gap: 9, marginVertical: 18 },
  google: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    minHeight: 50,
    borderRadius: 14,
    borderCurve: "continuous",
    borderWidth: 1,
  },
  googleText: { fontSize: 15, fontWeight: "700" },
  line: { height: 1, flex: 1 },
  or: { fontSize: 9, fontWeight: "900", letterSpacing: 0.7 },
  signup: { textAlign: "center", fontWeight: "800", fontSize: 14 },
  trust: { textAlign: "center", marginTop: 14, fontSize: 11, fontWeight: "600" },
});
