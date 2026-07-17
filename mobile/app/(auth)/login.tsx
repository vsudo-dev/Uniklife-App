import { useState } from "react";
import {
  Alert,
  Image,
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

/**
 * Login: bottom-docked form that rises with the keyboard (X / Instagram style).
 * Password field always stays visible above the keypad.
 */
export default function Login() {
  const insets = useSafeAreaInsets();
  const { dockStyle, heroStyle } = useKeyboardShift(10);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function login() {
    Keyboard.dismiss();
    if (!email.trim() || !password) {
      return Alert.alert("Missing details", "Enter your email and password to continue.");
    }
    if (!supabase) {
      return Alert.alert("Configuration needed", "Add Supabase values to mobile/.env.");
    }
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (error) Alert.alert("Could not sign in", error.message);
    else router.replace("/(tabs)/home");
  }

  return (
    <View style={s.page}>
      <Animated.View style={[s.artWrap, heroStyle]} pointerEvents="none">
        <Image source={require("@/assets/network-hero.png")} style={s.art} />
      </Animated.View>

      {/* Docked sheet — animated `bottom` tracks keyboard height */}
      <Animated.View
        style={[
          s.dock,
          { paddingBottom: Math.max(insets.bottom, 16) },
          dockStyle,
        ]}
      >
        <View style={s.sheet}>
          <View style={s.grabber} />
          <Text style={s.brand}>unikbiz</Text>
          <Text style={s.title}>Your business network, in motion.</Text>
          <Text style={s.copy}>
            Connect, trade and grow with people who move business forward.
          </Text>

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
            placeholder="Your password"
            value={password}
            onChangeText={setPassword}
            returnKeyType="done"
            onSubmitEditing={() => void login()}
          />

          <Pressable
            onPress={() => void login()}
            disabled={busy}
            style={[s.button, busy && { opacity: 0.7 }]}
          >
            <Text style={s.buttonText}>{busy ? "Signing in…" : "Continue"}</Text>
          </Pressable>

          <Link href="/(auth)/signup" style={s.link}>
            New here? Create your account
          </Link>
        </View>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#DDEBFF" },
  artWrap: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "48%",
  },
  art: { width: "100%", height: "100%", resizeMode: "cover" },
  dock: {
    position: "absolute",
    left: 0,
    right: 0,
    // bottom driven by Reanimated (keyboard height)
    bottom: 0,
  },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 24,
    paddingTop: 12,
    paddingBottom: 20,
    // Soft lift shadow over the keypad edge
    shadowColor: "#0F172A",
    shadowOpacity: 0.12,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: -6 },
    elevation: 16,
  },
  grabber: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.border,
    marginBottom: 14,
  },
  brand: {
    fontSize: 26,
    fontWeight: "900",
    color: colors.blue,
    letterSpacing: -1,
  },
  title: {
    fontSize: 24,
    fontWeight: "800",
    color: colors.text,
    marginTop: 10,
    lineHeight: 30,
  },
  copy: {
    color: colors.muted,
    lineHeight: 20,
    marginTop: 6,
    marginBottom: 16,
    fontSize: 14,
  },
  button: {
    backgroundColor: colors.blue,
    borderRadius: 14,
    height: 52,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 6,
  },
  buttonText: { color: "white", fontSize: 16, fontWeight: "800" },
  link: {
    color: colors.blue,
    textAlign: "center",
    marginTop: 14,
    fontWeight: "700",
  },
});
