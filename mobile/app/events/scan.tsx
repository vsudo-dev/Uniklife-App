/**
 * The door scanner.
 *
 * Written for someone standing at an entrance with a queue behind them, which
 * drives every decision here:
 *
 *  - `onBarcodeScanned` fires repeatedly while a code is in frame, so the very
 *    first thing it does is latch. Without that, one ticket is submitted a
 *    dozen times and the second through twelfth come back "already checked in",
 *    which looks exactly like a genuine duplicate.
 *  - The verdict is a full-screen colour, not a toast. Staff read it at arm's
 *    length, in the sun, without focusing on text.
 *  - Feedback is haptic, so it can be felt while looking at the guest and not
 *    the phone.
 *  - Torch, because venue doors are dark.
 *  - A manual code entry, because screens crack, brightness gets stuck low, and
 *    some tickets arrive as a printout that has been through a pocket.
 */
import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { useLocalSearchParams } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, { FadeIn } from "react-native-reanimated";

import { Touchable } from "@/components/ui/press";
import { GlassHeader, glassHeaderHeight } from "@/components/glass-header";
import { AppIcon, Check, X, Clock } from "@/components/ui/app-icon";
import { haptic } from "@/lib/haptics";
import { createThemedStyles } from "@/lib/themed-styles";
import { useTheme } from "@/providers/theme-provider";
import { checkInTicket, lookupTicket, type ScanResult } from "@/lib/event-tickets";

type Verdict =
  | { kind: "idle" }
  | { kind: "working" }
  | { kind: "in"; name: string; detail: string; code: string }
  | { kind: "dupe"; name: string; detail: string; code: string }
  | { kind: "bad"; message: string };

function reasonText(r: string): string {
  switch (r) {
    case "unknown_ticket":
      return "Not a Uniklife ticket";
    case "not_authorised":
      return "You are not a scanner for this event";
    case "void":
      return "This ticket was cancelled";
    case "occurrence_cancelled":
      return "This event was cancelled";
    case "not_signed_in":
      return "Sign in to scan";
    default:
      return "Could not read that ticket";
  }
}

function timeOnly(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? ""
    : d.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
}

