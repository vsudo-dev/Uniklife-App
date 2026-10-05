/**
 * In-app dialogs — the branded replacement for the native Alert.alert box.
 *
 * Android's Alert is a grey platform dialog with teal ALL-CAPS buttons; iOS's
 * is a different shape again. These render one centred card on both, in the
 * app's own type, colours and dark mode.
 *
 *   await confirmDialog({ title, message, confirmLabel, tone: "destructive" })
 *     → true when the primary button is pressed; false on cancel, backdrop tap
 *       or Android back.
 *   await alertDialog({ title, message, okLabel })        → resolves on close
 *   await chooseDialog({ title, actions: [{ label, value, tone }] })
 *     → the chosen action's value, or null when dismissed (3-button Alert).
 *
 * The host is <ConfirmDialogHost/>, mounted once at the app root (inside the
 * theme provider — FeedbackProvider renders it). It draws inside a transparent
 * <Modal> on purpose: a dialog must sit above any open sheet, and sheets are
 * Modals themselves (a root-view overlay would land underneath them).
 * Requests made while a dialog is open are queued and shown in turn.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  AccessibilityInfo,
  Keyboard,
  KeyboardAvoidingView,
  TextInput,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
  findNodeHandle,
  useWindowDimensions,
} from "react-native";
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";
import { useTheme } from "@/providers/theme-provider";
import { FONT } from "@/lib/design";
import { haptic } from "@/lib/haptics";
import { AppIcon } from "@/components/ui/app-icon";
import { BrandFill } from "@/components/ui/premium";
import { Touchable } from "@/components/ui/press";

/* ------------------------------------------------------------------ *
 * Public API
 * ------------------------------------------------------------------ */

export type DialogTone = "default" | "destructive";

export type ConfirmDialogInput = {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone;
  /** AppIcon name; destructive defaults to a trash/warning glyph. */
  icon?: string;
};

export type AlertDialogInput = {
  title: string;
  message?: string;
  okLabel?: string;
  icon?: string;
  tone?: DialogTone;
};

export type DialogAction<T> = {
  label: string;
  value: T;
  /** "cancel" renders quiet and is also what a dismiss maps to. */
  tone?: DialogTone | "cancel";
};

export type ChooseDialogInput<T> = {
  title: string;
  message?: string;
  icon?: string;
  actions: DialogAction<T>[];
};

type Btn = { label: string; tone: DialogTone | "cancel"; value: unknown };
type Request = {
  title: string;
  message?: string;
  icon?: string;
  tone: DialogTone;
  buttons: Btn[];
  /** Text field (promptDialog). The primary button then resolves the text. */
  input?: { defaultValue?: string; placeholder?: string; maxLength?: number };
  /** Value delivered on backdrop tap / Android back. */
  dismissValue: unknown;
  resolve: (v: unknown) => void;
};

let enqueue: ((r: Request) => void) | null = null;

function open(r: Omit<Request, "resolve">): Promise<unknown> {
  return new Promise((resolve) => {
    if (!enqueue) {
      if (__DEV__) console.warn("[confirm-dialog] host not mounted");
      resolve(r.dismissValue);
      return;
    }
    enqueue({ ...r, resolve });
  });
}

export function confirmDialog(input: ConfirmDialogInput): Promise<boolean> {
  const tone = input.tone ?? "default";
  return open({
    title: input.title,
    message: input.message,
    icon: input.icon,
    tone,
    dismissValue: false,
    buttons: [
      { label: input.cancelLabel ?? "Cancel", tone: "cancel", value: false },
      { label: input.confirmLabel ?? "Confirm", tone, value: true },
    ],
  }) as Promise<boolean>;
}

export function alertDialog(input: AlertDialogInput): Promise<void> {
  return open({
    title: input.title,
    message: input.message,
    icon: input.icon,
    tone: input.tone ?? "default",
    dismissValue: undefined,
    buttons: [{ label: input.okLabel ?? "OK", tone: input.tone ?? "default", value: undefined }],
  }) as Promise<void>;
}

export function chooseDialog<T>(input: ChooseDialogInput<T>): Promise<T | null> {
  const cancel = input.actions.find((a) => a.tone === "cancel");
  const destructive = input.actions.some((a) => a.tone === "destructive");
  return open({
    title: input.title,
    message: input.message,
    icon: input.icon,
    tone: destructive ? "destructive" : "default",
    dismissValue: cancel ? cancel.value : null,
    buttons: input.actions.map((a) => ({
      label: a.label,
      tone: a.tone ?? "default",
      value: a.value,
    })),
  }) as Promise<T | null>;
}

