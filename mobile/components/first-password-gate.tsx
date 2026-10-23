/* ---------------------------------------------------------------------------
   First-password gate.

   Staff-created members (bulk Excel/CSV import, or a single "Add member")
   arrive with `profiles.must_set_password = true` and no password they know —
   they get in with an email OTP. Until they choose one, the app is replaced by
   a set-password screen, the same replace-the-app pattern as the device-limit
   and maintenance gates. See migration 0229.

   - Sets the password with auth.updateUser, THEN clears the flag through the
     self-only definer RPC `mark_password_set()`. Order matters: clearing first
     would let a failed password write drop the member into the app with no
     credential.
   - If the password saved but the flag write failed, "Continue" retries only
     the flag — never asks for the password again.
   - A failed read of the flag fails open: nobody is locked out of the app over
     a network blip, and the next sign-in or app start checks again.
--------------------------------------------------------------------------- */
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AuthField } from "@/components/auth-field";
import { AuthActionButton } from "@/components/auth-action-button";
import { Touchable } from "@/components/ui/press";
import { toastError, toastSuccess, toastWarn } from "@/lib/feedback";
import { haptic } from "@/lib/haptics";
import { supabase } from "@/lib/supabase";
import { clearUserScopedData } from "@/lib/session-teardown";
import { sheet } from "@/lib/sheet";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";
import { friendlyError } from "@/lib/friendly-error";

export function FirstPasswordGate({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const uid = session?.user?.id ?? null;
  const [mustSet, setMustSet] = useState(false);

  useEffect(() => {
    setMustSet(false);
    if (!uid || !supabase) return;
    let alive = true;
    void supabase
      .from("profiles")
      .select("must_set_password")
      .eq("id", uid)
      .maybeSingle()
      .then(({ data }) => {
        if (alive) setMustSet(data?.must_set_password === true);
      }, () => {
        /* fail open */
      });
    return () => {
      alive = false;
    };
  }, [uid]);

  if (uid && mustSet) {
    return <SetFirstPassword email={session?.user?.email ?? ""} onDone={() => setMustSet(false)} />;
  }
  return <>{children}</>;
}

function SetFirstPassword({ email, onDone }: { email: string; onDone: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  // True once auth accepted the password; from then on only the flag is retried.
  const [saved, setSaved] = useState(false);

  const clearFlag = useCallback(async () => {
    const { error } = await supabase!.rpc("mark_password_set");
    if (error) {
      toastError("Password saved, but we couldn't finish", "Check your connection and tap Continue.");
      return;
    }
    haptic("success");
    toastSuccess("Password set", "Use it next time you sign in.");
    onDone();
  }, [onDone]);

  async function submit() {
    if (busy || !supabase) return;
    if (saved) {
      setBusy(true);
      await clearFlag();
      setBusy(false);
      return;
    }
    if (password.length < 8) return toastWarn("Stronger password", "Use at least 8 characters.");
    if (password !== confirm) return toastWarn("Passwords don't match", "Type the same password twice.");

    setBusy(true);
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      setBusy(false);
      // Members sent a temporary password must pick a different one.
      const same = /same|different/i.test(error.message);
      return toastError(
        same ? "Choose a new password" : "Could not save your password",
        same ? "It has to be different from the one you were sent." : friendlyError(error),
      );
    }
    setSaved(true);
    await clearFlag();
    setBusy(false);
  }

  async function signOut() {
    try {
      await supabase?.auth.signOut({ scope: "local" });
    } catch {
      /* local sign-out still clears below */
    }
    clearUserScopedData();
  }

  return (
    <KeyboardAvoidingView
      style={{ flex: 1, backgroundColor: colors.bg }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[s.wrap, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 32 }]}
      >
        <Text style={[s.title, { color: colors.text }]}>Set your password</Text>
        <Text style={[s.message, { color: colors.muted }]}>
          {`Welcome to Uniklife! Your account${email ? ` (${email})` : ""} was created for you. Choose a password to finish — you can still sign in with an email code any time.`}
        </Text>

        {saved ? null : (
          <View style={{ gap: 4 }}>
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
              label="Confirm password"
              isPassword
              autoCapitalize="none"
              autoComplete="new-password"
              textContentType="newPassword"
              placeholder="Type it again"
              value={confirm}
              onChangeText={setConfirm}
              returnKeyType="done"
              onSubmitEditing={() => void submit()}
            />
          </View>
        )}

        <AuthActionButton
          label={saved ? "Continue" : "Save password"}
          onPress={() => void submit()}
          disabled={busy}
          icon={saved ? "arrow-forward" : "lock-closed-outline"}
        />

        <Touchable onPress={() => void signOut()} disabled={busy} style={s.secondary} accessibilityRole="button">
          <Text style={[s.secondaryText, { color: colors.blue }]}>Sign out</Text>
        </Touchable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = sheet({
  wrap: { paddingHorizontal: 20, gap: 14, alignItems: "stretch" },
  title: { fontSize: 24, fontWeight: "900", textAlign: "center" },
  message: { fontSize: 14, fontWeight: "500", textAlign: "center", lineHeight: 21, marginBottom: 8 },
  secondary: { marginTop: 4, minHeight: 44, alignItems: "center", justifyContent: "center" },
  secondaryText: { fontSize: 14, fontWeight: "700" },
});