export default function ScanScreen() {
  const { colors } = useTheme();
  const s = useStyles();
  const insets = useSafeAreaInsets();
  const H = glassHeaderHeight(insets.top);
  const { validateOnly } = useLocalSearchParams<{ validateOnly?: string }>();
  const checkOnly = validateOnly === "1";

  const [permission, requestPermission] = useCameraPermissions();
  const [torch, setTorch] = useState(false);
  const [verdict, setVerdict] = useState<Verdict>({ kind: "idle" });
  const [manual, setManual] = useState("");
  const [manualOpen, setManualOpen] = useState(false);

  /* The latch. A ref, not state, because the camera callback fires far faster
     than React re-renders and a state check would let several through. */
  const busy = useRef(false);

  const applyResult = useCallback((res: ScanResult) => {
    if (res.ok) {
      haptic("success");
      setVerdict({
        kind: "in",
        name: res.name || "Guest",
        detail: [res.business, res.mobile].filter(Boolean).join(" · "),
        code: res.ticketCode,
      });
      return;
    }
    if (res.reason === "already_checked_in") {
      haptic("warning");
      const t = timeOnly(res.checkedInAt);
      setVerdict({
        kind: "dupe",
        name: res.name || "Guest",
        detail: t ? `Already scanned at ${t}` : "Already scanned",
        code: res.ticketCode || "",
      });
      return;
    }
    haptic("error");
    setVerdict({ kind: "bad", message: reasonText(res.reason) });
  }, []);

  const release = useCallback(() => {
    // Deliberately generous. A scanner that re-arms in 300ms reads the same
    // ticket again while the guest is still walking away.
    setTimeout(() => {
      busy.current = false;
      setVerdict({ kind: "idle" });
    }, 1600);
  }, []);

  const onScan = useCallback(
    async ({ data }: { data: string }) => {
      if (busy.current) return;
      busy.current = true;
      setVerdict({ kind: "working" });
      const token = (data || "").trim();
      const res = checkOnly ? await lookupTicket(token) : await checkInTicket(token);
      if ("state" in res && res.ok) {
        // Validate-only: report standing without consuming the ticket.
        haptic(res.state === "checked_in" ? "warning" : "success");
        setVerdict(
          res.state === "checked_in"
            ? {
                kind: "dupe",
                name: res.name || "Guest",
                detail: `Already scanned at ${timeOnly(res.checkedInAt)}`,
                code: res.ticketCode,
              }
            : {
                kind: "in",
                name: res.name || "Guest",
                detail: [res.business, res.mobile].filter(Boolean).join(" · "),
                code: res.ticketCode,
              },
        );
      } else {
        applyResult(res as ScanResult);
      }
      release();
    },
    [applyResult, checkOnly, release],
  );

  const onManual = useCallback(async () => {
    const code = manual.trim();
    if (!code) return;
    busy.current = true;
    setVerdict({ kind: "working" });
    const res = await lookupTicket(code);
    if (res.ok) {
      haptic(res.state === "checked_in" ? "warning" : "success");
      setVerdict(
        res.state === "checked_in"
          ? {
              kind: "dupe",
              name: res.name || "Guest",
              detail: `Already scanned at ${timeOnly(res.checkedInAt)}`,
              code: res.ticketCode,
            }
          : {
              kind: "in",
              name: res.name || "Guest",
              detail: [res.business, res.mobile].filter(Boolean).join(" · "),
              code: res.ticketCode,
            },
      );
    } else {
      haptic("error");
      setVerdict({ kind: "bad", message: reasonText(res.reason) });
    }
    setManual("");
    release();
  }, [manual, release]);

  if (!permission) {
    return (
      <View style={[s.page, s.centre]}>
        <ActivityIndicator color={colors.text} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={s.page}>
        <View style={[s.centre, { flex: 1, paddingTop: H, paddingHorizontal: 28, gap: 10 }]}>
          <AppIcon name="camera-outline" size={30} color={colors.muted} />
          <Text style={s.permTitle}>Camera access needed</Text>
          <Text style={s.permBody}>
            The camera is used only to read ticket QR codes at the door. Nothing is
            recorded or uploaded.
          </Text>
          <Touchable style={s.permBtn} onPress={() => void requestPermission()} haptics="medium">
            <Text style={s.permBtnText}>Allow camera</Text>
          </Touchable>
        </View>
        <GlassHeader title="Scan tickets" />
      </View>
    );
  }

  const showing = verdict.kind !== "idle" && verdict.kind !== "working";

  return (
    <View style={s.page}>
      <CameraView
        style={StyleSheet.absoluteFill}
        facing="back"
        enableTorch={torch}
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={busy.current ? undefined : onScan}
      />

      {/* Reticle. Only a frame — anything more competes with the verdict. */}
      {!showing && (
        <View style={s.reticleWrap} pointerEvents="none">
          <View style={s.reticle} />
          <Text style={s.reticleHint}>
            {checkOnly ? "Validate only — nothing is consumed" : "Point at the ticket QR"}
          </Text>
        </View>
      )}

      {showing && (
        <Animated.View
          entering={FadeIn.duration(120)}
          style={[
            s.verdict,
            verdict.kind === "in" && { backgroundColor: colors.green },
            verdict.kind === "dupe" && { backgroundColor: colors.orange },
            verdict.kind === "bad" && { backgroundColor: colors.danger },
          ]}
          pointerEvents="none"
        >
          <View style={s.verdictIcon}>
            {verdict.kind === "in" ? (
              <Check size={40} color={colors.white} strokeWidth={3} />
            ) : verdict.kind === "dupe" ? (
              <Clock size={36} color={colors.white} strokeWidth={2.6} />
            ) : (
              <X size={40} color={colors.white} strokeWidth={3} />
            )}
          </View>

          {verdict.kind === "bad" ? (
            <Text style={s.verdictTitle}>{verdict.message}</Text>
          ) : (
            <>
              <Text style={s.verdictTitle} numberOfLines={1}>
                {verdict.name}
              </Text>
              {!!verdict.detail && (
                <Text style={s.verdictSub} numberOfLines={1}>
                  {verdict.detail}
                </Text>
              )}
              {!!verdict.code && <Text style={s.verdictCode}>{verdict.code}</Text>}
            </>
          )}
        </Animated.View>
      )}

      <View style={[s.dock, { paddingBottom: Math.max(14, insets.bottom) }]}>
        {manualOpen ? (
          <View style={s.manualRow}>
            <TextInput
              value={manual}
              onChangeText={setManual}
              placeholder="Ticket number, e.g. UB-3F7K2M9Q"
              placeholderTextColor="rgba(255,255,255,0.5)"
              autoCapitalize="characters"
              autoCorrect={false}
              style={s.manualInput}
              onSubmitEditing={() => void onManual()}
              returnKeyType="search"
            />
            <Touchable style={s.manualGo} onPress={() => void onManual()} haptics="medium">
              <Text style={s.manualGoText}>Find</Text>
            </Touchable>
          </View>
        ) : null}

        <View style={s.dockRow}>
          <Touchable
            style={[s.dockBtn, torch && s.dockBtnOn]}
            onPress={() => setTorch((t) => !t)}
            haptics="selection"
            accessibilityLabel="Torch"
          >
            <AppIcon name={torch ? "flashlight" : "flashlight-outline"} size={20} color="#fff" />
          </Touchable>

          <Touchable
            style={[s.dockBtn, manualOpen && s.dockBtnOn]}
            onPress={() => setManualOpen((v) => !v)}
            haptics="selection"
            accessibilityLabel="Enter a ticket number by hand"
          >
            <AppIcon name="keypad-outline" size={20} color="#fff" />
          </Touchable>
        </View>
      </View>

      <GlassHeader title={checkOnly ? "Validate tickets" : "Scan tickets"} />
    </View>
  );
}

