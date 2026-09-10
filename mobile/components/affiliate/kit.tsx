/**
 * The small parts the affiliate portal is built from.
 *
 * One file for the primitives — a labelled field, a chip, a stat tile, the
 * earnings dial — so the screen itself stays a description of the programme
 * rather than four thousand lines of View.
 *
 * COLOUR RULE
 *
 * Nothing here writes a hex. Every surface, ink and tint comes from the theme
 * (`useTheme().colors`) or from `alpha()` over one of those tokens, because the
 * brand colour is published at runtime from admin — a hardcoded partner hex
 * desyncs the moment someone changes it, and only on this screen.
 */
import { useCallback, useRef, type ReactNode } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { AppIcon, Check, Minus, Plus, X } from "@/components/ui/app-icon";
import { Touchable } from "@/components/ui/press";
import { alpha } from "@/lib/color";
import { formatInr } from "@/lib/affiliates";
import { haptic } from "@/lib/haptics";
import { createThemedStyles } from "@/lib/themed-styles";
import { useKeyboardInset } from "@/lib/use-keyboard-inset";
import { useTheme } from "@/providers/theme-provider";

/* ------------------------------------------------------------------ text -- */

/** A coloured status chip. `tone` is a resolved theme colour, never a literal. */
export function Pill({
  label,
  tone,
  icon,
}: {
  label: string;
  tone: string;
  icon?: string;
}) {
  const s = useStyles();
  return (
    <View style={[s.pill, { backgroundColor: alpha(tone, 0.14) }]}>
      {icon ? <AppIcon name={icon} size={12} color={tone} /> : null}
      <Text style={[s.pillText, { color: tone }]}>{label}</Text>
    </View>
  );
}

/* ---------------------------------------------------------------- layout -- */

export function Card({
  children,
  style,
  tone,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Tints the card's border and wash — used for status banners. */
  tone?: string;
}) {
  const s = useStyles();
  return (
    <View
      style={[
        s.card,
        tone ? { borderColor: alpha(tone, 0.35), backgroundColor: alpha(tone, 0.07) } : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function SectionHead({
  title,
  hint,
  right,
}: {
  title: string;
  hint?: string;
  right?: ReactNode;
}) {
  const s = useStyles();
  return (
    <View style={s.sectionHead}>
      <View style={{ flex: 1 }}>
        <Text style={s.sectionTitle}>{title}</Text>
        {hint ? <Text style={s.sectionHint}>{hint}</Text> : null}
      </View>
      {right}
    </View>
  );
}

/**
 * The state that matters most on a young programme: nothing to promote yet.
 *
 * Written to say who adds offers and when they will appear, because an empty
 * list with no explanation is indistinguishable from a screen that is broken.
 */
export function EmptyBox({
  icon,
  title,
  body,
  action,
}: {
  icon: string;
  title: string;
  body: string;
  action?: ReactNode;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.empty}>
      <View style={[s.emptyIcon, { backgroundColor: alpha(colors.blue, 0.1) }]}>
        <AppIcon name={icon} size={26} color={colors.blue} />
      </View>
      <Text style={s.emptyTitle}>{title}</Text>
      <Text style={s.emptyBody}>{body}</Text>
      {action ? <View style={{ marginTop: 14 }}>{action}</View> : null}
    </View>
  );
}

/** A number with a caption. Big enough to read at arm's length on a small phone. */
export function StatTile({
  label,
  value,
  tone,
  hint,
  style,
}: {
  label: string;
  value: string;
  tone?: string;
  hint?: string;
  style?: StyleProp<ViewStyle>;
}) {
  const s = useStyles();
  return (
    <View style={[s.tile, style]}>
      <Text style={s.tileLabel}>{label}</Text>
      <Text style={[s.tileValue, tone ? { color: tone } : null]} numberOfLines={1}>
        {value}
      </Text>
      {hint ? <Text style={s.tileHint}>{hint}</Text> : null}
    </View>
  );
}

/* ----------------------------------------------------------------- input -- */

export type FieldProps = {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  /** Shown under the label — the "why", not a restatement of the label. */
  hint?: string;
  /** Shown in danger tone under the field once the person has been there. */
  error?: string | null;
  optional?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: "none" | "sentences" | "words" | "characters";
  maxLength?: number;
  multiline?: boolean;
  autoFocus?: boolean;
  onBlur?: () => void;
};

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  hint,
  error,
  optional,
  keyboardType,
  autoCapitalize = "sentences",
  maxLength,
  multiline,
  autoFocus,
  onBlur,
}: FieldProps) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.field}>
      <View style={s.fieldLabelRow}>
        <Text style={s.fieldLabel}>{label}</Text>
        {optional ? <Text style={s.fieldOptional}>Optional</Text> : null}
      </View>
      {hint ? <Text style={s.fieldHint}>{hint}</Text> : null}
      <TextInput
        style={[
          s.input,
          multiline ? s.inputMulti : null,
          error ? { borderColor: colors.danger } : null,
        ]}
        value={value}
        onChangeText={onChangeText}
        onBlur={onBlur}
        placeholder={placeholder}
        placeholderTextColor={colors.muted3}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        maxLength={maxLength}
        multiline={multiline}
        autoFocus={autoFocus}
        textAlignVertical={multiline ? "top" : "center"}
      />
      {error ? (
        <View style={s.errorRow}>
          <AppIcon name="alert-circle-outline" size={13} color={colors.danger} />
          <Text style={s.errorText}>{error}</Text>
        </View>
      ) : null}
    </View>
  );
}