export type PromptDialogInput = {
  title: string;
  message?: string;
  defaultValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  maxLength?: number;
};

/** Text prompt (works on Android, unlike Alert.prompt). Resolves the typed
 *  text, or null when cancelled. Empty / unchanged handling is the caller's. */
export function promptDialog(input: PromptDialogInput): Promise<string | null> {
  return open({
    title: input.title,
    message: input.message,
    tone: "default",
    dismissValue: null,
    input: { defaultValue: input.defaultValue, placeholder: input.placeholder, maxLength: input.maxLength },
    buttons: [
      { label: input.cancelLabel ?? "Cancel", tone: "cancel", value: null },
      { label: input.confirmLabel ?? "Save", tone: "default", value: PROMPT_SUBMIT },
    ],
  }) as Promise<string | null>;
}

const PROMPT_SUBMIT = Symbol("prompt-submit");

/* ------------------------------------------------------------------ *
 * Host
 * ------------------------------------------------------------------ */

export function ConfirmDialogHost() {
  const [queue, setQueue] = useState<Request[]>([]);
  const current = queue[0] ?? null;

  useEffect(() => {
    enqueue = (r) => setQueue((q) => [...q, r]);
    return () => {
      enqueue = null;
    };
  }, []);

  const finish = useCallback((value: unknown) => {
    setQueue((q) => {
      q[0]?.resolve(value);
      return q.slice(1);
    });
  }, []);

  return (
    <Modal
      visible={!!current}
      transparent
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => current && finish(current.dismissValue)}
    >
      {current ? <DialogCard key={queueKey(current)} req={current} onDone={finish} /> : null}
    </Modal>
  );
}

const keys = new WeakMap<Request, number>();
let keySeq = 0;
function queueKey(r: Request) {
  let k = keys.get(r);
  if (k == null) {
    k = ++keySeq;
    keys.set(r, k);
  }
  return k;
}

function DialogCard({ req, onDone }: { req: Request; onDone: (v: unknown) => void }) {
  const { colors, isDark } = useTheme();
  const reduce = useReducedMotion();
  const { width } = useWindowDimensions();
  const progress = useSharedValue(0);
  const closing = useRef(false);
  const titleRef = useRef<Text>(null);
  const [text, setText] = useState(req.input?.defaultValue ?? "");

  useEffect(() => {
    progress.value = reduce
      ? withTiming(1, { duration: 160 })
      : withSpring(1, { damping: 18, stiffness: 260, mass: 0.8 });
    if (req.tone === "destructive") haptic("warning");
    const t = setTimeout(() => {
      const node = titleRef.current ? findNodeHandle(titleRef.current) : null;
      if (node) AccessibilityInfo.setAccessibilityFocus(node);
    }, 250);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const close = useCallback(
    (raw: unknown) => {
      if (closing.current) return;
      const value = raw === PROMPT_SUBMIT ? text : raw;
      if (req.input) Keyboard.dismiss();
      closing.current = true;
      progress.value = withTiming(
        0,
        { duration: 140, easing: Easing.out(Easing.quad) },
        () => runOnJS(onDone)(value),
      );
    },
    [onDone, progress, text, req.input],
  );

  const backdropStyle = useAnimatedStyle(() => ({ opacity: progress.value }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, progress.value * 1.4),
    transform: reduce ? [] : [{ scale: 0.92 + 0.08 * progress.value }],
  }));

  const danger = colors.danger;
  const accent = req.tone === "destructive" ? danger : colors.blue;
  const iconName =
    req.icon ?? (req.tone === "destructive" ? "warning-outline" : undefined);

  // Two short buttons sit side by side; three, or long labels, stack.
  const sideBySide =
    req.buttons.length === 2 && req.buttons.every((b) => b.label.length <= 14);
  // Stacked: primary first, cancel last (thumb-reach order).
  const ordered = sideBySide
    ? req.buttons
    : [...req.buttons].sort(
        (a, b) => (a.tone === "cancel" ? 1 : 0) - (b.tone === "cancel" ? 1 : 0),
      );

  return (
    <KeyboardAvoidingView behavior="padding" style={s.root} accessibilityViewIsModal>
      <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: isDark ? "rgba(0,0,0,0.62)" : "rgba(8,20,38,0.42)" }]}
          onPress={() => close(req.dismissValue)}
          accessibilityRole="button"
          accessibilityLabel="Dismiss"
        />
      </Animated.View>
      <Animated.View
        accessibilityRole="alert"
        style={[
          s.card,
          {
            width: Math.min(width - 48, 360),
            backgroundColor: isDark ? colors.card2 : colors.surface,
            borderColor: isDark ? "rgba(255,255,255,0.06)" : "rgba(11,22,38,0.05)",
          },
          cardStyle,
        ]}
      >
        {iconName ? (
          <View style={[s.iconWrap, { backgroundColor: tint(accent, isDark ? 0.2 : 0.1) }]}>
            <AppIcon name={iconName} size={26} color={accent} strokeWidth={2} />
          </View>
        ) : null}
        <Text ref={titleRef} style={[s.title, { color: colors.text }]} accessibilityRole="header">
          {req.title}
        </Text>
        {req.message ? (
          <Text style={[s.message, { color: colors.muted }]}>{req.message}</Text>
        ) : null}
        {req.input ? (
          <TextInput
            value={text}
            onChangeText={setText}
            autoFocus
            selectTextOnFocus
            placeholder={req.input.placeholder}
            placeholderTextColor={colors.muted3}
            maxLength={req.input.maxLength}
            returnKeyType="done"
            submitBehavior="submit"
            onSubmitEditing={() => close(PROMPT_SUBMIT)}
            accessibilityLabel={req.title}
            style={[
              s.field,
              {
                color: colors.text,
                backgroundColor: isDark ? "rgba(255,255,255,0.06)" : colors.card2,
                borderColor: isDark ? "rgba(255,255,255,0.12)" : colors.border,
              },
            ]}
          />
        ) : null}
        <View style={[s.actions, sideBySide ? s.row : s.col]}>
          {ordered.map((b, i) => (
            <DialogButton
              key={`${b.label}-${i}`}
              btn={b}
              flex={sideBySide}
              onPress={() => close(b.value)}
            />
          ))}
        </View>
      </Animated.View>
    </KeyboardAvoidingView>
  );
}

