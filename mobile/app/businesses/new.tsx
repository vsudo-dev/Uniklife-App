/**
 * Create business — lightweight wizard (web create-business-wizard subset).
 */
import { useState } from "react";
import { Buildings } from "@/components/ui/app-icon";
import { BusinessLocationPicker } from "@/components/business/location-picker";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { Touchable } from "@/components/ui/press";
import { Stack, router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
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
  /* Where it is, pinned. The same component the web wizard uses, and like there
     it had been built and wired into nothing — every business created in the app
     was unmappable. */
  const [place, setPlace] = useState({ lat: null as number | null, lng: null as number | null, address: "", city: "" });
  const [blurb, setBlurb] = useState("");
  const [phone, setPhone] = useState("");
  const [website, setWebsite] = useState("");
  const [gst, setGst] = useState(false);
  const [published, setPublished] = useState(true);
  const [busy, setBusy] = useState(false);

  const scrollY = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      scrollY.value = e.contentOffset.y;
    },
  });
  const H = glassHeaderHeight(insets.top);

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
        city: (place.city || city).trim() || undefined,
        address: place.address.trim() || undefined,
        lat: place.lat,
        lng: place.lng,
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
    // Straight into settings, which is where the catalogue and the rest of the
    // details are added — the next thing anyone wants after creating a business.
    router.replace(
      `/businesses/${encodeURIComponent(res.business.slug || res.business.id)}/settings` as never,
    );
  }

  return (
    <KeyboardAvoidingView
      style={s.page}
      behavior={process.env.EXPO_OS === "ios" ? "padding" : undefined}
    >
      <Stack.Screen options={{ headerShown: false }} />

      <Animated.ScrollView
        contentInsetAdjustmentBehavior="never"
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={{
          padding: 16,
          paddingTop: H + 16,
          paddingBottom: 40 + insets.bottom,
          gap: 14,
        }}
      >
        <Text style={s.lead}>
          Create a business profile so people can find you in the directory.
        </Text>

        <Field label="Business name *" value={name} onChangeText={setName} placeholder="e.g. Nair Packaging Co." />
        <Field label="Category" value={category} onChangeText={setCategory} placeholder="Manufacturing, Trading…" />
        <Field label="City" value={place.city || city} onChangeText={(v) => { setCity(v); setPlace((q) => ({ ...q, city: v })); }} placeholder="Mumbai" />
        <BusinessLocationPicker
          value={place}
          onChange={(next) => {
            setPlace(next);
            if (next.city) setCity(next.city);
          }}
        />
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
            <Text style={s.switchHint}>Appear in the Uniklife directory</Text>
          </View>
          <Switch value={published} onValueChange={setPublished} trackColor={{ true: colors.blue }} />
        </View>

        <Touchable
          onPress={() => void submit()}
          disabled={busy}
          style={[s.submit, busy && { opacity: 0.6 }]}
        >
          {busy ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={s.submitText}>Create business</Text>
          )}
        </Touchable>
      </Animated.ScrollView>

      <GlassHeader
        title="New Business"
        back
        scrollY={scrollY}
      />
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
    borderCurve: "continuous" as const,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 14,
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
    borderCurve: "continuous" as const,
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
    borderCurve: "continuous" as const,
    paddingVertical: 15,
    alignItems: "center" as const,
    minHeight: 50,
    justifyContent: "center" as const,
  },
  submitText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800" as const,
  },
}));