/** Two-or-more mutually exclusive choices, sized for a thumb. */
export function Choice<T extends string>({
  options,
  value,
  onChange,
}: {
  options: readonly { id: T; label: string; icon?: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.choiceRow}>
      {options.map((o) => {
        const on = o.id === value;
        return (
          <Touchable
            key={o.id}
            onPress={() => onChange(o.id)}
            haptics="selection"
            selected={on}
            accessibilityLabel={o.label}
            style={[
              s.choice,
              on ? { borderColor: colors.blue, backgroundColor: colors.blueSoft } : null,
            ]}
          >
            {o.icon ? (
              <AppIcon name={o.icon} size={16} color={on ? colors.blue : colors.muted} />
            ) : null}
            <Text style={[s.choiceText, on ? { color: colors.blue } : null]}>{o.label}</Text>
          </Touchable>
        );
      })}
    </View>
  );
}

/** Multi-select chips — where a partner says they will promote. */
export function ChipGroup({
  options,
  selected,
  onToggle,
}: {
  options: readonly { id: string; label: string }[];
  selected: string[];
  onToggle: (id: string) => void;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <View style={s.chipWrap}>
      {options.map((o) => {
        const on = selected.includes(o.id);
        return (
          <Touchable
            key={o.id}
            onPress={() => onToggle(o.id)}
            haptics="selection"
            checked={on}
            accessibilityRole="checkbox"
            accessibilityLabel={o.label}
            style={[
              s.chip,
              on ? { borderColor: colors.blue, backgroundColor: colors.blueSoft } : null,
            ]}
          >
            {on ? <Check size={13} color={colors.blue} strokeWidth={2.6} /> : null}
            <Text style={[s.chipText, on ? { color: colors.blue } : null]}>{o.label}</Text>
          </Touchable>
        );
      })}
    </View>
  );
}

