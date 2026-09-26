/* ---------------------------------------------------------------------------
   Device limit gate (Netflix-style "Too many devices").

   Checks this device in (lib/access-limits.ts → device_checkin) whenever a
   member signs in or the app starts signed in, and again on foreground at
   most every 10 minutes so last_seen stays fresh.

   - ok=false, reason 'device_limit' → the app is replaced by a full screen
     listing the account's devices; signing one out frees a slot and the
     check-in is retried. "Sign out of this device instead" is a normal
     sign-out. Same replace-the-app pattern as the maintenance gate.
   - reason 'evicted_oldest' → a toast, nothing blocks.
   - Network/RPC errors fail open: the app is never blocked on a failed call.
--------------------------------------------------------------------------- */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ActivityIndicator, AppState, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Touchable } from "@/components/ui/press";
import { Laptop, Smartphone } from "@/components/ui/app-icon";
import {
  deviceCheckin,
  deviceSignOut,
  type AccessDevice,
  type DeviceCheckinResult,
} from "@/lib/access-limits";
import { toastError, toastInfo } from "@/lib/feedback";
import { supabase } from "@/lib/supabase";
import { clearUserScopedData } from "@/lib/session-teardown";
import { sheet } from "@/lib/sheet";
import { useSession } from "@/providers/session-provider";
import { useTheme } from "@/providers/theme-provider";

const FOREGROUND_EVERY_MS = 10 * 60_000;

export function agoLabel(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 120) return "Active now";
  const m = Math.round(s / 60);
  if (m < 60) return `Last active ${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `Last active ${h} h ago`;
  const d = Math.round(h / 24);
  return `Last active ${d} day${d === 1 ? "" : "s"} ago`;
}

export function isMobilePlatform(p: string | null): boolean {
  return p === "android" || p === "ios";
}

export function platformLabel(p: string | null): string {
  if (p === "android") return "Android app";
  if (p === "ios") return "iPhone app";
  if (p === "web") return "Web browser";
  return p || "Device";
}

export function DeviceLimitGate({ children }: { children: ReactNode }) {
  const { session } = useSession();
  const uid = session?.user?.id ?? null;
  const [blocked, setBlocked] = useState<DeviceCheckinResult | null>(null);
  const lastRef = useRef(0);
  const inFlight = useRef(false);

  const run = useCallback(
    async (force: boolean) => {
      if (!uid || inFlight.current) return;
      if (!force && Date.now() - lastRef.current < FOREGROUND_EVERY_MS) return;
      inFlight.current = true;
      lastRef.current = Date.now();
      try {
        const r = await deviceCheckin();
        if (!r.ok && r.reason === "device_limit") {
          setBlocked(r);
        } else {
          setBlocked(null);
          if (r.reason === "evicted_oldest") {
            toastInfo("Signed out your oldest device", "We made room for this one.");
          }
        }
      } catch {
        /* fail open */
      } finally {
        inFlight.current = false;
      }
    },
    [uid],
  );

  useEffect(() => {
    setBlocked(null);
    lastRef.current = 0;
    if (uid) void run(true);
  }, [uid, run]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => {
      if (s === "active") void run(false);
    });
    return () => sub.remove();
  }, [run]);

  if (uid && blocked) {
    return <TooManyDevices result={blocked} onRetry={() => run(true)} />;
  }
  return <>{children}</>;
}

function TooManyDevices({
  result,
  onRetry,
}: {
  result: DeviceCheckinResult;
  onRetry: () => Promise<void>;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [busy, setBusy] = useState<string | null>(null);
  const others = result.devices.filter((d) => !d.current);
  const limit = result.limit ?? others.length;

  const signOutDevice = async (d: AccessDevice) => {
    setBusy(d.device_id);
    try {
      await deviceSignOut(d.device_id);
      await onRetry();
    } catch {
      toastError("Could not sign out that device", "Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  };

  const signOutHere = async () => {
    setBusy("self");
    try {
      await supabase?.auth.signOut({ scope: "local" });
    } catch {
      /* local sign-out still clears below */
    }
    clearUserScopedData();
    setBusy(null);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.bg }}
      contentContainerStyle={[styles.wrap, { paddingTop: insets.top + 48, paddingBottom: insets.bottom + 32 }]}
    >
      <Text style={[styles.title, { color: colors.text }]}>Too many devices</Text>
      <Text style={[styles.message, { color: colors.muted }]}>
        {`Your account is signed in on ${others.length} device${others.length === 1 ? "" : "s"} — the limit for your plan is ${limit}. Sign out of one to continue here.`}
      </Text>

      <View style={[styles.list, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {others.map((d, i) => (
          <View
            key={d.device_id}
            style={[styles.row, i < others.length - 1 && { borderBottomWidth: 1, borderBottomColor: colors.border }]}
          >
            {isMobilePlatform(d.platform) ? (
              <Smartphone size={20} color={colors.muted} strokeWidth={2} />
            ) : (
              <Laptop size={20} color={colors.muted} strokeWidth={2} />
            )}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.rowTitle, { color: colors.text }]} numberOfLines={1}>
                {d.name || platformLabel(d.platform)}
              </Text>
              <Text style={[styles.rowMeta, { color: colors.muted }]} numberOfLines={1}>
                {`${platformLabel(d.platform)} · ${agoLabel(d.last_seen_at)}`}
              </Text>
            </View>
            <Touchable
              onPress={() => void signOutDevice(d)}
              disabled={!!busy}
              style={[styles.rowBtn, { borderColor: colors.danger }, busy && busy !== d.device_id && { opacity: 0.5 }]}
              accessibilityLabel={`Sign out ${d.name || "that device"}`}
            >
              {busy === d.device_id ? (
                <ActivityIndicator size="small" color={colors.danger} />
              ) : (
                <Text style={[styles.rowBtnText, { color: colors.danger }]}>Sign out</Text>
              )}
            </Touchable>
          </View>
        ))}
      </View>

      <Touchable
        onPress={() => void signOutHere()}
        disabled={!!busy}
        style={styles.secondary}
        accessibilityRole="button"
      >
        {busy === "self" ? (
          <ActivityIndicator color={colors.blue} />
        ) : (
          <Text style={[styles.secondaryText, { color: colors.blue }]}>Sign out of this device instead</Text>
        )}
      </Touchable>
    </ScrollView>
  );
}

const styles = sheet({
  wrap: { paddingHorizontal: 20, gap: 14, alignItems: "stretch" },
  title: { fontSize: 24, fontWeight: "900", textAlign: "center" },
  message: { fontSize: 14, fontWeight: "500", textAlign: "center", lineHeight: 21 },
  list: { borderRadius: 16, borderWidth: 1, marginTop: 8, overflow: "hidden" },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12 },
  rowTitle: { fontSize: 14, fontWeight: "700" },
  rowMeta: { fontSize: 12, marginTop: 2 },
  rowBtn: {
    borderWidth: 1,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
    minWidth: 76,
    alignItems: "center",
  },
  rowBtnText: { fontSize: 13, fontWeight: "700" },
  secondary: { marginTop: 8, minHeight: 44, alignItems: "center", justifyContent: "center" },
  secondaryText: { fontSize: 14, fontWeight: "700" },
});
