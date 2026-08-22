/**
 * Figma-grade toasts + confirm sheets — replaces system Alert popups.
 * Soft glass · slide motion · brand tones · safe-area aware.
 */
import { shadow } from "@/lib/shadow";
import {
  createContext,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import Animated, {
  FadeInDown,
  FadeOutUp,
} from "react-native-reanimated";
import { BlurView } from "expo-blur";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { AppIcon, CheckCircle2, XCircle, AlertCircle, Info, Sparkles, RefreshCw, X, Trash2, HelpCircle } from "@/components/ui/app-icon";
import { glassChrome } from "@/components/glass-chrome";
import {
  registerFeedbackHost,
  type ConfirmInput,
  type DialogInput,
  type ToastInput,
  type ToastTone,
} from "@/lib/feedback";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";

type ToastItem = ToastInput & { id: string };

const ToastCtx = createContext<null>(null);

const TOAST_ICONS: Record<ToastTone, string> = {
  success: "checkmark-circle",
  danger: "close-circle",
  warning: "alert-circle",
  info: "help-circle",
  neutral: "ellipse",
  ai: "sparkles",
};

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const { colors, isDark } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const g = glassChrome(isDark);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [confirmState, setConfirmState] = useState<{
    input: ConfirmInput;
    resolve: (v: boolean) => void;
  } | null>(null);
  const [dialogState, setDialogState] = useState<{
    input: DialogInput;
    resolve: () => void;
  } | null>(null);

  const timers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    const t = timers.current.get(id);
    if (t) clearTimeout(t);
    timers.current.delete(id);
    setToasts((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const showToast = useCallback(
    (t: ToastItem) => {
      setToasts((prev) => {
        const next = [...prev.filter((x) => x.id !== t.id), t].slice(-3);
        return next;
      });
      // Actionable toasts (Retry) linger so the button is reachable.
      const ms = t.duration ?? (t.action ? 6000 : t.tone === "danger" ? 3600 : 2800);
      const existing = timers.current.get(t.id);
      if (existing) clearTimeout(existing);
      timers.current.set(
        t.id,
        setTimeout(() => dismissToast(t.id), ms),
      );
    },
    [dismissToast],
  );

  const showConfirm = useCallback((input: ConfirmInput) => {
    return new Promise<boolean>((resolve) => {
      setConfirmState({ input, resolve });
    });
  }, []);

  const showDialog = useCallback((input: DialogInput) => {
    return new Promise<void>((resolve) => {
      setDialogState({ input, resolve });
    });
  }, []);

  useEffect(() => {
    registerFeedbackHost({ showToast, showConfirm, showDialog });
    return () => {
      registerFeedbackHost(null);
      timers.current.forEach(clearTimeout);
      timers.current.clear();
    };
  }, [showToast, showConfirm, showDialog]);

  function closeConfirm(value: boolean) {
    confirmState?.resolve(value);
    setConfirmState(null);
  }

  function closeDialog() {
    dialogState?.resolve();
    setDialogState(null);
  }

  const toneColor = useCallback(
    (tone: ToastTone | ConfirmInput["tone"] | undefined) => {
      switch (tone) {
        case "success":
          return colors.green;
        case "danger":
          return colors.danger;
        case "warning":
          return colors.gold;
        case "info":
        case "brand":
          return colors.blue;
        case "ai":
          return colors.ai;
        default:
          return colors.muted;
      }
    },
    [colors],
  );

  const toneSoft = useCallback(
    (tone: ToastTone | ConfirmInput["tone"] | undefined) => {
      switch (tone) {
        case "success":
          return colors.softMint;
        case "danger":
          return colors.softRed;
        case "warning":
          return colors.softGold;
        case "info":
        case "brand":
          return colors.blueSoft;
        case "ai":
          return colors.softPurple;
        default:
          return colors.card2;
      }
    },
    [colors],
  );

  return (
    <ToastCtx.Provider value={null}>
      {children}

      {/* ── Toast stack (top) ─────────────────────────────────────── */}
      <View
        pointerEvents="box-none"
        style={[
          s.toastHost,
          { top: insets.top + 8, paddingHorizontal: 14 },
        ]}
      >
        {toasts.map((t) => {
          const tone = t.tone ?? "neutral";
          const ac = toneColor(tone);
          return (
            <Animated.View
              key={t.id}
              entering={FadeInDown.springify().damping(18).stiffness(220)}
              exiting={FadeOutUp.duration(180)}
            >
              <Pressable
                onPress={() => dismissToast(t.id)}
                style={({ pressed }) => [
                  s.toast,
                  {
                    borderColor: ac + "33",
                    opacity: pressed ? 0.92 : 1,
                  },
                  // Floating panels need real depth in BOTH modes (soft ambient
                  // shadow in light; the lighter glass card lifts it in dark).
                  s.toastShadow,
                ]}
              >
                {process.env.EXPO_OS === "ios" ? (
                  <BlurView
                    intensity={g.intensity}
                    tint={g.tint}
                    style={StyleSheet.absoluteFill}
                  />
                ) : (
                  <View
                    style={[
                      StyleSheet.absoluteFill,
                      { backgroundColor: g.solid },
                    ]}
                  />
                )}
                <View
                  style={[s.toastAccent, { backgroundColor: ac }]}
                />
                <View
                  style={[s.toastIcon, { backgroundColor: toneSoft(tone) }]}
                >
                  <AppIcon
                    name={TOAST_ICONS[tone]}
                    size={18}
                    color={ac}
                    weight="Filled"
                  />
                </View>
                <View style={s.toastCopy}>
                  <Text style={s.toastTitle} numberOfLines={2}>
                    {t.title}
                  </Text>
                  {t.message ? (
                    <Text style={s.toastMsg} numberOfLines={3}>
                      {t.message}
                    </Text>
                  ) : null}
                </View>
                {t.action ? (
                  // Recover in one tap — the toast is never a dead end.
                  <Pressable
                    onPress={() => {
                      const run = t.action!.onPress;
                      dismissToast(t.id);
                      run();
                    }}
                    hitSlop={6}
                    style={({ pressed }) => [
                      s.toastAction,
                      { backgroundColor: ac },
                      pressed && { opacity: 0.85 },
                    ]}
                  >
                    <RefreshCw size={13} color="#fff" strokeWidth={2.4} />
                    <Text style={s.toastActionText}>{t.action.label}</Text>
                  </Pressable>
                ) : (
                  <X size={14} color={colors.muted3} strokeWidth={2.2} />
                )}
              </Pressable>
            </Animated.View>
          );
        })}
      </View>

      {/* ── Confirm sheet ─────────────────────────────────────────── */}
      <Modal
        visible={!!confirmState}
        transparent
        animationType="slide"
        statusBarTranslucent
        onRequestClose={() => closeConfirm(false)}
      >
        <View style={s.sheetRoot}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => closeConfirm(false)}
          />
          {confirmState ? (
            <View
              style={[
                s.sheet,
                { paddingBottom: Math.max(insets.bottom, 16) + 8 },
              ]}
            >
              <View style={s.sheetHandle} />
              <View
                style={[
                  s.sheetIcon,
                  {
                    backgroundColor: toneSoft(
                      confirmState.input.tone ?? "brand",
                    ),
                  },
                ]}
              >
                <AppIcon
                  name={
                    (confirmState.input.icon as string) ||
                    (confirmState.input.tone === "danger"
                      ? "trash-outline"
                      : confirmState.input.tone === "warning"
                        ? "warning-outline"
                        : "help-circle-outline")
                  }
                  size={24}
                  color={toneColor(confirmState.input.tone ?? "brand")}
                  strokeWidth={2}
                />
              </View>
              <Text style={s.sheetTitle}>{confirmState.input.title}</Text>
              {confirmState.input.message ? (
                <Text style={s.sheetMsg}>{confirmState.input.message}</Text>
              ) : null}
              <View style={s.sheetActions}>
                <Pressable
                  style={({ pressed }) => [
                    s.sheetBtnGhost,
                    pressed && { opacity: 0.8 },
                  ]}
                  onPress={() => closeConfirm(false)}
                >
                  <Text style={s.sheetBtnGhostText}>
                    {confirmState.input.cancelLabel || "Cancel"}
                  </Text>
                </Pressable>
                <Pressable
                  style={({ pressed }) => [
                    s.sheetBtnPrimary,
                    {
                      backgroundColor: toneColor(
                        confirmState.input.tone ?? "brand",
                      ),
                    },
                    pressed && { opacity: 0.9 },
                  ]}
                  onPress={() => closeConfirm(true)}
                >
                  <Text style={s.sheetBtnPrimaryText}>
                    {confirmState.input.confirmLabel || "Confirm"}
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : null}
        </View>
      </Modal>

      {/* ── Single-button dialog ──────────────────────────────────── */}
      <Modal
        visible={!!dialogState}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={closeDialog}
      >
        <Pressable style={s.backdropCenter} onPress={closeDialog}>
          <Pressable
            onPress={(e) => e.stopPropagation()}
            style={s.dialogCard}
          >
            {dialogState ? (
              <>
                <View
                  style={[
                    s.sheetIcon,
                    {
                      backgroundColor: toneSoft(
                        dialogState.input.tone ?? "info",
                      ),
                      alignSelf: "center",
                    },
                  ]}
                >
                  <AppIcon
                    name={TOAST_ICONS[dialogState.input.tone ?? "info"]}
                    size={24}
                    color={toneColor(dialogState.input.tone ?? "info")}
                    weight="Filled"
                  />
                </View>
                <Text style={[s.sheetTitle, { textAlign: "center" }]}>
                  {dialogState.input.title}
                </Text>
                {dialogState.input.message ? (
                  <Text style={[s.sheetMsg, { textAlign: "center" }]}>
                    {dialogState.input.message}
                  </Text>
                ) : null}
                <Pressable
                  style={[
                    s.sheetBtnPrimary,
                    {
                      marginTop: 16,
                      backgroundColor: toneColor(
                        dialogState.input.tone ?? "info",
                      ),
                    },
                  ]}
                  onPress={closeDialog}
                >
                  <Text style={s.sheetBtnPrimaryText}>
                    {dialogState.input.buttonLabel || "Got it"}
                  </Text>
                </Pressable>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </ToastCtx.Provider>
  );
}

const useStyles = createThemedStyles((c) => ({
  toastHost: {
    position: "absolute" as const,
    left: 0,
    right: 0,
    zIndex: 9999,
    gap: 8,
  },
  toast: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    gap: 10,
    borderRadius: 18,
    paddingVertical: 12,
    paddingHorizontal: 12,
    paddingLeft: 14,
    overflow: "hidden" as const,
    borderWidth: StyleSheet.hairlineWidth,
    backgroundColor: process.env.EXPO_OS === "android" ? c.card : "transparent",
  },
  toastShadow: {
    // Stronger + softer ambient depth so the floating toast reads above the feed.
    boxShadow: shadow(0, 10, 26, "#000", 0.18),
  },
  toastAction: {
    flexDirection: "row" as const,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    gap: 5,
    minHeight: 34,
    paddingHorizontal: 13,
    borderRadius: 999,
  },
  toastActionText: {
    color: "#fff",
    fontSize: 12.5,
    fontWeight: "800" as const,
  },
  toastAccent: {
    position: "absolute" as const,
    left: 0,
    top: 10,
    bottom: 10,
    width: 3,
    borderRadius: 2,
  },
  toastIcon: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  toastCopy: { flex: 1, minWidth: 0, gap: 2 },
  toastTitle: {
    fontSize: 14,
    fontWeight: "800" as const,
    color: c.text,
    letterSpacing: -0.2,
  },
  toastMsg: {
    fontSize: 12.5,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 16.5,
  },

  sheetRoot: {
    flex: 1,
    justifyContent: "flex-end" as const,
    backgroundColor: "rgba(0,0,0,0.45)",
  },
  backdropCenter: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "center" as const,
    padding: 28,
  },
  sheet: {
    backgroundColor: c.card,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 20,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow(0, -8, 24, "#000", 0.18),
  },
  sheetHandle: {
    alignSelf: "center" as const,
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: c.borderStrong,
    marginBottom: 16,
  },
  sheetIcon: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    marginBottom: 12,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: "900" as const,
    color: c.text,
    letterSpacing: -0.35,
  },
  sheetMsg: {
    marginTop: 6,
    fontSize: 14,
    fontWeight: "500" as const,
    color: c.muted,
    lineHeight: 20,
  },
  sheetActions: {
    flexDirection: "row" as const,
    gap: 10,
    marginTop: 20,
  },
  sheetBtnGhost: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
    backgroundColor: c.card2,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
  },
  sheetBtnGhostText: {
    fontSize: 15,
    fontWeight: "700" as const,
    color: c.text,
  },
  sheetBtnPrimary: {
    flex: 1,
    minHeight: 48,
    borderRadius: 14,
    alignItems: "center" as const,
    justifyContent: "center" as const,
  },
  sheetBtnPrimaryText: {
    fontSize: 15,
    fontWeight: "800" as const,
    color: "#fff",
  },
  dialogCard: {
    backgroundColor: c.card,
    borderRadius: 22,
    padding: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.border,
    boxShadow: shadow(0, 12, 28, "#000", 0.2),
  },
}));