const useStyles = createThemedStyles((colors) => ({
  page: { flex: 1, backgroundColor: "#000" },
  centre: { alignItems: "center", justifyContent: "center" },

  permTitle: { fontSize: 16, fontWeight: "900", color: colors.text, marginTop: 4 },
  permBody: { fontSize: 13, lineHeight: 20, color: colors.muted, textAlign: "center" },
  permBtn: {
    marginTop: 10,
    backgroundColor: colors.blue,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 14,
  },
  permBtnText: { color: colors.white, fontWeight: "900", fontSize: 14 },

  reticleWrap: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", gap: 18 },
  reticle: {
    width: 232,
    height: 232,
    borderRadius: 28,
    borderWidth: 3,
    borderColor: "rgba(255,255,255,0.9)",
  },
  reticleHint: { color: "rgba(255,255,255,0.9)", fontSize: 13, fontWeight: "700" },

  verdict: {
    position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 28,
    gap: 6,
  },
  verdictIcon: { marginBottom: 6 },
  verdictTitle: { color: "#fff", fontSize: 26, fontWeight: "900", textAlign: "center" },
  verdictSub: { color: "rgba(255,255,255,0.92)", fontSize: 15, fontWeight: "700", textAlign: "center" },
  verdictCode: { color: "rgba(255,255,255,0.8)", fontSize: 13, fontWeight: "800", letterSpacing: 1, marginTop: 8 },

  dock: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 16, gap: 10 },
  dockRow: { flexDirection: "row", justifyContent: "center", gap: 12 },
  dockBtn: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: "rgba(255,255,255,0.16)",
    alignItems: "center",
    justifyContent: "center",
  },
  dockBtnOn: { backgroundColor: "rgba(255,255,255,0.34)" },

  manualRow: { flexDirection: "row", gap: 8 },
  manualInput: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    color: "#fff",
    fontSize: 15,
    fontWeight: "700",
    letterSpacing: 1,
  },
  manualGo: {
    backgroundColor: "#fff",
    borderRadius: 14,
    paddingHorizontal: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  manualGoText: { fontWeight: "900", fontSize: 14, color: "#000" },
}));
