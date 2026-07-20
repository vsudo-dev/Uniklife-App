import { useRef, useState } from "react";
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Link, router } from "expo-router";
import { AuthField } from "@/components/auth-field";
import { AuthShell } from "@/components/auth-shell";
import { toastError, toastInfo, toastWarn } from "@/lib/feedback";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/providers/theme-provider";

export default function Forgot() {
  const { colors } = useTheme();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const fieldRef = useRef<TextInput>(null);

  async function submit() {
    Keyboard.dismiss();
    const clean = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean)) {
      return toastWarn("Check your email", "Enter the email you signed up with.");
    }
    if (!supabase) {
      return toastError("Cloud is unavailable", "Check the app configuration and try again.");
    }
    setBusy(true);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(clean);
      if (error) {
        toastError("Could not send reset link", error.message);
        return;
      }
      setSent(true);
      toastInfo("Check your inbox", "We sent a password reset link to your email.");
    } catch {
      toastError("Connection problem", "Check your internet connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      eyebrow="Password help"
      title="Reset your password."
      subtitle="Enter your email and we'll send you a secure link to set a new password."
      busy={busy}
      busyLabel="Sending reset link"
    >
      {sent ? (
        <View style={s.done}>
          <View style={[s.doneIcon, { backgroundColor: colors.softMint }]}>
            <Ionicons name="mail-open-outline" size={24} color={colors.green} />
          </View>
          <Text style={[s.doneTitle, { color: colors.text }]}>Reset link sent</Text>
          <Text style={[s.doneCopy, { color: colors.muted }]}>
            Check {email.trim().toLowerCase()} for a link to reset your password, then sign in.
          </Text>
          <Pressable
            onPress={() => router.replace("/(auth)/login")}
            style={({ pressed }) => [s.button, { backgroundColor: colors.blue, opacity: pressed ? 0.82 : 1 }]}
            accessibilityRole="button"
            accessibilityLabel="Back to sign in"
          >
            <Text style={s.buttonText}>Back to sign in</Text>
            <Ionicons name="arrow-forward" color="#fff" size={18} />
          </Pressable>
        </View>
      ) : (
        <>
          <AuthField
            ref={fieldRef}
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
            onSubmitEditing={() => void submit()}
          />
          <Pressable
            onPress={() => void submit()}
            disabled={busy}
            style={({ pressed }) => [s.button, { backgroundColor: colors.blue, opacity: pressed || busy ? 0.82 : 1 }]}
            accessibilityRole="button"
            accessibilityLabel="Send reset link"
          >
            <Text style={s.buttonText}>Send reset link</Text>
            <Ionicons name="arrow-forward" color="#fff" size={18} />
          </Pressable>
          <Link href="/(auth)/login" style={[s.login, { color: colors.blue }]}>
            Remembered it? Sign in
          </Link>
        </>
      )}
    </AuthShell>
  );
}

const s = StyleSheet.create({
  button: {
    height: 54,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 8,
    marginTop: 4,
    shadowColor: "#1D4ED8",
    shadowOpacity: 0.28,
    shadowRadius: 13,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  buttonText: { color: "#fff", fontSize: 16, fontWeight: "900" },
  login: { textAlign: "center", fontWeight: "800", fontSize: 14, marginTop: 18 },
  done: { alignItems: "center", gap: 10, paddingVertical: 6 },
  doneIcon: { width: 52, height: 52, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  doneTitle: { fontSize: 18, fontWeight: "900" },
  doneCopy: { fontSize: 13.5, lineHeight: 20, textAlign: "center", marginBottom: 8 },
});
