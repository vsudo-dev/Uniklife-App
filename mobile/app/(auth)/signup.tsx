import { useState } from "react";
import {
  Alert,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated from "react-native-reanimated";
import { Link, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AuthField } from "@/components/auth-field";
import { useKeyboardShift } from "@/lib/use-keyboard-shift";
import { supabase } from "@/lib/supabase";
import { colors } from "@/lib/theme";

export default function Signup() {
  const insets = useSafeAreaInsets();
  const { dockStyle } = useKeyboardShift(10);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function create() {
    Keyboard.dismiss();
    if (!name.trim() || !email.trim() || !password) {
      return Alert.alert("Missing details", "Name, email and password are required.");
    }
    if (password.length < 6) {
      return Alert.alert("Weak password", "Use at least 6 characters.");
    }
    if (!supabase) {
      return Alert.alert("Configuration needed", "Add Supabase values to mobile/.env.");
    }
    setBusy(true);
    const { error } = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { name: name.trim() } },
    });
    setBusy(false);
    if (error) Alert.alert("Could not create account", error.message);
    else {
      Alert.alert("Check your inbox", "Confirm your email, then sign in.");
      router.replace("/(auth)/login");
    }
  }

  return (
    <View style={s.page}>
      <Animated.View
        style={[
          s.dock,
          {
            paddingTop: Math.max(insets.top, 16),
            paddingBottom: Math.max(insets.bottom, 16),
          },
          dockStyle,
        ]}
      >
        <View style={s.card}>
          <Text style={s.brand}>unikbiz</Text>
          <Text style={s.title}>Create your profile</Text>
          <Text style={s.copy}>Join the network that moves business forward.</Text>

          <AuthField
            label="Full name"
            placeholder="Your name"
            autoCapitalize="words"
            textContentType="name"
            autoComplete="name"
            value={name}
            onChangeText={setName}
            returnKeyType="next"
            blurOnSubmit={false}
          />
          <AuthField
            label="Email"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            autoComplete="email"
            placeholder="you@company.com"
            value={email}
            onChangeText={setEmail}
            returnKeyType="next"
            blurOnSubmit={false}
          />
          <AuthField
            label="Password"
            isPassword
            placeholder="At least 6 characters"
            value={password}
            onChangeText={setPassword}
            returnKeyType="done"
            onSubmitEditing={() => void create()}
          />

          <Pressable
            onPress={() => void create()}
            disabled={busy}
            style={[s.button, busy && { opacity: 0.7 }]}
          >
            <Text style={s.buttonText}>{busy ? "Creating…" : "Create account"}</Text>
          </Pressable>

          <Link href="/(auth)/login" style={s.link}>
            Already have an account? Sign in
          </Link>
        </View>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bg },
  dock: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 20,
    justifyContent: "flex-end",
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 24,
    padding: 22,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: "#0F172A",
    shadowOpacity: 0.08,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  brand: {
    fontSize: 20,
    fontWeight: "900",
    color: colors.blue,
    letterSpacing: -0.8,
    marginBottom: 6,
  },
  title: { fontSize: 26, fontWeight: "800", color: colors.text },
  copy: { color: colors.muted, marginTop: 6, marginBottom: 18, lineHeight: 20 },
  button: {
    backgroundColor: colors.blue,
    borderRadius: 14,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  buttonText: { color: "white", fontWeight: "800", fontSize: 16 },
  link: {
    color: colors.blue,
    textAlign: "center",
    marginTop: 14,
    fontWeight: "700",
  },
});
