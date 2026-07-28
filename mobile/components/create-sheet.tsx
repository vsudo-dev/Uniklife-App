/**
 * The shell every focused create screen shares.
 *
 * Requirement, Product, Community and Event stopped being modes of the post composer,
 * but the first attempt only hid its type chips — which left every one of them still
 * wearing a status box, an audience picker and a Post button. It still read as "a post
 * with extra fields", because it still was one.
 *
 * These are separate screens instead. This file is the part they have in common: a
 * header, a keyboard-safe scroll area, a single primary action pinned to the bottom, and
 * the two controls that recur (which business, which photos). Everything else is the
 * screen's own fields and nothing more.
 *
 * Deliberately not a modal: on Android the back gesture, the hardware back button and a
 * half-filled form interact badly inside a modal, and a route gets all three for free.
 */
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { Touchable } from "@/components/ui/press";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { toastError, toastInfo } from "@/lib/feedback";
import { uploadFileViaGateway } from "@/lib/storage-upload";

/* ------------------------------------------------------------------ */
/* Scaffold                                                            */
/* ------------------------------------------------------------------ */

export function CreateSheetScreen({
  title,
  subtitle,
  actionLabel,
  actionIcon = "checkmark",
  canSubmit,
  submitting,
  onSubmit,
  children,
}: {
  title: string;
  subtitle?: string;
  actionLabel: string;
  actionIcon?: keyof typeof Ionicons.glyphMap;
  canSubmit: boolean;
  submitting: boolean;
  onSubmit: () => void;
  children: React.ReactNode;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const headerH = glassHeaderHeight(insets.top);

  return (
    <View style={s.screen}>
      <GlassHeader title={title} subtitle={subtitle} onBack={() => router.back()} />
      <KeyboardAvoidingView
        style={s.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        keyboardVerticalOffset={headerH}
      >
        <ScrollView
          contentContainerStyle={{ paddingTop: headerH + 12, paddingHorizontal: 16, paddingBottom: 24 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {children}
        </ScrollView>

        <View style={[s.footer, { paddingBottom: Math.max(insets.bottom, 12) }]}>
          <Touchable
            onPress={onSubmit}
            disabled={!canSubmit || submitting}
            style={[s.action, (!canSubmit || submitting) && s.actionOff]}
            scaleTo={0.97}
            haptics="medium"
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <>
                <Ionicons name={actionIcon} size={18} color="#fff" />
                <Text style={s.actionText}>{actionLabel}</Text>
              </>
            )}
          </Touchable>
        </View>
      </KeyboardAvoidingView>
      <View style={{ position: "absolute", opacity: 0 }} pointerEvents="none">
        {/* Keeps `colors` referenced when a screen renders no themed child. */}
        <Text style={{ color: colors.text }} />
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Field                                                               */
/* ------------------------------------------------------------------ */

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const s = useStyles();
  return (
    <View style={s.field}>
      <Text style={s.fieldLabel}>{label}</Text>
      {children}
      {hint ? <Text style={s.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

export function TextField({
  value,
  onChangeText,
  placeholder,
  multiline,
  keyboardType,
  autoFocus,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: "default" | "numeric";
  autoFocus?: boolean;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.muted}
      style={[s.input, multiline && s.inputMulti]}
      multiline={multiline}
      keyboardType={keyboardType}
      autoFocus={autoFocus}
      textAlignVertical={multiline ? "top" : "center"}
    />
  );
}

/** Horizontal single-choice chips — mode, membership, category. */
export function ChipRow<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const s = useStyles();
  return (
    <View style={s.chipRow}>
      {options.map((o) => (
        <Touchable
          key={o.id}
          onPress={() => onChange(o.id)}
          style={[s.chip, value === o.id && s.chipOn]}
          scaleTo={0.96}
          haptics="selection"
          selected={value === o.id}
        >
          <Text style={[s.chipText, value === o.id && s.chipTextOn]}>{o.label}</Text>
        </Touchable>
      ))}
    </View>
  );
}

/* ------------------------------------------------------------------ */
/* Business picker                                                     */
/* ------------------------------------------------------------------ */

export type PickableBusiness = { id: string; name: string };

/**
 * Which business is posting.
 *
 * One business fills itself in and shows as a plain line — there is no decision to make.
 * Several give chips. None shows a way to create one, because a disabled button with no
 * explanation is the version of this that gets reported as "it doesn't work".
 */
export function BusinessPicker({
  businesses,
  value,
  onChange,
  emptyCopy,
}: {
  businesses: PickableBusiness[];
  value: string | null;
  onChange: (id: string) => void;
  emptyCopy: string;
}) {
  const s = useStyles();
  const { colors } = useTheme();

  if (businesses.length === 0) {
    return (
      <View style={s.needBiz}>
        <Ionicons name="business-outline" size={22} color={colors.muted} />
        <Text style={s.needBizTitle}>A business workspace is needed</Text>
        <Text style={s.needBizCopy}>{emptyCopy}</Text>
        <Touchable
          onPress={() => router.push("/businesses" as never)}
          style={s.needBizBtn}
          scaleTo={0.96}
          haptics="medium"
        >
          <Text style={s.needBizBtnText}>Create your business</Text>
        </Touchable>
      </View>
    );
  }

  if (businesses.length === 1) {
    return (
      <View style={s.oneBiz}>
        <Ionicons name="business" size={16} color={colors.blue} />
        <Text style={s.oneBizName}>{businesses[0].name}</Text>
        <Text style={s.oneBizHint}>Posting as your business</Text>
      </View>
    );
  }

  return (
    <Field label="Business">
      <View style={s.chipRow}>
        {businesses.map((b) => (
          <Touchable
            key={b.id}
            onPress={() => onChange(b.id)}
            style={[s.chip, value === b.id && s.chipOn]}
            scaleTo={0.96}
            haptics="selection"
            selected={value === b.id}
          >
            <Text style={[s.chipText, value === b.id && s.chipTextOn]}>{b.name}</Text>
          </Touchable>
        ))}
      </View>
    </Field>
  );
}

/* ------------------------------------------------------------------ */
/* Photos                                                              */
/* ------------------------------------------------------------------ */

export type LocalPhoto = { uri: string; mime: string };

/**
 * Photos, uploaded on submit rather than on pick.
 *
 * Abandoning a half-filled sheet then leaves nothing behind in storage — which happens a
 * lot when someone opens "Add a product", attaches four photos and changes their mind.
 */
export function PhotoRow({
  photos,
  setPhotos,
  max = 4,
  label = "Photos",
}: {
  photos: LocalPhoto[];
  setPhotos: (next: LocalPhoto[]) => void;
  max?: number;
  label?: string;
}) {
  const s = useStyles();
  const { colors } = useTheme();

  async function pick() {
    if (photos.length >= max) {
      toastInfo(`Up to ${max} photos`);
      return;
    }
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      toastError("Photo access is off", "Allow photo access to attach images.");
      return;
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsMultipleSelection: true,
      selectionLimit: max - photos.length,
      quality: 0.9,
    });
    if (res.canceled) return;
    setPhotos([
      ...photos,
      ...res.assets.map((a) => ({ uri: a.uri, mime: a.mimeType || "image/jpeg" })),
    ]);
  }

  return (
    <Field label={`${label} (${photos.length}/${max})`}>
      <View style={s.photoRow}>
        {photos.map((p, i) => (
          <View key={p.uri} style={s.photo}>
            <Image source={{ uri: p.uri }} style={s.photoImg} contentFit="cover" />
            <Touchable
              onPress={() => setPhotos(photos.filter((_, k) => k !== i))}
              style={s.photoX}
              hitSlop={8}
            >
              <Ionicons name="close" size={12} color="#fff" />
            </Touchable>
          </View>
        ))}
        {photos.length < max ? (
          <Touchable onPress={() => void pick()} style={s.photoAdd} scaleTo={0.96}>
            <Ionicons name="image-outline" size={20} color={colors.muted} />
          </Touchable>
        ) : null}
      </View>
    </Field>
  );
}

/** Uploads the picked photos and returns their public URLs, in order. */
export async function uploadPhotos(photos: LocalPhoto[]): Promise<string[]> {
  const urls: string[] = [];
  for (const p of photos) {
    const res = await uploadFileViaGateway({ uri: p.uri, type: p.mime, kind: "image" });
    if (res.url) urls.push(res.url);
  }
  return urls;
}

/* ------------------------------------------------------------------ */

const useStyles = createThemedStyles((c) => ({
  screen: { flex: 1, backgroundColor: c.bg },
  flex: { flex: 1 },

  field: { marginBottom: 14 },
  fieldLabel: {
    fontSize: 12,
    fontWeight: "800" as const,
    color: c.muted,
    marginBottom: 6,
    letterSpacing: 0.2,
  },
  fieldHint: { marginTop: 5, fontSize: 12, color: c.muted },
  input: {
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
    color: c.text,
  },
  inputMulti: { minHeight: 96, paddingTop: 12 },

  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  chipOn: { backgroundColor: c.blue, borderColor: c.blue },
  chipText: { fontSize: 13, fontWeight: "700" as const, color: c.muted },
  chipTextOn: { color: "#fff" },

  oneBiz: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    marginBottom: 14,
    borderRadius: 12,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  oneBizName: { fontSize: 14, fontWeight: "800" as const, color: c.text },
  oneBizHint: { marginLeft: "auto" as const, fontSize: 11, color: c.muted },

  needBiz: {
    alignItems: "center" as const,
    gap: 6,
    padding: 20,
    marginBottom: 14,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  needBizTitle: { fontSize: 15, fontWeight: "800" as const, color: c.text },
  needBizCopy: { fontSize: 13, lineHeight: 19, color: c.muted, textAlign: "center" as const },
  needBizBtn: {
    marginTop: 8,
    paddingHorizontal: 18,
    paddingVertical: 11,
    borderRadius: 999,
    backgroundColor: c.blue,
  },
  needBizBtnText: { color: "#fff", fontSize: 14, fontWeight: "800" as const },

  photoRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  photo: { width: 76, height: 76, borderRadius: 12, overflow: "hidden" as const },
  photoImg: { width: "100%" as const, height: "100%" as const },
  photoX: {
    position: "absolute" as const,
    top: 4,
    right: 4,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  photoAdd: {
    width: 76,
    height: 76,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed" as const,
    borderColor: c.border,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },

  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairline,
    backgroundColor: c.card,
  },
  action: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    paddingVertical: 15,
    borderRadius: 14,
    backgroundColor: c.blue,
  },
  actionOff: { opacity: 0.45 },
  actionText: { color: "#fff", fontSize: 16, fontWeight: "800" as const },
}));
