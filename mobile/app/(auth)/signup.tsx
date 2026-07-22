import { useRef, useState } from "react";
import { Keyboard, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Link, router } from "expo-router";
import { AuthActionButton } from "@/components/auth-action-button";
import { AuthField } from "@/components/auth-field";
import { AuthShell } from "@/components/auth-shell";
import { toastError, toastInfo, toastWarn } from "@/lib/feedback";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/providers/theme-provider";

export default function Signup() {
  const { colors } = useTheme();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const emailRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);

  async function create() {
    Keyboard.dismiss();
    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanName || !cleanEmail || !password) {
      return toastWarn("Complete your profile", "Name, email and password are required.");
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return toastWarn("Check your email", "Use a valid work email address.");
    }
    if (password.length < 6) {
      return toastWarn("Choose a stronger password", "Use at least 6 characters.");
    }
    if (!supabase) {
      return toastError("Cloud is unavailable", "Check the app configuration and try again.");
    }

    setBusy(true);
    try {
      const { data, error } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            name: cleanName,
            handle: cleanName
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, "-")
              .replace(/^-|-$/g, ""),
          },
        },
      });
      if (error) {
        toastError("Could not create your account", error.message);
        return;
      }
      if (data.user?.identities?.length === 0) {
        toastInfo("Account already exists", "Sign in with this email instead.");
        router.replace("/(auth)/login");
        return;
      }
      toastInfo("Check your inbox", "Confirm your email, then sign in to Unikbiz.");
      router.replace("/(auth)/login");
    } catch {
      toastError("Connection problem", "Check your internet connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Create account"
      title="Start building your business network."
      subtitle="Your profile unlocks people, opportunities and trusted commerce."
      busy={busy}
      busyLabel="Creating your profile"
    >
      <AuthField
        icon="person-outline"
        label="Full name"
        placeholder="Your name"
        autoCapitalize="words"
        textContentType="name"
        autoComplete="name"
        value={name}
        onChangeText={setName}
        returnKeyType="next"
        blurOnSubmit={false}
        onSubmitEditing={() => emailRef.current?.focus()}
      />
      <AuthField
        ref={emailRef}
        icon="business-outline"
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
        icon="shield-checkmark-outline"
        label="Create password"
        isPassword
        placeholder="At least 6 characters"
        value={password}
        onChangeText={setPassword}
        returnKeyType="done"
        onSubmitEditing={() => void create()}
      />
      <View style={[styles.note, { backgroundColor: colors.softBlue }]}>
        <Ionicons name="shield-checkmark-outline" size={19} color={colors.blue} />
        <Text style={[styles.noteText, { color: colors.muted }]}>
          Your account is private by default. You choose what your network sees.
        </Text>
      </View>
      <AuthActionButton
        label="Create secure account"
        onPress={() => void create()}
        disabled={busy}
        icon="sparkles"
      />
      <Text style={[styles.consent, { color: colors.muted3 }]}>
        By continuing you agree to our{" "}
        <Link href={"/legal/terms" as never} style={{ color: colors.blue, fontWeight: "700" }}>
          Terms
        </Link>{" "}
        and{" "}
        <Link href={"/legal/privacy" as never} style={{ color: colors.blue, fontWeight: "700" }}>
          Privacy Policy
        </Link>
        .
      </Text>
      <Link href="/(auth)/login" style={[styles.login, { color: colors.blue }]}>
        Already a member? Sign in
      </Link>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  note: {
    padding: 12,
    borderRadius: 14,
    flexDirection: "row",
    gap: 9,
    alignItems: "flex-start",
    marginTop: -1,
    marginBottom: 15,
  },
  noteText: { fontSize: 12.5, lineHeight: 18, flex: 1, fontWeight: "500" },
  consent: {
    textAlign: "center",
    fontSize: 11.5,
    lineHeight: 17,
    fontWeight: "500",
    marginTop: 12,
    paddingHorizontal: 8,
  },
  login: { textAlign: "center", fontWeight: "800", fontSize: 14, marginTop: 14 },
});
