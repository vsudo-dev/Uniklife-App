/**
 * The shell every focused create screen shares.
 *
 * Community and Event are not "a post with extra fields".
 * This file is the part they have in common: a header, a keyboard-safe scroll,
 * one primary action, and the recurring controls (which business, which photos).
 *
 * The chrome used to be a 2015 form: 12px 800-weight labels, 1px borders, blue
 * filled chips. That is why the create sheets read as admin tools rather than
 * as part of the app. The tokens now match Explore — white cards, mint selection, soft
 * shadow, hierarchy from size and colour.
 */
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";
import { AppIcon, Check, CheckCircle2, Briefcase, Camera, X, Plus } from "@/components/ui/app-icon";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { Touchable } from "@/components/ui/press";
import {
  SceneIcon,
  type ExploreIllustrationId,
} from "@/components/ui/explore-illustrations";
import { createThemedStyles } from "@/lib/themed-styles";
import { FONT, LINE, LIST, TEXT, TYPE } from "@/lib/design";
import { shadow } from "@/lib/shadow";
import { useTheme } from "@/providers/theme-provider";
import { toastInfo } from "@/lib/feedback";
import { uploadFileViaGateway } from "@/lib/storage-upload";

/* ------------------------------------------------------------------ */
/* Scaffold                                                            */
/* ------------------------------------------------------------------ */

export function CreateSheetScreen({
  title,
  subtitle,
  actionLabel,
  actionIcon = "check",
  canSubmit,
  submitting,
  onSubmit,
  children,
}: {
  title: string;
  subtitle?: string;
  actionLabel: string;
  actionIcon?: string;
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
          contentContainerStyle={{
            paddingTop: headerH + 16,
            paddingHorizontal: LIST.padH,
            paddingBottom: 28,
            gap: 14,
          }}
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
                <AppIcon name={actionIcon} size={18} color="#fff" strokeWidth={2.4} />
                <Text style={s.actionText}>{actionLabel}</Text>
              </>
            )}
          </Touchable>
        </View>
      </KeyboardAvoidingView>
      <View style={{ position: "absolute", opacity: 0 }} pointerEvents="none">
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
  style,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const s = useStyles();
  return (
    <View style={[s.field, style]}>
      <Text style={s.fieldLabel}>{label}</Text>
      {children}
      {hint ? <Text style={s.fieldHint}>{hint}</Text> : null}
    </View>
  );
}

export function FieldRow({ children }: { children: React.ReactNode }) {
  const s = useStyles();
  return <View style={s.fieldRow}>{children}</View>;
}

export function SectionCard({
  title,
  hint,
  children,
}: {
  title?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const s = useStyles();
  return (
    <View style={s.section}>
      {title ? <Text style={s.sectionTitle}>{title}</Text> : null}
      {hint ? <Text style={s.sectionHint}>{hint}</Text> : null}
      <View style={title || hint ? s.sectionBody : undefined}>{children}</View>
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
  prefix,
}: {
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  keyboardType?: "default" | "numeric";
  autoFocus?: boolean;
  prefix?: string;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  if (prefix) {
    return (
      <View style={s.inputWrap}>
        <Text style={s.inputPrefix}>{prefix}</Text>
        <TextInput
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.muted3}
          style={[s.input, s.inputBare, multiline && s.inputMulti]}
          multiline={multiline}
          keyboardType={keyboardType}
          autoFocus={autoFocus}
          textAlignVertical={multiline ? "top" : "center"}
        />
      </View>
    );
  }
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.muted3}
      style={[s.input, multiline && s.inputMulti]}
      multiline={multiline}
      keyboardType={keyboardType}
      autoFocus={autoFocus}
      textAlignVertical={multiline ? "top" : "center"}
    />
  );
}

/** Quiet wrapping pills — categories and other long lists. */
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
      {options.map((o) => {
        const on = value === o.id;
        return (
          <Touchable
            key={o.id}
            onPress={() => onChange(o.id)}
            style={[s.chip, on && s.chipOn]}
            scaleTo={0.96}
            haptics="selection"
            selected={on}
          >
            <Text style={[s.chipText, on && s.chipTextOn]}>{o.label}</Text>
          </Touchable>
        );
      })}
    </View>
  );
}

