/**
 * Create business — lightweight wizard (web create-business-wizard subset).
 */
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Stack, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { createBusiness } from "@/lib/business-profiles";
import { useSession } from "@/providers/session-provider";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastError, toastInfo, toastWarn } from "@/lib/feedback";

export default function NewBusiness() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const { session } = useSession();
  const myId = session?.user?.id ?? null;

  const [name, setName] = useState("");
  const [category, setCategory] = useState("");
  const [city, setCity] = useState("");
  const [blurb, setBlurb] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [gst, setGst] = useState(false);
  const [published, setPublished] = useState(true);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!name.trim()) {
      return toastWarn("Name required", "Enter your business name.");
    }
    if (!myId) {
      return toastInfo("Sign in", "Sign in to create a business.");
    }
    setBusy(true);
    const res = await createBusiness(
      {
        name: name.trim(),
        category: category.trim() || undefined,
        city: city.trim() || undefined,
        blurb: blurb.trim() || undefined,
        phone: phone.trim() || undefined,
        website: website.trim() || undefined,
        gst,
        published,
      },
      myId,
    );
    setBusy(false);
    if (!res.ok || !res.business) {
      return toastError("Could not create", res.error || "Try again.");
    }
    router.replace(
      `/businesses/${encodeURIComponent(res.business.slug || res.business.id)}/workspace` as never,
    );
  }

  return (
    <KeyboardAvoidingView
      style={[s.page, { paddingTop: insets.top }]}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <Stack.Screen options={{ headerShown: false }} />
      <View style={s.topBar}>
        <Pressable onPress={() => router.back()} style={s.iconBtn} hitSlop={10}>
          <Ionicons name="close" size={24} color={colors.text} />
        </Pressable>
        <Text style={s.topTitle}>New business</Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ padding: 16, paddingBottom: 40 + insets.bottom, gap: 14 }}
      >
        <Text style={s.lead}>
          Create a business profile to list products, receive enquiries, and open your workspace.
        </Text>

        <Field label="Business name *" value={name} onChangeText={setName} placeholder="e.g. Nair Packaging Co." />
        <Field label="Category" value={category} onChangeText={setCategory} placeholder="Manufacturing, Trading…" />
        <Field label="City" value={city} onChangeText={setCity} placeholder="Mumbai" />
        <Field
          label="About"
          value={blurb}
          onChangeText={setBlurb}
          placeholder="What you make or supply…"
          multiline
        />
        <Field label="Phone" value={phone} onChangeText={setPhone} placeholder="+91 …" keyboardType="phone-pad" />
        <Field label="Website" value={website} onChangeText={setWebsite} placeholder="yourbrand.com" autoCapitalize="none" />

        <View style={s.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.switchLabel}>GST registered</Text>
            <Text style={s.switchHint}>Shown as verified on your public page</Text>
          </View>
          <Switch value={gst} onValueChange={setGst} trackColor={{ true: colors.blue }} />
        </View>
        <View style={s.switchRow}>
          <View style={{ flex: 1 }}>
            <Text style={s.switchLabel}>Publish publicly</Text>
            <Text style={s.switchHint}>Appear in directory & marketplace</Text>
          </View>
          <Switch value={published} onValueChange={setPublished} trackColor={{ true: colors.blue }} />
        </View>

        <Pressable
          onPress={() => void submit()}
          disabled={busy}
          style={[s.submit, busy && { opacity: 0.6 }]}
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={s.submitText}>Create & open workspace</Text>
          )}
        </Pressable>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
  keyboardType,
  autoCapitalize,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: "default" | "phone-pad";
  autoCapitalize?: "none" | "sentences";
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.muted3}
        style={[s.input, multiline && s.inputMulti]}
        multiline={multiline}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        textAlignVertical={multiline ? "top" : "center"}
      />
    </View>
  );
}

const useStyles = createThemedStyles((c) => ({
  page: { flex: 1, backgroundColor: c.bg },
  topBar: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    paddingHorizontal: 8,
    paddingVertical: 8,
    backgroundColor: c.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: c.border,
  },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  topTitle: {
    flex: 1,
    textAlign: "center" as const,
    fontSize: 16,
    fontWeight: "800" as const,
    color: c.text,
  },
  lead: {
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 20,
  },
  field: { gap: 6 },
  label: {
    fontSize: 12,
    fontWeight: "700" as const,
    color: c.muted,
  },
  input: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    backgroundColor: c.card,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    fontWeight: "500" as const,
    color: c.text,
  },
  inputMulti: { minHeight: 88, paddingTop: 12 },
  switchRow: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: c.card,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  switchLabel: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
  },
  switchHint: {
    marginTop: 2,
    fontSize: 12,
    fontWeight: "500" as const,
    color: c.muted,
  },
  submit: {
    marginTop: 8,
    backgroundColor: c.blue,
    borderRadius: 14,
    paddingVertical: 15,
    alignItems: "center" as const,
    minHeight: 50,
    justifyContent: "center" as const,
  },
  submitText: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "800" as const,
  },
}));
