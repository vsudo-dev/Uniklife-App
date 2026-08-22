/* ---------------------------------------------------------------------------
   Whole-app gates driven by the admin Mobile-app config.

   - Maintenance mode → blocks the app with a branded message + support contact.
   - Force update    → when ON and the installed build is below `minAppVersion`,
                       blocks with an "Update now" action to the store.

   Anything else renders the app normally. Gates re-evaluate live (the config
   provider re-fetches on foreground), so lifting maintenance in admin unblocks
   devices without a restart.
--------------------------------------------------------------------------- */

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ActivityIndicator,
  AppState,
  Linking,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { sheet } from "@/lib/sheet";
import { Touchable } from "@/components/ui/press";
import { AppIcon, Wrench, Rocket } from "@/components/ui/app-icon";
import {
  checkForUpdate,
  getCurrentVersion,
  type AndroidRelease,
  type CurrentVersion,
} from "@/lib/app-update";
import { UpdateSheet } from "@/components/update-sheet";
import { isBelowMinVersion } from "@/lib/mobile-config";
import { useMobileConfig } from "@/providers/mobile-config-provider";
import { useTheme } from "@/providers/theme-provider";

export function AppGate({ children }: { children: ReactNode }) {
  const { config, ready, refresh } = useMobileConfig();
  const { colors } = useTheme();

  const needsUpdate =
    config.forceUpdate &&
    isBelowMinVersion(getCurrentVersion().versionName, config.minAppVersion);

  // ── Auto update prompt (Android sideload channel) ─────────────────────────
  const [pendingUpdate, setPendingUpdate] = useState<{
    release: AndroidRelease;
    current: CurrentVersion;
  } | null>(null);
  const [updateOpen, setUpdateOpen] = useState(false);
  const lastCheckTimeRef = useRef(0);

  const runUpdateCheck = useCallback(() => {
    const now = Date.now();
    // Debounce to at most once every 10 seconds
    if (now - lastCheckTimeRef.current < 10000) return;
    lastCheckTimeRef.current = now;

    void checkForUpdate().then((res) => {
      if (res.status === "available") {
        setPendingUpdate({ release: res.release, current: res.current });
        setUpdateOpen(true);
      }
    });
  }, []);

  useEffect(() => {
    if (!ready || config.maintenanceMode || needsUpdate) return;

    // 1. Check shortly after startup
    const timer = setTimeout(() => {
      runUpdateCheck();
    }, 1200);

    // 2. Check whenever app comes to foreground
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        runUpdateCheck();
      }
    });

    return () => {
      clearTimeout(timer);
      sub.remove();
    };
  }, [ready, config.maintenanceMode, needsUpdate, runUpdateCheck]);

  if (config.maintenanceMode) {
    return (
      <GateScreen
        colors={colors}
        brand={config.branding}
        icon="construct-outline"
        title="Under maintenance"
        message={config.maintenanceMessage}
        primaryLabel="Try again"
        onPrimary={() => void refresh()}
        secondary={
          config.supportEmail
            ? { label: `Contact ${config.supportEmail}`, onPress: () => void Linking.openURL(`mailto:${config.supportEmail}`) }
            : undefined
        }
        busy={!ready}
      />
    );
  }

  if (needsUpdate) {
    const storeUrl = Platform.OS === "ios" ? config.storeUrlIos : config.storeUrlAndroid;
    return (
      <GateScreen
        colors={colors}
        brand={config.branding}
        icon="rocket-outline"
        title="Update required"
        message={`A newer version of ${config.branding.appName} is required to continue. Please update to keep using the app.`}
        primaryLabel="Update now"
        onPrimary={() => storeUrl && void Linking.openURL(storeUrl)}
      />
    );
  }

  return (
    <>
      {children}
      {pendingUpdate ? (
        <UpdateSheet
          visible={updateOpen}
          release={pendingUpdate.release}
          current={pendingUpdate.current}
          onClose={() => setUpdateOpen(false)}
        />
      ) : null}
    </>
  );
}

function GateScreen({
  colors,
  brand,
  icon,
  title,
  message,
  primaryLabel,
  onPrimary,
  secondary,
  busy,
}: {
  colors: ReturnType<typeof useTheme>["colors"];
  brand: { appName: string; logoLetter: string; primaryColor: string };
  icon: string;
  title: string;
  message: string;
  primaryLabel: string;
  onPrimary: () => void;
  secondary?: { label: string; onPress: () => void };
  busy?: boolean;
}) {
  const accent = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(brand.primaryColor)
    ? brand.primaryColor
    : colors.blue;

  const openPrimary = useCallback(() => onPrimary(), [onPrimary]);

  return (
    <View style={[styles.wrap, { backgroundColor: colors.bg }]}>
      <View style={[styles.badge, { backgroundColor: accent }]}>
        <AppIcon name={icon} size={34} color="#fff" strokeWidth={2} />
      </View>
      <Text style={[styles.brand, { color: colors.muted }]}>{brand.appName}</Text>
      <Text style={[styles.title, { color: colors.text }]}>{title}</Text>
      <Text style={[styles.message, { color: colors.muted }]}>{message}</Text>

      <Touchable
        onPress={openPrimary}
        style={[styles.primary, { backgroundColor: accent }]}
        accessibilityRole="button"
      >
        {busy ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.primaryText}>{primaryLabel}</Text>
        )}
      </Touchable>

      {secondary ? (
        <Touchable onPress={secondary.onPress} style={styles.secondary} accessibilityRole="button">
          <Text style={[styles.secondaryText, { color: accent }]}>{secondary.label}</Text>
        </Touchable>
      ) : null}
    </View>
  );
}

const styles = sheet({
  wrap: { flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 32, gap: 14 },
  badge: {
    width: 74,
    height: 74,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  brand: { fontSize: 12, fontWeight: "800", letterSpacing: 1, textTransform: "uppercase" },
  title: { fontSize: 22, fontWeight: "900", textAlign: "center" },
  message: { fontSize: 14, fontWeight: "500", textAlign: "center", lineHeight: 21, maxWidth: 320 },
  primary: {
    marginTop: 10,
    minWidth: 200,
    minHeight: 50,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 24,
  },
  primaryText: { color: "#fff", fontSize: 14, fontWeight: "800" },
  secondary: { marginTop: 4, minHeight: 40, alignItems: "center", justifyContent: "center" },
  secondaryText: { fontSize: 14, fontWeight: "700" },
});