function DialogButton({ btn, flex, onPress }: { btn: Btn; flex: boolean; onPress: () => void }) {
  const { colors, isDark } = useTheme();
  const base = [s.btn, flex && { flex: 1 }];
  if (btn.tone === "cancel") {
    return (
      <Touchable
        onPress={onPress}
        haptics="light"
        style={[base, { backgroundColor: isDark ? "rgba(255,255,255,0.07)" : colors.card2 }]}
      >
        <Text style={[s.btnText, { color: colors.text }]}>{btn.label}</Text>
      </Touchable>
    );
  }
  if (btn.tone === "destructive") {
    return (
      <Touchable onPress={onPress} haptics="medium" style={[base, { backgroundColor: colors.danger }]}>
        <Text style={[s.btnText, { color: "#FFFFFF" }]}>{btn.label}</Text>
      </Touchable>
    );
  }
  return (
    <Touchable onPress={onPress} haptics="light" style={[flex && { flex: 1 }]}>
      <BrandFill radius={14} style={s.btn}>
        <Text style={[s.btnText, { color: "#FFFFFF" }]}>{btn.label}</Text>
      </BrandFill>
    </Touchable>
  );
}

/** #RRGGBB → rgba with alpha; leaves other formats as-is. */
function tint(hex: string, a: number) {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

const s = StyleSheet.create({
  root: { flex: 1, alignItems: "center", justifyContent: "center" },
  card: {
    borderRadius: 28,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 18,
    alignItems: "center",
    shadowColor: "#000",
    shadowOpacity: 0.22,
    shadowRadius: 30,
    shadowOffset: { width: 0, height: 14 },
    elevation: 18,
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  title: {
    fontFamily: FONT.semibold,
    fontSize: 18,
    lineHeight: 24,
    textAlign: "center",
  },
  message: {
    fontFamily: FONT.regular,
    fontSize: 15,
    lineHeight: 21,
    textAlign: "center",
    marginTop: 8,
  },
  field: {
    alignSelf: "stretch",
    marginTop: 16,
    minHeight: 48,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontFamily: FONT.regular,
    fontSize: 16,
  },
  actions: { alignSelf: "stretch", marginTop: 22, gap: 10 },
  row: { flexDirection: "row" },
  col: { flexDirection: "column" },
  btn: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 16,
  },
  btnText: { fontFamily: FONT.semibold, fontSize: 15.5 },
});