/** A full-width tappable checkbox row — the terms gate. */
export function CheckRow({
  checked,
  onToggle,
  title,
  body,
}: {
  checked: boolean;
  onToggle: () => void;
  title: string;
  body?: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  return (
    <Touchable
      onPress={onToggle}
      haptics="selection"
      checked={checked}
      accessibilityRole="checkbox"
      accessibilityLabel={title}
      style={[s.checkRow, checked ? { borderColor: colors.blue } : null]}
    >
      <View
        style={[
          s.box,
          checked ? { backgroundColor: colors.blue, borderColor: colors.blue } : null,
        ]}
      >
        {checked ? <Check size={14} color={colors.white} strokeWidth={3} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={s.checkTitle}>{title}</Text>
        {body ? <Text style={s.checkBody}>{body}</Text> : null}
      </View>
    </Touchable>
  );
}

/** A short explanatory panel — the tax note, the hold window, the payout floor. */
export function Note({
  icon,
  tone,
  children,
}: {
  icon: string;
  tone: string;
  children: ReactNode;
}) {
  const s = useStyles();
  return (
    <View style={[s.note, { backgroundColor: alpha(tone, 0.1) }]}>
      <AppIcon name={icon} size={15} color={tone} />
      <Text style={[s.noteText, { color: tone }]}>{children}</Text>
    </View>
  );
}

/* ------------------------------------------------------------ bottom sheet -- */

/**
 * The one bottom sheet the portal uses.
 *
 * Lifted by `useKeyboardInset` rather than KeyboardAvoidingView — stacking both
 * applies the correction twice on iOS and throws the sheet a whole keyboard
 * too high.
 */
export function BottomSheet({
  visible,
  onClose,
  title,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const kb = useKeyboardInset();

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={onClose}
    >
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            s.sheet,
            { marginBottom: kb, paddingBottom: kb > 0 ? 16 : Math.max(insets.bottom, 16) },
          ]}
        >
          <View style={s.handle} />
          <View style={s.sheetHead}>
            <Text style={s.sheetTitle}>{title}</Text>
            <Touchable
              style={s.sheetClose}
              onPress={onClose}
              hitSlop={8}
              accessibilityLabel="Close"
            >
              <X size={19} color={colors.muted} strokeWidth={2.2} />
            </Touchable>
          </View>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            style={{ maxHeight: 460 }}
          >
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** The portal's one full-width action. Sized for a thumb at the bottom edge. */
export function BigButton({
  label,
  onPress,
  disabled,
  busy,
  tone,
  icon,
}: {
  label: string;
  onPress: () => void | Promise<void>;
  disabled?: boolean;
  busy?: boolean;
  /** Resolved theme colour. Defaults to the brand blue. */
  tone?: string;
  icon?: ReactNode;
}) {
  const { colors } = useTheme();
  const s = useStyles();
  const base = tone ?? colors.blue;
  return (
    <Touchable
      style={[s.big, { backgroundColor: disabled ? alpha(base, 0.35) : base }]}
      onPress={onPress}
      disabled={disabled || busy}
      haptics="medium"
      accessibilityLabel={label}
    >
      {icon}
      <Text style={s.bigText}>{busy ? "Working…" : label}</Text>
    </Touchable>
  );
}

/* --------------------------------------------------------- earnings dial -- */

/**
 * The live calculator.
 *
 * Drag the track or type a number and the commission recomputes on the frame —
 * the point being that "12% recurring" means nothing until you have seen what
 * eight sales pays. The rate maths is NOT redone here: the per-sale figure is
 * whatever `estimatedEarning(offer)` said, and this multiplies it.
 *
 * `perSale` of null means the offer's price is not known (a percentage of an
 * amount we do not hold), so the dial shows the count and says the rupee figure
 * depends on the sale — a wrong number here would be quoted to a buyer.
 */
export function EarningsDial({
  count,
  onCount,
  perSale,
  max = 40,
  accent,
  caption,
}: {
  count: number;
  onCount: (n: number) => void;
  perSale: number | null;
  max?: number;
  accent: string;
  /** Overrides the "if you sell N this month" line, e.g. for recurring offers. */
  caption?: string;
}) {
  const { colors } = useTheme();
  const s = useStyles();

  /* The measured track width lives in a ref, not state: the pan handler needs
     it on the frame it fires, and re-rendering the card on every layout would
     restart the entering animation of the list it sits in. */
  const width = useRef(0);
  const countRef = useRef(count);
  countRef.current = count;

  const set = useCallback(
    (n: number) => {
      const next = Math.max(0, Math.min(max, Math.round(Number.isFinite(n) ? n : 0)));
      if (next === countRef.current) return;
      haptic("selection");
      onCount(next);
    },
    [max, onCount],
  );

  const setFromX = useCallback(
    (x: number) => {
      if (width.current <= 0) return;
      set((x / width.current) * max);
    },
    [max, set],
  );

  /**
   * Tap and drag are two gestures, raced, rather than one permissive pan.
   *
   * The dial sits inside a vertical scroller. A pan that activates on touch-down
   * swallows the flick that was meant to scroll the page, so the drag only takes
   * over after clear horizontal movement and gives up on clear vertical
   * movement; the tap handles "jump straight to eight".
   */
  const tap = Gesture.Tap().onEnd((e) => {
    runOnJS(setFromX)(e.x);
  });
  const pan = Gesture.Pan()
    .activeOffsetX([-4, 4])
    .failOffsetY([-14, 14])
    .onUpdate((e) => {
      runOnJS(setFromX)(e.x);
    });
  const dialGesture = Gesture.Race(tap, pan);

  const pct = max > 0 ? Math.max(0, Math.min(1, count / max)) : 0;
  const total = perSale == null ? null : perSale * count;

  return (
    <View style={s.dial}>
      <View style={s.dialTop}>
        <View style={{ flex: 1 }}>
          <Text style={s.dialLabel}>Sales you expect this month</Text>
          <Text style={[s.dialTotal, { color: accent }]} numberOfLines={1}>
            {total == null ? `${count} sales` : formatInr(total)}
          </Text>
        </View>
        <View style={s.stepper}>
          <Touchable
            style={s.stepBtn}
            onPress={() => set(count - 1)}
            haptics="selection"
            accessibilityLabel="One sale fewer"
            hitSlop={6}
          >
            <Minus size={17} color={colors.text} strokeWidth={2.6} />
          </Touchable>
          <TextInput
            style={s.stepValue}
            value={String(count)}
            keyboardType="number-pad"
            onChangeText={(t) => set(Number(t.replace(/[^0-9]/g, "") || 0))}
            maxLength={3}
            accessibilityLabel="Number of sales"
            selectTextOnFocus
          />
          <Touchable
            style={s.stepBtn}
            onPress={() => set(count + 1)}
            haptics="selection"
            accessibilityLabel="One sale more"
            hitSlop={6}
          >
            <Plus size={17} color={colors.text} strokeWidth={2.6} />
          </Touchable>
        </View>
      </View>

      <GestureDetector gesture={dialGesture}>
        <View
          style={s.trackHit}
          onLayout={(e) => {
            width.current = e.nativeEvent.layout.width;
          }}
          accessible
          accessibilityRole="adjustable"
          accessibilityLabel="Sales this month"
          accessibilityValue={{ min: 0, max, now: count }}
          accessibilityActions={[{ name: "increment" }, { name: "decrement" }]}
          onAccessibilityAction={(e) =>
            set(count + (e.nativeEvent.actionName === "decrement" ? -1 : 1))
          }
        >
          <View style={[s.track, { backgroundColor: alpha(accent, 0.16) }]}>
            <View
              style={[s.trackFill, { width: `${pct * 100}%`, backgroundColor: accent }]}
            />
          </View>
          <View
            style={[
              s.thumb,
              { left: `${pct * 100}%`, backgroundColor: accent, borderColor: colors.card },
            ]}
          />
        </View>
      </GestureDetector>

      <Text style={s.dialCaption}>
        {caption ??
          (total == null
            ? `Your share is set as a percentage, so what ${count === 1 ? "that sale" : "those sales"} pays depends on the price the buyer pays.`
            : `Sell ${count} this month and you earn ${formatInr(total)}.`)}
      </Text>
    </View>
  );
}

/* ---------------------------------------------------------------- styles -- */

const useStyles = createThemedStyles((c) => ({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  pillText: { fontSize: 11, fontWeight: "800", letterSpacing: 0.2 },

  card: {
    backgroundColor: c.card,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    padding: 16,
  },

  sectionHead: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 12,
    marginBottom: 10,
    marginTop: 4,
  },
  sectionTitle: { color: c.text, fontSize: 17, fontWeight: "800", letterSpacing: -0.2 },
  sectionHint: { color: c.muted, fontSize: 12.5, marginTop: 3, lineHeight: 17 },

  empty: {
    alignItems: "center",
    paddingVertical: 34,
    paddingHorizontal: 22,
    backgroundColor: c.card,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  emptyIcon: {
    width: 58,
    height: 58,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  emptyTitle: { color: c.text, fontSize: 16, fontWeight: "800", textAlign: "center" },
  emptyBody: {
    color: c.muted,
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: "center",
    marginTop: 6,
  },

  tile: {
    flex: 1,
    minWidth: 0,
    backgroundColor: c.card2,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 13,
  },
  tileLabel: {
    color: c.muted,
    fontSize: 10.5,
    fontWeight: "800",
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  tileValue: { color: c.text, fontSize: 19, fontWeight: "800", marginTop: 5, letterSpacing: -0.4 },
  tileHint: { color: c.muted3, fontSize: 11, marginTop: 3 },

  field: { marginBottom: 14 },
  fieldLabelRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  fieldLabel: { color: c.text, fontSize: 13.5, fontWeight: "800" },
  fieldOptional: { color: c.muted3, fontSize: 11, fontWeight: "700" },
  fieldHint: { color: c.muted, fontSize: 12, lineHeight: 17, marginTop: 3 },
  input: {
    marginTop: 7,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.inputBg,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: c.text,
    fontSize: 15,
  },
  inputMulti: { minHeight: 92, paddingTop: 12 },
  errorRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 6 },
  errorText: { color: c.danger, fontSize: 12, fontWeight: "700", flex: 1 },

  choiceRow: { flexDirection: "row", gap: 10 },
  choice: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: c.card,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 7,
    paddingHorizontal: 10,
  },
  choiceText: { color: c.text, fontSize: 13.5, fontWeight: "800" },

  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: c.card,
    alignItems: "center",
    justifyContent: "center",
    flexDirection: "row",
    gap: 6,
  },
  chipText: { color: c.text, fontSize: 13, fontWeight: "700" },

  checkRow: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
    padding: 14,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: c.border,
    backgroundColor: c.card,
  },
  box: {
    width: 24,
    height: 24,
    borderRadius: 7,
    borderWidth: 2,
    borderColor: c.borderStrong,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  checkTitle: { color: c.text, fontSize: 13.5, fontWeight: "800" },
  checkBody: { color: c.muted, fontSize: 12.5, lineHeight: 18, marginTop: 3 },

  note: {
    flexDirection: "row",
    gap: 9,
    alignItems: "flex-start",
    padding: 12,
    borderRadius: 14,
  },
  noteText: { flex: 1, fontSize: 12.5, lineHeight: 18, fontWeight: "600" },

  dial: {
    marginTop: 12,
    padding: 14,
    borderRadius: 16,
    backgroundColor: c.card2,
  },
  dialTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  dialLabel: { color: c.muted, fontSize: 11.5, fontWeight: "700" },
  dialTotal: { fontSize: 24, fontWeight: "800", letterSpacing: -0.6, marginTop: 2 },
  stepper: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: c.card,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    overflow: "hidden",
  },
  stepBtn: { width: 40, height: 44, alignItems: "center", justifyContent: "center" },
  stepValue: {
    minWidth: 42,
    height: 44,
    textAlign: "center",
    color: c.text,
    fontSize: 16,
    fontWeight: "800",
    paddingVertical: 0,
  },
  trackHit: { height: 44, justifyContent: "center", marginTop: 6 },
  track: { height: 8, borderRadius: 4, overflow: "hidden" },
  trackFill: { height: 8, borderRadius: 4 },
  thumb: {
    position: "absolute",
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 3,
    marginLeft: -13,
  },
  dialCaption: { color: c.muted, fontSize: 12.5, lineHeight: 18, marginTop: 8 },

  backdrop: { flex: 1, backgroundColor: c.overlay, justifyContent: "flex-end" },
  sheet: {
    backgroundColor: c.surface,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 18,
    paddingTop: 10,
    maxHeight: "90%",
  },
  handle: {
    alignSelf: "center",
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.border,
    marginBottom: 12,
  },
  sheetHead: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 14 },
  sheetTitle: { flex: 1, color: c.text, fontSize: 18, fontWeight: "800", letterSpacing: -0.3 },
  sheetClose: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: c.card2,
    alignItems: "center",
    justifyContent: "center",
  },

  big: {
    minHeight: 52,
    borderRadius: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },
  bigText: { color: c.white, fontSize: 15.5, fontWeight: "800" },
}));