/**
 * Two (or three) big decisions. These are not chips: they change the form
 * underneath, so they have to look like a choice, not a filter.
 */
export function ChoicePair<T extends string>({
  options,
  value,
  onChange,
}: {
  options: {
    id: T;
    title: string;
    hint: string;
    illustrationId?: ExploreIllustrationId;
    icon?: string;
  }[];
  value: T;
  onChange: (v: T) => void;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  return (
    <View style={s.choiceRow}>
      {options.map((o) => {
        const on = value === o.id;
        return (
          <Touchable
            key={o.id}
            onPress={() => onChange(o.id)}
            style={[s.choice, on && s.choiceOn]}
            scaleTo={0.97}
            haptics="selection"
            selected={on}
            accessibilityLabel={`${o.title}. ${o.hint}`}
          >
            {o.illustrationId ? (
              <SceneIcon id={o.illustrationId} size={44} />
            ) : (
              <View style={[s.choiceGlyph, on && s.choiceGlyphOn]}>
                <AppIcon
                  name={o.icon ?? "ellipse-outline"}
                  size={18}
                  color={on ? colors.green : colors.muted}
                />
              </View>
            )}
            <Text style={[s.choiceTitle, on && s.choiceTitleOn]} numberOfLines={1}>
              {o.title}
            </Text>
            <Text style={s.choiceHint} numberOfLines={2}>
              {o.hint}
            </Text>
            {on ? (
              <View style={s.choiceCheck}>
                <Check size={11} color="#fff" strokeWidth={2.8} />
              </View>
            ) : null}
          </Touchable>
        );
      })}
    </View>
  );
}

/**
 * 2×2 (or 3-across) option tiles. Four short answers — when, where, how
 * often — read as a keypad, not as a chip wrap.
 */
export function OptionGrid<T extends string>({
  options,
  value,
  onChange,
  columns = 2,
}: {
  options: { id: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  columns?: 2 | 3;
}) {
  const s = useStyles();
  const { colors } = useTheme();
  const basis = columns === 3 ? ("30%" as const) : ("47%" as const);
  return (
    <View style={s.optGrid}>
      {options.map((o) => {
        const on = value === o.id;
        return (
          <Touchable
            key={o.id}
            onPress={() => onChange(o.id)}
            style={[s.opt, { flexGrow: 1, flexBasis: basis }, on && s.optOn]}
            scaleTo={0.97}
            haptics="selection"
            selected={on}
          >
            <Text style={[s.optText, on && s.optTextOn]} numberOfLines={2}>
              {o.label}
            </Text>
            {on ? (
              <CheckCircle2 size={16} color={colors.green} fill={colors.green} />
            ) : (
              <View style={s.optDot} />
            )}
          </Touchable>
        );
      })}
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
 * One business fills itself in and shows as a plain line — there is no decision.
 * Several give chips. None shows a way to create one, because a disabled button
 * with no explanation is the version of this that gets reported as broken.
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
        <SceneIcon id="directory" size={48} />
        <Text style={s.needBizTitle}>A business is needed</Text>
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
        <View style={s.oneBizIcon}>
          <Briefcase size={14} color={colors.green} strokeWidth={2} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={s.oneBizName} numberOfLines={1}>
            {businesses[0].name}
          </Text>
          <Text style={s.oneBizHint}>Posting as this business</Text>
        </View>
      </View>
    );
  }

  return (
    <SectionCard title="Business">
      <View style={s.chipRow}>
        {businesses.map((b) => {
          const on = value === b.id;
          return (
            <Touchable
              key={b.id}
              onPress={() => onChange(b.id)}
              style={[s.chip, on && s.chipOn]}
              scaleTo={0.96}
              haptics="selection"
              selected={on}
            >
              <Text style={[s.chipText, on && s.chipTextOn]}>{b.name}</Text>
            </Touchable>
          );
        })}
      </View>
    </SectionCard>
  );
}

/* ------------------------------------------------------------------ */
/* Photos                                                              */
/* ------------------------------------------------------------------ */

export type LocalPhoto = { uri: string; mime: string };

/**
 * Photos, uploaded on submit rather than on pick.
 *
 * Abandoning a half-filled sheet then leaves nothing behind in storage — which
 * happens a lot when someone opens "Add a product", attaches four photos and
 * changes their mind.
 */
export function PhotoRow({
  photos,
  setPhotos,
  max = 4,
  label = "Photos",
  featured = false,
  required = false,
}: {
  photos: LocalPhoto[];
  setPhotos: (next: LocalPhoto[]) => void;
  max?: number;
  label?: string;
  /** Large drop zone first — listings sell on the picture. */
  featured?: boolean;
  required?: boolean;
}) {
  const s = useStyles();
  const { colors } = useTheme();

  async function pick() {
    if (photos.length >= max) {
      toastInfo(`Up to ${max} photos`);
      return;
    }
    /* No permission request: launchImageLibraryAsync uses the Android photo
       picker, which grants access to the chosen items only. Asking for
       READ_MEDIA_IMAGES here would be a Play policy violation, and since that
       permission is no longer in the manifest the request would just deny and
       block the picker. */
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

  const emptyFeatured = featured && photos.length === 0;

  return (
    <SectionCard
      title={`${label} · ${photos.length}/${max}${required ? " · required" : ""}`}
    >
      {emptyFeatured ? (
        <Touchable
          onPress={() => void pick()}
          style={s.drop}
          scaleTo={0.985}
          accessibilityLabel="Add a photo"
        >
          <View style={s.dropGlyph}>
            <Camera size={22} color={colors.green} strokeWidth={2} />
          </View>
          <Text style={s.dropTitle}>Add a photo</Text>
          <Text style={s.dropHint}>Listings without one do not sell</Text>
        </Touchable>
      ) : (
        <View style={s.photoRow}>
          {photos.map((p, i) => (
            <View key={p.uri} style={s.photo}>
              <Image source={{ uri: p.uri }} style={s.photoImg} contentFit="cover" />
              <Touchable
                onPress={() => setPhotos(photos.filter((_, k) => k !== i))}
                style={s.photoX}
                hitSlop={8}
              >
                <X size={12} color="#fff" strokeWidth={2.4} />
              </Touchable>
            </View>
          ))}
          {photos.length < max ? (
            <Touchable onPress={() => void pick()} style={s.photoAdd} scaleTo={0.96}>
              <Plus size={22} color={colors.muted} strokeWidth={2} />
            </Touchable>
          ) : null}
        </View>
      )}
    </SectionCard>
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

  field: { gap: 8 },
  fieldRow: { flexDirection: "row" as const, gap: 10 },
  fieldLabel: {
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    fontFamily: FONT.medium,
    color: c.text,
    letterSpacing: -0.1,
  },
  fieldHint: {
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    color: c.muted,
  },

  section: {
    padding: 16,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    boxShadow: shadow(0, 10, 24, "#111827", 0.05),
    gap: 12,
  },
  sectionTitle: {
    ...TEXT.rowTitle,
    color: c.text,
    letterSpacing: -0.2,
  },
  sectionHint: {
    ...TEXT.body,
    color: c.muted,
    marginTop: -6,
  },
  sectionBody: { gap: 14 },

  input: {
    backgroundColor: c.inputBg,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: TYPE.emphasis,
    lineHeight: LINE.emphasis,
    color: c.text,
  },
  inputMulti: { minHeight: 104, paddingTop: 14 },
  inputWrap: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    backgroundColor: c.inputBg,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    paddingLeft: 14,
  },
  inputPrefix: {
    fontSize: TYPE.emphasis,
    lineHeight: LINE.emphasis,
    fontFamily: FONT.semibold,
    color: c.muted,
    marginRight: 4,
  },
  inputBare: {
    flex: 1,
    backgroundColor: "transparent",
    paddingLeft: 0,
  },

  chipRow: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 8 },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
    borderCurve: "continuous" as const,
    backgroundColor: c.inputBg,
  },
  chipOn: { backgroundColor: c.softMint },
  chipText: {
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    fontFamily: FONT.medium,
    color: c.muted,
  },
  chipTextOn: { color: c.green, fontFamily: FONT.semibold },

  choiceRow: { flexDirection: "row" as const, gap: 12 },
  choice: {
    flex: 1,
    minHeight: 148,
    padding: 14,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    boxShadow: shadow(0, 10, 24, "#111827", 0.05),
    justifyContent: "space-between" as const,
    gap: 8,
  },
  choiceOn: {
    backgroundColor: c.softMint,
    boxShadow: shadow(0, 10, 24, c.green, 0.16),
  },
  choiceGlyph: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.inputBg,
  },
  choiceGlyphOn: { backgroundColor: c.card },
  choiceTitle: {
    ...TEXT.emphasis,
    color: c.text,
    letterSpacing: -0.3,
  },
  choiceTitleOn: { color: c.green },
  choiceHint: {
    ...TEXT.body,
    color: c.muted,
  },
  choiceCheck: {
    position: "absolute" as const,
    top: 12,
    right: 12,
    width: 20,
    height: 20,
    borderRadius: 10,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.green,
  },

  optGrid: {
    flexDirection: "row" as const,
    flexWrap: "wrap" as const,
    gap: 10,
  },
  opt: {
    minHeight: 56,
    paddingHorizontal: 12,
    paddingVertical: 12,
    borderRadius: 16,
    borderCurve: "continuous" as const,
    backgroundColor: c.inputBg,
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "space-between" as const,
    gap: 8,
  },
  optOn: { backgroundColor: c.softMint },
  optText: {
    flex: 1,
    fontSize: TYPE.body,
    lineHeight: LINE.body,
    fontFamily: FONT.medium,
    color: c.text,
  },
  optTextOn: { color: c.green, fontFamily: FONT.semibold },
  optDot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: c.borderStrong,
  },

  oneBiz: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 12,
    padding: 14,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    boxShadow: shadow(0, 10, 24, "#111827", 0.05),
  },
  oneBizIcon: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.softMint,
  },
  oneBizName: {
    ...TEXT.rowTitle,
    color: c.text,
  },
  oneBizHint: {
    ...TEXT.body,
    color: c.muted,
    marginTop: 1,
  },

  needBiz: {
    alignItems: "center" as const,
    gap: 8,
    padding: 22,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    backgroundColor: c.card,
    boxShadow: shadow(0, 10, 24, "#111827", 0.05),
  },
  needBizTitle: {
    ...TEXT.emphasis,
    color: c.text,
    textAlign: "center" as const,
  },
  needBizCopy: {
    ...TEXT.body,
    color: c.muted,
    textAlign: "center" as const,
  },
  needBizBtn: {
    marginTop: 6,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
    backgroundColor: c.green,
  },
  needBizBtnText: {
    color: "#fff",
    fontSize: TYPE.body,
    fontFamily: FONT.semibold,
  },

  drop: {
    minHeight: 132,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    borderWidth: 1.5,
    borderStyle: "dashed" as const,
    borderColor: c.green + "66",
    backgroundColor: c.softMint,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 6,
    padding: 18,
  },
  dropGlyph: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card,
  },
  dropTitle: {
    ...TEXT.emphasis,
    color: c.text,
  },
  dropHint: {
    ...TEXT.body,
    color: c.muted,
  },

  photoRow: { flexDirection: "row" as const, flexWrap: "wrap" as const, gap: 10 },
  photo: {
    width: 88,
    height: 88,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    overflow: "hidden" as const,
    backgroundColor: c.inputBg,
  },
  photoImg: { width: "100%" as const, height: "100%" as const },
  photoX: {
    position: "absolute" as const,
    top: 6,
    right: 6,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: "rgba(17,24,39,0.55)",
  },
  photoAdd: {
    width: 88,
    height: 88,
    borderRadius: 18,
    borderCurve: "continuous" as const,
    backgroundColor: c.inputBg,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },

  footer: {
    paddingHorizontal: LIST.padH,
    paddingTop: 10,
    backgroundColor: c.card,
    boxShadow: shadow(0, -8, 20, "#111827", 0.04),
  },
  action: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 8,
    paddingVertical: 16,
    borderRadius: 22,
    borderCurve: "continuous" as const,
    backgroundColor: c.green,
    boxShadow: shadow(0, 8, 18, c.green, 0.28),
  },
  actionOff: { opacity: 0.4 },
  actionText: {
    color: "#fff",
    fontSize: TYPE.emphasis,
    lineHeight: LINE.emphasis,
    fontFamily: FONT.semibold,
  },
}));
